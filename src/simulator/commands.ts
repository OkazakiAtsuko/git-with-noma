import {
  DEFAULT_AUTHOR,
  addReflog,
  headCommitId,
  headFiles,
  filesAt,
  isAncestor,
  isTracked,
  localChanges,
  sortPaths,
  stagedChanges,
  untrackedFiles,
} from './repo';
import type { ExecResult, RepoState, Session } from './types';

/**
 * 本物の git が「使っている作業フォルダ」として出すパス。
 * 試作の世界には実際のパスがないため、仮の値を置く（いまいるブランチを -d で消そうとしたときだけ出る）。
 */
export const WORKTREE_PATH = '/home/noma/kintai';

export const ok = (session: Session, output = ''): ExecResult => ({ session, output, status: 'ok' });
export const fail = (session: Session, output: string): ExecResult => ({ session, output, status: 'error' });
export const withRepo = (session: Session, repo: RepoState): Session => ({ ...session, repo });

/**
 * 箱が空で commit できなかったときに出る要約。
 * 本物の git は status と同じファイルの塊も出すが、簡略にして1行目（On branch）と最後の1行だけを出す。
 */
function nothingToCommit(repo: RepoState): string {
  const lines = [`On branch ${repo.head}`];
  const unborn = headCommitId(repo) === null;
  if (unborn) lines.push('', 'Initial commit', '');

  let tail: string;
  if (localChanges(repo).length > 0) {
    tail = 'no changes added to commit (use "git add" and/or "git commit -a")';
  } else if (untrackedFiles(repo).length > 0) {
    tail = 'nothing added to commit but untracked files present (use "git add" to track)';
  } else if (unborn) {
    tail = 'nothing to commit (create/copy files and use "git add" to track)';
  } else {
    tail = 'nothing to commit, working tree clean';
  }
  lines.push(tail);
  return lines.join('\n');
}

// git add ファイル名… / git add .
export function add(session: Session, paths: string[]): ExecResult {
  const { repo } = session;
  if (paths.length === 0) {
    return ok(
      session,
      [
        'Nothing specified, nothing added.',
        "hint: Maybe you wanted to say 'git add .'?",
        'hint: Disable this message with "git config set advice.addEmptyPathspec false"',
      ].join('\n'),
    );
  }

  // 本物の git は、1つでも見つからないファイルがあると何も箱に入れずに止まる
  for (const path of paths) {
    if (path !== '.' && !(path in repo.workingTree) && !isTracked(repo, path)) {
      return fail(session, `fatal: pathspec '${path}' did not match any files`);
    }
  }

  const targets = new Set<string>();
  for (const path of paths) {
    if (path === '.') {
      for (const p of Object.keys(repo.workingTree)) targets.add(p);
    } else if (path in repo.workingTree) {
      targets.add(path);
    }
  }

  const head = headFiles(repo);
  const staged = { ...repo.staged };
  for (const path of targets) {
    const content = repo.workingTree[path];
    if (content === head[path]) {
      // 先頭コミットと同じ中身なら、箱の中に変更はない
      delete staged[path];
    } else {
      staged[path] = content;
    }
  }
  // merge の途中なら、add したファイルを衝突の一覧から外す（記号が残っていても止めない。本物の git と同じ）
  const merge = repo.merge && { ...repo.merge, conflicts: repo.merge.conflicts.filter((path) => !targets.has(path)) };
  return ok(withRepo(session, { ...repo, staged, merge }));
}

// git commit -m "メモ"
export function commit(session: Session, message: string): ExecResult {
  const { repo } = session;
  if (stagedChanges(repo).length === 0) {
    return fail(session, nothingToCommit(repo));
  }

  const [id, ...restIds] = session.commitIds;
  if (id === undefined) {
    throw new Error('話データのコミットIDが足りません（commitIds が空です）');
  }
  if (id in repo.commits) {
    throw new Error(`話データのコミットID ${id} はすでに使われています`);
  }

  const parent = headCommitId(repo);
  const files = { ...filesAt(repo, parent), ...repo.staged };
  const parents = parent === null ? [] : [parent];
  const nextRepo: RepoState = {
    ...repo,
    staged: {},
    commits: { ...repo.commits, [id]: { id, message, author: DEFAULT_AUTHOR, date: '', parents, files } },
    branches: { ...repo.branches, [repo.head]: id },
  };
  const root = parent === null ? ' (root-commit)' : '';
  const reflogMessage = `commit${parent === null ? ' (initial)' : ''}: ${message}`;
  return ok({ repo: addReflog(nextRepo, id, reflogMessage), commitIds: restIds }, `[${repo.head}${root} ${id}] ${message}`);
}

