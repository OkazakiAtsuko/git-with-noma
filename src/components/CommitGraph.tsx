import type { GraphNote } from '../episodes';
import type { RepoState } from '../simulator';
import { toRem } from '../player/fontScale';
import { layoutGraph } from '../player/graphLayout';

type Props = {
  repo: RepoState;
  /** true ならブランチ名と「いまここ」を出さない（1章） */
  hideBranchNames: boolean;
  /** true なら、点のメモの下にコミットIDを出す（4-3の、2つ並べるグラフ） */
  showIds?: boolean;
  /** 「作り直し」の印（IDの横のダッシュ）を付けるコミット。showIds のときだけ出る */
  rewritten?: string[];
  /** true なら「いまここ」を出さない（固定のグラフ） */
  hideHead?: boolean;
  /** true なら、置き場所の幅に合わせて縮める（2つ並べるとき） */
  fit?: boolean;
  /** 点の下（メモの下）に出す注釈。bad なら橙（5-1） */
  notes?: Record<string, GraphNote>;
  /** どこからも届かないが、点線の丸で見せるコミット（5-7①） */
  ghost?: string | null;
};

const X0 = 60; // 左端の点のメモが切れない余白
const DX = 130;
const LANE_H = 90; // 段の間隔の最小値
const LABEL_H = 16;
const LINE_H = 14; // メモの1行の高さ
const LABEL_CHAR_W = 8; // 名前の半角1文字の幅（重なりを避けるための見積もり）
const LABEL_X = 14; // 点から名前までの横のずれ
const WRAP = 18; // メモを折り返す幅（半角で数える。全角は2）

const charWidth = (ch: string) => (ch.charCodeAt(0) < 0x80 ? 1 : 2);

function wrap(text: string): string[] {
  const lines: string[] = [''];
  let width = 0;
  for (const ch of text) {
    if (width + charWidth(ch) > WRAP) {
      lines.push('');
      width = 0;
    }
    lines[lines.length - 1] += ch;
    width += charWidth(ch);
  }
  return lines;
}

type Mark = { name: string; remote: boolean; row: number; /** 名前の右端（X0 からの位置） */ to: number };

/**
 * 印を積む行（row。0がいちばん下）を決める。同じ点の印は下から積み、
 * 右隣の点の印まで届いて重なるものは、重ならない行まで上げる
 */
function stackMarks(
  layout: ReturnType<typeof layoutGraph>,
  marks: Map<string, Pick<Mark, 'name' | 'remote'>[]>,
  head: string,
): Map<string, Mark[]> {
  const result = new Map<string, Mark[]>();
  const placed: { lane: number; row: number; from: number; to: number }[] = [];
  for (const node of [...layout.nodes].sort((a, b) => b.x - a.x)) {
    const names = marks.get(node.id);
    if (!names) continue;
    let row = 0;
    const stacked = names.map((mark) => {
      const from = node.x * DX + LABEL_X;
      const text = `${mark.remote ? '☁☁' : ''}${mark.name}${!mark.remote && mark.name === head ? ' ←いまここ' : ''}`;
      const to = from + [...text].reduce((w, ch) => w + charWidth(ch), 0) * LABEL_CHAR_W;
      while (placed.some((p) => p.lane === node.lane && p.row === row && p.from < to && from < p.to)) row++;
      placed.push({ lane: node.lane, row, from, to });
      return { ...mark, row: row++, to };
    });
    result.set(node.id, stacked);
  }
  // 行は右の点から決めたが、並びは渡された順（main を先に）に戻す
  return new Map([...marks.keys()].flatMap((id) => (result.has(id) ? [[id, result.get(id)!]] : [])));
}

/**
 * コミットグラフ。点＝コミット、点の下にメモ、先頭の点の右上にブランチ名と「いまここ」。
 * リモート追跡の印（origin/main など）は、同じ点の手元のブランチ名の上に積み、☁ と色で区別する。
 * 右隣の名前を避けて上げた印は、どの点のものか分かるように、点と細い線でつなぐ。
 */
