'use client';

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';

const LazyCallOverlay = lazy(() =>
  import('@/components/call/CallOverlay').then((m) => ({ default: m.CallOverlay }))
);

export function AppCallOverlay() {
  const { isAuthenticated } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !isAuthenticated) return null;

  return (
    <Suspense fallback={null}>
      <LazyCallOverlay />
    </Suspense>
  );
}
