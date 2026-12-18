/**
 * コミットグラフの配置。横はコミットの深さ（最初のコミットが0）、縦はブランチごとの段。
 * main を0段目にし、ほかのブランチは名前順に、まだ置かれていないコミットがあれば新しい段に置く。
 * 手元にない、GitHub側だけのコミット（origin/main の先など）は最後に置く。手元の同じ名前の道の、まっすぐ先にあるなら同じ段にする。
 * 描くのは、道の先端（HEAD はいまいる道の先端）と origin/… の印から、親をたどって届くコミットすべて。
 * 合体のコミットの2つ目の親からも、たどる（名前を消した、合体済みの道も残る）。
 * どこからも届かないコミット（合体していない道を消したときの、その道の先）は描かない。
 * ただし ghost に渡したコミットは、届かなくても、いちばん下の新しい段に1つだけ置き、親への線を引く（5-7①の点線の丸）。
 */
import { refsByCommit } from '../simulator';
import type { RepoState } from '../simulator';
import { orderedBranches, orderedRemoteBranches } from '../simulator/repo';

/** ghost は、どこからも届かないが、点線の丸で見せるコミット */
export type GraphNode = { id: string; message: string; x: number; lane: number; ghost?: boolean };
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

export function layoutGraph(repo: RepoState, ghost: string | null = null): GraphLayout {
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
  // 合体のコミットの2つ目の親からたどれるコミット（名前を消した、合体済みの道）にも、段を割り当てる。
  // 置いた順に見て、まだ置かれていない親があれば、そこから1つ目の親をたどって新しい段に置く
  for (const [id] of laneOf) {
    for (const parent of repo.commits[id].parents) place(parent);
  }

  const ghostShown = ghost !== null && !laneOf.has(ghost);
  if (ghostShown) laneOf.set(ghost, lanes++);

  const nodes = [...laneOf.entries()]
    .map(([id, lane]): GraphNode => ({
      id,
      message: repo.commits[id].message,
      x: depthOf(id),
      lane,
      ...(ghostShown && id === ghost ? { ghost: true } : {}),
    }))
    .sort((a, b) => a.x - b.x || a.lane - b.lane);
  // 親はすべて置いてあるので、合体のコミットからは2本の線を引く（ghost の親は、置いてあるときだけ）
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
