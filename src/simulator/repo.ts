import type { RepoState } from './types';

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

/** ancestor が descendant 自身か、その先祖なら true */
export function isAncestor(repo: RepoState, ancestor: string, descendant: string | null): boolean {
  let current = descendant;
  while (current !== null) {
    if (current === ancestor) return true;
    const commit = repo.commits[current];
    if (!commit) throw new Error(`コミット ${current} がありません`);
    current = commit.parent;
  }
  return false;
}

/**
 * ファイルの中身を書き換える（コマンドではない）。
 * 話データの event で「野間がファイルを直した」ことを表すときや、テストで使う。
 */
export function writeFile(repo: RepoState, path: string, content: string): RepoState {
  return { ...repo, workingTree: { ...repo.workingTree, [path]: content } };
}
