import type { CSSProperties } from 'react';
import { getAccessToken } from '@/lib/api-fetch';

export interface WallpaperPreset {
  id: string;
  name: string;
  subtitle: string;
  /** Controls adaptive readability scrims so bubbles and UI stay sharp on every wallpaper */
  tone: 'adaptive' | 'light' | 'dark';
  previewSwatch: string;
  getStyle: (isDarkTheme: boolean) => CSSProperties;
}

const svgToDataUrl = (svg: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`;

// Crafted seamless inline SVG patterns (zero network latency, crisp at every DPI)
const HEARTS_PATTERN_LIGHT = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <path d="M24 31c-3.5-4.4-10.5-3.4-12.1 2-1.3 4.4 2.2 8.8 12.1 15.8 9.9-7 13.4-11.4 12.1-15.8-1.6-5.4-8.6-6.4-12.1-2z" fill="rgba(236,72,153,0.14)"/>
  <path d="M72 67c-2.6-3.3-7.8-2.5-9 1.5-1 3.3 1.7 6.5 9 11.7 7.3-5.2 10-8.4 9-11.7-1.2-4-6.4-4.8-9-1.5z" fill="rgba(244,63,94,0.12)"/>
  <circle cx="72" cy="24" r="2.2" fill="rgba(244,114,182,0.22)"/>
  <circle cx="24" cy="76" r="1.8" fill="rgba(168,85,247,0.18)"/>
</svg>`);

const HEARTS_PATTERN_DARK = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <path d="M24 31c-3.5-4.4-10.5-3.4-12.1 2-1.3 4.4 2.2 8.8 12.1 15.8 9.9-7 13.4-11.4 12.1-15.8-1.6-5.4-8.6-6.4-12.1-2z" fill="rgba(244,63,142,0.16)"/>
  <path d="M72 67c-2.6-3.3-7.8-2.5-9 1.5-1 3.3 1.7 6.5 9 11.7 7.3-5.2 10-8.4 9-11.7-1.2-4-6.4-4.8-9-1.5z" fill="rgba(192,132,252,0.14)"/>
  <circle cx="72" cy="24" r="2" fill="rgba(244,114,182,0.22)"/>
</svg>`);

const MOON_STARS_PATTERN = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140" viewBox="0 0 140 140">
  <path d="M36 28a14 14 0 1 0 14 19 11 11 0 1 1-14-19z" fill="rgba(253,224,71,0.38)"/>
  <path d="M106 86l2.4 5.2 5.6.8-4 4 1 5.5-5-2.6-5 2.6 1-5.5-4-4 5.6-.8z" fill="rgba(249,168,212,0.34)"/>
  <circle cx="24" cy="108" r="1.5" fill="rgba(255,255,255,0.45)"/>
  <circle cx="96" cy="28" r="1.8" fill="rgba(253,224,71,0.42)"/>
  <circle cx="66" cy="64" r="1.2" fill="rgba(216,180,254,0.45)"/>
  <circle cx="124" cy="48" r="1.3" fill="rgba(255,255,255,0.35)"/>
</svg>`);

const COUPLE_PATTERN = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <circle cx="34" cy="34" r="7" fill="none" stroke="rgba(244,63,142,0.24)" stroke-width="1.8"/>
  <circle cx="46" cy="34" r="7" fill="none" stroke="rgba(139,92,246,0.24)" stroke-width="1.8"/>
  <path d="M40 24c-2-2.4-6-1.9-6.9 1.1-.8 2.5 1.3 5 6.9 8.9 5.6-3.9 7.7-6.4 6.9-8.9-.9-3-4.9-3.5-6.9-1.1z" fill="rgba(244,63,142,0.22)"/>
  <rect x="86" y="84" width="30" height="20" rx="4" fill="none" stroke="rgba(236,72,153,0.22)" stroke-width="1.7"/>
  <path d="M86 87l15 10 15-10" fill="none" stroke="rgba(236,72,153,0.22)" stroke-width="1.7"/>
  <path d="M32 104c4-6 12-6 16 0" fill="none" stroke="rgba(168,85,247,0.2)" stroke-width="1.6" stroke-linecap="round"/>
  <circle cx="106" cy="30" r="2" fill="rgba(244,114,182,0.28)"/>
  <circle cx="26" cy="84" r="1.8" fill="rgba(139,92,246,0.24)"/>
