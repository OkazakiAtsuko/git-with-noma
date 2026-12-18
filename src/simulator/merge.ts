/**
 * 道の合体（merge）。3方向の合体の計算と、git merge / git merge --abort、衝突を解く関数。
 * 3方向の合体の計算は、GitHub側（プルリクエストの衝突）でも使う。
 */
import { fail, moveWorkingTree, ok, withRepo } from './commands';
import { diffLines } from './diff';
import {
  DEFAULT_AUTHOR,
  addReflog,
  filesAt,
  headCommitId,
  headFiles,
  isAncestor,
  localChanges,
  mergeBase,
  sortPaths,
} from './repo';
import type { ConflictChoice, ConflictPart, ExecResult, RepoState, Session } from './types';

/** 記号の行の長さ（本物の git と同じ7文字） */
const MARKER = 7;

const toLines = (content: string | undefined) => (content ? content.split('\n') : []);

/** 基準の行の範囲 [start, end) を、lines に置き換える変更 */
type Hunk = { start: number; end: number; lines: string[] };

/** 基準から片側への変更を、置き換えの塊の並びにする */
function hunks(base: string[], side: string[]): Hunk[] {
  const result: Hunk[] = [];
  let i = 0; // 基準の何行目まで見たか
  let current: Hunk | null = null;
  for (const line of diffLines(base, side)) {
    if (line.type === 'same') {
      if (current) result.push(current);
      current = null;
      i += 1;
      continue;
    }
    current ??= { start: i, end: i, lines: [] };
    if (line.type === 'removed') {
      current.end += 1;
      i += 1;
    } else {
      current.lines.push(line.text);
    }
  }
  if (current) result.push(current);
  return result;
}

/** 基準の範囲 [start, end) に、その範囲にある片側の変更をあてた行 */
function applyIn(base: string[], start: number, end: number, changes: Hunk[]): string[] {
  const out: string[] = [];
  let i = start;
  for (const h of changes) {
    out.push(...base.slice(i, h.start), ...h.lines);
    i = h.end;
  }
  out.push(...base.slice(i, end));
  return out;
}

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);

/**
 * 1つのファイルの3方向の合体を、行ごとに行う。
 * 片側だけが変えた行はその側を取り、両側が同じに変えた行はそのまま。両側が同じ所（重なるか、隣り合う行）を
 * 別々に変えたときは衝突にする（本物の git と同じく、隣り合う変更も衝突に数える）
 */
export function mergeLines(base: string[], ours: string[], theirs: string[]): ConflictPart[] {
  const sides = [hunks(base, ours), hunks(base, theirs)];
  const parts: ConflictPart[] = [];
  const pushSame = (lines: string[]) => {
    if (lines.length === 0) return;
    const last = parts.at(-1);
    if (last?.type === 'same') last.lines.push(...lines);
    else parts.push({ type: 'same', lines: [...lines] });
  };

  let pos = 0; // 基準の何行目まで出したか
  const next = [0, 0]; // 両側の、まだ見ていない変更の番号
  while (next[0] < sides[0].length || next[1] < sides[1].length) {
    // 始まりがいちばん前の変更から、重なるか隣り合う変更を、両側からまとめて1つの範囲にする
    const first = [0, 1]
      .filter((s) => next[s] < sides[s].length)
      .sort((a, b) => sides[a][next[a]].start - sides[b][next[b]].start)[0];
    const start = sides[first][next[first]].start;
    let end = start;
    const taken: Hunk[][] = [[], []];
    let grew = true;
    while (grew) {
      grew = false;
      for (const s of [0, 1]) {
        const h = sides[s][next[s]];
        // 変更は始まりの順に見ているので、範囲の終わりまでに始まるものが、重なるか隣り合う
        if (h && h.start <= end) {
          taken[s].push(h);
          next[s] += 1;
          end = Math.max(end, h.end);
          grew = true;
        }
      }
    }

    pushSame(base.slice(pos, start));
    const [oursLines, theirsLines] = [0, 1].map((s) => applyIn(base, start, end, taken[s]));
    if (taken[1].length === 0) pushSame(oursLines);
    else if (taken[0].length === 0) pushSame(theirsLines);
    else if (sameLines(oursLines, theirsLines)) pushSame(oursLines);
    else parts.push({ type: 'conflict', ours: oursLines, theirs: theirsLines });
    pos = end;
  }
  pushSame(base.slice(pos));
  return parts;
}

/** 1つのファイルの合体の結果。content は、衝突がないときの中身（ファイルがなくなるときは null） */
export type FileMerge = { path: string; content: string | null; parts: ConflictPart[] | null };

/** 2つのコミットの3方向の合体を、ファイルごとに計算する（名前順） */
export function threeWayMerge(repo: RepoState, ours: string, theirs: string): FileMerge[] {
  return mergeFileSets(filesAt(repo, mergeBase(repo, ours, theirs)), filesAt(repo, ours), filesAt(repo, theirs));
}

/**
 * ファイルの組の3方向の合体（基準を指定する形）。revert は、基準を取り消すコミット、
 * 取り込む側をその親にして、この計算で「逆の変更」をあてる
 */
