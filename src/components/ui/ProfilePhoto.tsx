'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { createPortal } from 'react-dom';
import { ImageViewerModal } from './ImageViewerModal';

type PhotoProps = Pick<React.ImgHTMLAttributes<HTMLImageElement>,
  'alt' | 'className' | 'onError' | 'loading' | 'decoding'> & { src: string; ownerId?: string; viewDisabled?: boolean };

function PhotoDialog({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return createPortal(
    <dialog ref={dialog} data-profile-photo-dialog aria-label={name}
      className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none bg-black p-0"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
      onPointerUp={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}>
      <ImageViewerModal isOpen imageUrl={src} caption={name} allowDownload={false} onClose={onClose} />
    </dialog>, document.body
  );
}

export function ProfilePhoto({ src, alt = 'Profile', className = '', ownerId, viewDisabled, ...props }: PhotoProps) {
  const [opened, setOpened] = useState<string | null>(null);
  const { blockedUserIds } = useAuth();
  if (viewDisabled || (ownerId && blockedUserIds.includes(ownerId))) {
    return <img {...props} src={src} alt={alt} className={className} />;
  }
  return (
    <>
      <img {...props} src={src} alt={alt} role="button" tabIndex={0} aria-haspopup="dialog"
        aria-label={`View profile picture for ${alt}`}
        className={`cursor-zoom-in ${className}`}
        onClick={event => {
          event.preventDefault();
          event.stopPropagation();
          setOpened(src);
        }}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            setOpened(src);
          }
        }} />
      {opened === src && <PhotoDialog src={src} name={alt} onClose={() => setOpened(null)} />}
    </>
  );
}
