import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  ensureMomentsBucket,
  MOMENTS_STORAGE_BUCKET,
  signMomentPhotoUrl,
} from '@/lib/private-feature-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };
const MAX_MOMENT_PHOTO_BYTES = 8 * 1024 * 1024; // 8MB max for fast mobile loading

function detectPhotoFormat(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`moment_upload:${user.id}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Upload rate limit reached' }, { status: 429, headers: NO_STORE });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Photo file is required' }, { status: 400, headers: NO_STORE });
    }

    const declaredMime = (file.type || '').toLowerCase();
    if (declaredMime.startsWith('video/')) {
      return NextResponse.json(
        { error: 'Video files are not allowed in Moments. Please select a photo (JPEG, PNG, or WebP).' },
        { status: 400, headers: NO_STORE }
      );
    }

    if (file.size <= 0 || file.size > MAX_MOMENT_PHOTO_BYTES) {
      return NextResponse.json(
        { error: 'Photo must be smaller than 8 MB' },
        { status: 400, headers: NO_STORE }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    const detected = detectPhotoFormat(buf);
    if (!detected) {
      return NextResponse.json(
        { error: 'Invalid photo format. Moments support JPEG, PNG, and WebP photos only.' },
        { status: 400, headers: NO_STORE }
      );
    }

    await ensureMomentsBucket();
    const storagePath = `status_${user.id}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${detected.ext}`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from(MOMENTS_STORAGE_BUCKET)
      .upload(storagePath, buf, {
        contentType: detected.mime,
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 500, headers: NO_STORE });
    }

    const signedUrl = await signMomentPhotoUrl(storagePath);
    if (!signedUrl) {
      return NextResponse.json({ error: 'Failed generating secure photo URL' }, { status: 500, headers: NO_STORE });
    }

    return NextResponse.json(
      {
        storagePath,
        signedUrl,
        mimeType: detected.mime,
        size: buf.byteLength,
      },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Moment photo upload failed' },
      { status: 500, headers: NO_STORE }
    );
  }
}
