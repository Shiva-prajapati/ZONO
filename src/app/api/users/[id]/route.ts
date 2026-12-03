import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { isDbOnlineFresh } from '@/lib/presence-utils';

export const dynamic = 'force-dynamic';

interface CachedProfile {
  profile: any;
  timestamp: number;
}
const profileCache = new Map<string, CachedProfile>();
const CACHE_TTL_MS = 5 * 1000;

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const userId = params.id;
    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const cached = profileCache.get(userId);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      const sanitized = sanitizeProfileForViewer(cached.profile, user.id);
      if (!sanitized) return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
      return NextResponse.json({ profile: sanitized });
    }

    try {
      const { data: profile, error } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!error && profile) {
        profileCache.set(userId, { profile, timestamp: Date.now() });
        const sanitized = sanitizeProfileForViewer(profile, user.id);
        if (!sanitized) return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
        return NextResponse.json({ profile: sanitized });
      }
    } catch {}

    try {
      const { data: userRes, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (!userError && userRes?.user) {
        const u = userRes.user;
        const meta = u.user_metadata || {};
        const profile = {
          id: u.id,
          phone: meta.phone || '',
          username: meta.username || 'user',
          display_name: meta.display_name || meta.username || 'User',
          gender: meta.gender || 'Prefer not to say',
          avatar_url: meta.avatar_url || null,
          recovery_email: meta.recovery_email || null,
          bio: meta.bio || '',
          is_online: false,
          last_seen_at: u.last_sign_in_at || u.created_at,
          discoverable: meta.discoverable ?? true,
          show_online_status: meta.show_online_status ?? true,
          show_last_seen: meta.show_last_seen ?? true,
          show_read_receipts: meta.show_read_receipts ?? true,
          created_at: u.created_at,
          updated_at: u.updated_at,
        };

        profileCache.set(userId, { profile, timestamp: Date.now() });
        return NextResponse.json({ profile: sanitizeProfileForViewer(profile, user.id) });
      }
    } catch {}

    return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

function sanitizeProfileForViewer(profile: any, viewerId: string) {
  if (!profile) return profile;
  if (profile.id !== viewerId && (profile.username === 'zono_super_admin' || profile.discoverable === false)) {
    return null;
  }
  if (profile.id === viewerId) return profile;
  return {
    ...profile,
    phone: '', // Never leak another user's private phone number
    recovery_email: null,
    is_online: isDbOnlineFresh(profile.is_online, profile.last_seen_at, profile.show_online_status),
    last_seen_at: profile.show_last_seen === false ? undefined : profile.last_seen_at,
  };
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const userId = params.id;
    if (!userId || user.id !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const rawUpdates = await request.json();
    const allowedFields = [
      'display_name',
      'username',
      'gender',
      'avatar_url',
      'bio',
      'recovery_email',
      'discoverable',
      'show_online_status',
      'show_last_seen',
      'show_read_receipts',
    ];
    const updates: Record<string, any> = {};
    for (const key of allowedFields) {
      if (rawUpdates[key] !== undefined) updates[key] = rawUpdates[key];
    }

    profileCache.delete(userId);

    let updatedProfile = null;
    try {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update({
          ...updates,
          updated_at: new Date().toISOString(),
        })
        .eq('id', userId)
        .select()
        .maybeSingle();

      if (!error && data) {
        updatedProfile = data;
      }
    } catch {}

    try {
      const { data: userData, error: userError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        user_metadata: updates,
      });
      if (!userError && userData?.user && !updatedProfile) {
        const meta = userData.user.user_metadata || {};
        updatedProfile = { id: userId, ...meta, updated_at: new Date().toISOString() };
      }
    } catch {}

    if (updatedProfile) {
      profileCache.set(userId, { profile: updatedProfile, timestamp: Date.now() });

      try {
        await supabaseAdmin
          .channel(`user_${userId}`)
          .httpSend('profile_updated', { profile: sanitizeProfileForViewer(updatedProfile, '') });
      } catch {}

      return NextResponse.json({ success: true, profile: updatedProfile });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