</svg>`);

const FLORAL_PATTERN = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <g fill="rgba(236,72,153,0.16)">
    <ellipse cx="32" cy="24" rx="5" ry="9"/>
    <ellipse cx="32" cy="42" rx="5" ry="9"/>
    <ellipse cx="23" cy="33" rx="9" ry="5"/>
    <ellipse cx="41" cy="33" rx="9" ry="5"/>
  </g>
  <circle cx="32" cy="33" r="4" fill="rgba(251,191,36,0.28)"/>
  <g fill="rgba(168,85,247,0.14)">
    <ellipse cx="96" cy="84" rx="4" ry="8"/>
    <ellipse cx="96" cy="100" rx="4" ry="8"/>
    <ellipse cx="88" cy="92" rx="8" ry="4"/>
    <ellipse cx="104" cy="92" rx="8" ry="4"/>
  </g>
  <circle cx="96" cy="92" r="3.5" fill="rgba(244,114,182,0.28)"/>
  <path d="M84 30c8 2 14 8 16 16-8-2-14-8-16-16z" fill="rgba(16,185,129,0.15)"/>
  <path d="M22 96c8-2 15 2 18 9-8 2-15-2-18-9z" fill="rgba(16,185,129,0.15)"/>
</svg>`);

const CLOUDS_PATTERN = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120">
  <path d="M24 50h36a10 10 0 0 0 0-20 14 14 0 0 0-27-3 11 11 0 0 0-9 23z" fill="rgba(255,255,255,0.42)"/>
  <path d="M92 98h42a11 11 0 0 0 0-22 15 15 0 0 0-29-4 12 12 0 0 0-13 26z" fill="rgba(255,255,255,0.32)"/>
  <circle cx="126" cy="24" r="2" fill="rgba(244,114,182,0.3)"/>
  <circle cx="38" cy="92" r="1.6" fill="rgba(139,92,246,0.25)"/>
</svg>`);

const DARK_GOLD_HEARTS = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="110" height="110" viewBox="0 0 110 110">
  <path d="M28 38c-3.5-4.4-10.5-3.4-12.1 2-1.3 4.4 2.2 8.8 12.1 15.8 9.9-7 13.4-11.4 12.1-15.8-1.6-5.4-8.6-6.4-12.1-2z" fill="none" stroke="rgba(244,63,142,0.25)" stroke-width="1.5"/>
  <path d="M82 74c-2.5-3.1-7.5-2.4-8.6 1.4-1 3.1 1.6 6.2 8.6 11.2 7-5 9.6-8.1 8.6-11.2-1.1-3.8-6.1-4.5-8.6-1.4z" fill="rgba(251,191,36,0.16)"/>
  <circle cx="80" cy="24" r="1.5" fill="rgba(251,191,36,0.24)"/>
</svg>`);

const PASTEL_DOTS = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60">
  <circle cx="15" cy="15" r="1.5" fill="rgba(236,72,153,0.16)"/>
  <circle cx="45" cy="45" r="1.5" fill="rgba(139,92,246,0.16)"/>
</svg>`);

const ZONO_DOODLE_LIGHT = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180" fill="none" stroke="rgba(24,36,32,0.065)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
  <path d="M28 36c-3-3.8-9-2.8-10.3 1.8-1.1 3.8 1.9 7.5 10.3 13.4 8.4-5.9 11.4-9.6 10.3-13.4-1.3-4.6-7.3-5.6-10.3-1.8z"/>
  <path d="M98 22h24a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6h-13l-7 6v-6h-4a6 6 0 0 1-6-6V28a6 6 0 0 1 6-6z"/>
  <path d="M154 78a10 10 0 1 0 10 13 8 8 0 1 1-10-13z"/>
  <path d="M68 88l2 4.4 4.8.7-3.5 3.4.8 4.8-4.1-2.2-4.1 2.2.8-4.8-3.5-3.4 4.8-.7z"/>
  <path d="M24 128c-2.2-2.8-6.8-2.1-7.8 1.3-.8 2.8 1.4 5.6 7.8 10 6.4-4.4 8.6-7.2 7.8-10-1-3.4-5.6-4.1-7.8-1.3z"/>
  <rect x="86" y="132" width="22" height="15" rx="3.5"/>
  <path d="M86 135l11 7 11-7"/>
  <circle cx="144" cy="144" r="6"/>
  <path d="M141 144l2 2 4-4"/>
  <circle cx="52" cy="56" r="2"/>
  <circle cx="122" cy="86" r="1.8"/>
</svg>`);

