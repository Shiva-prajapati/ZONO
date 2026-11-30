import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

// Search cache: Cache search results for 20 seconds to make instant search sub-5ms
interface SearchCacheItem {
  users: any[];
  timestamp: number;
}
const searchCache = new Map<string, SearchCacheItem>();
const SEARCH_CACHE_TTL = 20 * 1000;

// User list cache to prevent hammering listUsers()
let cachedAuthUsers: { list: any[]; timestamp: number } | null = null;
const AUTH_USERS_CACHE_TTL = 30 * 1000;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    const currentUserId = searchParams.get('currentUserId') || '';

    if (!q || q.length < 1) {
      return NextResponse.json({ users: [] });
    }

    const cleanQuery = q.toLowerCase();
    const cacheKey = `${cleanQuery}::${currentUserId}`;

    // 0. Check cache
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL) {
      return NextResponse.json({ users: cached.users, cached: true });
    }

    // 1. Try PostgreSQL RPC search_users first (most optimized, uses trigram indexes)
    try {
      const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc('search_users', {
        search_query: cleanQuery,
        current_user_id: currentUserId || '00000000-0000-0000-0000-000000000000',
        result_limit: 20,
      });

      if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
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
    } catch (rpcErr) {
      // Fallback to direct query below
    }

    // 2. Direct query on profiles table
    try {
      let query = supabaseAdmin
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio, is_online, last_seen_at')
        .eq('discoverable', true)
        .or(`username.ilike.%${cleanQuery}%,display_name.ilike.%${cleanQuery}%`)
        .limit(20);

      if (currentUserId) {
        query = query.neq('id', currentUserId);
      }

      const { data: profileData, error: profileError } = await query;

      if (!profileError && Array.isArray(profileData) && profileData.length > 0) {
        // Sort: exact matches first, then prefix matches
        const sorted = profileData.sort((a, b) => {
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
    } catch (profileErr) {
      // Fallback to auth.users metadata if profiles table is syncing
    }

    // 3. Fallback: Search registered users via auth.admin.listUsers() metadata with caching
    try {
      let rawUsers = null;
      if (cachedAuthUsers && Date.now() - cachedAuthUsers.timestamp < AUTH_USERS_CACHE_TTL) {
        rawUsers = cachedAuthUsers.list;
      } else {
        const { data: authUsers } = await supabaseAdmin.auth.admin.listUsers();
        if (authUsers?.users) {
          rawUsers = authUsers.users;
          cachedAuthUsers = { list: rawUsers, timestamp: Date.now() };
        }
      }

      if (rawUsers) {
        const matches = rawUsers
          .filter((u: any) => {
            if (currentUserId && u.id === currentUserId) return false;
            const meta = u.user_metadata || {};
            const username = (meta.username || '').toLowerCase();
            const displayName = (meta.display_name || '').toLowerCase();
            return username.includes(cleanQuery) || displayName.includes(cleanQuery);
          })
          .map((u: any) => {
            const meta = u.user_metadata || {};
            return {
              id: u.id,
              username: meta.username || 'user',
              display_name: meta.display_name || meta.username || 'User',
              avatar_url: meta.avatar_url || null,
              bio: '',
              is_online: false,
              last_seen_at: u.last_sign_in_at || u.created_at,
            };
          })
          .slice(0, 20);

        searchCache.set(cacheKey, { users: matches, timestamp: Date.now() });
        return NextResponse.json({ users: matches });
      }
    } catch (authErr) {
      console.warn('Fallback search error:', authErr);
    }

    return NextResponse.json({ users: [] });
  } catch (err: any) {
    console.error('Search API fatal error:', err);
    return NextResponse.json({ users: [], error: err.message }, { status: 500 });
  }
}
