import type { RepoState } from '../simulator';
import { layoutGraph } from '../player/graphLayout';

type Props = {
  repo: RepoState;
  /** true ならブランチ名と「いまここ」を出さない（1章） */
  hideBranchNames: boolean;
};

const X0 = 60; // 左端の点のメモが切れない余白
const DX = 130;
const LANE_H = 90;
const LABEL_H = 16;
const WRAP = 9; // メモを何文字で折り返すか

function wrap(text: string): string[] {
  const chars = [...text];
  const lines: string[] = [];
  for (let i = 0; i < chars.length; i += WRAP) lines.push(chars.slice(i, i + WRAP).join(''));
  return lines;
}

/** コミットグラフ。点＝コミット、点の下にメモ、先頭の点の右上にブランチ名と「いまここ」 */
export function CommitGraph({ repo, hideBranchNames }: Props) {
  const layout = layoutGraph(repo);
  const maxNames = hideBranchNames ? 1 : Math.max(1, ...layout.labels.map((l) => l.names.length));
  const top = 16 + maxNames * LABEL_H;
  const pos = new Map(layout.nodes.map((n) => [n.id, { x: X0 + n.x * DX, y: top + n.lane * LANE_H }]));
  const maxX = Math.max(0, ...layout.nodes.map((n) => n.x));
  const width = X0 + maxX * DX + (hideBranchNames ? 80 : 300);
  const height = top + Math.max(0, layout.lanes - 1) * LANE_H + 56;

  return (
    <svg className="graph" width={width} height={height} role="img" aria-label="コミットグラフ">
      {layout.edges.map(({ from, to }) => {
        const a = pos.get(from)!;
        const b = pos.get(to)!;
        const d =
          a.y === b.y
            ? `M ${a.x} ${a.y} L ${b.x} ${b.y}`
            : `M ${a.x} ${a.y} C ${a.x + DX / 2} ${a.y}, ${b.x - DX / 2} ${b.y}, ${b.x} ${b.y}`;
        return <path key={`${from}-${to}`} d={d} className="graph-edge" />;
      })}

      {layout.nodes.map((node) => {
        const { x, y } = pos.get(node.id)!;
        const isHead = node.id === layout.headCommit;
        return (
          <g key={node.id} data-testid="graph-node" data-id={node.id}>
            <title>{`${node.id} ${node.message}`}</title>
            <circle cx={x} cy={y} r={8} className={`graph-dot${isHead && !hideBranchNames ? ' is-head' : ''}`} />
            <text x={x} y={y + 24} className="graph-message" textAnchor="middle">
              {wrap(node.message).map((line, i) => (
                <tspan key={i} x={x} dy={i === 0 ? 0 : 14}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}

      {!hideBranchNames &&
        layout.labels.map(({ commitId, names }) => {
          const p = pos.get(commitId);
          if (!p) return null;
          return names.map((name, i) => {
            const isHead = name === repo.head;
            return (
              <text
                key={name}
                x={p.x + 14}
                y={p.y - 10 - i * LABEL_H} // 点の右上から上へ積む（右下へ分かれる線と重ねない）
                className={`graph-label${isHead ? ' is-head' : ''}`}
                data-testid="graph-label"
              >
                {name}
                {isHead && ' ← いまここ'}
              </text>
            );
          });
        })}
    </svg>
  );
}
