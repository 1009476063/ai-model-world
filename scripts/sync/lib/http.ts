import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';

import { CACHE_DIR, HTTP } from '../config';
import { ensureDir, writeFileAtomic } from './fsx';
import { errorMessage, log } from './log';
import type { SourceStatus } from '../../../src/lib/types';

type Observation = { url: string; state: 'network' | 'not-modified' | 'fallback' | 'failed'; fetchedAt?: string; verifiedAt?: string; changedAt?: string; digest?: string; missing?: boolean };
const observations = new AsyncLocalStorage<Observation[]>();

export async function trackSource<T extends { status: SourceStatus }>(run: () => Promise<T>): Promise<T> {
  const entries: Observation[] = [];
  return observations.run(entries, async () => {
    const result = await run();
    const requests = { network: 0, notModified: 0, fallback: 0, failed: 0, missing: 0 };
    for (const entry of entries) {
      if (entry.state === 'not-modified') requests.notModified++;
      else requests[entry.state]++;
      if (entry.missing) requests.missing++;
    }
    const complete = entries.length > 0 && result.status.ok && requests.failed === 0 && requests.fallback === 0;
    const oldest = (key: 'fetchedAt' | 'verifiedAt' | 'changedAt') => entries.map((entry) => entry[key]).filter((value): value is string => Boolean(value)).sort()[0] ?? null;
    const digest = crypto.createHash('sha256').update(entries.map((entry) => `${entry.url}=${entry.digest ?? entry.state}`).sort().join('\n')).digest('hex');
    result.status = {
      ...result.status,
      ok: complete,
      state: complete ? (requests.network > 0 ? 'network' : 'not-modified') : requests.network + requests.notModified > 0 ? 'partial' : requests.fallback > 0 ? 'fallback' : 'failed',
      fetchedAt: oldest('fetchedAt'), verifiedAt: oldest('verifiedAt'), changedAt: oldest('changedAt'),
      requests, contentHash: digest,
      ...(!complete ? { note: `${result.status.note ?? ''} 网络 ${requests.network} / 304 ${requests.notModified} / 回退 ${requests.fallback} / 失败 ${requests.failed}（缺项 ${requests.missing}）`.trim() } : {}),
    };
    return result;
  });
}

export interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  /** 关掉 ETag 条件请求（例如二进制大文件想强制重取时）。 */
  noCache?: boolean;
  label?: string;
}

export interface FetchResult {
  body: Buffer;
  status: number;
  /** 命中 304、直接复用本地缓存体 */
  notModified: boolean;
  etag: string | null;
}

interface CacheEntry {
  url: string;
  etag: string | null;
  lastModified: string | null;
  bodyBase64: string;
  savedAt: string;
  verifiedAt?: string;
  changedAt?: string;
}

function cachePath(url: string): string {
  const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 24);
  return path.join(CACHE_DIR, 'http', `${hash}.json`);
}

function readCache(url: string): CacheEntry | null {
  const p = cachePath(url);
  if (!fs.existsSync(p)) return null;
  try {
    const entry = JSON.parse(fs.readFileSync(p, 'utf8')) as CacheEntry;
    return entry.url === url ? entry : null;
  } catch {
    return null;
  }
}

