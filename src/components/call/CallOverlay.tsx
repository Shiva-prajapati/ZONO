'use client';

import React, { useEffect, useRef } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  SwitchCamera,
  Lock,
  Minimize2,
  Maximize2,
  AlertCircle,
} from 'lucide-react';
import { useCall } from '@/lib/call-context';
import { formatCallDuration } from '@/lib/call-config';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';

export function CallOverlay() {
  const {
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
    acceptCall,
    declineCall,
    endCall,
    toggleMic,
    toggleSpeaker,
    toggleCamera,
    flipCamera,
    switchToVideo,
    setIsMinimized,
  } = useCall();

  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream || null;
      remoteAudioRef.current.play?.().catch(() => {});
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream || null;
      remoteVideoRef.current.play?.().catch(() => {});
    }
  }, [remoteStream, isMinimized, activeCall?.callType]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream || null;
      localVideoRef.current.play?.().catch(() => {});
    }
  }, [localStream, isMinimized, isCameraOn, activeCall?.callType]);

  if (callStatus === 'idle' || !activeCall) {
    return null;
  }

  const isVideoScreen =
    activeCall.callType === 'video' && callStatus !== 'incoming' && callStatus !== 'ended' && callStatus !== 'busy';
  const showRingingPulse =
    callStatus === 'calling' || callStatus === 'ringing' || callStatus === 'incoming' || callStatus === 'connecting';

  const statusDisplay =
    callStatus === 'connected'
      ? formatCallDuration(durationSeconds)
      : statusNote || (callStatus === 'incoming' ? 'Incoming call...' : 'Connecting...');

  return (
    <>
      {/* Always-mounted remote audio playback element */}
      <audio ref={remoteAudioRef} data-zono-call-audio autoPlay playsInline className="hidden" />

      {isMinimized && callStatus !== 'incoming' ? (
        <div className="fixed top-16 right-3 z-[100] flex items-center gap-2.5 pl-2.5 pr-2 py-2 rounded-2xl bg-zono-surface/95 backdrop-blur-xl border border-zono-neonPink/40 shadow-2xl max-w-[calc(100vw-1.5rem)]">
          <ProfileAvatar
            avatarUrl={activeCall.partnerAvatar}
            name={activeCall.partnerName}
            size="sm"
            isOnline={true}
            showOnlineBadge={true}
          />
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="text-left min-w-0 pr-1"
          >
            <div className="text-xs font-bold text-zono-ink truncate max-w-[130px]">
              {activeCall.partnerName}
            </div>
            <div className="text-[11px] font-semibold text-emerald-500 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>{statusDisplay}</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="p-2 rounded-xl bg-zono-card text-zono-ink hover:bg-zono-cardHover shrink-0"
            title="Return to call"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={endCall}
            className="p-2 rounded-xl bg-red-500 text-white hover:bg-red-600 shrink-0"
            title="End call"
          >
            <PhoneOff className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div
          className={`fixed inset-0 z-[100] w-full max-w-full h-[100dvh] overflow-hidden flex flex-col justify-between select-none ${
            isVideoScreen
              ? 'bg-[#090712] text-white'
              : 'bg-gradient-to-b from-zono-midnight via-zono-surface to-zono-deepPurple text-zono-ink'
          }`}
        >
          {/* Remote Fullscreen Video Layer */}
          {isVideoScreen && (
            <div className="absolute inset-0 bg-[#090712]">
              <video
                ref={remoteVideoRef}
                data-zono-call-video
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transition-opacity duration-300 ${
                  remoteStream && partnerCameraOn ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {(!remoteStream || !partnerCameraOn) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-[#170F2C] via-[#100D1D] to-[#24113D] px-6 text-center">
                  <div className="relative">
                    {showRingingPulse && (
                      <span className="absolute -inset-4 rounded-full border-2 border-zono-neonPink/40 animate-ping" />
                    )}
                    <ProfileAvatar
                      avatarUrl={activeCall.partnerAvatar}
                      name={activeCall.partnerName}
                      size="2xl"
                      className="shadow-2xl border-2 border-zono-neonPink/50"
                    />
                  </div>
                  <div className="mt-5 text-xl font-bold text-white">{activeCall.partnerName}</div>
                  <div className="mt-1 text-xs text-pink-200/80">
                    {callStatus === 'connected' ? 'Camera is off' : statusDisplay}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Top Bar */}
          <div
            className={`relative z-20 w-full px-4 sm:px-6 pt-4 pb-6 safe-top flex items-center justify-between gap-3 ${
              isVideoScreen ? 'bg-gradient-to-b from-black/75 via-black/35 to-transparent text-white' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              disabled={callStatus === 'incoming'}
              className={`p-2.5 rounded-full backdrop-blur-md transition-colors ${
                callStatus === 'incoming'
                  ? 'opacity-0 pointer-events-none'
                  : isVideoScreen
                  ? 'bg-white/15 text-white hover:bg-white/25'
                  : 'bg-zono-card/85 border border-zono-border text-zono-ink hover:bg-zono-cardHover'
              }`}
              title="Minimize call"
            >
              <Minimize2 className="w-4 h-4" />
            </button>

            <div className="text-center min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
                <Lock className="w-3 h-3 text-zono-neonPink" />
                <span>ZONO End-to-End Encrypted</span>
              </div>
              {isVideoScreen && (
                <div className="text-sm font-bold truncate mt-0.5">
                  {activeCall.partnerName} · <span className="text-emerald-400">{statusDisplay}</span>
                </div>
              )}
            </div>

            {isVideoScreen && isCameraOn ? (
              <button
                type="button"
                onClick={flipCamera}
                className="p-2.5 rounded-full bg-white/15 backdrop-blur-md text-white hover:bg-white/25 transition-colors"
                title="Switch Front/Back Camera"
                aria-label="Flip Camera"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-9 h-9 shrink-0" />
            )}
          </div>

          {/* Center Caller Hero (Voice / Incoming / Ended) */}
          {!isVideoScreen && (
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center min-h-0">
              <div className="relative flex items-center justify-center">
                {showRingingPulse && (
                  <>
                    <span className="absolute -inset-6 rounded-full bg-zono-neonPink/15 animate-ping" />
                    <span className="absolute -inset-3 rounded-full border border-zono-neonPink/35 animate-pulse" />
                  </>
                )}
                <ProfileAvatar
                  avatarUrl={activeCall.partnerAvatar}
                  name={activeCall.partnerName}
                  size="2xl"
                  className="shadow-2xl border-2 border-zono-neonPink/50"
                />
              </div>

              <h2 className="mt-6 text-2xl sm:text-3xl font-black tracking-tight text-zono-ink max-w-xs truncate">
                {activeCall.partnerName}
              </h2>

              <div className="mt-2 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-zono-card/85 border border-zono-border text-xs sm:text-sm font-semibold text-zono-neonPink">
                {activeCall.callType === 'video' ? (
                  <Video className="w-3.5 h-3.5" />
                ) : (
                  <Phone className="w-3.5 h-3.5" />
                )}
                <span>{statusDisplay}</span>
              </div>

              {partnerMuted && callStatus === 'connected' && (
                <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-500 text-xs font-medium">
                  <MicOff className="w-3.5 h-3.5" />
                  <span>{activeCall.partnerName} muted microphone</span>
                </div>
              )}

              {errorNote && (
                <div className="mt-4 max-w-xs p-3 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-500 text-xs flex items-center gap-2 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorNote}</span>
                </div>
              )}
            </div>
          )}

          {/* Self Picture-in-Picture Camera Preview */}
          {isVideoScreen && (
            <div className="relative z-20 flex-1 pointer-events-none">
              {partnerMuted && callStatus === 'connected' && (
                <div className="mx-auto w-fit px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-amber-300 text-xs font-medium flex items-center gap-1.5">
                  <MicOff className="w-3.5 h-3.5" />
                  <span>{activeCall.partnerName} muted</span>
                </div>
              )}
              {errorNote && (
                <div className="mx-auto mt-2 max-w-xs p-2.5 rounded-xl bg-red-500/80 backdrop-blur-md text-white text-xs text-center">
                  {errorNote}
                </div>
              )}
              <div className="pointer-events-auto absolute bottom-4 right-3 sm:right-5 w-28 h-40 sm:w-36 sm:h-52 rounded-2xl overflow-hidden border-2 border-white/25 shadow-2xl bg-[#161224] flex items-center justify-center">
                {isCameraOn && localStream ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-white/70 text-[10px]">
                    <VideoOff className="w-5 h-5" />
                    <span>Camera Off</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Controls */}
          <div
            className={`relative z-20 w-full px-4 pt-5 pb-8 safe-bottom flex flex-col items-center gap-4 ${
              isVideoScreen ? 'bg-gradient-to-t from-black/85 via-black/45 to-transparent' : ''
            }`}
          >
            {callStatus === 'incoming' ? (
              <div className="flex items-center justify-center gap-12 sm:gap-16">
                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={declineCall}
                    className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 text-white shadow-xl shadow-red-500/35 flex items-center justify-center active:scale-95 transition-transform"
                    aria-label="Decline call"
                  >
                    <PhoneOff className="w-7 h-7" />
                  </button>
                  <span className="text-xs font-semibold text-zono-muted">Decline</span>
                </div>

                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={acceptCall}
                    className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white shadow-xl shadow-emerald-500/40 flex items-center justify-center animate-bounce active:scale-95 transition-transform"
                    aria-label="Accept call"
                  >
                    {activeCall.callType === 'video' ? (
                      <Video className="w-7 h-7" />
                    ) : (
                      <Phone className="w-7 h-7" />
                    )}
                  </button>
                  <span className="text-xs font-semibold text-emerald-500">Accept</span>
                </div>
              </div>
            ) : callStatus === 'ended' || callStatus === 'busy' ? null : (
              <div className="w-full max-w-sm rounded-3xl px-4 py-3 bg-zono-surface/85 dark:bg-black/55 backdrop-blur-xl border border-white/15 shadow-2xl flex items-center justify-around gap-2">
                <button
                  type="button"
                  onClick={toggleSpeaker}
                  className={`p-3.5 rounded-2xl transition-colors ${
                    isSpeakerOn
                      ? 'bg-zono-neonPink/20 text-zono-neonPink'
                      : isVideoScreen
                      ? 'bg-white/10 text-white/80 hover:bg-white/20'
                      : 'bg-zono-card text-zono-muted hover:text-zono-ink'
                  }`}
                  title={isSpeakerOn ? 'Speaker On' : 'Speaker Off'}
                  aria-label="Toggle Speaker"
                >
                  {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={activeCall.callType === 'video' ? toggleCamera : switchToVideo}
                  className={`p-3.5 rounded-2xl transition-colors ${
                    isCameraOn
                      ? 'bg-zono-neonPink/20 text-zono-neonPink'
                      : isVideoScreen
                      ? 'bg-white/10 text-white/80 hover:bg-white/20'
                      : 'bg-zono-card text-zono-muted hover:text-zono-ink'
                  }`}
                  title={isCameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
                  aria-label="Toggle Camera"
                >
                  {isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={toggleMic}
                  className={`p-3.5 rounded-2xl transition-colors ${
                    isMicMuted
                      ? 'bg-amber-500/25 text-amber-400'
                      : isVideoScreen
                      ? 'bg-white/10 text-white/80 hover:bg-white/20'
                      : 'bg-zono-card text-zono-ink hover:bg-zono-cardHover'
                  }`}
                  title={isMicMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                  aria-label="Toggle Mute"
                >
                  {isMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={endCall}
                  className="p-3.5 rounded-2xl bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/35 active:scale-95 transition-transform"
                  title="End Call"
                  aria-label="End Call"
                >
                  <PhoneOff className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
