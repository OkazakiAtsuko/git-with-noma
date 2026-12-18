/**
 * リモート（GitHub側）とやりとりするコマンド。
 * コミットは手元とリモートで同じ入れ物（repo.commits）を使い、リモートが別に持つのはブランチの位置（remotes）だけ。
 * 先頭のコミットが決まれば祖先も決まるので、「コミットを送る」のはブランチの位置を進めることで表す。
 */
import { fail, moveWorkingTree, ok, withRepo } from './commands';
import { refreshMergeable } from './merge';
import { addReflog, filesAt, headCommitId, isAncestor } from './repo';
import type { ExecResult, RepoState, Session } from './types';

/** 行き先を書かない git push。本物のエラー文は出さず、台本に合わせた簡単な文にする */
export const PUSH_NO_DESTINATION = 'どこへ、何を送るのか、決まらないよ。行き先まで書こう';
/**
 * 手元とリモートの道が分かれているときの push の拒否（5-6の台本の表示）。
 * 本物の git とは書き方が違う（To の行がない、理由が2行目、hint が日本語）。仕様で台本に合わせると決めた
 */
export const PUSH_DIVERGED = (branch: string) =>
  [
    `! [rejected]  ${branch} -> ${branch}`,
    '  (non-fast-forward)',
    'error: failed to push some refs',
    'hint: リモートに、手元にないコミットがあります',
  ].join('\n');
/** 道が分かれているときの git pull（本物なら merge になる）。4章で作る */
export const PULL_DIVERGED = '道が分かれているときの pull は、4章で扱います';

const unknownRemote = (session: Session, name: string) =>
  fail(
    session,
    [
      `fatal: '${name}' does not appear to be a git repository`,
      'fatal: Could not read from remote repository.',
      '',
      'Please make sure you have the correct access rights',
      'and the repository exists.',
    ].join('\n'),
  );

/** 手元が記憶しているリモートの位置（origin/main など）を書き換える */
export const track = (repo: RepoState, remote: string, branch: string, commitId: string): RepoState => ({
  ...repo,
  remoteTracking: { ...repo.remoteTracking, [`${remote}/${branch}`]: commitId },
});

// git remote add 名前 住所
export function addRemote(session: Session, name: string, url: string): ExecResult {
  const { repo } = session;
  if (name in repo.remoteUrls) return fail(session, `error: remote ${name} already exists.`);
  return ok(
    withRepo(session, {
      ...repo,
      remoteUrls: { ...repo.remoteUrls, [name]: url },
      remotes: { ...repo.remotes, [name]: repo.remotes[name] ?? {} },
    }),
  );
}

// git remote -v
export function listRemotes(session: Session): ExecResult {
  const lines = Object.entries(session.repo.remoteUrls).flatMap(([name, url]) => [
    `${name}\t${url} (fetch)`,
    `${name}\t${url} (push)`,
  ]);
  return ok(session, lines.join('\n'));
}

// git push / git push 名前
export const pushWithoutDestination = (session: Session): ExecResult => fail(session, PUSH_NO_DESTINATION);

/** 送った道のプルリクエストが開いていれば、新しく届いたコミットを会話欄に足す（道の先が進めば、自動で最新になる） */
function updatePullRequests(repo: RepoState, branch: string, from: string, to: string): RepoState {
  const fresh: string[] = [];
  let current: string | undefined = to;
  while (current !== undefined && current !== from) {
    fresh.unshift(current);
    current = repo.commits[current].parents[0];
  }
  return {
    ...repo,
    pullRequests: repo.pullRequests.map((pr) =>
      pr.state === 'open' && pr.from === branch
        ? { ...pr, conversation: [...pr.conversation, ...fresh.map((commitId) => ({ type: 'commit' as const, commitId }))] }
        : pr,
    ),
  };
}

// git push 名前 ブランチ
export function push(session: Session, remote: string, branch: string): ExecResult {
  const { repo } = session;
  const url = repo.remoteUrls[remote];
  if (url === undefined) return unknownRemote(session, remote);

  const failed = `error: failed to push some refs to '${url}'`;
  const local = repo.branches[branch];
  if (local === undefined) return fail(session, `error: src refspec ${branch} does not match any\n${failed}`);

  const current = repo.remotes[remote]?.[branch];
  if (current !== undefined && !isAncestor(repo, current, local) && !isAncestor(repo, local, current)) {
    // 手元とリモートの道が分かれている（両方に、相手にないコミットがある）。5章の台本の簡略版（hintは日本語）
    return fail(session, PUSH_DIVERGED(branch));
  }
  if (current !== undefined && !isAncestor(repo, current, local)) {
    // リモートの先頭を手元がもう知っているかどうかで、本物の git は理由の書き方を変える
    const known = repo.remoteTracking[`${remote}/${branch}`] === current;
    return fail(
      session,
      [`To ${url}`, ` ! [rejected]        ${branch} -> ${branch} (${known ? 'non-fast-forward' : 'fetch first'})`, failed].join('\n'),
    );
  }

  let next = track(repo, remote, branch, local);
  if (current === local) return ok(withRepo(session, next), 'Everything up-to-date');

  next = { ...next, remotes: { ...next.remotes, [remote]: { ...next.remotes[remote], [branch]: local } } };
  if (current !== undefined) next = updatePullRequests(next, branch, current, local);
  // 道が進むと、プルリクエストの衝突のあり・なしも変わる
  next = refreshMergeable(next);
  const result =
    current === undefined
      ? ` * [new branch]      ${branch} -> ${branch}`
      : `   ${current}..${local}  ${branch} -> ${branch}`;
  return ok(withRepo(session, next), `To ${url}\n${result}`);
}

// git pull 名前 ブランチ
export function pull(session: Session, remote: string, branch: string): ExecResult {
  const { repo } = session;
  const url = repo.remoteUrls[remote];
  if (url === undefined) return unknownRemote(session, remote);

  const target = repo.remotes[remote]?.[branch];
  if (target === undefined) return fail(session, `fatal: couldn't find remote ref ${branch}`);

  const head = headCommitId(repo);
  const tracked = track(repo, remote, branch, target);
  if (isAncestor(repo, target, head)) return ok(withRepo(session, tracked), 'Already up to date.');
  if (head !== null && !isAncestor(repo, head, target)) return fail(session, PULL_DIVERGED);

  const moved = moveWorkingTree(repo, filesAt(repo, target), 'merge');
  if ('error' in moved) return fail(session, moved.error);

  const next: RepoState = {
    ...tracked,
    workingTree: moved.workingTree,
    branches: { ...repo.branches, [repo.head]: target },
  };
  // 本物は「Updating 古いID..新しいID」だが、台本の簡略版に合わせて道の名前を出す
  return ok(
    withRepo(session, addReflog(next, target, 'pull: Fast-forward')),
    [
      `From ${url.replace(/\.git$/, '')}`,
      ` * branch            ${branch.padEnd(10)} -> FETCH_HEAD`,
      `Updating ${repo.head}`,
      'Fast-forward',
    ].join('\n'),
  );
}
