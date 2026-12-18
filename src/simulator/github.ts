/**
 * GitHubの画面でする操作（プルリクエストの作成・レビュー・Merge pull request）。
 * git のコマンドではないので execute からは呼ばない。話データの event が、origin 側の状態を書き換えるのに使う。
 */
import { refreshMergeable, resolveParts, threeWayMerge } from './merge';
import type { FileMerge } from './merge';
import { track } from './remote';
import { DEFAULT_AUTHOR, isAncestor, selfAndAncestors } from './repo';
import type { ConflictChoice, ConversationItem, PullRequest, RepoState, ReviewResult } from './types';

const REMOTE = 'origin';

function originBranch(repo: RepoState, branch: string): string {
  const id = repo.remotes[REMOTE]?.[branch];
  if (id === undefined) throw new Error(`GitHub側に ${branch} がありません`);
  return id;
}

/** 開いているプルリクエスト（いちばん新しいもの）を書き換える */
function updateOpen(repo: RepoState, update: (pr: PullRequest) => PullRequest): RepoState {
  const index = repo.pullRequests.findLastIndex((pr) => pr.state === 'open');
  if (index < 0) throw new Error('開いているプルリクエストがありません');
  return { ...repo, pullRequests: repo.pullRequests.map((pr, i) => (i === index ? update(pr) : pr)) };
}

const say = (repo: RepoState, item: ConversationItem) =>
  updateOpen(repo, (pr) => ({ ...pr, conversation: [...pr.conversation, item] }));

/** プルリクエストを作る。会話欄には、入れる道にだけあるコミットが古い順に並ぶ */
export function openPullRequest(
  repo: RepoState,
  pr: Pick<PullRequest, 'title' | 'description' | 'from' | 'into' | 'reviewer'>,
): RepoState {
  const base = selfAndAncestors(repo, originBranch(repo, pr.into));
  const commits = [...selfAndAncestors(repo, originBranch(repo, pr.from))].filter((id) => !base.has(id)).reverse();
  const number = Math.max(0, ...repo.pullRequests.map((p) => p.number)) + 1;
  const conversation = commits.map((commitId) => ({ type: 'commit' as const, commitId }));
  return refreshMergeable({
    ...repo,
    pullRequests: [...repo.pullRequests, { ...pr, number, conversation, state: 'open' }],
  });
}

function openPullRequestOf(repo: RepoState): PullRequest {
  const pr = repo.pullRequests.findLast((p) => p.state === 'open');
  if (!pr) throw new Error('開いているプルリクエストがありません');
  return pr;
}

/**
 * プルリクエストの衝突（GitHubの Resolve conflicts の画面に出すもの）。
 * GitHubは、入れ先（main）を、入れる道に取り込む形で解くので、ours が入れる道、theirs が入れ先になる
 */
export function pullRequestConflicts(repo: RepoState): FileMerge[] {
  const pr = openPullRequestOf(repo);
  return threeWayMerge(repo, originBranch(repo, pr.from), originBranch(repo, pr.into)).filter((f) => f.parts);
}

/**
 * GitHubの画面で衝突を解いて Commit merge を押す。
 * 入れる道（GitHub側）に、親が2つ（入れる道の先端、入れ先の先端）のコミットを1つ足し、origin/… の印も進める。
 * choices は、衝突したファイル → 残す側（head は入れる道、theirs は入れ先）
 */
export function resolvePullRequestConflicts(
  repo: RepoState,
  choices: Record<string, ConflictChoice>,
  commitId: string,
): RepoState {
  const pr = openPullRequestOf(repo);
  if (commitId in repo.commits) throw new Error(`話データのコミットID ${commitId} はすでに使われています`);
  const from = originBranch(repo, pr.from);
  const into = originBranch(repo, pr.into);
  const files: Record<string, string> = {};
  for (const f of threeWayMerge(repo, from, into)) {
    if (f.parts) {
      const choice = choices[f.path];
      if (!choice) throw new Error(`${f.path} の残す側が決まっていません`);
      files[f.path] = resolveParts(f.parts, choice);
    } else if (f.content !== null) {
      files[f.path] = f.content;
    }
  }
  const next: RepoState = {
    ...repo,
    commits: {
      ...repo.commits,
      [commitId]: {
        id: commitId,
        message: `Merge branch '${pr.into}' into ${pr.from}`,
        author: DEFAULT_AUTHOR,
        date: '',
        parents: [from, into],
        files,
      },
    },
    remotes: { ...repo.remotes, [REMOTE]: { ...repo.remotes[REMOTE], [pr.from]: commitId } },
  };
  return refreshMergeable(track(say(next, { type: 'commit', commitId }), REMOTE, pr.from, commitId));
}

export const addComment = (repo: RepoState, author: string, text: string) => say(repo, { type: 'comment', author, text });

export const addReview = (repo: RepoState, author: string, result: ReviewResult) =>
  say(repo, { type: 'review', author, result });

/**
 * Merge pull request。GitHub側の入れ先に「親が2つのコミット」（それまでの入れ先の先頭と、入れる道の先頭）を足す。
 * origin/… の印も一緒に進める（本物の git では fetch か pull をするまで動かないが、台本では
 * 「GitHubにある道の位置を示す印」としているため）。
 * 入れ先が入れる道の祖先のとき（道が分かれていないとき）だけに対応する
 */
export function mergePullRequest(repo: RepoState, commitId: string): RepoState {
  const pr = repo.pullRequests.findLast((p) => p.state === 'open');
  if (!pr) throw new Error('開いているプルリクエストがありません');
  if (commitId in repo.commits) throw new Error(`話データのコミットID ${commitId} はすでに使われています`);
  const into = originBranch(repo, pr.into);
  const from = originBranch(repo, pr.from);
  if (!isAncestor(repo, into, from)) throw new Error('道が分かれているプルリクエストの Merge は、まだ作っていません');
  if (pr.mergeable === false) throw new Error('衝突があるプルリクエストは Merge できません');

  const said = say(repo, { type: 'merged', author: DEFAULT_AUTHOR });
  const merged = updateOpen(said, (p) => ({ ...p, state: 'merged' }));
  const tracked = track(
    {
      ...merged,
      commits: {
        ...repo.commits,
        [commitId]: {
          id: commitId,
          message: `Merge pull request from ${pr.from}`,
          author: DEFAULT_AUTHOR,
          date: '',
          parents: [into, from],
          files: repo.commits[from].files,
        },
      },
      remotes: { ...repo.remotes, [REMOTE]: { ...repo.remotes[REMOTE], [pr.into]: commitId } },
    },
    REMOTE,
    pr.into,
    commitId,
  );
  return refreshMergeable(tracked);
}
