'use client';

import { useEffect, useRef, useState } from 'react';
import { asset } from '@/lib/asset';
import type { UniverseMapData } from '@/lib/universe';
import { UniverseStarMap } from './UniverseStarMap';

export function UniverseMapLoader({ generatedAt }: { generatedAt: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<UniverseMapData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void fetch(asset(`/universe-map.json?version=${encodeURIComponent(generatedAt)}`), { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) })
        .then(async (response) => {
          if (!response.ok) throw new Error(String(response.status));
          const value = await response.json() as UniverseMapData;
          if (value.generatedAt !== generatedAt || !Array.isArray(value.models) || !Array.isArray(value.vendors)) throw new Error('Map version mismatch');
          setData(value);
        }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    }, { rootMargin: '300px' });
    if (container.current) observer.observe(container.current);
    return () => { controller.abort(); observer.disconnect(); };
  }, [generatedAt, attempt]);
  return <div ref={container} style={{ minHeight: 560 }}>
    {data ? <UniverseStarMap data={data} /> : <p role="status">{failed ? '星图加载失败' : '正在载入星图…'} {failed && <button type="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>重试</button>}</p>}
  </div>;
}
