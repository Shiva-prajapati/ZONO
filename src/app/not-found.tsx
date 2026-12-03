import React from 'react';
import Link from 'next/link';
import { Heart, ArrowLeft, Home } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-6 text-center relative overflow-hidden">
      <div className="relative z-10 max-w-md space-y-6">
        <Logo size="lg" href="/" className="justify-center" />

        <div className="py-4">
          <h1 className="text-7xl font-black tracking-tighter text-[#073D2E] dark:text-[#00D563]">
            404
          </h1>
          <h2 className="text-xl font-bold text-zono-ink mt-2 flex items-center justify-center gap-1.5">
            <span>Space Not Found</span>
          </h2>
          <p className="text-xs text-zono-muted mt-2 leading-relaxed">
            The private connection or page you are looking for does not exist, has expired, or is restricted.
          </p>
        </div>

        <div className="flex justify-center gap-3">
          <Link
            href="/dashboard"
            className="neon-btn-primary px-6 py-3 rounded-full text-xs font-bold flex items-center gap-2 shadow-sm"
          >
            <Home className="w-4 h-4" />
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
