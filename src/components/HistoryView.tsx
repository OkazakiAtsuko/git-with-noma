import { layoutGraph } from '../player/graphLayout';
import { createSession, log } from '../simulator';
import type { RepoState } from '../simulator';

const LINE_H = 20; // ログの1行の高さ（.history-log の line-height と同じ。どちらも文字サイズに合わせて伸び縮みする）
const ROW = LINE_H * 6; // ログの1件（commit・Author・Date・空行・メモ・空行）の高さ
const LANE_W = 24;
const X0 = 14;

/**
 * 履歴を見るだけの画面（1-6後半）。左に縦向きのグラフ（名札とメモ）、右に git log と同じログを並べる。
 * どちらも新しい順で、一本道の履歴なら、点とログの行の高さがそろう。ブランチ名は出さない。
 */
export function HistoryView({ repo }: { repo: RepoState }) {
  const { nodes, edges, lanes } = layoutGraph(repo);
  const newest = Math.max(0, ...nodes.map((n) => n.x));
  const pos = new Map(nodes.map((n) => [n.id, { x: X0 + n.lane * LANE_W, y: LINE_H / 2 + (newest - n.x) * ROW }]));
  const textX = X0 + lanes * LANE_W;

  return (
    <div className="history" data-testid="history">
      <svg width="100%" style={{ height: `${((newest + 1) * ROW) / 16}em` }} role="img" aria-label="履歴のグラフ">
        {/* 中の座標の16を 1em（.history の font-size）にして、点と文字を同じ比で拡大する */}
        <svg width="1em" height="1em" viewBox="0 0 16 16" overflow="visible">
          {edges.map(({ from, to }) => {
            const a = pos.get(from)!;
            const b = pos.get(to)!;
            return <path key={`${from}-${to}`} d={`M ${a.x} ${a.y} L ${b.x} ${b.y}`} className="graph-edge" />;
          })}
          {nodes.map((node) => {
            const { x, y } = pos.get(node.id)!;
            return (
              <g key={node.id} data-testid="history-node">
                <circle cx={x} cy={y} r={8} className="graph-dot" />
                <text x={textX} y={y + 5} className="graph-label">
                  {node.id}
                </text>
                <text x={textX} y={y + 24} className="history-message">
                  {node.message}
                </text>
              </g>
            );
          })}
        </svg>
      </svg>
      <pre className="history-log">{log(createSession(repo)).output}</pre>
    </div>
  );
}
