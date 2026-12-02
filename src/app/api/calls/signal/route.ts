import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { requireAuthenticatedUser, verifyConversationParticipant } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { sendPushNotificationToUser } from '@/lib/web-push';
import { encodeCallLogMessage } from '@/lib/call-config';
import { CallOutcome, CallSignalType, CallType } from '@/types/database';

export const dynamic = 'force-dynamic';

const ALLOWED_SIGNALS = new Set<CallSignalType>([
  'invite',
  'ringing',
  'accept',
  'offer',
  'answer',
  'ice',
  'media_toggle',
  'upgrade_request',
  'upgrade_accept',
  'reject',
  'busy',
  'hangup',
  'missed',
]);

async function persistCallHistoryMessage(params: {
  conversationId: string;
  senderId: string;
  recipientId: string;
  callId: string;
  callType: CallType;
  outcome: CallOutcome;
  durationSeconds?: number;
  callerId: string;
}) {
  const clientKey = `call_${params.callId}`;

  // Avoid duplicate call log records when both sides send hangup/missed
  const { data: existing } = await supabaseAdmin
    .from('messages')
    .select('id')
    .eq('conversation_id', params.conversationId)
    .eq('client_id', clientKey)
    .maybeSingle();

  if (existing) return null;

  const content = encodeCallLogMessage({
    callId: params.callId,
    callType: params.callType,
    outcome: params.outcome,
    durationSeconds: params.durationSeconds || 0,
    callerId: params.callerId,
  });

  const now = new Date().toISOString();
  const { data: inserted, error } = await supabaseAdmin
    .from('messages')
    .insert({
      conversation_id: params.conversationId,
      sender_id: params.callerId,
      content,
      status: params.outcome === 'completed' ? 'read' : 'delivered',
      client_id: clientKey,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error || !inserted) return null;

  const hydrated = {
    ...inserted,
    attachments: [],
    reply_to: null,
    reactions: {},
    starred_by: [],
  };

  await Promise.all([
    supabaseAdmin
      .from('conversations')
      .update({ last_message_at: now, updated_at: now })
      .eq('id', params.conversationId),
    supabaseAdmin.channel(`room_${params.conversationId}`).httpSend('new_message', hydrated).catch(() => null),
    supabaseAdmin.channel(`user_${params.senderId}`).httpSend('new_message', hydrated).catch(() => null),
    supabaseAdmin.channel(`user_${params.recipientId}`).httpSend('new_message', hydrated).catch(() => null),
  ]);

  return hydrated;
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuthenticatedUser(request);
  if (errorResponse) return errorResponse;

  const rl = checkRateLimit(`call-sig:${user.id}`, 120, 10_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many call signals' }, { status: 429 });
  }

  try {
    const body = await request.json();
    const {
      type,
      callId,
      conversationId,
      callType = 'voice',
      sdp,
      candidate,
      audioMuted,
      videoEnabled,
      durationSeconds,
      callerId,
      logOutcome,
    } = body as {
      type: CallSignalType;
      callId: string;
      conversationId: string;
      callType: CallType;
      sdp?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
      audioMuted?: boolean;
      videoEnabled?: boolean;
      durationSeconds?: number;
      callerId?: string;
      logOutcome?: CallOutcome;
    };

    if (!type || !ALLOWED_SIGNALS.has(type) || !callId || !conversationId) {
      return NextResponse.json({ error: 'Invalid call signal payload' }, { status: 400 });
    }

    const { allowed, conversation } = await verifyConversationParticipant(conversationId, user.id);
    if (!allowed || !conversation) {
      return NextResponse.json({ error: 'Forbidden call access' }, { status: 403 });
    }

    const recipientId =
      conversation.user1_id === user.id ? conversation.user2_id : conversation.user1_id;

    // Enforce block security
    const { data: blockRow } = await supabaseAdmin
      .from('user_blocks')
      .select('id')
      .or(
        `and(blocker_id.eq.${user.id},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${user.id})`
      )
      .maybeSingle();

    if (blockRow) {
      return NextResponse.json({ error: 'Cannot call a blocked user' }, { status: 403 });
    }

    let callerName = 'ZONO';
    let callerAvatar: string | null = null;
    if (type === 'invite') {
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('display_name, username, avatar_url')
        .eq('id', user.id)
        .maybeSingle();
      callerName = profile?.display_name?.trim() || (profile?.username ? `@${profile.username}` : 'Partner');
      callerAvatar = profile?.avatar_url || null;
    }

    const signalPayload = {
      type,
      callId,
      conversationId,
      callType,
      fromUserId: user.id,
      toUserId: recipientId,
      ...(type === 'invite' ? { callerName, callerAvatar } : {}),
      ...(sdp ? { sdp } : {}),
      ...(candidate ? { candidate } : {}),
      ...(typeof audioMuted === 'boolean' ? { audioMuted } : {}),
      ...(typeof videoEnabled === 'boolean' ? { videoEnabled } : {}),
      ...(typeof durationSeconds === 'number' ? { durationSeconds } : {}),
      timestamp: new Date().toISOString(),
    };

    // Deliver immediately over both call room and user channel
    const dispatchPromises: Promise<any>[] = [
      supabaseAdmin.channel(`user_${recipientId}`).httpSend('call_signal', signalPayload).catch(() => null),
      supabaseAdmin.channel(`call_${callId}`).httpSend('call_signal', signalPayload).catch(() => null),
    ];

    if (type === 'invite') {
      const params = new URLSearchParams({
        incomingCall: callId,
        callType,
        callerId: user.id,
        callerName,
      });
      if (callerAvatar && !callerAvatar.startsWith('data:') && callerAvatar.length <= 300) {
        params.set('callerAvatar', callerAvatar);
      }

      dispatchPromises.push(
        sendPushNotificationToUser(recipientId, {
          title: callerName,
          body: callType === 'video' ? '📹 Incoming video call...' : '📞 Incoming voice call...',
          icon: callerAvatar || '/icon-192.png',
          badge: '/badge-96.png',
          tag: `zono-call-${callId}`,
          url: `/chat/${conversationId}?${params.toString()}`,
          conversationId,
          senderId: user.id,
          isCall: true,
          callId,
          callType,
          requireInteraction: true,
        }).catch(() => null)
      );
    }

    // Record terminal call history cleanly in chat history
    if (type === 'missed' || type === 'reject' || type === 'busy' || type === 'hangup') {
      const resolvedOutcome: CallOutcome =
        logOutcome ||
        (type === 'missed'
          ? 'missed'
          : type === 'reject'
          ? 'rejected'
          : type === 'busy'
          ? 'busy'
          : (durationSeconds || 0) > 0
          ? 'completed'
          : 'cancelled');

      dispatchPromises.push(
        persistCallHistoryMessage({
          conversationId,
          senderId: user.id,
          recipientId,
          callId,
          callType,
          outcome: resolvedOutcome,
          durationSeconds: durationSeconds || 0,
          callerId: callerId || user.id,
        }).catch(() => null)
      );
    }

    await Promise.all(dispatchPromises);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Signaling error' }, { status: 500 });
  }
}
