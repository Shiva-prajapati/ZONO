import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/lib/theme-context';
import { PWAProvider } from '@/lib/pwa-context';
import { UpdateBanner } from '@/components/pwa/UpdateBanner';

const rawSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
const siteUrl = rawSiteUrl.startsWith('http') ? rawSiteUrl : `https://${rawSiteUrl}`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'ZONO — Your Space. Your People. Your Moments.',
  description: 'A little world, just for two. Private couple messaging, love notes, voice messages, and shared memories.',
  applicationName: 'ZONO',
  authors: [{ name: 'ZONO' }],
  keywords: ['ZONO', 'Private Messaging', 'Couple Chat', 'Moments', 'PWA'],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'ZONO',
  },
  icons: {
    icon: [
      { url: '/favicon-v2.ico', sizes: '32x32' },
      { url: '/icon-v2-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-v2-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon-v2.png', sizes: '180x180', type: 'image/png' },
    ],
    shortcut: '/favicon-v2.ico',
  },
  manifest: '/manifest.json',
  openGraph: {
    title: 'ZONO — Your Space. Your People. Your Moments.',
    description: 'A little world, just for two. Private couple messaging and shared moments.',
    url: siteUrl,
    siteName: 'ZONO',
    images: [
      {
        url: '/icon-v2-512.png',
        width: 512,
        height: 512,
        alt: 'ZONO Logo',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#FDF7F2',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

const themeInitScript = `
(function() {
  try {
    var pref = localStorage.getItem('zono_theme') || 'light';
    var resolved = pref === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : (pref === 'dark' ? 'dark' : 'light');
    var root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('theme-dark');
      root.classList.remove('theme-light');
    } else {
      root.classList.remove('theme-dark');
      root.classList.add('theme-light');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#141216' : '#FDF7F2');
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased min-h-screen w-full bg-zono-midnight text-zono-softWhite">
        <ThemeProvider>
          <PWAProvider>
            {children}
            <UpdateBanner />
          </PWAProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
