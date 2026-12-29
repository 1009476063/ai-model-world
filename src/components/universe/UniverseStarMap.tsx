'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { kindLabelOf, type UniverseMapData } from '@/lib/universe';
import { formatPrice } from '@/lib/format';
import { modelHref, UNIVERSE_ROUTES, vendorHref } from '@/lib/routes';
import { UniverseOrb } from './UniverseOrb';
import { UniverseStarfield } from './UniverseStarfield';

const fold = (text: string) => text.toLowerCase().replace(/[\s._\-/·]+/g, '');

export function UniverseStarMap({ data }: { data: UniverseMapData }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [region, setRegion] = useState('all');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [weights, setWeights] = useState('all');
  const [year, setYear] = useState('all');
  const [showRetired, setShowRetired] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const vendorById = useMemo(
    () => new Map(data.vendors.map((vendor) => [vendor.id, vendor])),
    [data.vendors],
  );
  const years = [
    ...new Set(data.models.flatMap((model) => (model.releaseDate ? [model.releaseDate.slice(0, 4)] : []))),
  ]
    .sort()
    .reverse();
  const filtered = useMemo(
    () =>
      data.models.filter((model) => {
        const vendor = vendorById.get(model.vendorId);
        if (!vendor || (!showRetired && model.retired)) return false;
        if (vendorFilter !== 'all' && vendor.id !== vendorFilter) return false;
        if (region !== 'all' && vendor.continent !== region) return false;
        if (kind === 'multimodal' && (model.kind === 'text' || model.kind === 'unknown')) return false;
        if (kind !== 'all' && kind !== 'multimodal' && model.kind !== kind) return false;
        if (weights === 'open' && model.openWeights !== true) return false;
        if (weights === 'closed' && model.openWeights !== false) return false;
        if (year !== 'all' && model.releaseDate?.slice(0, 4) !== year) return false;
        const labels = `${model.name} ${model.slug} ${vendor.name} ${vendor.nameZh} ${kindLabelOf(model.kind)} ${model.kind !== 'text' && model.kind !== 'unknown' ? '多模态' : ''} ${model.capabilities.join(' ')}`;
        return !query.trim() || fold(labels).includes(fold(query));
      }),
    [data.models, vendorById, showRetired, vendorFilter, region, kind, weights, year, query],
  );
  const groups = useMemo(
    () =>
      data.vendors
        .map((vendor) => ({
          vendor,
          models: filtered
            .filter((model) => model.vendorId === vendor.id)
            .sort((a, b) => (b.eci ?? -Infinity) - (a.eci ?? -Infinity) || a.name.localeCompare(b.name)),
        }))
        .filter((group) => group.models.length > 0),
    [data.vendors, filtered],
  );
  const pages = Math.max(1, Math.ceil(groups.length / 6));
  const currentPage = Math.min(page, pages - 1);
  const visible = groups.slice(currentPage * 6, currentPage * 6 + 6);
  const selected = data.models.find((model) => model.slug === selectedSlug);
  const selectedVendor = selected ? vendorById.get(selected.vendorId) : null;
  const reset = () => {
    setQuery('');
    setKind('all');
    setRegion('all');
    setVendorFilter('all');
    setWeights('all');
    setYear('all');
    setShowRetired(false);
    setShowAll(false);
    setPage(0);
    setZoom(1);
    setSelectedSlug(null);
  };
  return (
    <div className="universe-map-wrap">
      <div className="universe-map-toolbar">
        <label className="universe-search">
          <span className="sr-only">搜索全部模型、厂商或类型</span>
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            placeholder="搜索模型、厂商、多模态或语音"
          />
        </label>
        <div className="universe-map-foot-actions">
          <button
            type="button"
            onClick={() => setZoom((value) => Math.max(1, value - 0.2))}
            aria-label="缩小星图"
          >
            −
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((value) => Math.min(2, value + 0.2))}
            aria-label="放大星图"
          >
            ＋
          </button>
          <button type="button" onClick={reset}>
            重置
          </button>
        </div>
      </div>
      <div className="universe-map-filters" onChange={() => setPage(0)}>
        <label>
          类型
          <select aria-label="按能力类型筛选" value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="all">全部</option>
            <option value="multimodal">多模态</option>
            {[...new Set(data.models.map((model) => model.kind))].map((value) => (
              <option key={value} value={value}>
                {kindLabelOf(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          地区
          <select aria-label="按地区筛选" value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="all">全部</option>
            {[...new Set(data.vendors.map((vendor) => vendor.continent))].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          厂商
          <select
            aria-label="按厂商筛选"
            value={vendorFilter}
            onChange={(event) => setVendorFilter(event.target.value)}
          >
            <option value="all">全部</option>
            {data.vendors.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.nameZh}
              </option>
            ))}
          </select>
        </label>
        <label>
          权重
          <select
            aria-label="按权重筛选"
            value={weights}
            onChange={(event) => setWeights(event.target.value)}
          >
            <option value="all">全部</option>
            <option value="open">开放权重</option>
            <option value="closed">闭源</option>
          </select>
        </label>
        <label>
          年份
          <select aria-label="按发布年份筛选" value={year} onChange={(event) => setYear(event.target.value)}>
            <option value="all">全部</option>
            {years.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="universe-map-check">
          <input
            type="checkbox"
            checked={showRetired}
            onChange={(event) => setShowRetired(event.target.checked)}
          />
          含已退役
        </label>
        <span className="universe-map-filter-count" role="status">
          {groups.length} 个星系 · {filtered.length} 个天体
        </span>
      </div>
      <div className="universe-map universe-paged-map">
        <UniverseStarfield />
        <div className="universe-map-grid" />
        <div className="universe-map-scroll" tabIndex={0} aria-label="星图画布，放大后可滚动平移">
          <div
            className="universe-system-grid"
            style={{ width: `${zoom * 100}%`, minHeight: `${zoom * 520}px` }}
          >
            {visible.map(({ vendor, models }) => (
              <section
                key={vendor.id}
                className="universe-system-cell"
                style={{ ['--system-accent' as string]: vendor.accentColor }}
              >
                <Link className="universe-system-heading" href={vendorHref(UNIVERSE_ROUTES, vendor.id)}>
                  <span className="universe-system-disc" />
                  <strong>{vendor.name}</strong>
                  <small>{models.length} 个匹配天体</small>
                </Link>
                <div className="universe-orbit-nodes">
                  {(showAll ? models : models.slice(0, 4)).map((model) => (
                    <button
                      key={model.slug}
                      type="button"
                      className={`universe-model-node universe-spaced-node ${model.slug === selectedSlug ? 'is-selected' : ''}`}
                      aria-label={`${model.name}，${vendor.name}`}
                      onClick={() => setSelectedSlug(model.slug)}
                    >
                      <span style={{ opacity: 0.5 + (model.eciPercentile ?? 0) / 200 }}>
                        <UniverseOrb
                          model={model}
                          accent={vendor.accentColor}
                          size={28 + model.influence * 3}
                        />
                      </span>
                      <span>{model.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
      <div className="universe-map-foot">
        <span>亮度 = ECI 分位 · 大小 = 影响力</span>
        <div className="universe-map-foot-actions">
          <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
            上一组
          </button>
          <span>
            {currentPage + 1} / {pages}
          </span>
          <button type="button" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>
            下一组
          </button>
          <button type="button" onClick={() => setShowAll(!showAll)}>
            {showAll ? '收起代表天体' : '展开匹配天体'}
          </button>
        </div>
      </div>
      {selected && selectedVendor && (
        <aside className="universe-map-detail">
          <h3>{selected.name}</h3>
          <p>
            {selectedVendor.name} · {selected.eci == null ? 'ECI 未测' : `ECI ${selected.eci.toFixed(2)}`} ·{' '}
            {formatPrice(selected.price, 'zh')}
          </p>
          <Link href={modelHref(UNIVERSE_ROUTES, selected.slug)}>查看完整档案 ↗</Link>
        </aside>
      )}
      <details className="universe-map-matches">
        <summary>查看全部 {filtered.length} 个匹配模型</summary>
        <div>
          {filtered.map((model) => (
            <Link key={model.slug} href={modelHref(UNIVERSE_ROUTES, model.slug)}>
              {model.name}
              {model.retired ? ' · 已退役' : ''}
            </Link>
          ))}
        </div>
      </details>
    </div>
  );
}
