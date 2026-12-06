import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  compress: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['lucide-react', '@supabase/supabase-js'],
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      // Replace Next's legacy ES2019-ES2022 polyfill module cleanly for modern Chrome/iOS 15.4+ targets
      config.resolve.alias['../build/polyfills/polyfill-module'] = path.resolve(
        __dirname,
        'src/lib/modern-polyfills.ts'
      );
      config.resolve.alias['next/dist/build/polyfills/polyfill-module'] = path.resolve(
        __dirname,
        'src/lib/modern-polyfills.ts'
      );
    }
    return config;
  },
  async headers() {
    return [
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/sounds/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/:icon(favicon\\.ico|favicon-v2\\.ico|icon\\.png|icon-192\\.png|icon-v2-192\\.png|icon-v2-512\\.png|apple-touch-icon\\.png|apple-touch-icon-v2\\.png|badge-96\\.png|icon-maskable-192\\.png|icon-maskable-512\\.png|icon-v2-maskable-192\\.png|icon-v2-maskable-512\\.png)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
