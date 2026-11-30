'use client';

import React from 'react';
import { X, Download, Heart } from 'lucide-react';

interface ImageViewerModalProps {
  isOpen: boolean;
  imageUrl: string;
  caption?: string;
  onClose: () => void;
  onToggleFavorite?: () => void;
  isFavorite?: boolean;
}

export function ImageViewerModal({
  isOpen,
  imageUrl,
  caption,
  onClose,
  onToggleFavorite,
  isFavorite = false,
}: ImageViewerModalProps) {
  if (!isOpen || !imageUrl) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-xl p-4 animate-in fade-in duration-200">
      {/* Top action controls */}
      <div className="absolute top-4 right-4 flex items-center gap-3 z-10">
        {onToggleFavorite && (
          <button
            onClick={onToggleFavorite}
            className={`p-3 rounded-full backdrop-blur-md transition-transform hover:scale-110 ${
              isFavorite
                ? 'bg-zono-neonPink/30 text-zono-neonPink border border-zono-neonPink/60'
                : 'bg-white/10 text-white hover:text-zono-neonPink'
            }`}
            title="Favorite"
          >
            <Heart className={`w-5 h-5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
        )}

        <a
          href={imageUrl}
          download="zono-moment.jpg"
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-colors"
          title="Download"
        >
          <Download className="w-5 h-5" />
        </a>

        <button
          onClick={onClose}
          className="p-3 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-colors"
          title="Close"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Image */}
      <div className="max-w-4xl max-h-[85vh] flex flex-col items-center">
        <img
          src={imageUrl}
          alt={caption || 'Preview'}
          className="max-w-full max-h-[75vh] object-contain rounded-2xl shadow-2xl border border-white/10"
        />
        {caption && (
          <p className="mt-4 text-center text-sm md:text-base text-zono-softWhite/90 font-medium bg-zono-surface/80 px-6 py-2.5 rounded-full border border-zono-border/60">
            {caption}
          </p>
        )}
      </div>
    </div>
  );
}
