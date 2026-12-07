import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import {
  enforceConversationUnlock,
  enforceVaultUnlock,
  resolveActiveCoupleForUser,
} from '@/lib/universe-store';

export const dynamic = 'force-dynamic';

/**
 * Generates a fresh authorized signed URL for private media (`chat-attachments` / `moments`)
 * only after confirming the caller is an authorized owner or partner.
 */
export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { bucket, filePath, conversationId } = await request.json();
    if (!bucket || !filePath || !['chat-attachments', 'moments'].includes(bucket)) {
      return NextResponse.json({ error: 'Invalid media reference' }, { status: 400 });
    }

    if (bucket === 'chat-attachments') {
      if (!conversationId) {
        return NextResponse.json({ error: 'conversationId is required' }, { status: 400 });
      }
      const [{ allowed }, lockCheck] = await Promise.all([
        verifyConversationParticipant(conversationId, user.id),
        enforceConversationUnlock(request, user.id, conversationId, user),
      ]);
      if (!allowed) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!lockCheck.ok) {
        return NextResponse.json({ error: lockCheck.error, locked: true }, { status: lockCheck.status });
      }
    } else if (bucket === 'moments') {
      const ownsPath = filePath.startsWith(`user_${user.id}/`);
      if (!ownsPath) {
        const { couple, partnerId } = await resolveActiveCoupleForUser(user.id);
        if (!couple || !partnerId) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        const allowedVaultPath = filePath.startsWith(`vault_${couple.id}/`);
        const allowedUniversePath = filePath.startsWith(`universe_${couple.id}/`);
        const allowedPartnerLegacy = filePath.startsWith(`user_${partnerId}/`);
        if (allowedVaultPath) {
          const vaultOk = await enforceVaultUnlock(request, user.id, couple.id);
          if (!vaultOk.ok) {
            return NextResponse.json({ error: vaultOk.error, locked: true }, { status: 423 });
          }
        } else if (!allowedUniversePath && !allowedPartnerLegacy) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      }
    }

    const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUrl(filePath, 3600);
    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: error?.message || 'Unable to sign URL' }, { status: 404 });
    }

    return NextResponse.json({ signedUrl: data.signedUrl });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Sign URL error' }, { status: 500 });
  }
}
