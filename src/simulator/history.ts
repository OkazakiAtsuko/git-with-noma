/**
 * 履歴を直す・戻すコマンド（5章）。git revert / git commit --amend / git reset --hard / git reflog / git restore。
 * たどれなくなったコミットも repo.commits には残る（reflog から見つけて、ID で指定できる）
 */
import { fail, ok, withRepo } from './commands';
import { ambiguousArgument } from './inspect';
import { mergeFileSets, takeCommitId } from './merge';
import { addReflog, filesAt, headCommitId, indexFiles, isTracked, localChanges, untrackedFiles } from './repo';
import type { ExecResult, RepoState, Session } from './types';

/**
 * HEAD・HEAD~N・ブランチ名・コミットIDを、コミットIDにする。見つからなければ null。
 * HEAD~N は、1つ目の親を N 回たどる（本物の git と同じ）
 */
export function resolveRevision(repo: RepoState, revision: string): string | null {
  const relative = /^HEAD(?:~(\d*))?$/.exec(revision);
  if (relative) {
    let id = headCommitId(repo);
    // 「HEAD~」は HEAD~1 と同じ
    const steps = relative[1] === undefined ? 0 : relative[1] === '' ? 1 : Number(relative[1]);
    for (let i = 0; i < steps && id !== null; i++) id = repo.commits[id].parents[0] ?? null;
    return id;
  }
  if (revision in repo.branches) return repo.branches[revision];
  if (revision in repo.commits) return revision;
  return null;
}

/** 作業フォルダを target の中身にする。まだ知らないファイルは残す（reset --hard・revert 用） */
function replaceWorkingTree(repo: RepoState, target: Record<string, string>): Record<string, string> {
  const workingTree = { ...target };
  for (const path of untrackedFiles(repo)) {
    if (!(path in target)) workingTree[path] = repo.workingTree[path];
  }
  return workingTree;
}

// git revert コミットID：取り消したいコミットの「逆の変更」を、新しいコミットとして足す
export function revert(session: Session, revision: string): ExecResult {
  const { repo } = session;
  const head = headCommitId(repo);
  const target = resolveRevision(repo, revision);
  if (target === null || head === null) return fail(session, `fatal: bad revision '${revision}'`);
  const commit = repo.commits[target];
  // merge のコミットの取り消し（-m で親を選ぶ）は扱わない。本物は続けて fatal: revert failed も出すが、1行にする
  if (commit.parents.length > 1) return fail(session, `error: commit ${target} is a merge but no -m option was given.`);
  // 本物は、続けて hint と fatal の行も出すが、1行に簡略にする
  if (localChanges(repo).length > 0) return fail(session, 'error: your local changes would be overwritten by revert.');

  // 基準を取り消すコミット、取り込む側をその親にして、今の中身に「逆の変更」をあてる
  const result = mergeFileSets(commit.files, filesAt(repo, head), filesAt(repo, commit.parents[0] ?? null));
  // あてられないとき（後のコミットが同じ所を変えている）は、本物の git の1行目だけを出して止める（衝突の解決はしない）
  if (result.some((f) => f.parts !== null)) return fail(session, `error: could not revert ${target}... ${commit.message}`);

  const files: Record<string, string> = {};
  for (const f of result) if (f.content !== null) files[f.path] = f.content;
  const [id, commitIds] = takeCommitId(session);
  const message = `Revert "${commit.message}"`;
  const next: RepoState = {
    ...repo,
    workingTree: replaceWorkingTree(repo, files),
    staged: {},
    commits: { ...repo.commits, [id]: { id, message, author: repo.commits[head].author, date: '', parents: [head], files } },
    branches: { ...repo.branches, [repo.head]: id },
  };
  // 本物は変わったファイルの数も出すが、台本の簡略版に合わせて1行だけ
  return ok({ repo: addReflog(next, id, `revert: ${message}`), commitIds }, `[${repo.head} ${id}] ${message}`);
}

// git commit --amend -m "メモ"：直前のコミットを、同じ親・同じ中身で、メモだけ変えた新しいコミットに置き換える
export function amend(session: Session, message: string): ExecResult {
  const { repo } = session;
  const head = headCommitId(repo);
  if (head === null) return fail(session, 'fatal: You have nothing to amend.');
  const before = repo.commits[head];
  const [id, commitIds] = takeCommitId(session);
  const next: RepoState = {
    ...repo,
    commits: { ...repo.commits, [id]: { ...before, id, message } },
    branches: { ...repo.branches, [repo.head]: id },
  };
  // push 済みかどうかは見ない（本物の git も止めない）
  return ok({ repo: addReflog(next, id, `commit (amend): ${message}`), commitIds }, `[${repo.head} ${id}] ${message}`);
}

// git reset --hard HEAD~N / コミットID：今の道の印を戻し、箱と作業フォルダもその中身にする
export function resetHard(session: Session, revision: string): ExecResult {
  const { repo } = session;
  const target = resolveRevision(repo, revision);
  if (target === null) return fail(session, ambiguousArgument(revision));
  const files = filesAt(repo, target);
  const next: RepoState = {
    ...repo,
    workingTree: replaceWorkingTree(repo, files),
    staged: {},
    merge: null,
    branches: { ...repo.branches, [repo.head]: target },
  };
  return ok(
    withRepo(session, addReflog(next, target, `reset: moving to ${revision}`)),
    `HEAD is now at ${target} ${repo.commits[target].message}`,
  );
}

// git reflog：HEAD の動きの記録を、新しい順に出す。本物の git から、色や（HEAD -> 道）などを省いた簡略版
export function reflog(session: Session): ExecResult {
  const lines = session.repo.reflog.map(({ commitId, message }, n) => `${commitId} HEAD@{${n}}: ${message}`);
  return ok(session, lines.join('\n'));
}

// git restore ファイル名 / git restore .：箱の外の変更を捨てて、箱の中身（なければ直前のコミット）に戻す
export function restore(session: Session, path: string): ExecResult {
  const { repo } = session;
  if (path !== '.' && !isTracked(repo, path)) {
    return fail(session, `error: pathspec '${path}' did not match any file(s) known to git`);
  }
  const index = indexFiles(repo);
  const workingTree = { ...repo.workingTree };
  for (const p of path === '.' ? Object.keys(index) : [path]) workingTree[p] = index[p];
  return ok(withRepo(session, { ...repo, workingTree }));
}
