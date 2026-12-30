'use client';

import { useEffect, useState } from 'react';

export function SnapshotStatus({ generatedAt, partialSources }: { generatedAt: string; partialSources: string[] }) {
  const [now, setNow] = useState<number | null>(null);
  const timestamp = Date.parse(generatedAt);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const message = { type: 'model-world-ready', generatedAt };
    const allowed = new Set(['https://gucci.1661688.xyz', 'https://gucci-worker.1009476063.workers.dev']);
    const announce = (event: MessageEvent) => {
      if (event.source === window.parent && allowed.has(event.origin) && event.data?.type === 'model-world-ping') window.parent.postMessage(message, event.origin);
    };
    window.addEventListener('message', announce);
    if (window.parent !== window) for (const origin of allowed) window.parent.postMessage(message, origin);
    return () => window.removeEventListener('message', announce);
  }, [generatedAt]);
  const invalid = !Number.isFinite(timestamp) || (now != null && timestamp > now + 300000);
  const stale = now != null && now - timestamp > 86400000;
  const formatted = Number.isFinite(timestamp) ? new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'medium', hour12: false }).format(timestamp) : '时间无效';
  return <div className={`universe-snapshot-status ${stale || invalid ? 'is-stale' : ''}`} role="status">
    <span>快照更新时间 {formatted}（北京时间）</span>
    {invalid && <strong>快照时间异常，请核查数据状态。</strong>}
    {stale && <strong>数据已超过 24 小时，当前展示历史快照。</strong>}
    {partialSources.length > 0 && <span>部分来源待核验 · {partialSources.join('、')}</span>}
  </div>;
}
