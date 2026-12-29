'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
export function notifyQueryChange() {
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

/**
 * 把组件状态同步到地址栏的 query，让筛选结果可以直接复制链接分享。
 *
 * 列表组件不直接调用 `useSearchParams`：在 `output: 'export'` 的静态导出下它会让整棵客户端子树
 * 退化成纯客户端渲染，首屏 HTML 里就没有榜单了。这里通过独立 QueryObserver 订阅路由变化，再读
 * `window.location`，写入走 `history.replaceState`——首屏仍是服务端预渲染的默认赛道，
 * 带参数访问时在水合后的第一帧切换过去。
 *
 * 服务端渲染阶段返回 null，调用方据此使用默认状态。
 */
export function useUrlQuery(): [
  URLSearchParams | null,
  (patch: Record<string, string | null>) => void,
] {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => null);
  const params = useMemo(() => search == null ? null : new URLSearchParams(search), [search]);

  const update = useCallback((patch: Record<string, string | null>) => {
      const next = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === '') next.delete(k);
        else next.set(k, v);
      }
      // 逗号在 query 里合法，不转义的链接（`?m=a,b`）分享出去才看得懂
      const qs = next.toString().replace(/%2C/gi, ',');
      const url = window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash;
      window.history.replaceState(window.history.state, '', url);
      notifyQueryChange();
  }, []);

  return [params, update];
}
