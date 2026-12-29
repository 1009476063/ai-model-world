import { UniversePageHeader } from '@/components/universe/UniversePageHeader';
import { loadSnapshot } from '@/lib/snapshot';
import { SnapshotStatus } from '@/components/universe/SnapshotStatus';
import '../universe.css';

export const metadata = { title: '数据与素材署名' };

export default function UniverseCreditsPage() {
  const snapshot = loadSnapshot();
  return (
    <main className="universe-page universe-data-page">
      <UniversePageHeader
        eyebrow="ATTRIBUTION · DATA PROVENANCE"
        title="数据与素材署名"
        description="宇宙版的天体、轨道与星场均由程序生成，不依赖外部图片素材。"
        active="credits"
      />
      <section className="universe-credits">
        <SnapshotStatus generatedAt={snapshot.generatedAt} partialSources={Object.entries(snapshot.sources).filter(([, status]) => !status.ok).map(([source]) => source)} />
        <article><h2>来源核验状态</h2>{Object.entries(snapshot.sources).map(([source, status]) => <p key={source}><strong>{source}</strong> · {status.ok ? '完整可用' : '部分缺项或不可用'} · {status.state ?? '内部推导'}<br />{status.note}<br />最后核验 {status.verifiedAt ?? status.fetchedAt ?? '无独立网络核验'}</p>)}</article>
        <article>
          <h2>模型与价格</h2>
          <p>
            模型元数据、发布日期、上下文和定价来自 models.dev（MIT），缺项由 LiteLLM、
            OpenRouter、Vercel AI Gateway 的公开目录补齐。
          </p>
        </article>
        <article>
          <h2>评测成绩</h2>
          <p>
            综合智力与学术榜单来自 Epoch AI《AI Benchmarking Hub》（CC-BY 4.0）；
            编程成绩同时收录 Epoch AI、LiveBench（Apache-2.0）及厂商自报，并按赛制和测量方分列；竞技场成绩来自 LMArena 官方榜单数据集（CC-BY 4.0）。
            本站进行模型名匹配、分榜排序与量纲归一化。LiveBench 按同代任务组取均值，各版本分列。能力条使用同榜分位，编程综合使用至少三个有效第三方榜单的平均分位。
          </p>
        </article>
        <article>
          <h2>视觉系统</h2>
          <p>
            星系、天体和轨道由 CSS、Canvas 与 Three.js 在浏览器中实时生成。
            字体使用系统无衬线字体；旧版像素字体仅保留在旧版广场。
          </p>
        </article>
        <article>
          <h2>项目与商标</h2>
          <p>
            站点代码开源于{' '}
            <a
              href="https://github.com/1009476063/ai-model-world"
              target="_blank"
              rel="noopener noreferrer"
            >
              1009476063/ai-model-world
            </a>
            。厂商名称、商标与品牌色归各自所有者，仅用于识别与比较。
          </p>
        </article>
      </section>
    </main>
  );
}
