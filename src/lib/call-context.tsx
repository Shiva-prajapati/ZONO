'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '@/lib/auth-context';
import { chatService } from '@/lib/chat-service';
import { authFetch } from '@/lib/api-fetch';
import { getBaseIceServers, getMediaConstraints } from '@/lib/call-config';
import {
  startIncomingRingtone,
  startOutgoingRingback,
  playCallEndTone,
  stopCallTones,
  unlockCallAudio,
} from '@/lib/call-audio';
import { CallSignalPayload, CallSignalType, CallType, Profile } from '@/types/database';

export type CallUiStatus =
  | 'idle'
  | 'calling'
  | 'ringing'
  | 'incoming'
  | 'connecting'
  | 'connected'
  | 'busy'
  | 'ended';

export interface ActiveCallInfo {
  callId: string;
  conversationId: string;
  callType: CallType;
  direction: 'outgoing' | 'incoming';
  callerId: string;
  partnerId: string;
  partnerName: string;
  partnerAvatar?: string | null;
}

interface CallContextType {
  callStatus: CallUiStatus;
  activeCall: ActiveCallInfo | null;
  statusNote: string;
  errorNote: string;
  durationSeconds: number;
  isMicMuted: boolean;
  isSpeakerOn: boolean;
  isCameraOn: boolean;
  facingMode: 'user' | 'environment';
  partnerMuted: boolean;
  partnerCameraOn: boolean;
  isMinimized: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startCall: (params: {
    conversationId: string;
    partner: Pick<Profile, 'id' | 'display_name' | 'username' | 'avatar_url'>;
    partnerDisplayName?: string;
    callType: CallType;
  }) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMic: () => void;
  toggleSpeaker: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  flipCamera: () => Promise<void>;
  switchToVideo: () => Promise<void>;
  setIsMinimized: (min: boolean) => void;
}

const CallContext = createContext<CallContextType | undefined>(undefined);

