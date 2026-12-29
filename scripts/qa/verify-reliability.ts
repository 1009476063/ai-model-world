import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CACHE_DIR } from '../sync/config';
import { fetchWithCache, trackSource } from '../sync/lib/http';
import { validateSnapshot } from '../sync/validate';
import { buildSearchIndex, runSearch } from '../../src/lib/search';
import { loadSnapshot } from '../../src/lib/snapshot';
import { parsePicked } from '../../src/components/compare/storage';
import type { SourceStatus, WorldSnapshot } from '../../src/lib/types';

async function main() {
  const snapshot = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'data/models.json'), 'utf8'),
  ) as WorldSnapshot;
  const index = buildSearchIndex(loadSnapshot());
  const baseline = validateSnapshot(snapshot, snapshot);
  assert.equal(baseline.ok, true, baseline.failures.join('\n'));

  for (const source of [
    'models.dev',
    'epoch.ai',
    'openrouter',
    'vercel-gateway',
    'litellm',
    'livebench',
  ] as const) {
    const incomplete = structuredClone(snapshot);
    incomplete.sources[source] = { ok: false, fetchedAt: null, state: 'failed' };
    const result = validateSnapshot(incomplete, snapshot);
    assert.equal(result.ok, false, `${source} failure must reject the snapshot`);
    assert.ok(result.failures.some((failure) => failure.includes(`关键来源 ${source}`)));
  }

  const league = snapshot.benchmarks?.find(
    (item) =>
      snapshot.models.filter(
        (model) => !model.retiredAt && model.scores?.some((score) => score.league === item.id),
      ).length >= 5,
  );
  assert.ok(league, 'The fixture must contain a league with at least five models');
  const emptyLeague = structuredClone(snapshot);
  for (const model of emptyLeague.models) {
    model.scores = model.scores?.filter((score) => score.league !== league.id);
    model.coding = model.coding?.filter((score) => score.league !== league.id);
  }
  emptyLeague.benchmarks = emptyLeague.benchmarks?.filter((item) => item.id !== league.id);
  const coverageResult = validateSnapshot(emptyLeague, snapshot);
  assert.equal(coverageResult.ok, false, 'A previously covered league must not disappear silently');
  assert.ok(
    coverageResult.failures.some(
      (failure) => failure.includes(`榜单 ${league.id}::`) && failure.includes('归零'),
    ),
  );
  for (const model of index.models) assert.equal(runSearch(index, model.n).shortcuts.length, 0, model.n);
  assert.equal(runSearch(index, 'OpenAI').shortcuts.length, 0);
  assert.equal(runSearch(index, 'Qwen-VL Max').shortcuts.length, 0);
  assert.deepEqual(parsePicked('["a","a",null,"../bad","b","c","d","e"]'), ['b', 'c', 'd', 'e']);
  const url = `https://reliability.invalid/${process.pid}`;
  const file = path.join(
    CACHE_DIR,
    'http',
    crypto.createHash('sha256').update(url).digest('hex').slice(0, 24) + '.json',
  );
  const originalFetch = globalThis.fetch;
  const run = () =>
    trackSource(async () => {
      const response = await fetchWithCache(url, { retries: 0 });
      return { status: { ok: true, fetchedAt: null } as SourceStatus, response };
    });
  try {
    globalThis.fetch = async () => new Response('{"models":[1]}', { headers: { etag: 'v1' } });
    const network = await run();
    assert.equal(network.status.state, 'network');
    globalThis.fetch = async (_input, options) => {
      assert.equal((options?.headers as Record<string, string>)['if-none-match'], 'v1');
      return new Response(null, { status: 304 });
    };
    const verified = await run();
    assert.equal(verified.status.ok, true);
    assert.equal(verified.status.state, 'not-modified');
    assert.equal(verified.status.fetchedAt, network.status.fetchedAt);
    for (const status of [401, 403, 404]) {
      let attempts = 0;
      globalThis.fetch = async () => {
        attempts++;
        return new Response(null, { status });
      };
      await assert.rejects(() => fetchWithCache(url, { retries: 2 }), new RegExp(`HTTP ${status}`));
      assert.equal(attempts, 1, `HTTP ${status} must stop after its first response`);
    }
    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    const fallback = await run();
    assert.equal(fallback.response.notModified, false);
    assert.equal(fallback.status.ok, false);
    assert.equal(fallback.status.state, 'fallback');
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
    entry.verifiedAt = '2000-01-01T00:00:00.000Z';
    fs.writeFileSync(file, JSON.stringify(entry));
    await assert.rejects(run, /offline/);
    console.log(
      `Reliability verified, ${index.models.length} exact-name searches, 304, terminal HTTP failures, offline fallback, expired cache and snapshot rejection gates`,
    );
  } finally {
    globalThis.fetch = originalFetch;
    fs.rmSync(file, { force: true });
  }
}
void main();