/**
 * 作業フォルダを、移り先のコミットの中身（target）に置き換える。未コミットの変更と未追跡のファイルは引き継ぐ。
 * 上書きされてしまうときは、本物の git と同じエラー文を返す（switch は checkout、pull は merge の文になる）
 */
export function moveWorkingTree(
  repo: RepoState,
  target: Record<string, string>,
  by: 'checkout' | 'merge',
): { workingTree: Record<string, string> } | { error: string } {
  const before = by === 'checkout' ? 'switch branches' : 'merge';
  const current = headFiles(repo);
  const changed = localChanges(repo);

  // 未コミットの変更があり、そのファイルの中身が移り先と今とで違うときはエラー
  const overwritten = changed.filter((path) => target[path] !== current[path]);
  if (overwritten.length > 0) {
    return {
      error: [
        `error: Your local changes to the following files would be overwritten by ${by}:`,
        ...overwritten.map((path) => `\t${path}`),
        `Please commit your changes or stash them before you ${before}.`,
        'Aborting',
      ].join('\n'),
    };
  }

  // 未追跡のファイルと同じ名前のファイルが移り先にあるときも、本物の git は止まる
  const untracked = untrackedFiles(repo);
  const untrackedOverwritten = untracked.filter((path) => path in target);
  if (untrackedOverwritten.length > 0) {
    return {
      error: [
        `error: The following untracked working tree files would be overwritten by ${by}:`,
        ...untrackedOverwritten.map((path) => `\t${path}`),
        `Please move or remove them before you ${before}.`,
        'Aborting',
      ].join('\n'),
    };
  }

  const workingTree = { ...target };
  for (const path of [...changed, ...untracked]) {
    if (path in repo.workingTree) {
      workingTree[path] = repo.workingTree[path];
    } else {
      delete workingTree[path];
    }
  }
  return { workingTree };
}

// git switch ブランチ名
export function switchBranch(session: Session, name: string): ExecResult {
  const { repo } = session;
  if (!(name in repo.branches)) {
    return fail(session, `fatal: invalid reference: ${name}`);
  }

  const changed = localChanges(repo);
  const modifiedLines = changed.map((path) => `M\t${path}`);
  // 本物の git は、いまいるブランチへの switch も記録する
  const withReflog = (next: RepoState) =>
    addReflog(next, repo.branches[name], `checkout: moving from ${repo.head} to ${name}`);
  if (name === repo.head) {
    return ok(withRepo(session, withReflog(repo)), [...modifiedLines, `Already on '${name}'`].join('\n'));
  }

  const moved = moveWorkingTree(repo, filesAt(repo, repo.branches[name]), 'checkout');
  if ('error' in moved) return fail(session, moved.error);
  const { workingTree } = moved;
  return ok(
    withRepo(session, withReflog({ ...repo, head: name, workingTree })),
    [...modifiedLines, `Switched to branch '${name}'`].join('\n'),
  );
}

/**
 * git switch -c 道の名前 [起点]：新しい道を作って、そこへ移る。起点はコミットID（たどれないものも可）か道の名前。
 * 起点を省くと、今いる場所から作る。起点の解釈は history.ts の resolveRevision を使う
 */
export function switchCreate(session: Session, name: string, start: string | null, startId: string | null): ExecResult {
  const { repo } = session;
  if (name in repo.branches) return fail(session, `fatal: a branch named '${name}' already exists`);
  if (start !== null && startId === null) return fail(session, `fatal: invalid reference: ${start}`);
  const target = start === null ? headCommitId(repo) : startId;
  if (target === null) throw new Error('コミットがない道からの switch -c は、作っていません');

  const moved = moveWorkingTree(repo, filesAt(repo, target), 'checkout');
  if ('error' in moved) return fail(session, moved.error);
  const changed = localChanges(repo).map((path) => `M\t${path}`);
  const next: RepoState = {
    ...repo,
    head: name,
    workingTree: moved.workingTree,
    branches: { ...repo.branches, [name]: target },
  };
  return ok(
    withRepo(session, addReflog(next, target, `checkout: moving from ${repo.head} to ${name}`)),
    [...changed, `Switched to a new branch '${name}'`].join('\n'),
  );
}

