import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  canUserAccessMoment,
  cleanupExpiredStatusMomentsIfNeeded,
  createStatusMomentRecord,
  MomentAudience,
  resolveUserMomentRelationships,
  signMomentPhotoUrl,
  StoredStatusMoment,
} from '@/lib/private-feature-store';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  try {
    const [activeMoments, rel] = await Promise.all([
      cleanupExpiredStatusMomentsIfNeeded(),
      resolveUserMomentRelationships(user.id),
    ]);

    // Fetch partner map cleanly for any 'partner'-audience moments authored by others
    const partnerAuthorsNeeded = Array.from(
      new Set(
        activeMoments
          .filter((m) => m.userId !== user.id && m.audience === 'partner' && !rel.blockedIds.has(m.userId))
          .map((m) => m.userId)
      )
    );
    const authorPartnerMap = new Map<string, string | null>();
    if (partnerAuthorsNeeded.length > 0) {
      const { data: couplesData } = await supabaseAdmin
        .from('couple_spaces')
        .select('user1_id, user2_id, status')
        .limit(50);
      for (const aId of partnerAuthorsNeeded) {
        const match = (couplesData || []).find(
          (c: any) => (c.status === 'active' || !c.status) && (c.user1_id === aId || c.user2_id === aId)
        );
        authorPartnerMap.set(aId, match ? (match.user1_id === aId ? match.user2_id : match.user1_id) : null);
      }
    }

    const visibleMoments = activeMoments.filter((m) =>
      canUserAccessMoment({
        moment: m,
        viewerId: user.id,
        viewerContactIds: rel.contactIds,
        viewerBlockedIds: rel.blockedIds,
        authorPartnerId: authorPartnerMap.get(m.userId) ?? null,
      })
    );

    // Collect all user IDs needed for author cards, owner viewers/reactions, and authorized contacts list
    const profileIds = new Set<string>([user.id, ...Array.from(rel.contactIds)]);
    for (const m of visibleMoments) {
      profileIds.add(m.userId);
      if (m.userId === user.id) {
        for (const v of m.views || []) profileIds.add(v.userId);
        for (const r of m.reactionUserIds || []) profileIds.add(r);
      }
    }

    const [profilesRes, signedUrls] = await Promise.all([
      profileIds.size > 0
        ? supabaseAdmin
            .from('profiles')
            .select('id, display_name, avatar_url, is_online, show_online_status, last_seen_at')
            .in('id', Array.from(profileIds))
        : Promise.resolve({ data: [] }),
      Promise.all(visibleMoments.map((m) => signMomentPhotoUrl(m.storagePath))),
    ]);

    const profileMap = new Map<string, any>();
    for (const p of profilesRes.data || []) {
      profileMap.set(p.id, {
        id: p.id,
        display_name: rel.nicknameMap.get(p.id) || p.display_name || 'ZONO User',
        avatar_url: p.avatar_url || null,
      });
    }

    const hydrated = visibleMoments
      .map((m: StoredStatusMoment, idx: number) => {
        const imageUrl = signedUrls[idx];
        if (!imageUrl) return null;
        const isOwner = m.userId === user.id;
        const author = profileMap.get(m.userId) || {
          id: m.userId,
          display_name: 'ZONO User',
          avatar_url: null,
        };
        const hasViewed = isOwner || (m.views || []).some((v) => v.userId === user.id);
        const hasLiked = (m.reactionUserIds || []).includes(user.id);

        return {
          id: m.id,
          userId: m.userId,
          isOwner,
          isPartner: rel.partnerId === m.userId,
          author,
          imageUrl,
          caption: m.caption,
          audience: m.audience,
          createdAt: m.createdAt,
          expiresAt: m.expiresAt,
          hasViewed,
          hasLiked,
          reactionCount: (m.reactionUserIds || []).length,
          ...(isOwner
            ? {
                viewers: (m.views || [])
                  .filter((v) => v.userId !== user.id)
                  .map((v) => ({
                    userId: v.userId,
                    viewedAt: v.viewedAt,
                    profile: profileMap.get(v.userId) || {
                      id: v.userId,
                      display_name: 'Contact',
                      avatar_url: null,
                    },
                  })),
                reactionUsers: (m.reactionUserIds || []).map(
                  (uid) => profileMap.get(uid) || { id: uid, display_name: 'User', avatar_url: null }
                ),
              }
            : {}),
        };
      })
      .filter(Boolean) as any[];

    const myMoments = hydrated.filter((m) => m.isOwner);
    const contactMomentMap = new Map<string, any>();
    for (const m of hydrated) {
      if (m.isOwner) continue;
      const group = contactMomentMap.get(m.userId) || {
        userId: m.userId,
        author: m.author,
        isPartner: m.isPartner,
        hasUnviewed: false,
        latestPhotoUrl: m.imageUrl,
        moments: [],
      };
      if (!m.hasViewed) group.hasUnviewed = true;
      group.moments.push(m);
      contactMomentMap.set(m.userId, group);
    }

    const contactStories = Array.from(contactMomentMap.values()).sort((a, b) => {
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      if (a.isPartner !== b.isPartner) return a.isPartner ? -1 : 1;
      return 0;
    });

    const authorizedContacts = Array.from(rel.contactIds)
      .map((cid) => ({
        ...(profileMap.get(cid) || { id: cid, display_name: 'Contact', avatar_url: null }),
        isPartner: rel.partnerId === cid,
      }))
      .sort((a, b) => (a.isPartner === b.isPartner ? a.display_name.localeCompare(b.display_name) : a.isPartner ? -1 : 1));

    return NextResponse.json(
      {
        myMoments,
        contactStories,
        feed: hydrated,
        authorizedContacts,
        partnerId: rel.partnerId,
      },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed loading moments' }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`moment_create:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many moments shared recently' }, { status: 429, headers: NO_STORE });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const storagePath = String(body.storagePath || '').trim();
    const mimeType = String(body.mimeType || 'image/webp').toLowerCase();
    const caption = String(body.caption || '');
    const audience: MomentAudience = ['contacts', 'selected', 'partner'].includes(body.audience)
      ? body.audience
      : 'contacts';

    if (!storagePath || !storagePath.startsWith(`status_${user.id}/`)) {
      return NextResponse.json({ error: 'Unauthorized or missing uploaded photo path' }, { status: 400, headers: NO_STORE });
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
      return NextResponse.json({ error: 'Only JPEG, PNG, and WebP photos are supported' }, { status: 400, headers: NO_STORE });
    }

    const rel = await resolveUserMomentRelationships(user.id);
    if (audience === 'partner' && !rel.partnerId) {
      return NextResponse.json(
        { error: 'Connect a partner in Our Universe before posting an Only My Partner moment.' },
        { status: 400, headers: NO_STORE }
      );
    }

    const rawSelected: string[] = Array.isArray(body.selectedViewerIds)
      ? body.selectedViewerIds.map((x: any) => String(x || '').trim()).filter((id: string) => rel.contactIds.has(id))
      : [];

    if (audience === 'selected' && rawSelected.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one authorized contact to share with.' },
        { status: 400, headers: NO_STORE }
      );
    }

    const record = await createStatusMomentRecord({
      userId: user.id,
      storagePath,
      mimeType,
      caption,
      audience,
      selectedViewerIds: rawSelected,
    });

    const imageUrl = await signMomentPhotoUrl(record.storagePath);

    return NextResponse.json(
      {
        success: true,
        moment: {
          id: record.id,
          userId: record.userId,
          isOwner: true,
          imageUrl,
          caption: record.caption,
          audience: record.audience,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          hasViewed: true,
          hasLiked: false,
          reactionCount: 0,
          viewers: [],
          reactionUsers: [],
        },
      },
      { headers: NO_STORE }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed publishing moment' },
      { status: 500, headers: NO_STORE }
    );
  }
}
