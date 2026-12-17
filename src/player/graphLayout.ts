/**
 * コミットグラフの配置。横はコミットの深さ（最初のコミットが0）、縦はブランチごとの段。
 * main を0段目にし、ほかのブランチは名前順に、まだ置かれていないコミットがあれば新しい段に置く。
 * 手元にない、GitHub側だけのコミット（origin/main の先など）は最後に置く。手元の同じ名前の道の、まっすぐ先にあるなら同じ段にする。
 */
import { refsByCommit } from '../simulator';
import type { RepoState } from '../simulator';
import { orderedBranches, orderedRemoteBranches } from '../simulator/repo';

export type GraphNode = { id: string; message: string; x: number; lane: number };
export type GraphEdge = { from: string; to: string };
export type GraphLabel = { commitId: string; names: string[] };

export type GraphLayout = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** 先頭のコミットごとのブランチ名（名前順。ただし main を先に） */
  labels: GraphLabel[];
  /** コミットごとの、リモート追跡の印（origin/main など） */
  remoteLabels: GraphLabel[];
  /** いまいるブランチの先頭コミット */
  headCommit: string | null;
  lanes: number;
};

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
  /** tip から1つ目の親（mergeしたときにいた側）をたどり、まだ置かれていないコミットを1つの段に置く */
  const place = (tip: string, straightFrom?: string) => {
    const fresh: string[] = [];
    let current: string | undefined = tip;
    while (current !== undefined && !laneOf.has(current)) {
      fresh.push(current);
      current = repo.commits[current].parents[0];
    }
    if (fresh.length === 0) return;
    const lane = current !== undefined && current === straightFrom ? laneOf.get(current)! : lanes++;
    for (const id of fresh) laneOf.set(id, lane);
  };
  for (const name of orderedBranches(repo)) place(repo.branches[name]);
  for (const name of orderedRemoteBranches(repo)) {
    place(repo.remoteTracking[name], repo.branches[name.slice(name.indexOf('/') + 1)]);
  }

  const nodes = [...laneOf.entries()]
    .map(([id, lane]) => ({ id, message: repo.commits[id].message, x: depthOf(id), lane }))
    .sort((a, b) => a.x - b.x || a.lane - b.lane);
  // 段に置かれていない親（消した道にだけあったコミット）への線は引かない
  const edges = nodes.flatMap((n) =>
    repo.commits[n.id].parents.filter((p) => laneOf.has(p)).map((p) => ({ from: p, to: n.id })),
  );

  const refs = [...refsByCommit(repo)];
  const labels = refs.flatMap(([commitId, r]) => (r.branches.length > 0 ? [{ commitId, names: r.branches }] : []));
  const remoteLabels = refs.flatMap(([commitId, r]) =>
    r.remoteBranches.length > 0 ? [{ commitId, names: r.remoteBranches }] : [],
  );

  return { nodes, edges, labels, remoteLabels, headCommit: repo.branches[repo.head] ?? null, lanes };
}
