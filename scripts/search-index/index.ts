/**
 * 生成全站搜索索引。
 *
 *   npx tsx scripts/search-index/index.ts
 *
 * 读 `data/models.json`，写 `public/search-index.json` 和 `public/universe-map.json`。离线、确定性，
 * 与精灵图合成一样属于「由快照再生产的产物」，所以不进版本库，由 predev / prebuild 现做。
 *
 * 为什么是一个独立文件而不是内联进页面：导航条上的搜索框每一页都有，
 * 而索引大约几十 KB。内联进 580 个静态页面要多出几十兆磁盘、每次访问多几 KB 传输；
 * 做成一个按需拉取的静态文件，读者不点搜索就一个字节都不下载。
 */

import fs from 'node:fs';
import path from 'node:path';

import { buildSearchIndex } from '../../src/lib/search.ts';
import { loadSnapshot } from '../../src/lib/snapshot.ts';
import { buildUniverseData, buildUniverseMapData } from '../../src/lib/universe.ts';
import { asset } from '../../src/lib/asset.ts';

const ROOT = process.cwd();
const SNAPSHOT = path.join(ROOT, 'data', 'models.json');
const OUT = path.join(ROOT, 'public', 'search-index.json');

function main() {
  if (!fs.existsSync(SNAPSHOT)) {
    console.log('[search-index] 没有 data/models.json，跳过（先跑 npm run sync）');
    return;
  }

  const snapshot = loadSnapshot();
  const index = buildSearchIndex(snapshot);
  // 不缩进：这是给机器读的，缩进会让体积翻一倍
  const json = JSON.stringify(index);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, json);
  fs.writeFileSync(path.join(ROOT, 'public', 'status.json'), JSON.stringify({
    generatedAt: snapshot.generatedAt,
    builtAt: new Date().toISOString(),
    commit: process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA ?? null,
    sources: snapshot.sources,
    coverage: { models: snapshot.models.length, active: snapshot.models.filter((model) => !model.retiredAt).length, vendors: snapshot.vendors.length },
  }));

  // 与首页共用归一化后的快照，星图滚入视口时才下载完整筛选数据。
  const map = buildUniverseMapData(buildUniverseData(snapshot));
  fs.writeFileSync(path.join(ROOT, 'public', 'universe-map.json'), JSON.stringify(map));

  const currentSlugs = new Set(snapshot.models.map((model) => model.slug));
  const redirects: string[] = [];
  for (const alias of snapshot.aliases ?? []) {
    if (alias.fromSlug === alias.toSlug || currentSlugs.has(alias.fromSlug) || !currentSlugs.has(alias.toSlug)) continue;
    for (const prefix of ['/model/', '/universe/model/']) {
      const target = asset(`${prefix}${alias.toSlug}/`);
      const source = `${prefix}${alias.fromSlug}/`;
      const directory = path.join(ROOT, 'public', source);
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, 'index.html'), `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>模型档案已更名</title><link rel="canonical" href="https://models.1661688.xyz${target}"><meta http-equiv="refresh" content="0;url=${target}"><a href="${target}">前往模型档案</a><script>location.replace(${JSON.stringify(target)}+location.search+location.hash)</script></html>`);
      redirects.push(`${asset(source)} ${target} 301`);
    }
  }
  fs.writeFileSync(path.join(ROOT, 'public', '_redirects'), redirects.join('\n') + '\n');

  const kb = (Buffer.byteLength(json) / 1024).toFixed(1);
  console.log(
    `[search-index] ${index.models.length} 个模型 / ${index.vendors.length} 家厂商 -> public/search-index.json (${kb} KB)`,
  );
}

main();