export function mergeFileSets(
  baseFiles: Record<string, string>,
  oursFiles: Record<string, string>,
  theirsFiles: Record<string, string>,
): FileMerge[] {
  const paths = sortPaths(new Set([...Object.keys(baseFiles), ...Object.keys(oursFiles), ...Object.keys(theirsFiles)]));
  return paths.map((path): FileMerge => {
    const [b, o, t] = [baseFiles[path], oursFiles[path], theirsFiles[path]];
    if (o === t) return { path, content: o ?? null, parts: null };
    if (b === o) return { path, content: t ?? null, parts: null };
    if (b === t) return { path, content: o ?? null, parts: null };
    const parts = mergeLines(toLines(b), toLines(o), toLines(t));
    if (parts.every((p) => p.type === 'same')) {
      return { path, content: parts.flatMap((p) => (p.type === 'same' ? p.lines : [])).join('\n'), parts: null };
    }
    return { path, content: null, parts };
  });
}

/** 合体の結果に衝突があるか */
export const hasConflicts = (result: FileMerge[]) => result.some((f) => f.parts !== null);

/** 記号のラベル。top が上（<<<<<<<）、bottom が下（>>>>>>>） */
export type MarkerLabels = { top: string; bottom: string };

/**
 * 衝突の部分に記号を書き込んだ中身にする。
 * oursOnTop が false なら、取り込む側を上にする（GitHubの画面）
 */
export function renderConflict(parts: ConflictPart[], labels: MarkerLabels, oursOnTop = true): string {
  return parts
    .flatMap((p) => {
      if (p.type === 'same') return p.lines;
      const [top, bottom] = oursOnTop ? [p.ours, p.theirs] : [p.theirs, p.ours];
      return [
        `${'<'.repeat(MARKER)} ${labels.top}`,
        ...top,
        '='.repeat(MARKER),
        ...bottom,
        `${'>'.repeat(MARKER)} ${labels.bottom}`,
      ];
    })
    .join('\n');
}

/** 衝突の部分を、選んだ側の行にした中身。both は ours のあとに theirs を並べる */
export function resolveParts(parts: ConflictPart[], choice: ConflictChoice): string {
  return parts
    .flatMap((p) => {
      if (p.type === 'same') return p.lines;
      if (choice === 'head') return p.ours;
      if (choice === 'theirs') return p.theirs;
      return [...p.ours, ...p.theirs];
    })
    .join('\n');
}

/** 衝突の記号（<<<<<<< ・ ======= ・ >>>>>>>）が、行の頭に残っているか */
export function hasConflictMarkers(content: string): boolean {
  return /^(<{7}|={7}|>{7})( |$)/m.test(content);
}

/**
 * 衝突したファイルを解く（コマンドではない。競合解決の画面で使う）。
 * 記号を消して、選んだ側の行にした中身を作業フォルダに書く。add するまでは、衝突の一覧からは外れない
 */
export function resolveConflictFile(repo: RepoState, path: string, choice: ConflictChoice): RepoState {
  const parts = repo.merge?.parts[path];
  if (!parts) throw new Error(`${path} は衝突していません`);
  return { ...repo, workingTree: { ...repo.workingTree, [path]: resolveParts(parts, choice) } };
}

/**
 * 開いているプルリクエストの mergeable を、GitHub側（origin）の道の位置から計算し直す。
 * 衝突があるときだけ false を書き、ないときは書かない（省略は「衝突なし」）
 */
export function refreshMergeable(repo: RepoState): RepoState {
  const origin = repo.remotes.origin ?? {};
  return {
    ...repo,
    pullRequests: repo.pullRequests.map((pr) => {
      const [into, from] = [origin[pr.into], origin[pr.from]];
      const conflicted =
        pr.state === 'open' && into !== undefined && from !== undefined && hasConflicts(threeWayMerge(repo, from, into));
      const { mergeable: _, ...rest } = pr;
      return conflicted ? { ...rest, mergeable: false } : rest;
    }),
  };
}

export const MERGE_MESSAGE = (branch: string) => `Merge branch '${branch}'`;

/** merge の途中に、もう一度 merge しようとしたとき（本物の git の文） */
function mergeInProgress(session: Session): ExecResult {
  return session.repo.merge!.conflicts.length > 0
    ? fail(session, 'error: Merging is not possible because you have unmerged files.')
    : fail(session, 'fatal: You have not concluded your merge (MERGE_HEAD exists).');
}

/** 話データのコミットIDを1つ使う */
export function takeCommitId(session: Session): [string, string[]] {
  const [id, ...rest] = session.commitIds;
  if (id === undefined) throw new Error('話データのコミットIDが足りません（commitIds が空です）');
  if (id in session.repo.commits) throw new Error(`話データのコミットID ${id} はすでに使われています`);
  return [id, rest];
}

