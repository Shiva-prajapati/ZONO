import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(`register:${getClientIp(request)}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many registration attempts. Please try again shortly.' }, { status: 429 });
  }

  try {
    const body = await request.json();
    const { fullName, phoneDigits, username, password, gender, avatarUrl, recoveryEmail } = body;

    const cleanDigits = (phoneDigits || '').replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      return NextResponse.json({ error: 'Mobile number must be exactly 10 digits' }, { status: 400 });
    }
    const normalizedPhone = `+91${cleanDigits}`;

    const cleanUsername = (username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!cleanUsername || cleanUsername.length < 3) {
      return NextResponse.json(
        { error: 'Username must be at least 3 characters and contain only letters, numbers, or underscores' },
        { status: 400 }
      );
    }

    if (!password || password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters long' }, { status: 400 });
    }

    // Check availability in profiles table
    const { data: existingUser } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('username', cleanUsername)
      .maybeSingle();

    if (existingUser) {
      return NextResponse.json({ error: 'Username is already taken. Please choose another.' }, { status: 400 });
    }

    const { data: existingPhone } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('phone', normalizedPhone)
      .maybeSingle();

    if (existingPhone) {
      return NextResponse.json({ error: 'An account with this mobile number already exists.' }, { status: 400 });
    }

    const internalAuthEmail = `phone_${cleanDigits}@zono.internal`;

    // Create user with Admin API (auto-confirms email, enforces standard 'user' role)
    const { data: adminUser, error: adminError } = await supabaseAdmin.auth.admin.createUser({
      email: internalAuthEmail,
      password,
      email_confirm: true,
      app_metadata: {
        role: 'user',
        suspended: false,
      },
      user_metadata: {
        phone: normalizedPhone,
        username: cleanUsername,
        display_name: (fullName || '').trim() || cleanUsername,
        gender: gender || 'Prefer not to say',
        avatar_url: avatarUrl || null,
        recovery_email: recoveryEmail?.trim() || null,
      },
    });

    if (adminError) {
      // If user already exists in auth.users but not in profiles
      if (adminError.message.includes('already been registered') || adminError.message.includes('unique')) {
        return NextResponse.json({ error: 'An account with this mobile number already exists.' }, { status: 400 });
      }
      return NextResponse.json({ error: adminError.message }, { status: 400 });
    }

    const userId = adminUser.user?.id;
    if (userId) {
      // Upsert profile in profiles table
      const newProfile = {
        id: userId,
        phone: normalizedPhone,
        username: cleanUsername,
        display_name: (fullName || '').trim() || cleanUsername,
        gender: gender || 'Prefer not to say',
        avatar_url: avatarUrl || null,
        recovery_email: recoveryEmail?.trim() || null,
        bio: '',
        is_online: true,
        last_seen_at: new Date().toISOString(),
        discoverable: true,
        show_online_status: true,
        show_read_receipts: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      await supabaseAdmin.from('profiles').upsert(newProfile);
      await supabaseAdmin.from('user_settings').upsert({
        user_id: userId,
        theme: 'light',
        notifications_enabled: true,
        preview_notifications: false,
        sound_enabled: true,
        vibration_enabled: true,
        chat_wallpaper: 'romantic-default',
      });
    }

    return NextResponse.json({ success: true, user: adminUser.user });
  } catch (err: any) {
    console.error('Registration API error:', err);
    return NextResponse.json({ error: err.message || 'Registration failed' }, { status: 500 });
  }
}
