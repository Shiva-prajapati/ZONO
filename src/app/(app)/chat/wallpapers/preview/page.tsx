'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Heart,
  Loader2,
  Paperclip,
  Send,
  Shield,
  Smile,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { useConversations } from '@/lib/use-chat-queries';
import { useViewportLock } from '@/lib/use-viewport-lock';
import { chatService } from '@/lib/chat-service';
import { queryKeys } from '@/lib/query-provider';
import {
  findWallpaperPreset,
  getWallpaperContainerProps,
  persistCustomWallpaperUpload,
} from '@/lib/wallpapers';

function WallpaperPreviewContent() {
  useViewportLock(true);
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const conversationId = searchParams?.get('conversationId') || '';
  const wallpaperParam = searchParams?.get('wallpaper') || 'romantic-default';
  const isCustomPending = wallpaperParam === 'custom-pending';

  const { currentUser, updateSettings } = useAuth();
  const { resolvedTheme } = useTheme();
  const { data: conversations = [] } = useConversations(currentUser?.id);

  const [pendingCustomDataUrl, setPendingCustomDataUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isCustomPending || typeof window === 'undefined') return;
    const savedDraft = sessionStorage.getItem('zono_pending_custom_wp');
    if (savedDraft) {
      setPendingCustomDataUrl(savedDraft);
    } else {
      const q = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : '';
      router.replace(`/chat/wallpapers${q}`);
    }
  }, [isCustomPending, conversationId, router]);

  const activeConv = conversations.find((c) => c.id === conversationId) || null;
  const partner = activeConv?.other_user;
  const partnerName =
    activeConv?.partner_nickname || partner?.display_name || 'Your Partner';

  const preset = findWallpaperPreset(wallpaperParam);
  const { style: canvasStyle } = getWallpaperContainerProps(
    isCustomPending ? undefined : wallpaperParam,
    {
      isDarkTheme: resolvedTheme === 'dark',
      userId: currentUser?.id,
      conversationId: conversationId || undefined,
      overrideCustomUrl: pendingCustomDataUrl,
    }
  );

  const handleCancel = () => {
    if (typeof window !== 'undefined' && isCustomPending) {
      sessionStorage.removeItem('zono_pending_custom_wp');
    }
    const q = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : '';
    router.push(`/chat/wallpapers${q}`);
  };

  const handleApplyWallpaper = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      let targetWallpaperId = preset.id;

      if (isCustomPending) {
        if (!pendingCustomDataUrl) {
          throw new Error('Custom wallpaper preview expired. Please re-select an image.');
        }
        const uploaded = await persistCustomWallpaperUpload(
          pendingCustomDataUrl,
          conversationId || undefined
        );
        targetWallpaperId = uploaded.token;
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('zono_pending_custom_wp');
        }
      }

      if (conversationId) {
        await chatService.updateConversationPrefs(conversationId, {
          wallpaper: targetWallpaperId,
        });
        if (currentUser?.id) {
          queryClient.setQueryData(
            queryKeys.conversations(currentUser.id),
            (old: any) =>
              Array.isArray(old)
                ? old.map((c: any) =>
                    c.id === conversationId ? { ...c, wallpaper: targetWallpaperId } : c
                  )
                : old
          );
          queryClient.invalidateQueries({ queryKey: queryKeys.conversations(currentUser.id) });
        }
        router.push(`/chat/${conversationId}`);
      } else {
        await updateSettings({ chat_wallpaper: targetWallpaperId });
        router.push('/chat');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save wallpaper.');
      setSaving(false);
    }
  };

  return (
    <div
      style={{ ...canvasStyle, height: 'var(--zono-app-height, 100dvh)' }}
      className="w-full flex flex-col overflow-hidden overscroll-none relative"
    >
      {/* Sample Chat Header */}
      <header className="h-14 sm:h-16 px-3 sm:px-5 bg-[var(--zono-header-bg)] text-zono-ink border-b border-zono-border flex items-center justify-between gap-2 shrink-0 z-20 safe-top">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleCancel}
            className="p-1.5 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover shrink-0"
            aria-label="Back to wallpapers"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <ProfileAvatar
            ownerId={partner?.id}
            avatarUrl={partner?.avatar_url}
            name={partnerName}
            size="md"
            isOnline={true}
            showOnlineBadge={true}
            borderGradient={false}
          />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-zono-ink truncate leading-tight">
              {partnerName}
            </h2>
            <p className="text-[11px] text-zono-royalViolet font-semibold truncate">
              Preview · {isCustomPending ? 'Custom Photo' : preset.name}
            </p>
          </div>
        </div>

        <span className="px-2.5 py-1 rounded-full bg-zono-card border border-zono-border text-[10px] font-bold text-zono-muted shrink-0">
          Live Preview
        </span>
      </header>

      {/* Realistic Sample Conversation Stream */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3 sm:p-5 space-y-3 flex flex-col justify-end">
        <div className="flex justify-center my-1">
          <div className="px-3.5 py-1 rounded-full bg-zono-surface/90 border border-zono-border text-[11px] text-zono-muted flex items-center gap-1.5 shadow-sm">
            <Shield className="w-3 h-3 text-zono-royalViolet shrink-0" />
            <span>Private &amp; visible only to you</span>
          </div>
        </div>

        <div className="flex justify-center">
          <span className="px-3 py-1 rounded-full bg-zono-surface/90 border border-zono-border text-[10px] font-semibold text-zono-muted shadow-sm">
            Today
          </span>
        </div>

        {/* Sample Incoming Bubble */}
        <div className="flex flex-col items-start">
          <div className="max-w-[82%] sm:max-w-[68%] rounded-2xl rounded-tl-sm p-3 bubble-received shadow-md">
            <p className="text-sm leading-relaxed">
              Hey! Look how crisp our messages look on this backdrop ✨
            </p>
            <div className="flex justify-end text-[10px] opacity-65 mt-1">09:41 AM</div>
          </div>
        </div>

        {/* Sample Outgoing Bubble */}
        <div className="flex flex-col items-end">
          <div className="max-w-[82%] sm:max-w-[68%] rounded-2xl rounded-tr-sm p-3 bubble-sent shadow-md">
            <p className="text-sm leading-relaxed">
              So clean &amp; peaceful 💚 Every detail stays crystal clear!
            </p>
            <div className="flex items-center justify-end gap-1 text-[10px] bubble-sent-muted mt-1">
              <span>09:42 AM</span>
              <CheckCheck className="w-3.5 h-3.5 text-[#34B7F1]" />
            </div>
          </div>
        </div>

        {/* Sample Incoming Reaction Bubble */}
        <div className="flex flex-col items-start">
          <div className="max-w-[82%] sm:max-w-[68%] rounded-2xl rounded-tl-sm p-3 bubble-received shadow-md">
            <p className="text-sm leading-relaxed">
              Tap &ldquo;Set Wallpaper&rdquo; below to apply it anytime, or Cancel to keep your current one.
            </p>
            <div className="flex justify-end text-[10px] opacity-65 mt-1">09:43 AM</div>
          </div>
          <div className="mt-1 px-2 py-0.5 rounded-full bg-zono-surface border border-zono-border text-[11px] shadow-sm flex items-center gap-1">
            <span>❤️</span>
            <span className="text-[10px] font-bold text-zono-ink">1</span>
          </div>
        </div>

        {/* Sample Composer Strip Preview */}
        <div className="mt-2 p-2 px-3 rounded-2xl bg-zono-surface/90 border border-zono-border flex items-center gap-2 opacity-90 pointer-events-none select-none">
          <Smile className="w-4 h-4 text-zono-muted shrink-0" />
          <Paperclip className="w-4 h-4 text-zono-muted shrink-0" />
          <span className="flex-1 text-xs text-zono-muted truncate">Type a message...</span>
          <Heart className="w-4 h-4 text-zono-royalViolet shrink-0" />
          <div className="w-7 h-7 rounded-full neon-btn-primary flex items-center justify-center shrink-0">
            <Send className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Footer */}
      <footer className="bg-zono-surface/95 backdrop-blur-md border-t border-zono-border px-3 sm:px-5 py-3 safe-bottom shrink-0 z-20 space-y-2">
        {errorMsg && (
          <div className="p-2 rounded-xl bg-red-500/10 border border-red-500/30 text-[11px] text-red-500 text-center">
            {errorMsg}
          </div>
        )}
        <div className="max-w-lg mx-auto grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            data-testid="wallpaper-cancel-btn"
            className="py-2.5 px-4 rounded-2xl bg-zono-card border border-zono-border text-xs sm:text-sm font-bold text-zono-ink hover:bg-zono-cardHover flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            onClick={handleApplyWallpaper}
            disabled={saving}
            data-testid="wallpaper-apply-btn"
            className="neon-btn-primary py-2.5 px-4 rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Set Wallpaper</span>
              </>
            )}
          </button>
        </div>
      </footer>
    </div>
  );
}

export default function ChatWallpaperPreviewPage() {
  return (
    <DashboardLayout>
      <Suspense
        fallback={
          <div className="py-20 flex justify-center items-center">
            <div className="w-8 h-8 rounded-full border-2 border-[#743B50] dark:border-[#D9A1AC] border-t-transparent animate-spin" />
          </div>
        }
      >
        <WallpaperPreviewContent />
      </Suspense>
    </DashboardLayout>
  );
}
