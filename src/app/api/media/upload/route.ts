import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  enforceConversationUnlock,
  enforceVaultUnlock,
  resolveActiveCoupleForUser,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB
const ALLOWED_MIME_PREFIXES = ['image/', 'video/', 'audio/'];
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
]);

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`upload:${user.id}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Upload rate limit reached' }, { status: 429 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const bucket = (formData.get('bucket') as string) || 'chat-attachments';
    const conversationId = (formData.get('conversationId') as string) || '';
    const wallpaperScope = (formData.get('wallpaperScope') as string) || '';

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    if (!['avatars', 'chat-attachments', 'moments'].includes(bucket)) {
      return NextResponse.json({ error: 'Invalid bucket' }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json({ error: 'File exceeds 25MB limit' }, { status: 400 });
    }

    const mime = (file.type || '').toLowerCase();
    const mimeOk =
      ALLOWED_MIME_PREFIXES.some((p) => mime.startsWith(p)) || ALLOWED_DOC_MIMES.has(mime);
    if (!mimeOk) {
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 });
    }

    if (bucket === 'chat-attachments' && conversationId) {
      const { allowed } = await verifyConversationParticipant(conversationId, user.id);
      if (!allowed) {
        return NextResponse.json({ error: 'Forbidden conversation upload' }, { status: 403 });
      }
      const lockCheck = await enforceConversationUnlock(request, user.id, conversationId);
      if (!lockCheck.ok) {
        return NextResponse.json({ error: lockCheck.error, locked: true }, { status: lockCheck.status });
      }
    }

    const universeScope = (formData.get('universeScope') as string) || '';
    const safeExt = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
    const safeScope = wallpaperScope.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const isFixedWallpaper = Boolean(safeScope && bucket === 'avatars');

    let scope = conversationId && bucket === 'chat-attachments' ? `conv_${conversationId}` : `user_${user.id}`;
    if (bucket === 'moments' && (universeScope === 'universe' || universeScope === 'vault')) {
      const { couple } = await resolveActiveCoupleForUser(user.id);
      if (!couple) {
        return NextResponse.json({ error: 'Connect a partner in Our Universe first.' }, { status: 403 });
      }
      if (universeScope === 'vault') {
        const vaultOk = await enforceVaultUnlock(request, user.id, couple.id);
        if (!vaultOk.ok) {
          return NextResponse.json({ error: vaultOk.error, locked: true }, { status: 423 });
        }
        scope = `vault_${couple.id}`;
      } else {
        scope = `universe_${couple.id}`;
      }
    }
    const filePath = isFixedWallpaper
      ? `user_${user.id}/wp_${safeScope}.jpg`
      : `${scope}/${Date.now()}_${Math.random().toString(36).slice(2, 9)}.${safeExt}`;

    const arrayBuffer = await file.arrayBuffer();
    const { error: uploadErr } = await supabaseAdmin.storage
      .from(bucket)
      .upload(filePath, Buffer.from(arrayBuffer), {
        contentType: file.type || 'application/octet-stream',
        cacheControl: isFixedWallpaper ? '60' : '3600',
        upsert: isFixedWallpaper,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 500 });
    }

    if (bucket === 'avatars') {
      const { data: pub } = supabaseAdmin.storage.from('avatars').getPublicUrl(filePath);
      return NextResponse.json({ url: pub.publicUrl, path: filePath, size: file.size });
    }

    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from(bucket)
      .createSignedUrl(filePath, 60 * 60 * 24 * 7); // 7-day signed URL for authorized chat/moments access

    if (signErr || !signed?.signedUrl) {
      return NextResponse.json({ error: signErr?.message || 'Failed to sign media URL' }, { status: 500 });
    }

    return NextResponse.json({
      url: signed.signedUrl,
      path: filePath,
      size: file.size,
      fileName: file.name,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Upload failed' }, { status: 500 });
  }
}