const ZONO_DOODLE_DARK = svgToDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180" fill="none" stroke="rgba(233,237,239,0.055)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
  <path d="M28 36c-3-3.8-9-2.8-10.3 1.8-1.1 3.8 1.9 7.5 10.3 13.4 8.4-5.9 11.4-9.6 10.3-13.4-1.3-4.6-7.3-5.6-10.3-1.8z"/>
  <path d="M98 22h24a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6h-13l-7 6v-6h-4a6 6 0 0 1-6-6V28a6 6 0 0 1 6-6z"/>
  <path d="M154 78a10 10 0 1 0 10 13 8 8 0 1 1-10-13z"/>
  <path d="M68 88l2 4.4 4.8.7-3.5 3.4.8 4.8-4.1-2.2-4.1 2.2.8-4.8-3.5-3.4 4.8-.7z"/>
  <path d="M24 128c-2.2-2.8-6.8-2.1-7.8 1.3-.8 2.8 1.4 5.6 7.8 10 6.4-4.4 8.6-7.2 7.8-10-1-3.4-5.6-4.1-7.8-1.3z"/>
  <rect x="86" y="132" width="22" height="15" rx="3.5"/>
  <path d="M86 135l11 7 11-7"/>
  <circle cx="144" cy="144" r="6"/>
  <path d="M141 144l2 2 4-4"/>
  <circle cx="52" cy="56" r="2"/>
  <circle cx="122" cy="86" r="1.8"/>
