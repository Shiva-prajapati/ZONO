'use client';

import React, { Suspense, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ImagePlus,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { useConversations } from '@/lib/use-chat-queries';
import { chatService } from '@/lib/chat-service';
import { queryKeys } from '@/lib/query-provider';
import {
  WALLPAPER_PRESETS,
  getWallpaperContainerProps,
  isCustomWallpaperToken,
  normalizeWallpaperId,
  prepareCustomWallpaperDataUrl,
} from '@/lib/wallpapers';

function WallpaperGalleryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const conversationId = searchParams?.get('conversationId') || '';

  const { currentUser, settings, updateSettings } = useAuth();
  const { resolvedTheme } = useTheme();
  const { data: conversations = [] } = useConversations(currentUser?.id);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [processingUpload, setProcessingUpload] = useState(false);
  const [restoringDefault, setRestoringDefault] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeConv = conversations.find((c) => c.id === conversationId) || null;
  const rawActiveWallpaper =
    (conversationId ? activeConv?.wallpaper : settings.chat_wallpaper) ||
    settings.chat_wallpaper ||
    'romantic-default';

  const normalizedActive = normalizeWallpaperId(rawActiveWallpaper);
  const hasActiveCustom = isCustomWallpaperToken(rawActiveWallpaper);
  const isDarkTheme = resolvedTheme === 'dark';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setProcessingUpload(true);
    try {
      const dataUrl = await prepareCustomWallpaperDataUrl(file);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('zono_pending_custom_wp', dataUrl);
      }
      const query = new URLSearchParams();
      if (conversationId) query.set('conversationId', conversationId);
      query.set('wallpaper', 'custom-pending');
      router.push(`/chat/wallpapers/preview?${query.toString()}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to process image.');
    } finally {
      setProcessingUpload(false);
    }
  };

  const handleRestoreDefault = async () => {
    setErrorMsg(null);
    setRestoringDefault(true);
    try {
      if (conversationId) {
        await chatService.updateConversationPrefs(conversationId, {
          wallpaper: 'romantic-default',
        });
        if (currentUser?.id) {
          queryClient.invalidateQueries({ queryKey: queryKeys.conversations(currentUser.id) });
        }
        router.push(`/chat/${conversationId}`);
      } else {
        await updateSettings({ chat_wallpaper: 'romantic-default' });
        router.push('/chat');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reset wallpaper.');
    } finally {
      setRestoringDefault(false);
    }
  };

  const openPresetPreview = (presetId: string) => {
    const query = new URLSearchParams();
    if (conversationId) query.set('conversationId', conversationId);
    query.set('wallpaper', presetId);
    router.push(`/chat/wallpapers/preview?${query.toString()}`);
  };

  return (
    <div className="min-h-full w-full max-w-5xl mx-auto bg-zono-midnight text-zono-ink flex flex-col">
      {/* Top Sticky Navigation Bar */}
      <header className="sticky top-0 z-20 bg-zono-surface/95 backdrop-blur-md border-b border-zono-border px-3 sm:px-6 py-3 flex items-center justify-between gap-2 safe-top">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => router.push(conversationId ? `/chat/${conversationId}` : '/chat')}
            className="p-2 rounded-full text-zono-muted hover:text-zono-ink hover:bg-zono-cardHover shrink-0"
            aria-label="Back to chat"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-zono-ink truncate">
              Chat Wallpaper
            </h1>
            <p className="text-[11px] text-zono-muted truncate">
              {activeConv
                ? `Private background for chat with ${activeConv.partner_nickname || activeConv.other_user?.display_name || 'partner'}`
                : 'Choose a custom theme wallpaper'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRestoreDefault}
          disabled={restoringDefault || normalizedActive === 'romantic-default'}
          className="px-2.5 sm:px-3 py-1.5 rounded-full bg-zono-card border border-zono-border text-[11px] font-semibold text-zono-ink hover:border-[#743B50] dark:hover:border-[#B76E79] disabled:opacity-40 flex items-center gap-1.5 shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5 text-zono-royalViolet" />
          <span className="hidden min-[380px]:inline">Restore Default</span>
          <span className="min-[380px]:hidden">Reset</span>
        </button>
      </header>

      <div className="p-3 sm:p-6 space-y-5 pb-12">
        {errorMsg && (
          <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-500 font-medium">
            {errorMsg}
          </div>
        )}

        {/* Custom Upload Banner */}
        <section className="p-4 rounded-3xl bg-zono-surface border border-zono-border shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-zono-surfaceLight border border-[#B76E79]/35 flex items-center justify-center text-zono-royalViolet shrink-0">
              <ImagePlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-zono-ink flex items-center gap-1.5">
                <span>Upload Custom Photo</span>
                {hasActiveCustom && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[10px] font-bold">
                    Active
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zono-muted">
                Pick a photo from your device gallery to preview and set as your private backdrop.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
            data-testid="custom-wallpaper-input"
          />
          <button
            type="button"
            disabled={processingUpload}
            onClick={() => fileInputRef.current?.click()}
            className="neon-btn-primary px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{processingUpload ? 'Preparing preview...' : 'Choose Photo'}</span>
          </button>
        </section>

        {/* Active Custom Wallpaper Thumbnail (if currently set) */}
        {hasActiveCustom && (
          <section className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zono-muted px-1">
              Current Custom Wallpaper
            </h2>
            <div className="max-w-[200px] rounded-2xl overflow-hidden border-2 border-[#743B50] dark:border-[#B76E79] shadow-lg">
              <div
                className="aspect-[3/4] p-2.5 flex flex-col justify-between relative"
                style={
                  getWallpaperContainerProps(rawActiveWallpaper, {
                    isDarkTheme,
                    userId: currentUser?.id,
                    conversationId: conversationId || undefined,
                  }).style
                }
              >
                <span className="self-end px-2 py-0.5 rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[10px] font-bold flex items-center gap-1 shadow">
                  <Check className="w-3 h-3" />
                  <span>Active</span>
                </span>
                <div className="space-y-1.5">
                  <div className="w-3/4 px-2 py-1 rounded-xl bubble-received text-[10px] shadow">
                    My favorite photo ❤️
                  </div>
                  <div className="w-2/3 ml-auto px-2 py-1 rounded-xl bubble-sent text-[10px] shadow">
                    Saved for you
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Preset Gallery Grid (2 columns mobile, 3-4 desktop) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zono-muted flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-zono-royalViolet" />
              <span>Curated Collection ({WALLPAPER_PRESETS.length})</span>
            </h2>
            <span className="text-[11px] text-zono-muted">Tap to preview</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {WALLPAPER_PRESETS.map((preset) => {
              const isActive = !hasActiveCustom && normalizedActive === preset.id;
              const { style } = getWallpaperContainerProps(preset.id, { isDarkTheme });

              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`wallpaper-card-${preset.id}`}
                  onClick={() => openPresetPreview(preset.id)}
                  className={`group text-left rounded-2xl sm:rounded-3xl overflow-hidden border-2 transition-all bg-zono-surface shadow-sm hover:shadow-xl hover:-translate-y-0.5 flex flex-col min-w-0 ${
                    isActive
                      ? 'border-[#743B50] dark:border-[#B76E79] ring-2 ring-[#B76E79]/25'
                      : 'border-zono-border hover:border-[#B76E79]/50'
                  }`}
                >
                  {/* Visual Preview Thumbnail with Realistic Mini Bubbles */}
                  <div
                    className="w-full aspect-[4/5] p-2.5 sm:p-3 flex flex-col justify-between relative overflow-hidden"
                    style={style}
                  >
                    <div className="flex justify-end">
                      {isActive && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--zono-primary-green)] text-[var(--zono-primary-green-ink)] text-[10px] font-bold flex items-center gap-1 shadow-md">
                          <Check className="w-3 h-3" />
                          <span>Active</span>
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 w-full">
                      <div className="max-w-[85%] px-2 py-1 rounded-xl rounded-tl-sm bubble-received text-[10px] leading-tight shadow-sm truncate">
                        Good morning 💕
                      </div>
                      <div className="max-w-[85%] ml-auto px-2 py-1 rounded-xl rounded-tr-sm bubble-sent text-[10px] leading-tight shadow-sm truncate">
                        Love this vibe! ✨
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="p-2.5 sm:p-3 bg-zono-surface border-t border-zono-border/60 w-full min-w-0">
                    <div className="text-xs font-bold text-zono-ink truncate group-hover:text-zono-royalViolet transition-colors">
                      {preset.name}
                    </div>
                    <div className="text-[10px] text-zono-muted truncate mt-0.5">
                      {preset.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function ChatWallpapersPage() {
  return (
    <DashboardLayout>
      <Suspense
        fallback={
          <div className="py-20 flex justify-center items-center">
            <div className="w-8 h-8 rounded-full border-2 border-[#743B50] dark:border-[#D9A1AC] border-t-transparent animate-spin" />
          </div>
        }
      >
        <WallpaperGalleryContent />
      </Suspense>
    </DashboardLayout>
  );
}
