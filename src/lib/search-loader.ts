import { asset } from './asset';
import type { SearchIndex } from './search';

export let cachedIndex: SearchIndex | null = null;
let inflight: Promise<SearchIndex | null> | null = null;

export function loadIndex(): Promise<SearchIndex | null> {
  if (cachedIndex) return Promise.resolve(cachedIndex);
  inflight ??= fetch(asset('/search-index.json'), { cache: 'no-cache', signal: AbortSignal.timeout(15000) })
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status));
      const index = await response.json() as SearchIndex;
      if (!Number.isFinite(Date.parse(index.generatedAt)) || !Array.isArray(index.models) || !Array.isArray(index.vendors)) {
        throw new Error('Invalid search index');
      }
      cachedIndex = index;
      return index;
    })
    .catch(() => null)
    .finally(() => { inflight = null; });
  return inflight;
}
