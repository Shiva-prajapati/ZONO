import React from 'react';
import Link from 'next/link';
import { Heart, ArrowLeft, Home } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-6 text-center relative overflow-hidden">
      {/* Background glow effects */}
      <div className="absolute top-1/3 left-1/4 w-80 h-80 bg-zono-royalViolet/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/3 right-1/4 w-80 h-80 bg-zono-neonPink/20 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 max-w-md space-y-6">
        <Logo size="lg" href="/" className="justify-center" />

        <div className="py-4">
          <h1 className="text-8xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-purple-400 via-pink-500 to-purple-600 drop-shadow-[0_0_25px_rgba(240,44,155,0.4)]">
            404
          </h1>
          <h2 className="text-xl font-bold text-zono-ink mt-2 flex items-center justify-center gap-1.5">
            <span>Space Not Found</span>
            <Heart className="w-4 h-4 text-zono-neonPink fill-current" />
          </h2>
          <p className="text-xs text-zono-muted mt-2 leading-relaxed">
            The private connection or page you are looking for does not exist, has expired, or is restricted.
          </p>
        </div>

        <div className="flex justify-center gap-3">
          <Link
            href="/dashboard"
            className="neon-btn-primary px-6 py-3 rounded-full text-xs font-bold text-white flex items-center gap-2 shadow-lg"
          >
            <Home className="w-4 h-4" />
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
