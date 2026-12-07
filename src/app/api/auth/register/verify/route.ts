import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import {
  checkAccountDuplicates,
  decryptPendingSecret,
  verifyAndConsumeOtp,
} from '@/lib/otp-service';
import { broadcastAdminSync, pushAdminAlert } from '@/lib/admin-store';
import { sendBrevoTransactionalEmail } from '@/lib/brevo-email';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipRl = checkRateLimit(`reg_otp_verify:ip:${ip}`, 25, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: `Too many verification attempts. Try again in ${ipRl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const challengeId = String(body.challengeId || '').trim();
    const otp = String(body.otp || '');

    if (!challengeId) {
      return NextResponse.json({ error: 'Missing verification session.' }, { status: 400 });
    }

    const verified = await verifyAndConsumeOtp({
      challengeId,
      expectedPurpose: 'register',
      otp,
    });

    if (!verified.ok || !verified.challenge?.pending_payload) {
      return NextResponse.json(
        { error: verified.error || 'Verification failed.' },
        { status: verified.status || 400 }
      );
    }

    const p = verified.challenge.pending_payload;
    const cleanDigits = String(p.phoneDigits || '').replace(/\D/g, '').slice(-10);
    const normalizedPhone = String(p.normalizedPhone || `+91${cleanDigits}`);
    const fullName = String(p.fullName || '').trim() || 'ZONO User';
    const verifiedEmail = String(verified.challenge.email || p.email || '').trim().toLowerCase();
    const password = decryptPendingSecret(p.encryptedPassword);

    // Final duplicate check immediately prior to creating account
    const dupes = await checkAccountDuplicates({ email: verifiedEmail, phoneDigits: cleanDigits });
    if (dupes.phoneTaken) {
      return NextResponse.json(
        { error: 'An account with this mobile number already exists. Please log in.' },
        { status: 400 }
      );
    }
    if (dupes.emailTaken) {
      return NextResponse.json(
        { error: 'This email address was just registered by another account.' },
        { status: 400 }
      );
    }

    const internalHandle = `u_${crypto.randomBytes(6).toString('hex')}`;
    const internalAuthEmail = `phone_${cleanDigits}@zono.internal`;
    const nowIso = new Date().toISOString();

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: internalAuthEmail,
      password,
      email_confirm: true,
      app_metadata: {
        role: 'user',
        suspended: false,
        email_verified: true,
        verified_email: verifiedEmail,
        email_verified_at: nowIso,
      },
      user_metadata: {
        phone: normalizedPhone,
        username: internalHandle,
        display_name: fullName,
        gender: 'Prefer not to say',
        recovery_email: verifiedEmail,
      },
    });

    if (createErr || !created?.user?.id) {
      return NextResponse.json(
        { error: createErr?.message || 'Failed to activate account.' },
        { status: 400 }
      );
    }

    const userId = created.user.id;
    await supabaseAdmin.from('profiles').upsert({
      id: userId,
      phone: normalizedPhone,
      username: internalHandle,
      display_name: fullName,
      gender: 'Prefer not to say',
      recovery_email: verifiedEmail,
      bio: '',
      is_online: true,
      last_seen_at: nowIso,
      discoverable: true,
      show_online_status: true,
      show_read_receipts: true,
      created_at: nowIso,
      updated_at: nowIso,
    });

    // Update optional V4 email columns if migrated
    await supabaseAdmin
      .from('profiles')
      .update({
        email: verifiedEmail,
        email_verified: true,
        email_verified_at: nowIso,
      })
      .eq('id', userId)
      .then(() => null, () => null);

    await supabaseAdmin.from('user_settings').upsert({
      user_id: userId,
      theme: 'light',
      notifications_enabled: true,
      preview_notifications: false,
      sound_enabled: true,
      vibration_enabled: true,
      chat_wallpaper: 'romantic-default',
    });

    await Promise.all([
      broadcastAdminSync('user_registered', {
        userId,
        displayName: fullName,
        createdAt: nowIso,
      }),
      pushAdminAlert({
        type: 'info',
        title: 'New User Registered',
        message: `${fullName} registered and verified their email.`,
      }).catch(() => null),
    ]);

    // Automatic single Welcome email strictly for newly verified accounts (never blocks registration)
    try {
      const alreadySent = Boolean((created.user.app_metadata as any)?.welcome_email_sent_at);
      if (!alreadySent && verifiedEmail) {
        const welcomeRes = await sendBrevoTransactionalEmail({
          toEmail: verifiedEmail,
          toName: fullName,
          purpose: 'welcome',
        });
        if (welcomeRes.ok) {
          await supabaseAdmin.auth.admin
            .updateUserById(userId, {
              app_metadata: {
                ...(created.user.app_metadata || {}),
                role: 'user',
                suspended: false,
                email_verified: true,
                verified_email: verifiedEmail,
                email_verified_at: nowIso,
                welcome_email_sent_at: new Date().toISOString(),
              },
            })
            .catch(() => null);
        }
      }
    } catch {}

    return NextResponse.json({
      success: true,
      userId,
      email: verifiedEmail,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Verification failed.' },
      { status: 500 }
    );
  }
}
