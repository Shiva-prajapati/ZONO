import { CallLogPayload, CallType } from '@/types/database';

export const ZONO_CALL_PREFIX = '[[ZONO_CALL]]:';

/**
 * Zero-cost public STUN servers + optional configurable free-tier TURN credentials
 * via NEXT_PUBLIC_TURN_URLS / NEXT_PUBLIC_TURN_USERNAME / NEXT_PUBLIC_TURN_CREDENTIAL.
 */
export function getBaseIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  const turnUrlsRaw = process.env.NEXT_PUBLIC_TURN_URLS || '';
  if (turnUrlsRaw.trim()) {
    const urls = turnUrlsRaw
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      servers.push({
        urls,
        ...(process.env.NEXT_PUBLIC_TURN_USERNAME
          ? { username: process.env.NEXT_PUBLIC_TURN_USERNAME }
          : {}),
        ...(process.env.NEXT_PUBLIC_TURN_CREDENTIAL
          ? { credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL }
          : {}),
      });
    }
  }

  return servers;
}

export function getMediaConstraints(
  callType: CallType,
  facingMode: 'user' | 'environment' = 'user'
): MediaStreamConstraints {
  const audio: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };

  if (callType === 'voice') {
    return { audio, video: false };
  }

  return {
    audio,
    video: {
      facingMode: { ideal: facingMode },
      width: { ideal: 640, max: 1280 },
      height: { ideal: 480, max: 720 },
      frameRate: { ideal: 24, max: 30 },
    },
  };
}

export function encodeCallLogMessage(payload: CallLogPayload): string {
  return `${ZONO_CALL_PREFIX}${JSON.stringify(payload)}`;
}

export function parseCallLogMessage(content?: string | null): CallLogPayload | null {
  if (!content || !content.startsWith(ZONO_CALL_PREFIX)) return null;
  try {
    const parsed = JSON.parse(content.slice(ZONO_CALL_PREFIX.length));
    if (parsed && typeof parsed.callId === 'string' && typeof parsed.callType === 'string') {
      return parsed as CallLogPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatCallDuration(seconds?: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatMessagePreview(content?: string | null): string {
  const callLog = parseCallLogMessage(content);
  if (callLog) {
    const icon = callLog.callType === 'video' ? '📹' : '📞';
    const kind = callLog.callType === 'video' ? 'Video call' : 'Voice call';
    if (callLog.outcome === 'completed' && callLog.durationSeconds) {
      return `${icon} ${kind} (${formatCallDuration(callLog.durationSeconds)})`;
    }
    if (callLog.outcome === 'missed') return `${icon} Missed ${kind.toLowerCase()}`;
    if (callLog.outcome === 'rejected') return `${icon} Declined ${kind.toLowerCase()}`;
    if (callLog.outcome === 'busy') return `${icon} Busy ${kind.toLowerCase()}`;
    return `${icon} ${kind}`;
  }
  return content || '';
}
