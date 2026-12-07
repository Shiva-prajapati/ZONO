import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { isDbOnlineFresh, normalizeSearchInput } from '@/lib/presence-utils';
import { enforceConversationUnlock, getChatLockPublicStatus } from '@/lib/universe-store';
import { getUserChatClearMap } from '@/lib/private-feature-store';

export const dynamic = 'force-dynamic';

interface SearchCacheItem {
  users: any[];
  messages: any[];
  timestamp: number;
}
const searchCache = new Map<string, SearchCacheItem>();
const SEARCH_CACHE_TTL = 5 * 1000;

function rankUserMatch(user: { username?: string; display_name?: string }, term: string): number {
  const dname = (user.display_name || '').toLowerCase();
  if (dname === term) return 0;
  if (dname.startsWith(term)) return 1;
  if (dname.split(/\s+/).some((w) => w.startsWith(term))) return 2;
  return 3;
}

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`search:${user.id}:${getClientIp(request)}`, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ users: [], messages: [], error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawQ = (searchParams.get('q') || '').slice(0, 64);
    const includeMessages = searchParams.get('includeMessages') === '1';
    const currentUserId = user.id;

    const { displayQuery, term, handleTerm } = normalizeSearchInput(rawQ);
    if (!term && !handleTerm) {
      return NextResponse.json({ users: [], messages: [] });
    }

    const cacheKey = `${term}::${includeMessages ? 'm' : 'u'}::${currentUserId}`;
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL) {
      return NextResponse.json({ users: cached.users, messages: cached.messages, cached: true });
    }

    // Fetch blocks in both directions + authorized conversations concurrently when needed
    const [blocksRes, convsRes] = await Promise.all([
      supabaseAdmin
        .from('user_blocks')
        .select('blocker_id, blocked_id')
        .or(`blocker_id.eq.${currentUserId},blocked_id.eq.${currentUserId}`),
      includeMessages
        ? supabaseAdmin
            .from('conversations')
            .select('id')
            .or(`user1_id.eq.${currentUserId},user2_id.eq.${currentUserId}`)
        : Promise.resolve({ data: null }),
    ]);

    const blockedSet = new Set<string>();
    (blocksRes.data || []).forEach((b: any) => {
      if (b.blocker_id === currentUserId) blockedSet.add(b.blocked_id);
      if (b.blocked_id === currentUserId) blockedSet.add(b.blocker_id);
    });

    const sanitizedLike = term.replace(/[%_]/g, '');
    const handleLike = handleTerm.replace(/[%_]/g, '');
    const msgLike = displayQuery.replace(/[%_]/g, '');

    let resolvedUsers: any[] = [];
    let resolvedMessages: any[] = [];

    const userSearchPromise = (async () => {
      // 1. Try indexed PostgreSQL RPC first
      try {
        const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc('search_users', {
          search_query: handleTerm || term,
          current_user_id: currentUserId,
          result_limit: 25,
        });
        if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
          return rpcData.map((u: any) => ({
            id: u.id,
            username: u.username,
            display_name: u.display_name,
            avatar_url: u.avatar_url,
            bio: u.bio || '',
            is_online: isDbOnlineFresh(u.is_online, u.last_seen_at, u.show_online_status),
            show_online_status: u.show_online_status,
            last_seen_at: u.show_last_seen === false ? undefined : u.last_seen_at,
          }));
        }
      } catch {}

      // 2. Direct Full Name query fallback (allows multiple users sharing identical names)
      const { data: profileData, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio, is_online, show_online_status, show_last_seen, last_seen_at')
        .eq('discoverable', true)
        .neq('id', currentUserId)
        .ilike('display_name', `%${sanitizedLike}%`)
        .limit(35);

      if (profileError || !Array.isArray(profileData)) return [];
      return profileData.map((u: any) => ({
        id: u.id,
        username: u.username,
        display_name: u.display_name,
        avatar_url: u.avatar_url,
        bio: u.bio || '',
        is_online: isDbOnlineFresh(u.is_online, u.last_seen_at, u.show_online_status),
        show_online_status: u.show_online_status,
        last_seen_at: u.show_last_seen === false ? undefined : u.last_seen_at,
      }));
    })();

    const msgSearchPromise = (async () => {
      if (!includeMessages || !msgLike || !convsRes.data || convsRes.data.length === 0) return [];
      let convIds = convsRes.data.map((c: any) => c.id);
      const [lockStatus, clearMap] = await Promise.all([
        getChatLockPublicStatus(currentUserId),
        getUserChatClearMap(currentUserId),
      ]);
      if (lockStatus.enabled && lockStatus.conversationId && convIds.includes(lockStatus.conversationId)) {
        const lockOk = await enforceConversationUnlock(request, currentUserId, lockStatus.conversationId);
        if (!lockOk.ok) {
          convIds = convIds.filter((cid: string) => cid !== lockStatus.conversationId);
        }
      }
      if (convIds.length === 0) return [];
      const { data: msgRows, error: msgErr } = await supabaseAdmin
        .from('messages')
        .select('id, conversation_id, sender_id, content, created_at, deleted_for_user_ids')
        .in('conversation_id', convIds)
        .eq('is_deleted', false)
        .ilike('content', `%${msgLike}%`)
        .not('content', 'ilike', '[[ZONO_CALL]]:%')
        .order('created_at', { ascending: false })
        .limit(20);

      if (msgErr || !Array.isArray(msgRows)) return [];
      return msgRows
        .filter((m: any) => {
          const clearedAt = clearMap[m.conversation_id];
          if (clearedAt && Date.parse(m.created_at) <= Date.parse(clearedAt)) return false;
          return !Array.isArray(m.deleted_for_user_ids) || !m.deleted_for_user_ids.includes(currentUserId);
        })
        .slice(0, 15)
        .map(({ deleted_for_user_ids: _ignored, ...rest }: any) => rest);
    })();

    const [rawUsers, rawMsgs] = await Promise.all([userSearchPromise, msgSearchPromise]);

    // Deduplicate, exclude self & blocked users, and rank strictly by Full Name match
    const seenIds = new Set<string>();
    resolvedUsers = rawUsers
      .filter((u: any) => {
        if (!u?.id || u.id === currentUserId || blockedSet.has(u.id) || seenIds.has(u.id)) return false;
        seenIds.add(u.id);
        return true;
      })
      .sort((a: any, b: any) => {
        const scoreDiff = rankUserMatch(a, term) - rankUserMatch(b, term);
        if (scoreDiff !== 0) return scoreDiff;
        return (a.display_name || '').localeCompare(b.display_name || '');
      })
      .slice(0, 20);

    resolvedMessages = rawMsgs;
    searchCache.set(cacheKey, {
      users: resolvedUsers,
      messages: resolvedMessages,
      timestamp: Date.now(),
    });

    if (searchCache.size > 400) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }

    return NextResponse.json({ users: resolvedUsers, messages: resolvedMessages });
  } catch (err: any) {
    return NextResponse.json({ users: [], messages: [], error: err.message }, { status: 500 });
  }
}
