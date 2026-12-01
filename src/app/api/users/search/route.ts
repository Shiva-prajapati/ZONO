import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

interface SearchCacheItem {
  users: any[];
  timestamp: number;
}
const searchCache = new Map<string, SearchCacheItem>();
const SEARCH_CACHE_TTL = 15 * 1000;

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`search:${user.id}:${getClientIp(request)}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ users: [], error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim().slice(0, 64);
    const currentUserId = user.id;

    if (!q || q.length < 1) {
      return NextResponse.json({ users: [] });
    }

    const cleanQuery = q.toLowerCase();
    const cacheKey = `${cleanQuery}::${currentUserId}`;

    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL) {
      return NextResponse.json({ users: cached.users, cached: true });
    }

    // 1. PostgreSQL RPC search_users (trigram indexed, respects blocks & discoverability)
    try {
      const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc('search_users', {
        search_query: cleanQuery,
        current_user_id: currentUserId || '00000000-0000-0000-0000-000000000000',
        result_limit: 20,
      });

      if (!rpcError && Array.isArray(rpcData)) {
        const users = rpcData.map((u: any) => ({
          id: u.id,
          username: u.username,
          display_name: u.display_name,
          avatar_url: u.avatar_url,
          bio: u.bio || '',
          is_online: !!u.is_online,
          last_seen_at: u.last_seen_at,
        }));
        searchCache.set(cacheKey, { users, timestamp: Date.now() });
        return NextResponse.json({ users });
      }
    } catch {}

    // 2. Direct profiles query fallback
    try {
      let query = supabaseAdmin
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio, is_online, show_online_status, last_seen_at')
        .eq('discoverable', true)
        .or(`username.ilike.%${cleanQuery}%,display_name.ilike.%${cleanQuery}%`)
        .limit(20);

      if (currentUserId) {
        query = query.neq('id', currentUserId);
      }

      const { data: profileData, error: profileError } = await query;

      if (!profileError && Array.isArray(profileData)) {
        const sorted = profileData
          .map((u: any) => ({
            id: u.id,
            username: u.username,
            display_name: u.display_name,
            avatar_url: u.avatar_url,
            bio: u.bio || '',
            is_online: u.show_online_status === false ? false : !!u.is_online,
            last_seen_at: u.last_seen_at,
          }))
          .sort((a, b) => {
            const aUser = a.username.toLowerCase();
            const bUser = b.username.toLowerCase();
            if (aUser === cleanQuery) return -1;
            if (bUser === cleanQuery) return 1;
            if (aUser.startsWith(cleanQuery) && !bUser.startsWith(cleanQuery)) return -1;
            if (!aUser.startsWith(cleanQuery) && bUser.startsWith(cleanQuery)) return 1;
            return aUser.localeCompare(bUser);
          });

        searchCache.set(cacheKey, { users: sorted, timestamp: Date.now() });
        return NextResponse.json({ users: sorted });
      }
    } catch {}

    return NextResponse.json({ users: [] });
  } catch (err: any) {
    return NextResponse.json({ users: [], error: err.message }, { status: 500 });
  }
}
