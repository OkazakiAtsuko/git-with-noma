/**
 * コミットグラフの配置。横はコミットの深さ（最初のコミットが0）、縦はブランチごとの段。
 * main を0段目にし、ほかのブランチは名前順に、まだ置かれていないコミットがあれば新しい段に置く。
 */
import type { RepoState } from '../simulator';

export type GraphNode = { id: string; message: string; x: number; lane: number };
export type GraphEdge = { from: string; to: string };
export type GraphLabel = { commitId: string; names: string[] };

export type GraphLayout = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** 先頭のコミットごとのブランチ名（名前順。ただし main を先に） */
  labels: GraphLabel[];
  /** いまいるブランチの先頭コミット */
  headCommit: string | null;
  lanes: number;
};

const branchOrder = (names: string[]) =>
  [...names].sort((a, b) => (a === 'main' ? -1 : b === 'main' ? 1 : a < b ? -1 : a > b ? 1 : 0));

export function layoutGraph(repo: RepoState): GraphLayout {
  const depth = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const d = Math.max(-1, ...repo.commits[id].parents.map(depthOf)) + 1;
    depth.set(id, d);
    return d;
  };

  const laneOf = new Map<string, number>();
  let lanes = 0;
  for (const name of branchOrder(Object.keys(repo.branches))) {
    const fresh: string[] = [];
    // 1つ目の親（mergeしたときにいた側）をたどる
    let current: string | undefined = repo.branches[name];
    while (current !== undefined && !laneOf.has(current)) {
      fresh.push(current);
      current = repo.commits[current].parents[0];
    }
    if (fresh.length === 0) continue;
    for (const id of fresh) laneOf.set(id, lanes);
    lanes += 1;
  }

  const nodes = [...laneOf.entries()]
    .map(([id, lane]) => ({ id, message: repo.commits[id].message, x: depthOf(id), lane }))
    .sort((a, b) => a.x - b.x || a.lane - b.lane);
  // 段に置かれていない親（消した道にだけあったコミット）への線は引かない
  const edges = nodes.flatMap((n) =>
    repo.commits[n.id].parents.filter((p) => laneOf.has(p)).map((p) => ({ from: p, to: n.id })),
  );

  const byCommit = new Map<string, string[]>();
  for (const name of branchOrder(Object.keys(repo.branches))) {
    const id = repo.branches[name];
    byCommit.set(id, [...(byCommit.get(id) ?? []), name]);
  }
  const labels = [...byCommit.entries()].map(([commitId, names]) => ({ commitId, names }));

  return { nodes, edges, labels, headCommit: repo.branches[repo.head] ?? null, lanes };
}
