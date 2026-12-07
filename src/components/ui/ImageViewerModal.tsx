'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ArrowLeft, X, Download, Heart } from 'lucide-react';

interface ImageViewerModalProps {
  isOpen: boolean;
  imageUrl: string;
  caption?: string;
  onClose: () => void;
  onToggleFavorite?: () => void;
  isFavorite?: boolean;
  allowDownload?: boolean;
}

function clampPan(val: number, scale: number, viewportSize: number): number {
  const maxOffset = Math.max(0, ((scale - 1) * viewportSize) / 2);
  return Math.max(-maxOffset, Math.min(maxOffset, val));
}

export function ImageViewerModal({
  isOpen,
  imageUrl,
  caption,
  onClose,
  onToggleFavorite,
  isFavorite = false,
  allowDownload = true,
}: ImageViewerModalProps) {
  const [scale, setScale] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [visible, setVisible] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const panStartRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const resetZoom = useCallback(() => {
    setScale(1);
    setTranslate({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setVisible(false);
      resetZoom();
      return;
    }
    const raf = requestAnimationFrame(() => setVisible(true));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, resetZoom]);

  const handleClose = useCallback(() => {
    setVisible(false);
    setTimeout(() => {
      resetZoom();
      onClose();
    }, 150);
  }, [onClose, resetZoom]);

  if (!isOpen || !imageUrl) return null;

  const getPinchDistance = () => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return null;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      pinchStartDistRef.current = getPinchDistance();
      pinchStartScaleRef.current = scale;
      panStartRef.current = null;
      return;
    }

    if (pointersRef.current.size === 1 && scale > 1) {
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        tx: translate.x,
        ty: translate.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartDistRef.current) {
      const dist = getPinchDistance();
      if (dist) {
        const nextScale = Math.max(
          1,
          Math.min(4, pinchStartScaleRef.current * (dist / pinchStartDistRef.current))
        );
        setScale(nextScale);
        if (nextScale <= 1.02) {
          setTranslate({ x: 0, y: 0 });
        }
      }
      return;
    }

    if (pointersRef.current.size === 1 && panStartRef.current && scale > 1) {
      const w = stageRef.current?.clientWidth || window.innerWidth;
      const h = stageRef.current?.clientHeight || window.innerHeight;
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setTranslate({
        x: clampPan(panStartRef.current.tx + dx, scale, w),
        y: clampPan(panStartRef.current.ty + dy, scale, h),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      panStartRef.current = null;
      if (scale <= 1.04) {
        resetZoom();
      }
    }
  };

  const handleImageTap = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      if (scale > 1.1) {
        resetZoom();
      } else {
        setScale(2.4);
        setTranslate({ x: 0, y: 0 });
      }
      return;
    }
    lastTapRef.current = now;
  };

  return (
    <div
      data-testid="fullscreen-image-viewer"
      onClick={() => {
        if (scale <= 1.04) handleClose();
      }}
      className={`fixed inset-0 z-50 flex flex-col justify-between bg-black/95 transition-opacity duration-150 select-none ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 px-3 sm:px-5 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-black/75 to-transparent z-10 shrink-0"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
            title="Back"
            aria-label="Close image viewer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          {caption && (
            <span className="text-sm sm:text-base font-semibold text-white truncate">
              {caption}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {scale > 1.05 && (
            <button
              type="button"
              onClick={resetZoom}
              className="px-2.5 py-1 rounded-full bg-white/12 text-[11px] font-semibold text-white/90"
            >
              {scale.toFixed(1)}x · Reset
            </button>
          )}
          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              className={`p-2.5 rounded-full transition-transform active:scale-95 ${
                isFavorite
                  ? 'bg-[#B76E79]/35 text-[#F6CBD4] border border-[#B76E79]/60'
                  : 'bg-white/10 text-white hover:text-[#F6CBD4]'
              }`}
              title="Favorite"
            >
              <Heart className={`w-5 h-5 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          )}
          {allowDownload && (
            <a
              href={imageUrl}
              download="zono-photo.jpg"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              title="Download"
            >
              <Download className="w-5 h-5" />
            </a>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            title="Close"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Pinch / Double-Tap Zoom Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (scale > 1.1) resetZoom();
          else {
            setScale(2.4);
            setTranslate({ x: 0, y: 0 });
          }
        }}
        onClick={handleImageTap}
        className="flex-1 min-h-0 flex items-center justify-center overflow-hidden p-3 touch-none"
      >
        <img
          src={imageUrl}
          alt={caption || 'Preview'}
          draggable={false}
          style={{
            transform: `translate3d(${translate.x}px, ${translate.y}px, 0) scale(${visible ? scale : 0.94})`,
            transition: pointersRef.current.size > 0 ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="max-w-full max-h-full w-auto h-auto object-contain rounded-xl shadow-2xl select-none will-change-transform"
        />
      </div>

      {/* Subtle bottom hint */}
      <div className="pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2 text-center pointer-events-none shrink-0">
        <span className="text-[11px] text-white/45 font-medium">
          Double-tap or pinch to zoom
        </span>
      </div>
    </div>
  );
}