function writeCache(url: string, etag: string | null, lastModified: string | null, body: Buffer) {
  const previous = readCache(url);
  const now = new Date().toISOString();
  const entry: CacheEntry = {
    url,
    etag,
    lastModified,
    bodyBase64: body.toString('base64'),
    savedAt: now,
    verifiedAt: now,
    changedAt: previous?.bodyBase64 === body.toString('base64') ? previous.changedAt ?? previous.savedAt : now,
  };
  ensureDir(path.join(CACHE_DIR, 'http'));
  writeFileAtomic(cachePath(url), JSON.stringify(entry));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 带重试与 ETag 条件请求的抓取。
 * models.dev 的 api.json 有 4.4MB 且带 `etag` + `must-revalidate`，
 * 条件请求命中 304 时零流量，这是官方推荐的高频轮询方式。
 */
export async function fetchWithCache(url: string, opts: FetchOptions = {}): Promise<FetchResult> {
  const timeoutMs = opts.timeoutMs ?? HTTP.timeoutMs;
  const retries = opts.retries ?? HTTP.retries;
  const label = opts.label ?? url;
  const cached = opts.noCache ? null : readCache(url);
  let terminalStatus: number | null = null;

  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const headers: Record<string, string> = {
        'user-agent': HTTP.userAgent,
        accept: '*/*',
      };
      if (cached?.etag) headers['if-none-match'] = cached.etag;
      if (cached?.lastModified) headers['if-modified-since'] = cached.lastModified;

      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      });

      if (res.status === 304 && cached) {
        const now = new Date().toISOString();
        if (!cached.etag && !cached.lastModified) throw new Error('304 without conditional request');
        writeFileAtomic(cachePath(url), JSON.stringify({ ...cached, verifiedAt: now }));
        observations.getStore()?.push({ url, state: 'not-modified', fetchedAt: cached.savedAt, verifiedAt: now, changedAt: cached.changedAt ?? cached.savedAt, digest: crypto.createHash('sha256').update(cached.bodyBase64).digest('hex') });
        log.info(`${label} → 304 Not Modified（复用本地缓存 ${cached.bodyBase64.length} B64）`);
        return {
          body: Buffer.from(cached.bodyBase64, 'base64'),
          status: 304,
          notModified: true,
          etag: cached.etag,
        };
      }
      if (!res.ok) {
        if ([401, 403, 404].includes(res.status)) terminalStatus = res.status;
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const body = Buffer.from(await res.arrayBuffer());
      const etag = res.headers.get('etag');
      const lastModified = res.headers.get('last-modified');
      if (!opts.noCache) writeCache(url, etag, lastModified, body);
      const updated = opts.noCache ? null : readCache(url);
      const now = updated?.savedAt ?? new Date().toISOString();
      observations.getStore()?.push({ url, state: 'network', fetchedAt: now, verifiedAt: now, changedAt: updated?.changedAt ?? now, digest: crypto.createHash('sha256').update(body.toString('base64')).digest('hex') });
      log.info(`${label} → ${res.status} ${body.byteLength} bytes`);
      return { body, status: res.status, notModified: false, etag };
    } catch (err) {
      lastErr = err;
      if (terminalStatus != null) break;
      if (attempt < retries) {
        log.warn(`${label} 第 ${attempt + 1} 次失败：${errorMessage(err)}，${HTTP.retryDelayMs}ms 后重试`);
        await sleep(HTTP.retryDelayMs);
      }
    }
  }

  // 第一层容错：上游挂掉时优先用上一次成功抓到的正文，让管线继续跑完。
  if (terminalStatus == null && cached && Date.now() - Date.parse(cached.verifiedAt ?? cached.savedAt) <= HTTP.maxFallbackAgeMs) {
    observations.getStore()?.push({ url, state: 'fallback', fetchedAt: cached.savedAt, verifiedAt: cached.verifiedAt ?? cached.savedAt, changedAt: cached.changedAt ?? cached.savedAt, digest: crypto.createHash('sha256').update(cached.bodyBase64).digest('hex') });
    log.warn(`${label} 全部重试失败（${errorMessage(lastErr)}），回落到本地缓存快照`);
    return {
      body: Buffer.from(cached.bodyBase64, 'base64'),
      status: 0,
      notModified: false,
      etag: cached.etag,
    };
  }
  observations.getStore()?.push({ url, state: 'failed', missing: /HTTP (401|403|404)\b/.test(errorMessage(lastErr)) });
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<{
  data: T;
  fromCache: boolean;
}> {
  const res = await fetchWithCache(url, opts);
  return { data: JSON.parse(res.body.toString('utf8')) as T, fromCache: res.notModified };
}
