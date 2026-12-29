'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { notifyQueryChange } from './useUrlQuery';

/** Suspense 只包住无 UI 的订阅器，保留榜单预渲染 HTML。 */
export function QueryObserver() {
  const pathname = usePathname();
  const params = useSearchParams();
  useEffect(() => notifyQueryChange(), [pathname, params]);
  return null;
}