</svg>`);

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: 'romantic-default',
    name: 'Romantic Sunset Dusk',
    subtitle: 'Warm sunset clouds & couple silhouette',
    tone: 'dark',
    previewSwatch: 'linear-gradient(155deg, #522E44 0%, #9E5A63 52%, #24131E 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#1A1118' : '#3E1E2B',
      backgroundImage: isDark
        ? 'linear-gradient(180deg, rgba(16, 10, 16, 0.42) 0%, rgba(18, 11, 18, 0.34) 52%, rgba(10, 6, 12, 0.56) 100%), url(/images/chat-sunset-couple-1080.webp)'
        : 'linear-gradient(180deg, rgba(44, 20, 32, 0.16) 0%, rgba(32, 14, 24, 0.12) 55%, rgba(20, 9, 16, 0.32) 100%), url(/images/chat-sunset-couple-1080.webp)',
      backgroundSize: '100% 100%, cover',
      backgroundPosition: 'center, left bottom',
      backgroundRepeat: 'no-repeat',
    }),
  },
  {
    id: 'twilight-sunset-lake',
    name: 'Twilight Sunset Lake',
    subtitle: 'Romantic sunset peaks & calm lake glow',
    tone: 'dark',
    previewSwatch: 'linear-gradient(135deg, #6B3349 0%, #D47E73 55%, #4B2133 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#141216' : '#522235',
      backgroundImage: isDark
        ? 'linear-gradient(180deg, rgba(20, 18, 22, 0.72) 0%, rgba(27, 24, 29, 0.78) 55%, rgba(20, 18, 22, 0.88) 100%), url(/images/chat-sunset-lake-1024.webp)'
        : 'linear-gradient(180deg, rgba(63, 28, 45, 0.16) 0%, rgba(116, 59, 80, 0.08) 52%, rgba(54, 22, 36, 0.22) 100%), url(/images/chat-sunset-lake-1024.webp)',
      backgroundSize: '100% 100%, cover',
      backgroundPosition: 'center, center bottom',
      backgroundRepeat: 'no-repeat',
    }),
  },
  {
    id: 'romantic-pink-hearts',
    name: 'Romantic Pink Hearts',
    subtitle: 'Floating rose hearts & blush aura',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(155deg, #FFE4F1 0%, #FAD0E4 55%, #FBCFE8 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#1D0E1F' : '#FFF0F6',
      backgroundImage: isDark
        ? `${HEARTS_PATTERN_DARK}, linear-gradient(160deg, rgba(240, 44, 155, 0.18) 0%, rgba(139, 43, 226, 0.22) 100%)`
        : `${HEARTS_PATTERN_LIGHT}, linear-gradient(160deg, #FFF0F6 0%, #FFE1EF 55%, #FDF2F8 100%)`,
      backgroundSize: '96px 96px, 100% 100%',
    }),
  },
  {
    id: 'soft-rose-gradient',
    name: 'Soft Rose Gradient',
    subtitle: 'Silky champagne & rose petal glow',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(155deg, #FCE7F3 0%, #FFE4E6 55%, #F3E8FF 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#1A0F24' : '#FFF1F5',
      backgroundImage: isDark
        ? 'radial-gradient(circle at 15% 20%, rgba(244, 63, 94, 0.24) 0%, transparent 48%), radial-gradient(circle at 85% 75%, rgba(236, 72, 153, 0.22) 0%, transparent 50%), linear-gradient(165deg, #1E1025 0%, #140D22 100%)'
        : 'radial-gradient(circle at 20% 25%, rgba(244, 63, 94, 0.18) 0%, transparent 45%), radial-gradient(circle at 82% 72%, rgba(236, 72, 153, 0.16) 0%, transparent 45%), linear-gradient(160deg, #FFF5F8 0%, #FFE4ED 50%, #FCE7F3 100%)',
    }),
  },
  {
    id: 'lavender-love',
    name: 'Lavender Love',
    subtitle: 'Dreamy lilac mist & soft plum',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(155deg, #EDE9FE 0%, #E0E7FF 50%, #FCE7F3 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#17112E' : '#F6F2FF',
      backgroundImage: isDark
        ? `${HEARTS_PATTERN_DARK}, linear-gradient(160deg, #1B1235 0%, #24143B 55%, #120D24 100%)`
        : `${PASTEL_DOTS}, linear-gradient(155deg, #F3EDFF 0%, #EDE9FE 48%, #FCE7F3 100%)`,
      backgroundSize: isDark ? '96px 96px, 100% 100%' : '60px 60px, 100% 100%',
    }),
  },
  {
    id: 'midnight-dark',
    name: 'Midnight Dark',
    subtitle: 'Velvety obsidian indigo sky',
    tone: 'dark',
    previewSwatch: 'linear-gradient(160deg, #090614 0%, #171033 55%, #1F123B 100%)',
    getStyle: () => ({
      backgroundColor: '#0A0716',
      backgroundImage:
        'radial-gradient(circle at 20% 20%, rgba(124, 58, 237, 0.28) 0%, transparent 46%), radial-gradient(circle at 85% 82%, rgba(236, 72, 153, 0.22) 0%, transparent 46%), linear-gradient(170deg, #090614 0%, #140E29 60%, #0C091A 100%)',
    }),
  },
  {
    id: 'moon-stars',
    name: 'Moon and Stars',
    subtitle: 'Crescent moon & golden constellations',
    tone: 'dark',
    previewSwatch: 'linear-gradient(160deg, #0D0B21 0%, #1E1745 55%, #2D184A 100%)',
    getStyle: () => ({
      backgroundColor: '#0E0A22',
      backgroundImage: `${MOON_STARS_PATTERN}, linear-gradient(165deg, #0C091F 0%, #19133B 55%, #281442 100%)`,
      backgroundSize: '140px 140px, 100% 100%',
    }),
  },
  {
    id: 'beautiful-sunset',
    name: 'Beautiful Sunset',
    subtitle: 'Warm apricot, rose & violet dusk',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(160deg, #FED7AA 0%, #FBCFE8 52%, #DDD6FE 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#241226' : '#FFF2EC',
      backgroundImage: isDark
        ? 'radial-gradient(circle at 50% 15%, rgba(251, 146, 60, 0.28) 0%, transparent 50%), linear-gradient(170deg, #2B1325 0%, #241033 55%, #120B21 100%)'
        : 'radial-gradient(circle at 50% 12%, rgba(251, 146, 60, 0.26) 0%, transparent 50%), linear-gradient(170deg, #FFEDD5 0%, #FCE7F3 52%, #EDE9FE 100%)',
    }),
  },
  {
    id: 'minimal-pastel',
    name: 'Minimal Pastel',
    subtitle: 'Ultra-clean peach, mint & silk shimmer',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(155deg, #ECFEFF 0%, #FDF2F8 55%, #FEF3C7 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#141328' : '#F9FAFB',
      backgroundImage: isDark
        ? `${PASTEL_DOTS}, linear-gradient(160deg, #16182E 0%, #1F1530 55%, #151126 100%)`
        : `${PASTEL_DOTS}, linear-gradient(155deg, #F0FDF9 0%, #FDF2F8 52%, #FFF7ED 100%)`,
      backgroundSize: '60px 60px, 100% 100%',
    }),
  },
  {
    id: 'cute-couple',
    name: 'Cute Couple Illustration',
    subtitle: 'Twin rings, love letters & hearts',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(155deg, #FFE4EC 0%, #F5EBFF 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#1B112B' : '#FFF4F8',
      backgroundImage: isDark
        ? `${COUPLE_PATTERN}, linear-gradient(160deg, #1D102C 0%, #251336 100%)`
        : `${COUPLE_PATTERN}, linear-gradient(160deg, #FFF5F9 0%, #F7ECFF 100%)`,
      backgroundSize: '144px 144px, 100% 100%',
    }),
  },
  {
    id: 'aesthetic-floral',
    name: 'Aesthetic Floral',
    subtitle: 'Delicate pressed blossoms & petals',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(155deg, #FFF1F2 0%, #FCE7F3 50%, #ECFDF5 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#1A1125' : '#FFF7FA',
      backgroundImage: isDark
        ? `${FLORAL_PATTERN}, linear-gradient(160deg, #1B1026 0%, #17162E 100%)`
        : `${FLORAL_PATTERN}, linear-gradient(155deg, #FFF5F7 0%, #FCE7F3 55%, #F0FDF4 100%)`,
      backgroundSize: '128px 128px, 100% 100%',
    }),
  },
  {
    id: 'dreamy-clouds',
    name: 'Dreamy Clouds',
    subtitle: 'Cotton-candy dusk & floating clouds',
    tone: 'adaptive',
    previewSwatch: 'linear-gradient(180deg, #DBEAFE 0%, #FCE7F3 58%, #EDE9FE 100%)',
    getStyle: (isDark) => ({
      backgroundColor: isDark ? '#141530' : '#EFF6FF',
      backgroundImage: isDark
        ? `${CLOUDS_PATTERN}, linear-gradient(180deg, #131636 0%, #23163B 60%, #19102C 100%)`
        : `${CLOUDS_PATTERN}, linear-gradient(180deg, #E0F2FE 0%, #FCE7F3 58%, #F3E8FF 100%)`,
      backgroundSize: '160px 120px, 100% 100%',
    }),
  },
  {
    id: 'elegant-dark-hearts',
    name: 'Elegant Dark Hearts',
    subtitle: 'Luxury plum velvet & rose gold filigree',
    tone: 'dark',
    previewSwatch: 'linear-gradient(160deg, #1F0B1D 0%, #2A1034 55%, #12081B 100%)',
    getStyle: () => ({
      backgroundColor: '#190A1F',
      backgroundImage: `${DARK_GOLD_HEARTS}, linear-gradient(160deg, #210A1F 0%, #2B1038 55%, #12081A 100%)`,
      backgroundSize: '110px 110px, 100% 100%',
    }),
  },
];

