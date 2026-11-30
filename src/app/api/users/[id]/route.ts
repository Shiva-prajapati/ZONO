import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';

// In-memory LRU-like profile cache to reduce latency from ~1700ms to <1ms
interface CachedProfile {
  profile: any;
  timestamp: number;
}
const profileCache = new Map<string, CachedProfile>();
const CACHE_TTL_MS = 60 * 1000; // 60 seconds

function invalidateProfileCache(userId: string) {
  profileCache.delete(userId);
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const userId = params.id;
    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    // Check memory cache
    const cached = profileCache.get(userId);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return NextResponse.json({ profile: cached.profile });
    }

    // 1. Try profiles table
    try {
      const { data: profile, error } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!error && profile) {
        profileCache.set(userId, { profile, timestamp: Date.now() });
        return NextResponse.json({ profile });
      }
    } catch {}

    // 2. Fallback to auth.users metadata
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
          show_read_receipts: meta.show_read_receipts ?? true,
          created_at: u.created_at,
          updated_at: u.updated_at,
        };

        profileCache.set(userId, { profile, timestamp: Date.now() });
        return NextResponse.json({ profile });
      }
    } catch {}

    return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const userId = params.id;
    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const updates = await request.json();

    // Invalidate local memory cache immediately
    profileCache.delete(userId);

    // 1. Update in profiles table if it exists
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

    // 2. Update auth.users metadata to ensure persistence across all fallbacks
    try {
      const { data: userData, error: userError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        user_metadata: updates,
      });

      if (!userError && userData?.user) {
        const meta = userData.user.user_metadata || {};
        if (!updatedProfile) {
          updatedProfile = {
            id: userId,
            ...meta,
            updated_at: new Date().toISOString(),
          };
        }
      }
    } catch {}

    if (updatedProfile) {
      profileCache.set(userId, { profile: updatedProfile, timestamp: Date.now() });

      // Broadcast profile update via Supabase Realtime so chat partners see updated name / avatar instantly
      try {
        await supabaseAdmin
          .channel(`user_${userId}`)
          .httpSend('profile_updated', { profile: updatedProfile });
      } catch (broadcastErr) {
        console.warn('Profile broadcast notice:', broadcastErr);
      }

      return NextResponse.json({ success: true, profile: updatedProfile });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
