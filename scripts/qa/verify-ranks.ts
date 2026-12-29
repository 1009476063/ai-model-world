/** 离线核对所有在役名次、退役档案、编程来源及价格精度。 */
import { strict as assert } from 'node:assert';
import { serializeAllTable, serializeExplorer } from '../../src/components/leaderboard/serialize';
import { buildAptitudeScale } from '../../src/lib/aptitude';
import { buildCodingConsensus } from '../../src/lib/coding-consensus';
import { buildCompareData } from '../../src/lib/compare';
import { rankByEci } from '../../src/lib/derive';
import { formatPrice } from '../../src/lib/format';
import { allScoresOf, buildScorePools, rankInPool } from '../../src/lib/scores';
import { buildSearchIndex } from '../../src/lib/search';
import { loadSnapshot } from '../../src/lib/snapshot';
import type { BenchmarkScore, ModelRecord } from '../../src/lib/types';
import { buildUniverseData } from '../../src/lib/universe';

const snapshot = loadSnapshot();
const { models } = snapshot;
const active = models.filter((m) => !m.retiredAt && m.benchmarks.eci != null);
const ranks = rankByEci(models);
const index = new Map(buildSearchIndex(snapshot).models.map((m) => [m.s, m.r]));
const universe = new Map(buildUniverseData(snapshot).models.map((m) => [m.slug, m]));
const compare = buildCompareData(snapshot, new Set());
const table = serializeAllTable(snapshot);
const explorer = serializeExplorer(snapshot);
const pools = buildScorePools(models);
const aptitude = buildAptitudeScale(models);
const failures = new Map<string, number>();
function check(key: string, condition: boolean) {
  if (!condition) failures.set(key, (failures.get(key) ?? 0) + 1);
}

for (const [i, m] of models.entries()) {
  const score = m.benchmarks.eci;
  const rank = m.retiredAt || score == null ? null : 1 + active.filter((x) => x.benchmarks.eci! > score).length;
  const cmp = compare.models[i];
  check('ECI', (ranks.get(m.id) ?? null) === rank);
  check('搜索', index.get(m.slug) === rank);
  check('详情', universe.get(m.slug)?.eciRank === rank);
  check('对比', cmp.eciRank === rank);
  check('总表', table.rows[i].eciRank === rank);
  const smart = aptitude.rowOf(m).values.smart;
  check('能力条', rank == null ? smart.fill == null : smart.literal?.endsWith('#' + rank) === true);
  for (const [idx, value, , position] of cmp.scores) {
    const bench = compare.benches[idx];
    const pool = pools.get(bench.key)!;
    const participants = pool.filter((x) => !x.model.retiredAt);
    const better = participants.filter((x) => bench.higherIsBetter ? x.score.score > value : x.score.score < value);
    const expected = m.retiredAt ? null : better.length + 1;
    check('对比分项', position === expected && bench.n === participants.length);
    const detail = rankInPool(pool, value, bench.higherIsBetter);
    check('分项分母', detail.total === participants.length);
    if (!m.retiredAt) check('分项名次', detail.rank === expected);
    if (bench.key === 'eci::third-party') check('同页名次', rank === position && value === score);
  }
}

for (const track of explorer.tracks) {
  const participants = track.entries.filter((entry) => !explorer.models[entry.m].retired);
  for (const e of track.entries) {
    const better = participants.filter((other) => track.higherIsBetter ? other.v > e.v : other.v < e.v);
    const expected = explorer.models[e.m].retired ? null : better.length + 1;
    check('榜单同分及退役', 'r' in e && e.r === expected);
  }
}

for (const price of [0.0023, 0.04, 0.125, 3.47826087, 67.5, 150]) {
  const amount = formatPrice(price, 'zh').split(' ')[0];
  check('价格精度', Number(amount.slice(1)) === price);
}
check('极小正价', formatPrice(1e-12, 'zh').startsWith('<$0.00000001'));

// 一个榜仅在 scores，另一个仅在 coding。第三个榜跨数组重复，并有独立自报成绩。
const scoreFor = (league: string, score: number): BenchmarkScore => ({
  league, score, attribution: 'third-party', source: 'epoch.ai', unit: 'pct', sourceUrl: null,
});
const fixture: ModelRecord[] = [90, 90, 87, 75, 45, 99].map((score, i) => ({
  ...models[0], id: String(i), retiredAt: i === 5 ? '2026-01-01' : null,
  benchmarks: { ...models[0].benchmarks, eci: score },
  scores: [scoreFor('frontierswe', score), scoreFor('terminalbench', score)],
  coding: [scoreFor('swe_bench_verified', score), scoreFor('terminal_bench', score),
    { ...scoreFor('frontier_swe', 100), attribution: 'vendor-self-reported', source: 'models.dev' }],
}));
const coding = buildCodingConsensus(fixture);
check('同分并列', [...rankByEci(fixture).values()].join() === '1,1,3,4,5');
check('第三方多榜', coding(fixture[0])?.leagues === 3 && coding(fixture[5]) === null);
check('测量方分列', allScoresOf(fixture[0]).filter((s) => s.league === 'frontier_swe').length === 2);
check('最小样本', buildCodingConsensus(fixture.slice(1))(fixture[1]) === null);

console.log({ models: models.length, activeEci: active.length, tracks: explorer.tracks.length, failures: Object.fromEntries(failures) });
assert.equal(failures.size, 0);
