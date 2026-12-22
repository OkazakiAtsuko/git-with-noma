import { useState } from 'react';
import type { ReactNode } from 'react';
import type { PlaceCommitMiniwork } from '../episodes';
import { layoutGraph } from '../player/graphLayout';
import type { Feedback } from '../player/playback';
import type { RepoState } from '../simulator';
import { FeedbackBox } from './FeedbackBox';
import { WorkActions } from './WorkActions';

type Props = {
  work: PlaceCommitMiniwork;
  repo: RepoState;
  feedback: Feedback | null;
  onPlace: (target: string) => void;
  /** 「ヒント」ボタン（ヒントがないときは null） */
  hintButton?: ReactNode;
};

const X0 = 24;
const DX = 100;
const Y0 = 40;
const LANE_H = 84;
const ZONE_W = 220;
const ZONE_H = 56;

/** 道が分かれる手前からのグラフと、それぞれの道の先の置き場所 */
function layout(repo: RepoState, targets: string[]) {
  const graph = layoutGraph(repo);
  const at = new Map(graph.nodes.map((n) => [n.id, n]));
  const startX = Math.min(...targets.map((t) => at.get(repo.branches[t])!.x)) - 1;
  const point = (x: number, lane: number) => ({ x: X0 + (x - startX) * DX, y: Y0 + lane * LANE_H });

  const taken = new Set(graph.nodes.map((n) => `${n.x},${n.lane}`));
  let lanes = graph.lanes;
  const zones = targets.map((target) => {
    const tip = at.get(repo.branches[target])!;
    // 同じ点に道が2つあるときなど、先がふさがっていたら新しい段に置く
    const lane = taken.has(`${tip.x + 1},${tip.lane}`) ? lanes++ : tip.lane;
    taken.add(`${tip.x + 1},${lane}`);
    return { target, from: point(tip.x, tip.lane), ...point(tip.x + 1, lane) };
  });

  const nodes = graph.nodes.filter((n) => n.x >= startX).map((n) => ({ id: n.id, message: n.message, ...point(n.x, n.lane) }));
  const pos = new Map(nodes.map((n) => [n.id, n]));
  const edges = graph.edges.flatMap(({ from, to }) => {
    const a = pos.get(from);
    const b = pos.get(to);
    return a && b ? [{ a, b }] : [];
  });
  return {
    nodes,
    edges,
    zones,
    width: Math.max(...zones.map((z) => z.x)) + ZONE_W + 8,
    height: Y0 + (lanes - 1) * LANE_H + ZONE_H,
  };
}

type Point = { x: number; y: number };
const curve = (a: Point, b: Point) =>
  `M ${a.x} ${a.y} C ${a.x + DX / 2} ${a.y}, ${b.x - DX / 2} ${b.y}, ${b.x} ${b.y}`;

/**
 * グラフ操作。宙に浮いたコミットを、道の先の枠にドラッグして置く。
 * 違う道に置くとヒントが出て、コミットは宙に戻る。
 */
export function PlaceCommitWork({ work, repo, feedback, onPlace, hintButton }: Props) {
  // 置くと道が進むので、問題を始めたときのグラフのまま見せる（進んだグラフは右のパネルに出る）
  const [{ nodes, edges, zones, width, height }] = useState(() => layout(repo, work.targets));
  const [dragging, setDragging] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const solved = feedback?.correct === true;

  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>

      <div className="place-floating">
        {solved ? null : (
          <div
            className="place-commit"
            data-testid="floating-commit"
            draggable
            onDragStart={(e) => {
              e.dataTransfer?.setData('text/plain', work.commit.message); // Firefox はデータがないとドラッグできない
              setDragging(true);
            }}
            onDragEnd={() => {
              setDragging(false);
              setOver(null);
            }}
          >
            ● {work.commit.message}
          </div>
        )}
      </div>

      <div className="place-scroll">
        <div className="place-graph" style={{ width, height }}>
          <svg width={width} height={height} role="img" aria-label="道の先のグラフ">
            {edges.map(({ a, b }, i) => (
              <path key={i} d={curve(a, b)} className="graph-edge" />
            ))}
            {zones.map((z) => (
              <path key={z.target} d={curve(z.from, z)} className="graph-edge place-edge" />
            ))}
            {nodes.map((n) => (
              <circle key={n.id} cx={n.x} cy={n.y} r={8} className="graph-dot">
                <title>{n.message}</title>
              </circle>
            ))}
          </svg>
          {zones.map((z) => (
            <div
              key={z.target}
              role="group"
              aria-label={`${z.target}の先`}
              className={`place-zone${dragging && over === z.target ? ' is-over' : ''}`}
              style={{ left: z.x, top: z.y, width: ZONE_W, minHeight: ZONE_H }}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault(); // これがないと drop できない
                setOver(z.target);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!dragging) return;
                setDragging(false);
                setOver(null);
                onPlace(z.target);
              }}
            >
              {solved && z.target === work.answer ? (
                <div className="place-commit is-placed">● {work.commit.message}</div>
              ) : (
                <>{z.target}の先</>
              )}
            </div>
          ))}
        </div>
      </div>
      {!solved && <div className="sort-hint">浮いているコミットをドラッグして、道の先の枠に置こう</div>}
      <WorkActions hintButton={hintButton} />

      <FeedbackBox feedback={feedback} />
    </section>
  );
}
