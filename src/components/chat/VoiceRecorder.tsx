'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Mic, Trash2, Send } from 'lucide-react';

interface VoiceRecorderProps {
  disabled?: boolean;
  onRecordingStateChange: (isRecording: boolean) => void;
  onRecorded: (file: File, durationSeconds: number) => void;
}

export function VoiceRecorder({
  disabled = false,
  onRecordingStateChange,
  onRecorded,
}: VoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const cleanup = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    mediaRecorderRef.current = null;
    setRecording(false);
    setSeconds(0);
    onRecordingStateChange(false);
  };

  const startRecording = async () => {
    if (disabled || recording) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      alert('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) || '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.start(250);
      startTimeRef.current = Date.now();
      setRecording(true);
      setSeconds(0);
      onRecordingStateChange(true);

      timerRef.current = setInterval(() => {
        setSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 500);
    } catch {
      alert('Microphone permission is required to record voice messages.');
      cleanup();
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    cleanup();
  };

  const finishAndSend = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanup();
      return;
    }
    const elapsed = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
    const mime = recorder.mimeType || 'audio/webm';
    const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';

    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mime });
      cleanup();
      if (blob.size > 0) {
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });
        onRecorded(file, elapsed);
      }
    };
    recorder.stop();
  };

  const formatted = `${Math.floor(seconds / 60)}:${seconds % 60 < 10 ? '0' : ''}${seconds % 60}`;

  if (recording) {
    return (
      <div className="flex items-center gap-1.5 bg-zono-card border border-zono-neonPink/50 rounded-full px-2.5 py-1 shadow-md shrink-0">
        <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
        <span className="text-[11px] font-bold text-zono-ink tabular-nums min-w-[30px]">{formatted}</span>
        <button
          type="button"
          onClick={cancelRecording}
          className="p-1.5 rounded-full text-zono-muted hover:text-red-500 hover:bg-red-500/10"
          title="Discard voice note"
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={finishAndSend}
          className="p-2 rounded-full neon-btn-primary"
          title="Send voice message"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={startRecording}
      disabled={disabled}
      className="w-11 h-11 rounded-full bg-gradient-to-br from-[#C8647D] to-[#8C3650] hover:from-[#B5546C] hover:to-[#7A2D44] text-[#FDF7F2] flex items-center justify-center shadow-[0_6px_18px_-4px_rgba(140,54,80,0.55)] transition-transform active:scale-95 disabled:opacity-40 shrink-0"
      title="Record Voice Message"
      aria-label="Record Voice Message"
    >
      <Mic className="w-5 h-5 stroke-[2.2]" />
    </button>
  );
}
