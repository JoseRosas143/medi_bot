'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export function InboxRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !document.activeElement?.matches('textarea, input, select')) {
        router.refresh();
      }
    }, 12_000);
    return () => window.clearInterval(refresh);
  }, [router]);
  return null;
}