// Map legacy saved wallpaper IDs seamlessly to our curated 12 presets
const LEGACY_WALLPAPER_ALIAS: Record<string, string> = {
  'rose-petals': 'soft-rose-gradient',
  'starlit-night': 'moon-stars',
  'soft-lavender': 'lavender-love',
  'warm-sunset': 'beautiful-sunset',
  'velvet-hearts': 'elegant-dark-hearts',
};

export function normalizeWallpaperId(id?: string | null): string {
  if (!id) return 'romantic-default';
  return LEGACY_WALLPAPER_ALIAS[id] || id;
}

export function findWallpaperPreset(id?: string | null): WallpaperPreset {
  const normalized = normalizeWallpaperId(id);
  return WALLPAPER_PRESETS.find((w) => w.id === normalized) || WALLPAPER_PRESETS[0];
}

export function isCustomWallpaperToken(value?: string | null): boolean {
  return Boolean(value && (value.startsWith('cw:') || value.startsWith('http') || value.startsWith('data:')));
}

export function resolveCustomWallpaperUrl(
  token: string,
  options?: { userId?: string; conversationId?: string }
): string | null {
  if (!token) return null;
  if (token.startsWith('http') || token.startsWith('data:')) return token;

  if (token.startsWith('cw:')) {
    const scope = options?.conversationId || 'global';
    if (typeof window !== 'undefined') {
      const cached =
        localStorage.getItem(`zono_custom_wp_${scope}_${token}`) ||
        localStorage.getItem(`zono_custom_wp_global_${token}`);
      if (cached) return cached;
    }

    const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (baseUrl && options?.userId) {
      return `${baseUrl}/storage/v1/object/public/avatars/user_${options.userId}/wp_${scope}.jpg?v=${encodeURIComponent(token)}`;
    }
  }
  return null;
}

