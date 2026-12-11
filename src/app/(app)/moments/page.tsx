'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  Eye,
  Heart,
  ImagePlus,
  Lock,
  MoreVertical,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfilePhoto } from '@/components/ui/ProfilePhoto';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { authFetch } from '@/lib/api-fetch';
import { useDismissibleMenu } from '@/lib/use-dismissible';

const ConfirmDialog = dynamic(
  () => import('@/components/ui/ConfirmDialog').then((m) => m.ConfirmDialog),
  { ssr: false }
);

const ImageViewerModal = dynamic(
  () => import('@/components/ui/ImageViewerModal').then((m) => m.ImageViewerModal),
  { ssr: false }
);

type MomentAudience = 'contacts' | 'selected' | 'partner';

interface MomentPerson {
  id: string;
  display_name: string;
  avatar_url?: string | null;
  isPartner?: boolean;
}

interface MomentViewerEntry {
  userId: string;
  viewedAt: string;
  profile: MomentPerson;
}

export interface MomentFeedItem {
  id: string;
  userId: string;
  isOwner: boolean;
  isPartner?: boolean;
  author: MomentPerson;
  imageUrl: string;
  caption?: string | null;
  audience: MomentAudience;
  createdAt: string;
  expiresAt: string;
  hasViewed: boolean;
  hasLiked: boolean;
  reactionCount: number;
  viewers?: MomentViewerEntry[];
  reactionUsers?: MomentPerson[];
}

interface ContactStoryGroup {
  userId: string;
  author: MomentPerson;
  isPartner: boolean;
  hasUnviewed: boolean;
  latestPhotoUrl: string;
  moments: MomentFeedItem[];
}

const ALLOWED_PHOTO_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_PHOTO_EXT = /\.(jpe?g|png|webp)$/i;

function formatRelativeMomentTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return mins === 1 ? '1 minute ago' : `${mins} minutes ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs === 1 ? '1 hour ago' : `${hrs} hours ago`;
  return 'Almost expired';
}

function formatExpiryRemaining(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Expiring';
  const hrs = Math.floor(diffMs / 3_600_000);
  if (hrs >= 1) return `${hrs}h left`;
  const mins = Math.max(1, Math.floor(diffMs / 60_000));
  return `${mins}m left`;
}

async function compressMomentPhoto(file: File): Promise<{ file: File; previewUrl: string }> {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode photo file.'));
      el.src = srcUrl;
    });

    const maxDim = 1440;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.max(1, Math.round((h * maxDim) / w));
        w = maxDim;
      } else {
        w = Math.max(1, Math.round((w * maxDim) / h));
        h = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processor unavailable.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.84));
    let mime = 'image/webp';
    let ext = 'webp';
    if (!blob || !blob.type.includes('webp')) {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
      mime = 'image/jpeg';
      ext = 'jpg';
    }
    if (!blob) throw new Error('Failed to compress photo.');

    const compressed = new File([blob], `zono_moment_${Date.now()}.${ext}`, { type: mime });
    const previewUrl = URL.createObjectURL(compressed);
    return { file: compressed, previewUrl };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export default function MomentsPage() {
  const router = useRouter();
  const { currentUser } = useAuth();

  const [myMoments, setMyMoments] = useState<MomentFeedItem[]>([]);
  const [contactStories, setContactStories] = useState<ContactStoryGroup[]>([]);
  const [feed, setFeed] = useState<MomentFeedItem[]>([]);
  const [authorizedContacts, setAuthorizedContacts] = useState<MomentPerson[]>([]);
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  // Header three-dot menu & card menu
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const headerMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  useDismissibleMenu({
    menuId: 'moments-header-menu',
    isOpen: headerMenuOpen,
    onClose: () => setHeaderMenuOpen(false),
    containerRef: headerMenuRef,
    triggerRef: headerMenuBtnRef,
  });
  const [cardMenuMoment, setCardMenuMoment] = useState<MomentFeedItem | null>(null);

  // Photo composer modal
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<MomentAudience>('contacts');
  const [selectedViewerIds, setSelectedViewerIds] = useState<string[]>([]);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [publishing, setPublishing] = useState(false);

  // Interactive Story viewer, Zoom ImageViewerModal, Owner Insights, and Delete confirmation
  const [storyViewer, setStoryViewer] = useState<{ moments: MomentFeedItem[]; index: number } | null>(null);
  const [zoomMoment, setZoomMoment] = useState<MomentFeedItem | null>(null);
  const [insightsMoment, setInsightsMoment] = useState<MomentFeedItem | null>(null);
  const [confirmDeleteMoment, setConfirmDeleteMoment] = useState<MomentFeedItem | null>(null);
  const [deletingMoment, setDeletingMoment] = useState(false);
  const viewedSentRef = useRef<Set<string>>(new Set());

  const revokePreview = useCallback((url: string | null) => {
    if (url && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }, []);

  const closeComposer = useCallback(() => {
    if (publishing) return;
    setComposerOpen(false);
    setSelectedFile(null);
    setPreviewUrl((prev) => {
      revokePreview(prev);
      return null;
    });
    setCaption('');
    setAudience('contacts');
    setSelectedViewerIds([]);
    setComposerError(null);
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [publishing, revokePreview]);

  useEffect(() => () => revokePreview(previewUrl), [previewUrl, revokePreview]);

  const fetchMoments = useCallback(
    async (silent = false) => {
      if (!currentUser?.id) return;
      if (silent) setRefreshing(true);
      try {
        const res = await authFetch('/api/moments');
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setPageError(err.error || 'Could not load Moments');
          return;
        }
        const data = await res.json();
        setMyMoments(Array.isArray(data.myMoments) ? data.myMoments : []);
        setContactStories(Array.isArray(data.contactStories) ? data.contactStories : []);
        setFeed(Array.isArray(data.feed) ? data.feed : []);
        setAuthorizedContacts(Array.isArray(data.authorizedContacts) ? data.authorizedContacts : []);
        setPartnerId(data.partnerId || null);
        setPageError(null);
      } catch {
        setPageError('Network error loading Moments');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [currentUser?.id]
  );

  useEffect(() => {
    fetchMoments();
  }, [fetchMoments]);

  const handlePickedPhoto = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.files?.[0];
      if (!raw) return;

      const mime = (raw.type || '').toLowerCase();
      if (mime.startsWith('video/')) {
        setComposerError('Videos are not allowed in Moments. Please select a photo (JPEG, PNG, or WebP).');
        setComposerOpen(true);
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
      if (!ALLOWED_PHOTO_MIME.has(mime) && !ALLOWED_PHOTO_EXT.test(raw.name || '')) {
        setComposerError('Only JPEG, PNG, and WebP photos are supported in Moments.');
        setComposerOpen(true);
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      setComposerError(null);
      setComposerOpen(true);
      setUploadProgress(12);
      try {
        const compressed = await compressMomentPhoto(raw);
        setPreviewUrl((prev) => {
          revokePreview(prev);
          return compressed.previewUrl;
        });
        setSelectedFile(compressed.file);
        setUploadProgress(0);
      } catch (err: any) {
        setComposerError(err?.message || 'Failed to prepare photo.');
        setUploadProgress(0);
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [revokePreview]
  );

  const handlePublishMoment = useCallback(async () => {
    if (!selectedFile || publishing) return;
    if (audience === 'partner' && !partnerId) {
      setComposerError('Link your partner in Our Universe first to use Only My Partner.');
      return;
    }
    if (audience === 'selected' && selectedViewerIds.length === 0) {
      setComposerError('Select at least one contact to share this moment with.');
      return;
    }

    setPublishing(true);
    setComposerError(null);
    setUploadProgress(25);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      setUploadProgress(50);

      const upRes = await authFetch('/api/moments/upload', {
        method: 'POST',
        body: formData,
      });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok || !upData.storagePath) {
        setComposerError(upData.error || 'Photo upload failed.');
        setUploadProgress(0);
        return;
      }

      setUploadProgress(80);
      const createRes = await authFetch('/api/moments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storagePath: upData.storagePath,
          mimeType: upData.mimeType || selectedFile.type,
          caption: caption.trim(),
          audience,
          selectedViewerIds: audience === 'selected' ? selectedViewerIds : [],
        }),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createData.moment) {
        setComposerError(createData.error || 'Could not publish moment.');
        setUploadProgress(0);
        return;
      }

      setUploadProgress(100);
      const published: MomentFeedItem = {
        ...createData.moment,
        isOwner: true,
        author: {
          id: currentUser?.id || '',
          display_name: currentUser?.display_name || 'You',
          avatar_url: currentUser?.avatar_url || null,
        },
      };

      setMyMoments((prev) => [published, ...prev]);
      setFeed((prev) => [published, ...prev]);
      setPublishing(false);
      setComposerOpen(false);
      setSelectedFile(null);
      setPreviewUrl((prev) => {
        revokePreview(prev);
        return null;
      });
      setCaption('');
      setAudience('contacts');
      setSelectedViewerIds([]);
      setUploadProgress(0);
    } catch {
      setComposerError('Network error while publishing moment.');
      setUploadProgress(0);
    } finally {
      setPublishing(false);
    }
  }, [
    audience,
    caption,
    currentUser?.avatar_url,
    currentUser?.display_name,
    currentUser?.id,
    partnerId,
    publishing,
    revokePreview,
    selectedFile,
    selectedViewerIds,
  ]);

  const markMomentViewed = useCallback(async (moment: MomentFeedItem) => {
    if (!moment || moment.isOwner || moment.hasViewed || viewedSentRef.current.has(moment.id)) return;
    viewedSentRef.current.add(moment.id);

    setFeed((prev) => prev.map((m) => (m.id === moment.id ? { ...m, hasViewed: true } : m)));
    setContactStories((prev) =>
      prev.map((group) => {
        if (group.userId !== moment.userId) return group;
        const updatedMoments = group.moments.map((m) =>
          m.id === moment.id ? { ...m, hasViewed: true } : m
        );
        return {
          ...group,
          moments: updatedMoments,
          hasUnviewed: updatedMoments.some((m) => !m.hasViewed),
        };
      })
    );

    try {
      await authFetch(`/api/moments/${moment.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'view' }),
      });
    } catch {}
  }, []);

  // Automatically record view when opening/advancing StoryViewer
  const activeStoryMoment = useMemo(() => {
    if (!storyViewer) return null;
    return storyViewer.moments[storyViewer.index] || null;
  }, [storyViewer]);

  useEffect(() => {
    if (activeStoryMoment && !activeStoryMoment.isOwner) {
      markMomentViewed(activeStoryMoment);
    }
  }, [activeStoryMoment, markMomentViewed]);

  const handleToggleHeart = useCallback(async (target: MomentFeedItem) => {
    const nextLiked = !target.hasLiked;
    const nextCount = Math.max(0, (target.reactionCount || 0) + (nextLiked ? 1 : -1));

    const applyUpdate = (list: MomentFeedItem[]) =>
      list.map((m) => (m.id === target.id ? { ...m, hasLiked: nextLiked, reactionCount: nextCount } : m));

    setFeed((prev) => applyUpdate(prev));
    setMyMoments((prev) => applyUpdate(prev));
    setZoomMoment((prev) =>
      prev && prev.id === target.id ? { ...prev, hasLiked: nextLiked, reactionCount: nextCount } : prev
    );
    setStoryViewer((prev) =>
      prev ? { ...prev, moments: applyUpdate(prev.moments) } : prev
    );

    try {
      const res = await authFetch(`/api/moments/${target.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'react' }),
      });
      if (res.ok) {
        const data = await res.json();
        const syncServer = (list: MomentFeedItem[]) =>
          list.map((m) =>
            m.id === target.id
              ? { ...m, hasLiked: Boolean(data.hasLiked), reactionCount: Number(data.reactionCount ?? nextCount) }
              : m
          );
        setFeed((prev) => syncServer(prev));
        setMyMoments((prev) => syncServer(prev));
        setZoomMoment((prev) =>
          prev && prev.id === target.id
            ? { ...prev, hasLiked: Boolean(data.hasLiked), reactionCount: Number(data.reactionCount ?? nextCount) }
            : prev
        );
      } else {
        // Revert on error
        const revert = (list: MomentFeedItem[]) =>
          list.map((m) =>
            m.id === target.id ? { ...m, hasLiked: target.hasLiked, reactionCount: target.reactionCount } : m
          );
        setFeed((prev) => revert(prev));
        setMyMoments((prev) => revert(prev));
      }
    } catch {}
  }, []);

  const handleDeleteMoment = useCallback(async () => {
    if (!confirmDeleteMoment || deletingMoment) return;
    const targetId = confirmDeleteMoment.id;
    setDeletingMoment(true);
    try {
      const res = await authFetch(`/api/moments/${targetId}`, { method: 'DELETE' });
      if (res.ok) {
        setMyMoments((prev) => prev.filter((m) => m.id !== targetId));
        setFeed((prev) => prev.filter((m) => m.id !== targetId));
        setStoryViewer((prev) => {
          if (!prev) return null;
          const remaining = prev.moments.filter((m) => m.id !== targetId);
          if (remaining.length === 0) return null;
          return { moments: remaining, index: Math.min(prev.index, remaining.length - 1) };
        });
        setInsightsMoment((prev) => (prev?.id === targetId ? null : prev));
        setZoomMoment((prev) => (prev?.id === targetId ? null : prev));
        setConfirmDeleteMoment(null);
      }
    } finally {
      setDeletingMoment(false);
    }
  }, [confirmDeleteMoment, deletingMoment]);

  const openPhotoPicker = useCallback(() => {
    setComposerError(null);
    setComposerOpen(true);
    setTimeout(() => fileInputRef.current?.click(), 50);
  }, []);

  return (
    <DashboardLayout>
      <div className="relative flex-1 min-h-full w-full overflow-x-hidden flex flex-col bg-gradient-to-b from-[#FDF7F2] via-[#FBF1EE] to-[#F4E4E7] dark:bg-none dark:bg-[#190D16]">
        {/* Hidden Photo-Only File Input (explicitly blocks video/* in picker) */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handlePickedPhoto}
          className="sr-only"
          aria-hidden="true"
        />

        {/* Header */}
        <header className="relative z-20 w-full pt-[max(1rem,env(safe-area-inset-top))] pb-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => router.push('/dashboard')}
                aria-label="Back to Home"
                className="w-9 h-9 rounded-full flex items-center justify-center text-zono-ink dark:text-[#FDF7F2] hover:bg-[#743B50]/10 dark:hover:bg-white/10 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                <CircleDot className="w-4 h-4 text-[#743B50] dark:text-[#E598A5] shrink-0" />
                <h1 className="text-xl font-serif font-semibold tracking-tight text-zono-ink dark:text-[#FDF7F2] truncate">
                  Moments
                </h1>
              </div>
            </div>

            <div className="relative flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => fetchMoments(true)}
                aria-label="Refresh moments"
                className="w-9 h-9 rounded-full flex items-center justify-center text-zono-ink dark:text-[#FDF7F2]/85 hover:bg-[#743B50]/10 dark:hover:bg-white/10 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>

              <button
                ref={headerMenuBtnRef}
                type="button"
                onClick={() => setHeaderMenuOpen((v) => !v)}
                aria-label="Moments options"
                className="w-9 h-9 rounded-full flex items-center justify-center text-zono-ink dark:text-[#FDF7F2]/90 hover:bg-[#743B50]/10 dark:hover:bg-white/10 transition-colors"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {headerMenuOpen && (
                <div
                  ref={headerMenuRef}
                  className="absolute right-0 top-11 w-52 rounded-2xl bg-[#FFFCF9] dark:bg-[#241621] border border-[#EACFC2] dark:border-[#4A3343] shadow-xl py-1.5 z-50"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      openPhotoPicker();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-zono-ink dark:text-[#FDF7F2] hover:bg-[#F4E4E7] dark:hover:bg-[#32202E] flex items-center gap-2.5"
                  >
                    <ImagePlus className="w-4 h-4 text-[#743B50] dark:text-[#E598A5]" />
                    <span>Share Photo Moment</span>
                  </button>
                  {myMoments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setStoryViewer({ moments: myMoments, index: 0 });
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-zono-ink dark:text-[#FDF7F2] hover:bg-[#F4E4E7] dark:hover:bg-[#32202E] flex items-center gap-2.5"
                    >
                      <Eye className="w-4 h-4 text-[#743B50] dark:text-[#E598A5]" />
                      <span>My Moment ({myMoments.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <p className="mt-1.5 text-center text-xs text-zono-muted dark:text-[#E5C5CF]/85 px-4">
            Share your little moments with your special ones ♡
          </p>
        </header>

        {/* Horizontal Story Strip: Add Moment + My Moment + Contacts */}
        <section
          aria-label="Moment circles"
          className="relative z-10 w-full pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-1 pb-2"
        >
          <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar px-1.5 py-2">
            {/* Add Moment Circle */}
            <button
              type="button"
              onClick={openPhotoPicker}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] group"
            >
              <div className="w-[62px] h-[62px] rounded-full bg-[#743B50]/12 dark:bg-[#4B2336] border-2 border-[#B76E79] dark:border-[#D98296] flex items-center justify-center shadow-[0_0_16px_rgba(183,110,121,0.28)] group-active:scale-95 transition-transform">
                <Plus className="w-6 h-6 text-[#743B50] dark:text-[#FDF7F2]" />
              </div>
              <span className="text-[11px] font-medium text-zono-ink dark:text-[#F5E6EA] text-center leading-tight line-clamp-2">
                Add Moment
              </span>
            </button>

            {/* My Moment Circle */}
            <button
              type="button"
              onClick={() => {
                if (myMoments.length > 0) {
                  setStoryViewer({ moments: myMoments, index: 0 });
                } else {
                  openPhotoPicker();
                }
              }}
              className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] group"
            >
              <div
                className={`relative w-[62px] h-[62px] rounded-full p-[2.5px] transition-transform group-active:scale-95 ${
                  myMoments.length > 0
                    ? 'bg-gradient-to-tr from-[#743B50] via-[#B76E79] to-[#E6B3A5] shadow-[0_0_14px_rgba(183,110,121,0.35)]'
                    : 'border-2 border-dashed border-[#C7A6B0] dark:border-[#6A4A5B]'
                }`}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-[#FFFCF9] dark:bg-[#261823] flex items-center justify-center">
                  {myMoments[0]?.imageUrl ? (
                    <img
                      src={myMoments[0].imageUrl}
                      alt="My moment"
                      className="w-full h-full object-cover"
                    />
                  ) : currentUser?.avatar_url ? (
                    <ProfilePhoto
                      src={currentUser.avatar_url}
                      alt="My profile"
                      className="w-full h-full object-cover opacity-80"
                    />
                  ) : (
                    <Camera className="w-5 h-5 text-[#743B50] dark:text-[#D9A1AC]" />
                  )}
                </div>
                {myMoments.length > 0 && (
                  <span className="absolute -bottom-0.5 -right-0.5 px-1.5 py-0.5 rounded-full bg-[#743B50] text-[#FDF7F2] text-[9px] font-bold ring-2 ring-[#FDF7F2] dark:ring-[#190D16]">
                    {myMoments.length}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium text-zono-ink dark:text-[#F5E6EA] text-center leading-tight line-clamp-2">
                My Moment
              </span>
            </button>

            {/* Authorized Contacts Story Circles */}
            {contactStories.map((group) => {
              const firstUnviewedIdx = group.moments.findIndex((m) => !m.hasViewed);
              const startIndex = firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0;

              return (
                <button
                  key={group.userId}
                  type="button"
                  onClick={() => setStoryViewer({ moments: group.moments, index: startIndex })}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-[68px] group"
                >
                  <div
                    className={`relative w-[62px] h-[62px] rounded-full p-[2.5px] transition-transform group-active:scale-95 ${
                      group.hasUnviewed
                        ? 'bg-gradient-to-tr from-[#743B50] via-[#D96B84] to-[#F3B0B9] shadow-[0_0_14px_rgba(217,107,132,0.45)]'
                        : 'bg-[#D6C6CA] dark:bg-[#533F4D]'
                    }`}
                  >
                    <div className="w-full h-full rounded-full overflow-hidden border-2 border-[#FDF7F2] dark:border-[#190D16] bg-[#261823]">
                      {group.author.avatar_url ? (
                        <ProfilePhoto ownerId={group.userId} src={group.author.avatar_url} alt={group.author.display_name} className="w-full h-full object-cover" />
                      ) : (
                      <img
                        src={group.latestPhotoUrl}
                        alt={group.author.display_name}
                        className="w-full h-full object-cover"
                      />
                      )}
                    </div>
                    {group.hasUnviewed && (
                      <span className="absolute bottom-0 right-0.5 w-3 h-3 rounded-full bg-[#22C55E] ring-2 ring-[#FDF7F2] dark:ring-[#190D16]" />
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-zono-ink dark:text-[#F5E6EA] text-center leading-tight truncate w-full">
                    {group.author.display_name}
                    {group.isPartner ? ' ♡' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Vertical Feed: Recent Moments */}
        <main className="relative z-10 flex-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-24 space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-semibold text-zono-ink dark:text-[#FDF7F2]">
              Recent Moments
            </h2>
            <span className="text-[11px] text-zono-muted dark:text-[#D9B6C1]/80 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              24h ephemeral photos
            </span>
          </div>

          {pageError && (
            <div className="rounded-2xl bg-[#C93B52]/15 border border-[#C93B52]/30 px-4 py-3 text-xs text-[#C93B52] dark:text-[#FCA5A5]">
              {pageError}
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-72 rounded-[22px] bg-[#FFFAF7]/80 dark:bg-[#261823]/70 border border-[#EACFC2]/70 dark:border-[#4A3343]/60 animate-pulse"
                />
              ))}
            </div>
          ) : feed.length > 0 ? (
            <div className="space-y-3.5">
              {feed.map((moment) => (
                <article
                  key={moment.id}
                  className="rounded-[22px] p-3 bg-[#FFFAF7] dark:bg-[#261823] border border-[#EACFC2]/90 dark:border-[#4A3343]/80 shadow-[0_4px_18px_rgba(116,59,80,0.08)] space-y-2.5"
                >
                  {/* Author Header Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProfileAvatar
                        ownerId={moment.author?.id}
                        avatarUrl={moment.author.avatar_url}
                        name={moment.author.display_name}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-sm text-zono-ink dark:text-[#FDF7F2] truncate">
                            {moment.isOwner ? 'You' : moment.author.display_name}
                          </span>
                          {moment.isPartner && !moment.isOwner && (
                            <Heart className="w-3.5 h-3.5 text-[#B76E79] dark:text-[#E598A5] shrink-0" />
                          )}
                          {moment.isOwner && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#743B50]/12 dark:bg-[#743B50]/45 text-[#743B50] dark:text-[#F3B0B9] font-medium shrink-0">
                              {moment.audience === 'partner'
                                ? 'Partner only'
                                : moment.audience === 'selected'
                                ? 'Selected'
                                : 'Contacts'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zono-muted dark:text-[#D9B6C1]/80">
                          {formatRelativeMomentTime(moment.createdAt)}
                          {moment.isOwner ? ` · ${formatExpiryRemaining(moment.expiresAt)}` : ''}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setCardMenuMoment(moment)}
                      aria-label="Moment options"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-zono-muted hover:text-zono-ink dark:text-[#D9B6C1] hover:bg-[#F4E4E7] dark:hover:bg-[#342230] transition-colors shrink-0"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Photo Display + Overlay Caption & Heart */}
                  <div className="relative rounded-[18px] overflow-hidden bg-[#1D121B]">
                    <img
                      src={moment.imageUrl}
                      alt={moment.caption || `${moment.author.display_name} photo moment`}
                      loading="lazy"
                      onClick={() => {
                        markMomentViewed(moment);
                        setZoomMoment(moment);
                      }}
                      className="w-full max-h-[420px] min-h-[210px] object-cover cursor-zoom-in block"
                    />

                    {/* Bottom overlay for caption & heart reaction matching reference */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 px-3.5 pt-10 pb-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end justify-between gap-3">
                      <p className="text-sm font-medium text-white drop-shadow-sm line-clamp-2 flex-1">
                        {moment.caption || ''}
                      </p>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleHeart(moment);
                        }}
                        aria-label={moment.hasLiked ? 'Remove heart reaction' : 'Send heart reaction'}
                        className={`pointer-events-auto h-9 px-2.5 rounded-full backdrop-blur-md flex items-center gap-1.5 border transition-all active:scale-90 shrink-0 ${
                          moment.hasLiked
                            ? 'bg-[#C93B52] border-[#FCA5A5]/40 text-white'
                            : 'bg-black/45 border-white/25 text-white hover:bg-black/65'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${moment.hasLiked ? 'fill-current' : ''}`} />
                        {moment.reactionCount > 0 && (
                          <span className="text-xs font-bold">{moment.reactionCount}</span>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Owner quick bar for Views & Likes */}
                  {moment.isOwner && (
                    <div className="flex items-center justify-between px-1 pt-0.5 text-xs text-zono-muted dark:text-[#D9B6C1]/90">
                      <button
                        type="button"
                        onClick={() => setInsightsMoment(moment)}
                        className="flex items-center gap-2 font-medium hover:text-[#743B50] dark:hover:text-[#F3B0B9] transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {moment.viewers?.length || 0}{' '}
                          {(moment.viewers?.length || 0) === 1 ? 'viewer' : 'viewers'}
                        </span>
                        <span>·</span>
                        <Heart className="w-3.5 h-3.5 text-[#B76E79]" />
                        <span>{moment.reactionCount || 0}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMoment(moment)}
                        className="text-[#C93B52] hover:underline font-medium flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="py-14 px-6 text-center space-y-3 rounded-[24px] bg-[#FFFAF7]/80 dark:bg-[#261823]/75 border border-[#EACFC2]/80 dark:border-[#4A3343]/70">
              <div className="w-12 h-12 rounded-full bg-[#743B50]/12 dark:bg-[#743B50]/35 text-[#743B50] dark:text-[#E598A5] flex items-center justify-center mx-auto">
                <Camera className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-zono-ink dark:text-[#FDF7F2]">
                  No active moments yet
                </h3>
                <p className="text-xs text-zono-muted dark:text-[#D9B6C1]/85 max-w-xs mx-auto">
                  Share a photo snapshot from your day — it automatically disappears after 24 hours.
                </p>
              </div>
              <button
                type="button"
                onClick={openPhotoPicker}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#743B50] hover:bg-[#5E2E40] text-[#FDF7F2] text-xs font-semibold shadow-sm"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Add Photo Moment</span>
              </button>
            </div>
          )}
        </main>

        {/* Add Photo Moment Composer Modal */}
        {composerOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={closeComposer}
          >
            <div
              className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#4A3343] p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-serif font-semibold text-zono-ink dark:text-[#FDF7F2]">
                    Share Photo Moment
                  </h2>
                  <p className="text-[11px] text-zono-muted">Photos only · Auto-expires in 24 hours</p>
                </div>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={closeComposer}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-zono-muted hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {composerError && (
                <div className="rounded-2xl bg-[#C93B52]/12 border border-[#C93B52]/30 px-3.5 py-2.5 text-xs text-[#C93B52] dark:text-[#FCA5A5]">
                  {composerError}
                </div>
              )}

              {/* Photo Preview or Pick Zone */}
              {previewUrl ? (
                <div className="relative rounded-2xl overflow-hidden bg-black/90">
                  <img
                    src={previewUrl}
                    alt="Selected photo preview"
                    className="w-full max-h-64 object-contain mx-auto"
                  />
                  <button
                    type="button"
                    disabled={publishing}
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-full bg-black/70 text-white text-[11px] font-semibold border border-white/20"
                  >
                    Change Photo
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-10 rounded-2xl border-2 border-dashed border-[#D9B6C1] dark:border-[#5D3C4E] bg-[#FDF7F2] dark:bg-[#1A1319] flex flex-col items-center justify-center gap-2 hover:border-[#743B50] transition-colors"
                >
                  <ImagePlus className="w-8 h-8 text-[#743B50] dark:text-[#E598A5]" />
                  <span className="text-xs font-semibold text-zono-ink dark:text-[#FDF7F2]">
                    Choose JPEG, PNG, or WebP Photo
                  </span>
                  <span className="text-[11px] text-zono-muted">Videos are not allowed</span>
                </button>
              )}

              {/* Caption Input */}
              <div>
                <label className="block text-xs font-medium text-zono-ink dark:text-[#F5E6EA] mb-1">
                  Caption (optional)
                </label>
                <input
                  type="text"
                  maxLength={280}
                  disabled={publishing}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write a sweet caption..."
                  className="w-full rounded-2xl bg-[#FDF7F2] dark:bg-[#19151B] border border-[#EACFC2] dark:border-[#383039] px-3.5 py-2.5 text-sm text-zono-ink dark:text-[#FDF7F2] focus:outline-none focus:ring-2 focus:ring-[#743B50]"
                />
              </div>

              {/* Privacy Audience Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zono-ink dark:text-[#F5E6EA]">
                  Who can see this?
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={publishing}
                    onClick={() => setAudience('contacts')}
                    className={`py-2 px-2 rounded-xl text-[11px] font-semibold border flex flex-col items-center gap-1 transition-all ${
                      audience === 'contacts'
                        ? 'bg-[#743B50] text-[#FDF7F2] border-[#743B50]'
                        : 'bg-[#FDF7F2] dark:bg-[#19151B] border-[#EACFC2] dark:border-[#383039] text-zono-ink dark:text-[#E5D4DA]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>My contacts</span>
                  </button>

                  <button
                    type="button"
                    disabled={publishing || !partnerId}
                    onClick={() => setAudience('partner')}
                    className={`py-2 px-2 rounded-xl text-[11px] font-semibold border flex flex-col items-center gap-1 transition-all disabled:opacity-45 ${
                      audience === 'partner'
                        ? 'bg-[#743B50] text-[#FDF7F2] border-[#743B50]'
                        : 'bg-[#FDF7F2] dark:bg-[#19151B] border-[#EACFC2] dark:border-[#383039] text-zono-ink dark:text-[#E5D4DA]'
                    }`}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>Only partner</span>
                  </button>

                  <button
                    type="button"
                    disabled={publishing || authorizedContacts.length === 0}
                    onClick={() => setAudience('selected')}
                    className={`py-2 px-2 rounded-xl text-[11px] font-semibold border flex flex-col items-center gap-1 transition-all disabled:opacity-45 ${
                      audience === 'selected'
                        ? 'bg-[#743B50] text-[#FDF7F2] border-[#743B50]'
                        : 'bg-[#FDF7F2] dark:bg-[#19151B] border-[#EACFC2] dark:border-[#383039] text-zono-ink dark:text-[#E5D4DA]'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Selected</span>
                  </button>
                </div>

                {audience === 'selected' && authorizedContacts.length > 0 && (
                  <div className="max-h-32 overflow-y-auto rounded-2xl border border-[#EACFC2] dark:border-[#383039] p-2 space-y-1 bg-[#FDF7F2] dark:bg-[#19151B]">
                    {authorizedContacts.map((c) => {
                      const checked = selectedViewerIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setSelectedViewerIds((prev) =>
                              prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                            )
                          }
                          className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs ${
                            checked
                              ? 'bg-[#743B50]/15 text-[#743B50] dark:text-[#F3B0B9] font-semibold'
                              : 'text-zono-ink dark:text-[#E5D4DA] hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          <span className="truncate">
                            {c.display_name}
                            {c.isPartner ? ' ♡' : ''}
                          </span>
                          {checked && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {uploadProgress > 0 && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-[#EACFC2] dark:bg-[#383039] overflow-hidden">
                    <div
                      className="h-full bg-[#743B50] dark:bg-[#E598A5] transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-zono-muted text-right">{uploadProgress}%</p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={publishing}
                  onClick={closeComposer}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold text-zono-muted hover:bg-black/5 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedFile || publishing}
                  onClick={handlePublishMoment}
                  className="px-5 py-2.5 rounded-full bg-[#743B50] hover:bg-[#5E2E40] text-[#FDF7F2] text-xs font-bold shadow-sm disabled:opacity-45"
                >
                  {publishing ? 'Sharing...' : 'Share Moment'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Story Viewer Overlay (Circles Tap) */}
        {storyViewer && activeStoryMoment && (
          <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between select-none">
            {/* Top Progress Segments */}
            <div className="relative z-10 px-3 pt-[max(0.9rem,env(safe-area-inset-top))] space-y-2.5 bg-gradient-to-b from-black/75 to-transparent pb-6">
              <div className="flex items-center gap-1">
                {storyViewer.moments.map((m, idx) => (
                  <div key={m.id} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        idx <= storyViewer.index ? 'w-full bg-white' : 'w-0'
                      }`}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProfileAvatar
                    ownerId={activeStoryMoment.author?.id}
                    avatarUrl={activeStoryMoment.author.avatar_url}
                    name={activeStoryMoment.author.display_name}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {activeStoryMoment.isOwner ? 'My Moment' : activeStoryMoment.author.display_name}
                    </p>
                    <p className="text-[11px] text-white/75">
                      {formatRelativeMomentTime(activeStoryMoment.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {activeStoryMoment.isOwner && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMoment(activeStoryMoment)}
                      aria-label="Delete moment"
                      className="w-9 h-9 rounded-full bg-black/40 text-white hover:bg-[#C93B52] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setStoryViewer(null)}
                    aria-label="Close moment viewer"
                    className="w-9 h-9 rounded-full bg-black/40 text-white hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Center Uncropped Photo + Prev/Next Zones */}
            <div className="relative flex-1 flex items-center justify-center overflow-hidden">
              <img
                src={activeStoryMoment.imageUrl}
                alt={activeStoryMoment.caption || 'Moment photo'}
                className="max-h-full max-w-full object-contain"
              />

              <button
                type="button"
                aria-label="Previous moment"
                onClick={() =>
                  setStoryViewer((prev) =>
                    prev && prev.index > 0 ? { ...prev, index: prev.index - 1 } : prev
                  )
                }
                className="absolute inset-y-0 left-0 w-1/3 flex items-center justify-start pl-2 opacity-0 hover:opacity-100 transition-opacity"
              >
                {storyViewer.index > 0 && (
                  <span className="w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center">
                    <ChevronLeft className="w-5 h-5" />
                  </span>
                )}
              </button>

              <button
                type="button"
                aria-label="Next moment"
                onClick={() =>
                  setStoryViewer((prev) => {
                    if (!prev) return null;
                    if (prev.index + 1 < prev.moments.length) {
                      return { ...prev, index: prev.index + 1 };
                    }
                    return null;
                  })
                }
                className="absolute inset-y-0 right-0 w-2/3 flex items-center justify-end pr-2 opacity-0 hover:opacity-100 transition-opacity"
              >
                {storyViewer.index + 1 < storyViewer.moments.length && (
                  <span className="w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center">
                    <ChevronRight className="w-5 h-5" />
                  </span>
                )}
              </button>
            </div>

            {/* Bottom Caption & Heart / Owner Viewers Bar */}
            <div className="relative z-10 px-4 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/85 to-transparent flex items-end justify-between gap-3">
              <p className="text-sm text-white flex-1">
                {activeStoryMoment.caption || ''}
              </p>

              {activeStoryMoment.isOwner ? (
                <button
                  type="button"
                  onClick={() => setInsightsMoment(activeStoryMoment)}
                  className="px-3.5 py-2 rounded-full bg-white/15 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-2 shrink-0"
                >
                  <Eye className="w-4 h-4" />
                  <span>{activeStoryMoment.viewers?.length || 0} views</span>
                  <span>·</span>
                  <Heart className="w-3.5 h-3.5 fill-[#E598A5] text-[#E598A5]" />
                  <span>{activeStoryMoment.reactionCount || 0}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleToggleHeart(activeStoryMoment)}
                  className={`h-10 px-4 rounded-full flex items-center gap-1.5 border font-semibold text-xs shrink-0 ${
                    activeStoryMoment.hasLiked
                      ? 'bg-[#C93B52] border-[#FCA5A5]/40 text-white'
                      : 'bg-white/15 border-white/25 text-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${activeStoryMoment.hasLiked ? 'fill-current' : ''}`} />
                  <span>{activeStoryMoment.hasLiked ? 'Liked' : 'Heart'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Feed Card Three-Dot Options */}
        {cardMenuMoment && (
          <div
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
            onClick={() => setCardMenuMoment(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] p-4 shadow-2xl space-y-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => {
                  const m = cardMenuMoment;
                  setCardMenuMoment(null);
                  setZoomMoment(m);
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-zono-ink hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
              >
                <Eye className="w-4 h-4 text-[#743B50] dark:text-[#D9A1AC]" />
                <span>View Full Screen</span>
              </button>

              {cardMenuMoment.isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const m = cardMenuMoment;
                      setCardMenuMoment(null);
                      setInsightsMoment(m);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-zono-ink hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
                  >
                    <Users className="w-4 h-4 text-[#743B50] dark:text-[#D9A1AC]" />
                    <span>Viewers & Reactions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const m = cardMenuMoment;
                      setCardMenuMoment(null);
                      setConfirmDeleteMoment(m);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-sm font-semibold text-[#C93B52] hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Moment</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setCardMenuMoment(null)}
                className="w-full px-3.5 py-2.5 rounded-2xl text-sm font-medium text-zono-muted hover:bg-[#F4E4E7] dark:hover:bg-[#2B252D]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Owner Insights Sheet (Authorized Viewers + Heart Reactions) */}
        {insightsMoment && (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
            onClick={() => setInsightsMoment(null)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#FFFCF9] dark:bg-[#211D23] border border-[#EACFC2] dark:border-[#383039] p-5 shadow-2xl space-y-4 max-h-[80vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-zono-ink">Moment Activity</h3>
                <button
                  type="button"
                  onClick={() => setInsightsMoment(null)}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-zono-muted hover:bg-black/5"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-zono-muted uppercase tracking-wider">
                  Heart Reactions ({insightsMoment.reactionUsers?.length || 0})
                </p>
                {insightsMoment.reactionUsers && insightsMoment.reactionUsers.length > 0 ? (
                  <div className="space-y-1.5">
                    {insightsMoment.reactionUsers.map((u) => (
                      <div key={u.id} className="flex items-center gap-2.5 py-1">
                        <ProfileAvatar ownerId={u?.id} avatarUrl={u.avatar_url} name={u.display_name} size="xs" />
                        <span className="text-sm font-medium text-zono-ink flex-1 truncate">
                          {u.display_name}
                        </span>
                        <Heart className="w-4 h-4 text-[#C93B52] fill-current" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zono-muted">No heart reactions yet.</p>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#EACFC2]/70 dark:border-[#383039]">
                <p className="text-xs font-semibold text-zono-muted uppercase tracking-wider">
                  Viewed By ({insightsMoment.viewers?.length || 0})
                </p>
                {insightsMoment.viewers && insightsMoment.viewers.length > 0 ? (
                  <div className="space-y-1.5">
                    {insightsMoment.viewers.map((v) => (
                      <div key={v.userId} className="flex items-center justify-between gap-2 py-1">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ProfileAvatar
                            ownerId={v.profile?.id}
                            avatarUrl={v.profile.avatar_url}
                            name={v.profile.display_name}
                            size="xs"
                          />
                          <span className="text-sm font-medium text-zono-ink truncate">
                            {v.profile.display_name}
                          </span>
                        </div>
                        <span className="text-[11px] text-zono-muted shrink-0">
                          {formatRelativeMomentTime(v.viewedAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zono-muted">No views yet.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Full-Screen Pinch-to-Zoom Photo Modal (preserves exact feed scroll position) */}
        <ImageViewerModal
          isOpen={Boolean(zoomMoment)}
          imageUrl={zoomMoment?.imageUrl || ''}
          caption={zoomMoment?.caption || undefined}
          allowDownload={false}
          isFavorite={Boolean(zoomMoment?.hasLiked)}
          onToggleFavorite={zoomMoment ? () => handleToggleHeart(zoomMoment) : undefined}
          onClose={() => setZoomMoment(null)}
        />

        {/* Owner Delete Moment Confirmation Dialog */}
        <ConfirmDialog
          isOpen={Boolean(confirmDeleteMoment)}
          onClose={() => !deletingMoment && setConfirmDeleteMoment(null)}
          title="Delete this moment?"
          description="This photo moment will be permanently removed for everyone."
          actions={[
            {
              label: 'Cancel',
              variant: 'secondary',
              onClick: () => {
                if (!deletingMoment) setConfirmDeleteMoment(null);
              },
            },
            {
              label: deletingMoment ? 'Deleting...' : 'Delete',
              variant: 'danger',
              onClick: handleDeleteMoment,
            },
          ]}
        />
      </div>
    </DashboardLayout>
  );
}