// git merge 道の名前
export function merge(session: Session, name: string): ExecResult {
  const { repo } = session;
  if (repo.merge) return mergeInProgress(session);
  const theirs = repo.branches[name];
  if (theirs === undefined) return fail(session, `merge: ${name} - not something we can merge`);
  const head = headCommitId(repo);
  if (head === null) throw new Error('コミットがない道での merge は、作っていません');

  // 1. 取り込む道が、今いる道にもう入っている
  if (isAncestor(repo, theirs, head)) return ok(session, 'Already up to date.');

  // 未コミットの変更があるときは止める（本物は、合体で変わるファイルだけを見る。簡略にした）
  if (localChanges(repo).length > 0) return fail(session, 'error: Your local changes would be overwritten by merge.');

  // 2. 今いる道が、取り込む道の先祖：印を進めるだけ（Fast-forward）
  if (isAncestor(repo, head, theirs)) {
    const moved = moveWorkingTree(repo, filesAt(repo, theirs), 'merge');
    if ('error' in moved) return fail(session, moved.error);
    const next: RepoState = { ...repo, workingTree: moved.workingTree, branches: { ...repo.branches, [repo.head]: theirs } };
    return ok(withRepo(session, addReflog(next, theirs, `merge ${name}: Fast-forward`)), `Updating ${head}..${theirs}\nFast-forward`);
  }

  // 3. 道が分かれている：3方向の合体
  const result = threeWayMerge(repo, head, theirs);
  const merged: Record<string, string> = {};
  for (const f of result) {
    if (f.parts) merged[f.path] = renderConflict(f.parts, { top: 'HEAD', bottom: name });
    else if (f.content !== null) merged[f.path] = f.content;
  }
  const moved = moveWorkingTree(repo, merged, 'merge');
  if ('error' in moved) return fail(session, moved.error);

  if (!hasConflicts(result)) {
    const [id, commitIds] = takeCommitId(session);
    const message = MERGE_MESSAGE(name);
    const next: RepoState = {
      ...repo,
      workingTree: moved.workingTree,
      staged: {},
      commits: { ...repo.commits, [id]: { id, message, author: DEFAULT_AUTHOR, date: '', parents: [head, theirs], files: merged } },
      branches: { ...repo.branches, [repo.head]: id },
    };
    // 本物はファイルごとの変更行数も出すが、台本の簡略版に合わせて1行だけ
    return ok({ repo: addReflog(next, id, `merge ${name}: Merge made by the 'ort' strategy.`), commitIds }, "Merge made by the 'ort' strategy.");
  }

  // 衝突：コミットは作らない。衝突しなかったファイルの変更は、本物の git と同じく箱に入れておく
  const before = headFiles(repo);
  const staged: Record<string, string> = {};
  for (const f of result) {
    if (!f.parts && f.content !== null && f.content !== before[f.path]) staged[f.path] = f.content;
  }
  const conflicted = result.filter((f) => f.parts !== null);
  const next: RepoState = {
    ...repo,
    workingTree: moved.workingTree,
    staged,
    merge: {
      branch: name,
      commitId: theirs,
      conflicts: conflicted.map((f) => f.path),
      parts: Object.fromEntries(conflicted.map((f) => [f.path, f.parts!])),
    },
  };
  // 本物は「CONFLICT (content): Merge conflict in ファイル名」だが、台本に合わせて詳細を出さない
  return ok(withRepo(session, next), 'CONFLICT\nAutomatic merge failed; fix conflicts and then commit the result.');
}

// git merge --abort
export function mergeAbort(session: Session): ExecResult {
  const { repo } = session;
  if (!repo.merge) return fail(session, 'fatal: There is no merge to abort (MERGE_HEAD missing).');
  // merge は未コミットの変更がないときだけ始まるので、管理しているファイルは先頭コミットの中身に戻せばよい。
  // まだ知らないファイル（merge で増えたものは除く）は残す
  const head = headFiles(repo);
  const fromMerge = new Set([...Object.keys(repo.staged), ...Object.keys(repo.merge.parts)]);
  const workingTree = { ...head };
  for (const [path, content] of Object.entries(repo.workingTree)) {
    if (!(path in head) && !fromMerge.has(path)) workingTree[path] = content;
  }
  return ok(withRepo(session, { ...repo, workingTree, staged: {}, merge: null }));
}

// merge の途中の git commit（-m なし）：衝突をすべて add し終えていれば、親が2つのコミットを作る
export function commitMerge(session: Session): ExecResult {
  const { repo } = session;
  const state = repo.merge;
  if (!state) throw new Error('merge の途中ではありません');
  // 本物は、このあとに hint と fatal の行も出すが、1行に簡略にする
  if (state.conflicts.length > 0) return fail(session, 'error: Committing is not possible because you have unmerged files.');
  const head = headCommitId(repo)!;
  const [id, commitIds] = takeCommitId(session);
  const message = MERGE_MESSAGE(state.branch);
  const files = { ...headFiles(repo), ...repo.staged };
  const next: RepoState = {
    ...repo,
    staged: {},
    merge: null,
    commits: { ...repo.commits, [id]: { id, message, author: DEFAULT_AUTHOR, date: '', parents: [head, state.commitId], files } },
    branches: { ...repo.branches, [repo.head]: id },
  };
  return ok({ repo: addReflog(next, id, `commit (merge): ${message}`), commitIds }, `[${repo.head} ${id}] ${message}`);
}
