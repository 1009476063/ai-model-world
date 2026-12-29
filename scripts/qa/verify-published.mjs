import assert from 'node:assert/strict';
import fs from 'node:fs';

const snapshot = JSON.parse(fs.readFileSync('data/models.json', 'utf8'));
const base = (process.env.MODELS_PUBLIC_URL ?? 'https://models.1661688.xyz').replace(/\/$/, '');
const deadline = Date.now() + 12 * 60000;
let lastError;
while (Date.now() < deadline) {
  try {
    const response = await fetch(`${base}/status.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    assert.equal(response.status, 200);
    const status = await response.json();
    assert.ok(Date.parse(status.generatedAt) >= Date.parse(snapshot.generatedAt), '线上快照尚未发布');
    assert.ok(Date.now() - Date.parse(status.generatedAt) < 26 * 3600000, '线上快照过期');
    for (const name of ['models.dev', 'epoch.ai', 'livebench']) assert.equal(status.sources[name].ok, true, name);
    const [index, map, compare] = await Promise.all(['search-index.json', 'universe-map.json', 'compare-data.json'].map(async (name) => {
      const resource = await fetch(`${base}/${name}?v=${status.generatedAt}`, { signal: AbortSignal.timeout(30000) });
      assert.equal(resource.status, 200, name);
      return resource.json();
    }));
    for (const item of [index, map, compare]) assert.equal(item.generatedAt, status.generatedAt, '发布资源版本不一致');
    assert.equal(index.models.length, map.models.length);
    console.log(JSON.stringify({ base, generatedAt: status.generatedAt, coverage: status.coverage, verified: true }));
    process.exit(0);
  } catch (error) {
    lastError = error;
    console.log(`等待发布 ${error.message}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 30000));
}
throw lastError;