function formatMediaError(err: any, callType: CallType): string {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return callType === 'video'
      ? 'Camera and microphone access denied. Allow permissions in your browser settings to place video calls.'
      : 'Microphone access denied. Allow microphone permission in your browser settings to call.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return callType === 'video'
      ? 'No working camera or microphone found on this device.'
      : 'No microphone found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone or camera is busy in another app.';
  }
  return err?.message || 'Could not access microphone/camera.';
}

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, settings } = useAuth();

  const [callStatus, setCallStatus] = useState<CallUiStatus>('idle');
  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [errorNote, setErrorNote] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [partnerMuted, setPartnerMuted] = useState(false);
  const [partnerCameraOn, setPartnerCameraOn] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const activeCallRef = useRef<ActiveCallInfo | null>(null);
  const callStatusRef = useRef<CallUiStatus>('idle');
  const durationRef = useRef(0);
  const soundEnabledRef = useRef(true);
  const vibrationEnabledRef = useRef(true);
  const roomUnsubRef = useRef<(() => void) | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledSignalsRef = useRef<Set<string>>(new Set());

  soundEnabledRef.current = settings.sound_enabled !== false;
  vibrationEnabledRef.current = settings.vibration_enabled !== false;
  activeCallRef.current = activeCall;
  callStatusRef.current = callStatus;
  durationRef.current = durationSeconds;

  const postSignal = useCallback(
    async (payload: {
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
      logOutcome?: 'completed' | 'missed' | 'rejected' | 'busy' | 'cancelled';
    }) => {
      try {
        await authFetch('/api/calls/signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {}
    },
    []
  );

  const fetchIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    try {
      const res = await Promise.race([
        authFetch('/api/calls/ice'),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
      ]);
      if (res && res.ok) {
        const json = await res.json();
        if (Array.isArray(json.iceServers) && json.iceServers.length > 0) {
          return json.iceServers;
        }
      }
    } catch {}
    return getBaseIceServers();
  }, []);

  const stopResources = useCallback(() => {
    stopCallTones();
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (roomUnsubRef.current) {
      roomUnsubRef.current();
      roomUnsubRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      remoteStreamRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
  }, []);

  const scheduleCleanupToIdle = useCallback(
    (finalStatus: CallUiStatus, note: string, delayMs = 1700) => {
      stopResources();
      setCallStatus(finalStatus);
      setStatusNote(note);
      setIsMinimized(false);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        setCallStatus('idle');
        setActiveCall(null);
        setStatusNote('');
        setErrorNote('');
        setDurationSeconds(0);
        setIsMicMuted(false);
        setIsCameraOn(false);
        setPartnerMuted(false);
        setPartnerCameraOn(false);
      }, delayMs);
    },
    [stopResources]
  );

  const startDurationTimer = useCallback(() => {
    if (durationTimerRef.current) return;
    setDurationSeconds(0);
    durationTimerRef.current = setInterval(() => {
      setDurationSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  const createPeerConnection = useCallback(
    async (call: ActiveCallInfo, stream: MediaStream) => {
      const iceServers = await fetchIceServers();
      const pc = new RTCPeerConnection({
        iceServers,
        iceCandidatePoolSize: 4,
      });

      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      setRemoteStream(remote);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const tracks = event.streams?.[0]?.getTracks() || [event.track];
        tracks.forEach((t) => {
          if (!remote.getTracks().some((existing) => existing.id === t.id)) {
            remote.addTrack(t);
          }
          if (t.kind === 'video') {
            setPartnerCameraOn(t.enabled && t.readyState === 'live');
            t.onunmute = () => setPartnerCameraOn(true);
            t.onmute = () => setPartnerCameraOn(false);
          }
        });
        setRemoteStream(new MediaStream(remote.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          postSignal({
            type: 'ice',
            callId: call.callId,
            conversationId: call.conversationId,
            callType: call.callType,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connecting') {
          setCallStatus('connecting');
          setStatusNote('Connecting...');
        } else if (state === 'connected') {
          stopCallTones();
          if (ringTimeoutRef.current) {
            clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallStatus('connected');
          setStatusNote('Encrypted');
          startDurationTimer();
        } else if (state === 'disconnected') {
          setStatusNote('Reconnecting...');
          try {
            pc.restartIce?.();
          } catch {}
        } else if (state === 'failed') {
          if (callStatusRef.current !== 'ended' && callStatusRef.current !== 'idle') {
            playCallEndTone(soundEnabledRef.current);
            postSignal({
              type: 'hangup',
              callId: call.callId,
              conversationId: call.conversationId,
              callType: call.callType,
              durationSeconds: durationRef.current,
              callerId: call.callerId,
            });
            scheduleCleanupToIdle('ended', 'Connection lost');
          }
        }
      };

      pc.oniceconnectionstatechange = () => {
        const ice = pc.iceConnectionState;
        if ((ice === 'connected' || ice === 'completed') && callStatusRef.current !== 'connected') {
          stopCallTones();
          if (ringTimeoutRef.current) {
            clearTimeout(ringTimeoutRef.current);
            ringTimeoutRef.current = null;
          }
          setCallStatus('connected');
          setStatusNote('Encrypted');
          startDurationTimer();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [fetchIceServers, postSignal, scheduleCleanupToIdle, startDurationTimer]
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    const queue = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const cand of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {}
    }
  }, []);

  const handleIncomingSignal = useCallback(
    async (signal: CallSignalPayload) => {
      if (!currentUser || signal.fromUserId === currentUser.id) return;

      // Dedup non-ICE control signals received across both user_* and call_* channels
      if (signal.type !== 'ice') {
        const sigKey = `${signal.type}:${signal.callId}:${signal.timestamp}`;
        if (handledSignalsRef.current.has(sigKey)) return;
        handledSignalsRef.current.add(sigKey);
        if (handledSignalsRef.current.size > 200) {
          const oldest = handledSignalsRef.current.values().next().value;
          if (oldest) handledSignalsRef.current.delete(oldest);
        }
      }

      const current = activeCallRef.current;

      if (signal.type === 'invite') {
        // Busy check if already on another active call
        if (current && current.callId !== signal.callId && callStatusRef.current !== 'idle' && callStatusRef.current !== 'ended') {
          postSignal({
            type: 'busy',
            callId: signal.callId,
            conversationId: signal.conversationId,
            callType: signal.callType,
            callerId: signal.fromUserId,
          });
          return;
        }

        if (current?.callId === signal.callId) return;

        if (resetTimerRef.current) {
          clearTimeout(resetTimerRef.current);
          resetTimerRef.current = null;
        }

        const incoming: ActiveCallInfo = {
          callId: signal.callId,
          conversationId: signal.conversationId,
          callType: signal.callType,
          direction: 'incoming',
          callerId: signal.fromUserId,
          partnerId: signal.fromUserId,
          partnerName: signal.callerName || 'Partner',
          partnerAvatar: signal.callerAvatar || null,
        };

        setActiveCall(incoming);
        setCallStatus('incoming');
        setStatusNote(signal.callType === 'video' ? 'Incoming video call' : 'Incoming voice call');
        setErrorNote('');
        setIsCameraOn(signal.callType === 'video');
        setPartnerCameraOn(signal.callType === 'video');
        setPartnerMuted(false);
        setIsMinimized(false);

        startIncomingRingtone({
          soundEnabled: soundEnabledRef.current,
          vibrationEnabled: vibrationEnabledRef.current,
        });

        roomUnsubRef.current?.();
        roomUnsubRef.current = chatService.subscribeToCallRoom(signal.callId, handleIncomingSignal);

        // Acknowledge ringing back to caller immediately
        postSignal({
          type: 'ringing',
          callId: signal.callId,
          conversationId: signal.conversationId,
          callType: signal.callType,
        });
        return;
      }

      if (!current || current.callId !== signal.callId) return;

      if (signal.type === 'ringing') {
        if (callStatusRef.current === 'calling') {
          setCallStatus('ringing');
          setStatusNote('Ringing...');
        }
        return;
      }

      if (signal.type === 'accept') {
        // Caller sends SDP offer once callee accepts (with cold-start retry if answer lags)
        if (current.direction === 'outgoing' && pcRef.current) {
          setCallStatus('connecting');
          setStatusNote('Connecting...');
          stopCallTones();
          try {
            const pc = pcRef.current;
            const offer = await pc.createOffer({
              offerToReceiveAudio: true,
              offerToReceiveVideo: true,
            });
            await pc.setLocalDescription(offer);
            await postSignal({
              type: 'offer',
              callId: current.callId,
              conversationId: current.conversationId,
              callType: current.callType,
              sdp: offer,
            });
            setTimeout(() => {
              if (
                activeCallRef.current?.callId === current.callId &&
                callStatusRef.current === 'connecting' &&
                pcRef.current?.localDescription &&
                !pcRef.current.currentRemoteDescription
              ) {
                postSignal({
                  type: 'offer',
                  callId: current.callId,
                  conversationId: current.conversationId,
                  callType: current.callType,
                  sdp: pcRef.current.localDescription.toJSON(),
                });
              }
            }, 2200);
          } catch (err: any) {
            setErrorNote(err?.message || 'Failed to negotiate call');
          }
        }
        return;
      }

      if (signal.type === 'offer' && signal.sdp) {
        const pc = pcRef.current;
        if (!pc) return;
        try {
          if (signal.callType === 'video' && current.callType !== 'video') {
            const updated = { ...current, callType: 'video' as CallType };
            setActiveCall(updated);
            setPartnerCameraOn(true);
          }
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await postSignal({
            type: 'answer',
            callId: current.callId,
            conversationId: current.conversationId,
            callType: signal.callType,
            sdp: answer,
          });
        } catch (err: any) {
          setErrorNote(err?.message || 'Offer processing error');
        }
        return;
      }

      if (signal.type === 'answer' && signal.sdp) {
        const pc = pcRef.current;
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          await flushPendingIce(pc);
        } catch {}
        return;
      }

      if (signal.type === 'ice' && signal.candidate) {
        const pc = pcRef.current;
        if (!pc) return;
        if (pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } catch {}
        } else {
          pendingIceRef.current.push(signal.candidate);
        }
        return;
      }

      if (signal.type === 'media_toggle') {
        if (typeof signal.audioMuted === 'boolean') setPartnerMuted(signal.audioMuted);
        if (typeof signal.videoEnabled === 'boolean') setPartnerCameraOn(signal.videoEnabled);
        return;
      }

      if (signal.type === 'upgrade_request') {
        setActiveCall((prev) => (prev ? { ...prev, callType: 'video' } : prev));
        setPartnerCameraOn(true);
        return;
      }

      if (signal.type === 'busy') {
        playCallEndTone(soundEnabledRef.current);
        scheduleCleanupToIdle('busy', 'Busy on another call', 2200);
        return;
      }

      if (signal.type === 'reject') {
        playCallEndTone(soundEnabledRef.current);
        scheduleCleanupToIdle('ended', 'Call declined');
        return;
      }

      if (signal.type === 'missed') {
        playCallEndTone(soundEnabledRef.current);
        scheduleCleanupToIdle('ended', 'No answer');
        return;
      }

      if (signal.type === 'hangup') {
        playCallEndTone(soundEnabledRef.current);
        scheduleCleanupToIdle('ended', 'Call ended');
      }
    },
    [currentUser, flushPendingIce, postSignal, scheduleCleanupToIdle]
  );

  // Global user call listener (works on every page in ZONO)
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsub = chatService.subscribeToUserEvents(currentUser.id, (event, payload) => {
      if (event === 'call_signal' && payload) {
        handleIncomingSignal(payload as CallSignalPayload);
      }
    });
    return () => unsub();
  }, [currentUser?.id, handleIncomingSignal]);

  const startCall = useCallback(
    async ({
      conversationId,
      partner,
      partnerDisplayName,
      callType,
    }: {
      conversationId: string;
      partner: Pick<Profile, 'id' | 'display_name' | 'username' | 'avatar_url'>;
      partnerDisplayName?: string;
      callType: CallType;
    }) => {
      if (!currentUser || (callStatusRef.current !== 'idle' && callStatusRef.current !== 'ended')) {
        return;
      }
      unlockCallAudio();
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }

      const callId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const info: ActiveCallInfo = {
        callId,
        conversationId,
        callType,
        direction: 'outgoing',
        callerId: currentUser.id,
        partnerId: partner.id,
        partnerName: partnerDisplayName || partner.display_name || `@${partner.username}`,
        partnerAvatar: partner.avatar_url || null,
      };

      setActiveCall(info);
      setCallStatus('calling');
      setStatusNote('Calling...');
      setErrorNote('');
      setDurationSeconds(0);
      setIsMicMuted(false);
      setIsCameraOn(callType === 'video');
      setFacingMode('user');
      setPartnerMuted(false);
      setPartnerCameraOn(callType === 'video');
      setIsMinimized(false);

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(getMediaConstraints(callType, 'user'));
      } catch (err: any) {
        const msg = formatMediaError(err, callType);
        setErrorNote(msg);
        scheduleCleanupToIdle('ended', 'Permission needed', 2800);
        return;
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      await createPeerConnection(info, stream);
      roomUnsubRef.current?.();
      roomUnsubRef.current = chatService.subscribeToCallRoom(callId, handleIncomingSignal);

      startOutgoingRingback(soundEnabledRef.current);

      await postSignal({
        type: 'invite',
        callId,
        conversationId,
        callType,
      });

      // 45s ring timeout -> missed call log
      ringTimeoutRef.current = setTimeout(() => {
        if (callStatusRef.current === 'calling' || callStatusRef.current === 'ringing') {
          playCallEndTone(soundEnabledRef.current);
          postSignal({
            type: 'missed',
            callId,
            conversationId,
            callType,
            callerId: currentUser.id,
          });
          scheduleCleanupToIdle('ended', 'No answer', 2000);
        }
      }, 45_000);
    },
    [currentUser, createPeerConnection, handleIncomingSignal, postSignal, scheduleCleanupToIdle]
  );

  const acceptCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current || !currentUser) return;
    unlockCallAudio();
    stopCallTones();
    setCallStatus('connecting');
    setStatusNote('Connecting...');
    setErrorNote('');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(getMediaConstraints(current.callType, 'user'));
    } catch (err: any) {
      // Fallback: if video camera permission/device fails during incoming video call, retry audio-only!
      if (current.callType === 'video') {
        try {
          stream = await navigator.mediaDevices.getUserMedia(getMediaConstraints('voice'));
          setIsCameraOn(false);
        } catch (audioErr: any) {
          setErrorNote(formatMediaError(audioErr, 'voice'));
          await postSignal({
            type: 'reject',
            callId: current.callId,
            conversationId: current.conversationId,
            callType: current.callType,
            callerId: current.callerId,
          });
          scheduleCleanupToIdle('ended', 'Permission blocked', 2500);
          return;
        }
      } else {
        setErrorNote(formatMediaError(err, 'voice'));
        await postSignal({
          type: 'reject',
          callId: current.callId,
          conversationId: current.conversationId,
          callType: current.callType,
          callerId: current.callerId,
        });
        scheduleCleanupToIdle('ended', 'Permission blocked', 2500);
        return;
      }
    }

    localStreamRef.current = stream;
    setLocalStream(stream);

    await createPeerConnection(current, stream);
    roomUnsubRef.current?.();
    roomUnsubRef.current = chatService.subscribeToCallRoom(current.callId, handleIncomingSignal);

    await postSignal({
      type: 'accept',
      callId: current.callId,
      conversationId: current.conversationId,
      callType: current.callType,
    });
  }, [currentUser, createPeerConnection, handleIncomingSignal, postSignal, scheduleCleanupToIdle]);

  const declineCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current) return;
    playCallEndTone(soundEnabledRef.current);
    await postSignal({
      type: 'reject',
      callId: current.callId,
      conversationId: current.conversationId,
      callType: current.callType,
      callerId: current.callerId,
    });
    scheduleCleanupToIdle('ended', 'Call declined', 1200);
  }, [postSignal, scheduleCleanupToIdle]);

  const endCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current) {
      stopResources();
      setCallStatus('idle');
      return;
    }
    const dur = durationRef.current;
    const wasUnanswered =
      current.direction === 'outgoing' &&
      (callStatusRef.current === 'calling' || callStatusRef.current === 'ringing');

    playCallEndTone(soundEnabledRef.current);
    await postSignal({
      type: 'hangup',
      callId: current.callId,
      conversationId: current.conversationId,
      callType: current.callType,
      durationSeconds: dur,
      callerId: current.callerId,
      logOutcome: dur > 0 ? 'completed' : wasUnanswered ? 'cancelled' : 'cancelled',
    });
    scheduleCleanupToIdle('ended', 'Call ended', 1200);
  }, [postSignal, scheduleCleanupToIdle, stopResources]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    const current = activeCallRef.current;
    if (!stream || !current) return;
    const nextMuted = !isMicMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMicMuted(nextMuted);
    postSignal({
      type: 'media_toggle',
      callId: current.callId,
      conversationId: current.conversationId,
      callType: current.callType,
      audioMuted: nextMuted,
    });
  }, [isMicMuted, postSignal]);

  const toggleSpeaker = useCallback(async () => {
    const next = !isSpeakerOn;
    setIsSpeakerOn(next);
    // Use setSinkId when supported by browser audio elements
    try {
      const els = document.querySelectorAll('audio[data-zono-call-audio], video[data-zono-call-video]');
      for (const el of Array.from(els)) {
        const mediaEl = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
        if (typeof mediaEl.setSinkId === 'function' && navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const outputs = devices.filter((d) => d.kind === 'audiooutput');
          const target = next
            ? outputs.find((d) => /speaker|default/i.test(d.label))
            : outputs.find((d) => /earpiece|headset|communications/i.test(d.label));
          if (target?.deviceId) {
            await mediaEl.setSinkId(target.deviceId).catch(() => {});
          }
        }
      }
    } catch {}
  }, [isSpeakerOn]);

  const toggleCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const current = activeCallRef.current;
    const pc = pcRef.current;
    if (!stream || !current) return;

    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length > 0) {
      const nextEnabled = !isCameraOn;
      videoTracks.forEach((t) => {
        t.enabled = nextEnabled;
      });
      setIsCameraOn(nextEnabled);
      postSignal({
        type: 'media_toggle',
        callId: current.callId,
        conversationId: current.conversationId,
        callType: current.callType,
        videoEnabled: nextEnabled,
      });
      return;
    }

    // Switching on camera during a voice call
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: getMediaConstraints('video', facingMode).video,
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setIsCameraOn(true);
      setActiveCall((prev) => (prev ? { ...prev, callType: 'video' } : prev));
      if (pc) {
        pc.addTrack(newTrack, stream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await postSignal({
          type: 'offer',
          callId: current.callId,
          conversationId: current.conversationId,
          callType: 'video',
          sdp: offer,
        });
      }
      await postSignal({
        type: 'upgrade_request',
        callId: current.callId,
        conversationId: current.conversationId,
        callType: 'video',
      });
    } catch (err: any) {
      setErrorNote(formatMediaError(err, 'video'));
    }
  }, [facingMode, isCameraOn, postSignal]);

  const switchToVideo = useCallback(async () => {
    if (activeCallRef.current?.callType === 'video' && isCameraOn) return;
    await toggleCamera();
  }, [isCameraOn, toggleCamera]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !pc) return;

    const nextMode: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { exact: nextMode },
          width: { ideal: 640, max: 1280 },
          height: { ideal: 480, max: 720 },
        },
      }).catch(() =>
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: nextMode } },
        })
      );
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;

      const oldTracks = stream.getVideoTracks();
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
      oldTracks.forEach((t) => {
        stream.removeTrack(t);
        try {
          t.stop();
        } catch {}
      });
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacingMode(nextMode);
      setIsCameraOn(true);
    } catch (err: any) {
      setErrorNote(err?.message || 'Camera switch unavailable on this device');
    }
  }, [facingMode]);

  // Deep-link handling when opened from an incoming-call Web Push notification
  useEffect(() => {
    if (!currentUser || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const incomingCallId = params.get('incomingCall');
    const callerId = params.get('callerId');
    if (!incomingCallId || !callerId) return;

    const callType = (params.get('callType') as CallType) || 'voice';
    const callerName = params.get('callerName') || 'Partner';
    const callerAvatar = params.get('callerAvatar');
    const autoAccept = params.get('autoAccept') === '1';
    const callAction = params.get('callAction');
    const pathParts = window.location.pathname.split('/');
    const convId = pathParts[1] === 'chat' && pathParts[2] ? pathParts[2] : '';

    // Clean URL immediately so reloads don't replay stale invites
    window.history.replaceState({}, '', window.location.pathname);
    if (!convId || activeCallRef.current?.callId === incomingCallId) return;

    if (callAction === 'decline') {
      postSignal({
        type: 'reject',
        callId: incomingCallId,
        conversationId: convId,
        callType,
        callerId,
      });
      return;
    }

    const deepCall: ActiveCallInfo = {
      callId: incomingCallId,
      conversationId: convId,
      callType,
      direction: 'incoming',
      callerId,
      partnerId: callerId,
      partnerName: callerName,
      partnerAvatar: callerAvatar || null,
    };
    setActiveCall(deepCall);
    activeCallRef.current = deepCall;

    if (autoAccept) {
      acceptCall();
    } else {
      setCallStatus('incoming');
      setStatusNote(callType === 'video' ? 'Incoming video call' : 'Incoming voice call');
      setIsCameraOn(callType === 'video');
      setPartnerCameraOn(callType === 'video');
      roomUnsubRef.current?.();
      roomUnsubRef.current = chatService.subscribeToCallRoom(incomingCallId, handleIncomingSignal);
      startIncomingRingtone({
        soundEnabled: soundEnabledRef.current,
        vibrationEnabled: vibrationEnabledRef.current,
      });
      postSignal({ type: 'ringing', callId: incomingCallId, conversationId: convId, callType });
    }
  }, [currentUser, acceptCall, handleIncomingSignal, postSignal]);

  // Listen to SW notification action messages (Answer / Decline buttons on open app)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMsg = (evt: MessageEvent) => {
      if (evt.data?.type === 'ZONO_CALL_ACTION') {
        if (evt.data.action === 'decline') declineCall();
        else if (evt.data.action === 'accept') acceptCall();
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMsg);
  }, [acceptCall, declineCall]);

  // Release camera/mic cleanly if browser closes mid-call
  useEffect(() => {
    const onPageHide = () => {
      const current = activeCallRef.current;
      if (current && callStatusRef.current !== 'idle' && callStatusRef.current !== 'ended') {
        stopResources();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      stopResources();
    };
  }, [stopResources]);

  return (
    <CallContext.Provider
      value={{
        callStatus,
        activeCall,
        statusNote,
        errorNote,
        durationSeconds,
        isMicMuted,
        isSpeakerOn,
        isCameraOn,
        facingMode,
        partnerMuted,
        partnerCameraOn,
        isMinimized,
        localStream,
        remoteStream,
        startCall,
        acceptCall,
        declineCall,
        endCall,
        toggleMic,
        toggleSpeaker,
        toggleCamera,
        flipCamera,
        switchToVideo,
        setIsMinimized,
      }}
    >
      {children}
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used within CallProvider');
  return ctx;
}
