import type { Commit, InitialRepo, RepoState } from './types';

/** コミットした人を省略したときの名前 */
export const DEFAULT_AUTHOR = '野間';

/** いまのブランチの先頭コミットID。コミットがまだなければ null */
export function headCommitId(repo: RepoState): string | null {
  return repo.branches[repo.head] ?? null;
}

/** あるコミットのファイル（コミットがなければ空） */
export function filesAt(repo: RepoState, commitId: string | null): Record<string, string> {
  if (commitId === null) return {};
  const commit = repo.commits[commitId];
  if (!commit) throw new Error(`コミット ${commitId} がありません`);
  return commit.files;
}

export function headFiles(repo: RepoState): Record<string, string> {
  return filesAt(repo, headCommitId(repo));
}

/** git が管理しているファイル（先頭コミットにあるか、箱に入っている） */
export function isTracked(repo: RepoState, path: string): boolean {
  return path in headFiles(repo) || path in repo.staged;
}

/** 名前順（本物の git と同じくバイト順に近い、コードポイント順） */
export function sortPaths(paths: Iterable<string>): string[] {
  return [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * 管理しているファイルのうち、先頭コミットから中身が変わっているもの
 * （箱の中の変更と、箱の外の変更の両方）。未追跡のファイルは含めない。
 */
export function localChanges(repo: RepoState): string[] {
  const head = headFiles(repo);
  const paths = new Set<string>();
  for (const [path, content] of Object.entries(repo.staged)) {
    if (head[path] !== content) paths.add(path);
  }
  for (const path of Object.keys(head)) {
    if (repo.workingTree[path] !== head[path]) paths.add(path);
  }
  return sortPaths(paths);
}

/** 箱の中に、先頭コミットと違う中身が入っているファイル */
export function stagedChanges(repo: RepoState): string[] {
  const head = headFiles(repo);
  return sortPaths(Object.keys(repo.staged).filter((path) => repo.staged[path] !== head[path]));
}

/** 作業フォルダにあって、git がまだ知らないファイル */
export function untrackedFiles(repo: RepoState): string[] {
  return sortPaths(Object.keys(repo.workingTree).filter((path) => !isTracked(repo, path)));
}

/** 箱の中身。箱に入れていないファイルは、直前のコミットの中身（本物の git の index に当たる） */
export function indexFiles(repo: RepoState): Record<string, string> {
  return { ...headFiles(repo), ...repo.staged };
}

/** 作業フォルダの中身が、箱の中身（なければ直前のコミット）と違うファイル。作業フォルダから消えたものも含む */
export function unstagedChanges(repo: RepoState): string[] {
  const index = indexFiles(repo);
  return inDataOrder(repo, Object.keys(index).filter((path) => repo.workingTree[path] !== index[path]));
}

/**
 * ファイル名を、作業フォルダのデータに書いた順に並べる（status と diff の表示用）。
 * 本物の git は名前順だが、台本の出力例に合わせている。作業フォルダにないものは最後に置く
 */
export function inDataOrder(repo: RepoState, paths: string[]): string[] {
  const order = Object.keys(repo.workingTree);
  const rank = (path: string) => (path in repo.workingTree ? order.indexOf(path) : order.length);
  return [...paths].sort((a, b) => rank(a) - rank(b));
}

/** そのコミット自身と、parents をたどって届くすべての先祖 */
export function selfAndAncestors(repo: RepoState, commitId: string | null): Set<string> {
  const found = new Set<string>();
  const queue = commitId === null ? [] : [commitId];
  for (const id of queue) {
    if (found.has(id)) continue;
    const commit = repo.commits[id];
    if (!commit) throw new Error(`コミット ${id} がありません`);
    found.add(id);
    queue.push(...commit.parents);
  }
  return found;
}

/** コミット a が b の先祖か、b 自身なら true（本物の git と同じく、自身も先祖に数える）。b が null なら false */
export function isAncestor(repo: RepoState, a: string, b: string | null): boolean {
  return selfAndAncestors(repo, b).has(a);
}

/**
 * 2つのコミットの共通の先祖のうち、一番新しいもの（ほかの共通の先祖の先祖ではないもの）。なければ null。
 * 一方が他方の先祖なら、その先祖のほうを返す。
 * 互いに取り込み合って候補が複数あるときは、b から近い順に見て最初のものを返す。
 */
export function mergeBase(repo: RepoState, a: string, b: string): string | null {
  const ancestorsOfA = selfAndAncestors(repo, a);
  const common = [...selfAndAncestors(repo, b)].filter((id) => ancestorsOfA.has(id));
  const best = common.find((id) => !common.some((other) => other !== id && isAncestor(repo, id, other)));
  return best ?? null;
}

export type CommitRefs = {
  /** このコミットを先頭に持つ、手元のブランチ（名前順。main を先に） */
  branches: string[];
  /** このコミットにある、リモート追跡の印（origin/main など。並びは branches と同じ決まり） */
  remoteBranches: string[];
  /** いまいるブランチの先頭か */
  isHead: boolean;
};

const mainFirst = (names: string[], main: (name: string) => boolean) => {
  const sorted = sortPaths(names);
  return [...sorted.filter(main), ...sorted.filter((n) => !main(n))];
};

/** 手元のブランチの名前を、グラフに出す順に並べる（名前順。main を先に） */
export const orderedBranches = (repo: RepoState) => mainFirst(Object.keys(repo.branches), (n) => n === 'main');

/** リモート追跡の印を、グラフに出す順に並べる（名前順。〇〇/main を先に） */
export const orderedRemoteBranches = (repo: RepoState) =>
  mainFirst(Object.keys(repo.remoteTracking), (n) => /^[^/]+\/main$/.test(n));

/** グラフの表示用に、コミットごとの印（手元のブランチ・リモート追跡の印・HEAD）を取り出す。印のないコミットは含めない */
export function refsByCommit(repo: RepoState): Map<string, CommitRefs> {
  const refs = new Map<string, CommitRefs>();
  const at = (id: string) => {
    const known = refs.get(id) ?? { branches: [], remoteBranches: [], isHead: id === headCommitId(repo) };
    refs.set(id, known);
    return known;
  };
  for (const name of orderedBranches(repo)) at(repo.branches[name]).branches.push(name);
  for (const name of orderedRemoteBranches(repo)) at(repo.remoteTracking[name]).remoteBranches.push(name);
  return refs;
}

/** 記録（reflog）の先頭に1行足す */
export function addReflog(repo: RepoState, commitId: string, message: string): RepoState {
  return { ...repo, reflog: [{ commitId, message }, ...repo.reflog] };
}

/** 話データの initialRepo で省略された項目に「空」を補う */
export function completeRepo(initial: InitialRepo): RepoState {
  const commits = Object.fromEntries(
    Object.entries(initial.commits).map(([id, c]): [string, Commit] => [id, { author: DEFAULT_AUTHOR, date: '', ...c }]),
  );
  return { remoteUrls: {}, remotes: {}, remoteTracking: {}, merge: null, reflog: [], pullRequests: [], ...initial, commits };
}

/**
 * ファイルの中身を書き換える（コマンドではない）。
 * 話データの event で「野間がファイルを直した」ことを表すときや、テストで使う。
 */
export function writeFile(repo: RepoState, path: string, content: string): RepoState {
  return { ...repo, workingTree: { ...repo.workingTree, [path]: content } };
}