export function CommitGraph({
  repo,
  hideBranchNames,
  showIds = false,
  rewritten = [],
  hideHead = false,
  fit = false,
  notes = {},
  ghost = null,
}: Props) {
  const layout = layoutGraph(repo, ghost);
  // メモの行数（注釈があれば、その行も足す）
  const textLines = (n: { id: string; message: string }) => wrap(n.message).length + (notes[n.id] ? wrap(notes[n.id].text).length : 0);
  const names = new Map<string, Pick<Mark, 'name' | 'remote'>[]>();
  if (!hideBranchNames) {
    for (const label of layout.labels) {
      names.set(label.commitId, label.names.map((name) => ({ name, remote: false })));
    }
    for (const label of layout.remoteLabels) {
      const remote = label.names.map((name) => ({ name, remote: true }));
      names.set(label.commitId, [...(names.get(label.commitId) ?? []), ...remote]);
    }
  }
  const marks = stackMarks(layout, names, hideHead ? '' : repo.head);

  const inLane = (lane: number) => layout.nodes.filter((n) => n.lane === lane);
  const maxNames = (lane: number) =>
    Math.max(1, ...inLane(lane).flatMap((n) => (marks.get(n.id) ?? []).map((mark) => mark.row + 1)));
  // 段ごとの高さ。上の段のメモと、下の段に積んだ印が重なるときは、間を広げる
  const laneY = [16 + maxNames(0) * LABEL_H];
  for (let lane = 1; lane < layout.lanes; lane++) {
    const messageLines = Math.max(...inLane(lane - 1).map(textLines));
    const needed = 24 + messageLines * LINE_H + maxNames(lane) * LABEL_H + 10;
    laneY.push(laneY[lane - 1] + Math.max(LANE_H, needed));
  }

  const pos = new Map(layout.nodes.map((n) => [n.id, { x: X0 + n.x * DX, y: laneY[n.lane] }]));
  const maxX = Math.max(0, ...layout.nodes.map((n) => n.x));
  // 右の余白は名前の長さに合わせる（広すぎると、右端を見せたときに手前の点が隠れる）
  const labelEnd = Math.max(0, ...[...marks.values()].flat().map((mark) => mark.to));
  const width = X0 + Math.max(maxX * DX + 80, labelEnd + 8);
  // いちばん下の段に注釈があれば、その行の分だけ高くする
  const noteLines = Math.max(0, ...inLane(layout.lanes - 1).map((n) => textLines(n) - wrap(n.message).length));
  const height = laneY[laneY.length - 1] + 56 + (showIds ? LINE_H : 0) + noteLines * LINE_H;
  // 文字サイズを変えたときは、点の間隔と文字を同じ比で拡大する（文字だけ大きくすると、隣のメモや名前と重なる）
  const style = fit ? { width: '100%', maxWidth: toRem(width) } : { width: toRem(width), height: toRem(height) };

  return (
    <svg className="graph" viewBox={`0 0 ${width} ${height}`} style={style} role="img" aria-label="コミットグラフ">
      {layout.edges.map(({ from, to }) => {
        const a = pos.get(from)!;
        const b = pos.get(to)!;
        const d =
          a.y === b.y
            ? `M ${a.x} ${a.y} L ${b.x} ${b.y}`
            : `M ${a.x} ${a.y} C ${a.x + DX / 2} ${a.y}, ${b.x - DX / 2} ${b.y}, ${b.x} ${b.y}`;
        const toGhost = layout.nodes.find((n) => n.id === to)?.ghost === true;
        return (
          <path
            key={`${from}-${to}`}
            d={d}
            className={`graph-edge${toGhost ? ' is-ghost' : ''}`}
            data-from={from}
            data-to={to}
          />
        );
      })}

      {[...marks].map(([commitId, stacked]) => {
        const p = pos.get(commitId);
        if (!p || stacked[0].row === 0) return null;
        const y = p.y - 14 - stacked[stacked.length - 1].row * LABEL_H;
        return <path key={commitId} d={`M ${p.x} ${p.y} L ${p.x} ${y} L ${p.x + LABEL_X - 2} ${y}`} className="graph-leader" />;
      })}

      {layout.nodes.map((node) => {
        const { x, y } = pos.get(node.id)!;
        const isHead = node.id === layout.headCommit && !hideHead;
        const messageLines = wrap(node.message);
        const isRewritten = rewritten.includes(node.id);
        const note = notes[node.id];
        const noteY = y + 24 + messageLines.length * LINE_H + (showIds ? LINE_H : 0);
        return (
          <g key={node.id} data-testid="graph-node" data-id={node.id} data-ghost={node.ghost === true}>
            <title>{`${node.id} ${node.message}`}</title>
            <circle
              cx={x}
              cy={y}
              r={8}
              className={`graph-dot${isHead && !hideBranchNames ? ' is-head' : ''}${node.ghost ? ' is-ghost' : ''}`}
            />
            {note && (
              <text x={x} y={noteY} className={`graph-note${note.bad ? ' is-bad' : ''}`} textAnchor="middle" data-testid="graph-note">
                {wrap(note.text).map((line, i) => (
                  <tspan key={i} x={x} dy={i === 0 ? 0 : LINE_H}>
                    {line}
                  </tspan>
                ))}
              </text>
            )}
            <text x={x} y={y + 24} className="graph-message" textAnchor="middle">
              {messageLines.map((line, i) => (
                <tspan key={i} x={x} dy={i === 0 ? 0 : LINE_H}>
                  {line}
                </tspan>
              ))}
            </text>
            {showIds && (
              <text
                x={x}
                y={y + 24 + messageLines.length * LINE_H}
                className="graph-id"
                textAnchor="middle"
                data-testid="graph-id"
                data-rewritten={isRewritten}
              >
                {node.id}
                {isRewritten && <tspan className="graph-rewritten">′</tspan>}
              </text>
            )}
          </g>
        );
      })}

      {[...marks].map(([commitId, stacked]) => {
        const p = pos.get(commitId);
        if (!p) return null;
        return stacked.map(({ name, remote, row }) => {
          const isHead = !remote && !hideHead && name === repo.head;
          return (
            <text
              key={name}
              x={p.x + LABEL_X}
              y={p.y - 10 - row * LABEL_H} // 点の右上から上へ積む（右下へ分かれる線と重ねない）
              className={`graph-label${isHead ? ' is-head' : ''}${remote ? ' is-remote' : ''}`}
              data-testid={remote ? 'graph-remote-label' : 'graph-label'}
              data-commit={commitId}
            >
              {remote && '☁ '}
              {name}
              {isHead && ' ← いまここ'}
            </text>
          );
        });
      })}
    </svg>
  );
}