// git branch
export function listBranches(session: Session): ExecResult {
  const { repo } = session;
  const lines = sortPaths(Object.keys(repo.branches)).map(
    (name) => `${name === repo.head ? '*' : ' '} ${name}`,
  );
  return ok(session, lines.join('\n'));
}

// git branch 名前：いまのコミットに新しい名前を付ける。いまいるブランチは変わらない
export function createBranch(session: Session, name: string): ExecResult {
  const { repo } = session;
  const headId = headCommitId(repo);
  if (headId === null) {
    return fail(session, `fatal: not a valid object name: '${repo.head}'`);
  }
  if (name in repo.branches) {
    return fail(session, `fatal: a branch named '${name}' already exists`);
  }
  return ok(withRepo(session, { ...repo, branches: { ...repo.branches, [name]: headId } }));
}

// git branch -m 古い名前 新しい名前：いまいるブランチの名前を変えたら、head も新しい名前になる
export function renameBranch(session: Session, oldName: string, newName: string): ExecResult {
  const { repo } = session;
  if (!(oldName in repo.branches)) {
    return fail(session, `fatal: no branch named '${oldName}'`);
  }
  if (oldName !== newName && newName in repo.branches) {
    return fail(session, `fatal: a branch named '${newName}' already exists`);
  }
  const branches = Object.fromEntries(
    Object.entries(repo.branches).map(([name, id]) => [name === oldName ? newName : name, id]),
  );
  const head = repo.head === oldName ? newName : repo.head;
  return ok(withRepo(session, { ...repo, branches, head }));
}

// git branch -d 名前
export function deleteBranch(session: Session, name: string): ExecResult {
  const { repo } = session;
  if (!(name in repo.branches)) {
    return fail(session, `error: branch '${name}' not found`);
  }
  if (name === repo.head) {
    return fail(session, `error: cannot delete branch '${name}' used by worktree at '${WORKTREE_PATH}'`);
  }
  if (!isAncestor(repo, repo.branches[name], headCommitId(repo))) {
    // 本物の git は、このあとに -D を勧めるヒントを出すが、台本の出力に合わせて省く
    return fail(session, `error: the branch '${name}' is not fully merged`);
  }
  const branches = { ...repo.branches };
  delete branches[name];
  // 本物の git は末尾に「 (was <ID>).」がつくが、仕様の出力に合わせて省く
  return ok(withRepo(session, { ...repo, branches }), `Deleted branch ${name}`);
}

// git stash
export function stash(session: Session): ExecResult {
  const { repo } = session;
  const headId = headCommitId(repo);
  if (headId === null) {
    return fail(session, 'You do not have the initial commit yet');
  }
  const changed = localChanges(repo);
  if (changed.length === 0) {
    return ok(session, 'No local changes to save');
  }

  const head = headFiles(repo);
  const entry: Record<string, string> = {};
  const workingTree = { ...repo.workingTree };
  for (const path of changed) {
    if (path in repo.workingTree) entry[path] = repo.workingTree[path];
    if (path in head) {
      workingTree[path] = head[path];
    } else {
      delete workingTree[path];
    }
  }

  const nextRepo: RepoState = { ...repo, workingTree, staged: {}, stash: [entry, ...repo.stash] };
  const subject = repo.commits[headId].message;
  return ok(
    withRepo(session, nextRepo),
    `Saved working directory and index state WIP on ${repo.head}: ${headId} ${subject}`,
  );
}

// git stash pop
export function stashPop(session: Session): ExecResult {
  const { repo } = session;
  const [entry, ...rest] = repo.stash;
  if (entry === undefined) {
    return fail(session, 'No stash entries found.');
  }

  const changed = new Set(localChanges(repo));
  const conflicts = sortPaths(Object.keys(entry).filter((path) => changed.has(path)));
  if (conflicts.length > 0) {
    return fail(
      session,
      [
        'error: Your local changes to the following files would be overwritten by merge:',
        ...conflicts.map((path) => `\t${path}`),
        'Please commit your changes or stash them before you merge.',
        'Aborting',
        'The stash entry is kept in case you need it again.',
      ].join('\n'),
    );
  }

  const head = headFiles(repo);
  const workingTree = { ...repo.workingTree, ...entry };
  // 戻したファイルの一覧（本物の git の status と同じ書き方で、ファイルの行だけを出す）
  const lines = sortPaths(Object.keys(entry)).map((path) =>
    path in head ? `\tmodified:   ${path}` : `\tnew file:   ${path}`,
  );
  return ok(withRepo(session, { ...repo, workingTree, stash: rest }), lines.join('\n'));
}