/**
 * Computes exact container CSS style + tone for any preset OR custom uploaded wallpaper.
 */
export function getWallpaperContainerProps(
  wallpaperId: string | null | undefined,
  options: {
    isDarkTheme: boolean;
    userId?: string;
    conversationId?: string;
    overrideCustomUrl?: string | null;
  }
): { style: CSSProperties; isCustomImage: boolean; isDarkBackdrop: boolean } {
  if (options.overrideCustomUrl) {
    return {
      isCustomImage: true,
      isDarkBackdrop: true,
      style: {
        backgroundColor: '#0D091C',
        backgroundImage: `linear-gradient(rgba(12, 8, 22, 0.32), rgba(12, 8, 22, 0.32)), url("${options.overrideCustomUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      },
    };
  }

  if (isCustomWallpaperToken(wallpaperId)) {
    const url = resolveCustomWallpaperUrl(wallpaperId!, options);
    if (url) {
      return {
        isCustomImage: true,
        isDarkBackdrop: true,
        style: {
          backgroundColor: '#0D091C',
          backgroundImage: `linear-gradient(rgba(12, 8, 22, 0.32), rgba(12, 8, 22, 0.32)), url("${url}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        },
      };
    }
  }

  const preset = findWallpaperPreset(wallpaperId);
  const isDarkBackdrop = preset.tone === 'dark' || (preset.tone === 'adaptive' && options.isDarkTheme);
  return {
    isCustomImage: false,
    isDarkBackdrop,
    style: preset.getStyle(options.isDarkTheme),
  };
}

/**
 * Compresses an uploaded photo on client into a crisp <=1600px JPEG Data URL for safe draft preview
 * without touching cloud storage until the user confirms "Set Wallpaper".
 */
export async function prepareCustomWallpaperDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const maxDim = 1440;
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads compressed custom wallpaper Data URL to Supabase Storage under deterministic path
 * `user_<id>/wp_<scope>.jpg` and returns a <=15-char version token compatible with VARCHAR(40).
 */
export async function persistCustomWallpaperUpload(
  dataUrl: string,
  conversationId?: string
): Promise<{ token: string; url: string }> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const file = new File([blob], 'wallpaper.jpg', { type: 'image/jpeg' });
  const scope = conversationId || 'global';

  const token = await getAccessToken();
  if (!token) {
    throw new Error('Authentication required to save wallpaper');
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('bucket', 'avatars');
  formData.append('wallpaperScope', scope);

  const uploadRes = await fetch('/api/media/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  const json = await uploadRes.json();
  if (!uploadRes.ok || !json.url) {
    throw new Error(json.error || 'Failed to upload wallpaper');
  }

  const shortToken = `cw:${Date.now().toString(36)}`;
  const bustedUrl = `${json.url}${json.url.includes('?') ? '&' : '?'}v=${encodeURIComponent(shortToken)}`;

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(`zono_custom_wp_${scope}_${shortToken}`, bustedUrl);
    } catch {}
  }

  return { token: shortToken, url: bustedUrl };
}
