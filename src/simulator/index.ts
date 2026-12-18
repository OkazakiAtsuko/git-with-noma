import {
  add,
  commit,
  createBranch,
  deleteBranch,
  listBranches,
  renameBranch,
  stash,
  stashPop,
  switchBranch,
} from './commands';
import { diff, log, status } from './inspect';
import { commitMerge, merge, mergeAbort } from './merge';
import { tokenize } from './parse';
import { addRemote, listRemotes, pull, push, pushWithoutDestination } from './remote';
import type { ExecResult, RepoState, Session } from './types';

export type {
  Commit,
  ConflictChoice,
  ConflictPart,
  ConversationItem,
  ExecResult,
  ExecStatus,
  InitialCommit,
  InitialRepo,
  MergeState,
  PullRequest,
  ReflogEntry,
  RepoState,
  ReviewResult,
  Session,
} from './types';
export { diffLines } from './diff';
export { log, logOrder } from './inspect';
export type { DiffLine } from './diff';
export { tokenize } from './parse';
export {
  addComment,
  addReview,
  mergePullRequest,
  openPullRequest,
  pullRequestConflicts,
  resolvePullRequestConflicts,
} from './github';
export {
  hasConflictMarkers,
  renderConflict,
  resolveConflictFile,
  resolveParts,
  threeWayMerge,
} from './merge';
export type { FileMerge, MarkerLabels } from './merge';
export { completeRepo, isAncestor, mergeBase, refsByCommit, writeFile } from './repo';
export type { CommitRefs } from './repo';
export { WORKTREE_PATH } from './commands';

export const UNSUPPORTED_MESSAGE = 'このコマンドはまだ使えません';

export function createSession(repo: RepoState, commitIds: string[] = []): Session {
  return { repo, commitIds: [...commitIds] };
}

/**
 * コマンドを1つ実行する。元の session は変えず、新しい session を返す。
 * command はカードの並び（トークン列）か、event 用の文字列。
 */
export function execute(session: Session, command: string[] | string): ExecResult {
  const tokens = typeof command === 'string' ? tokenize(command) : command;
  const unsupported: ExecResult = { session, output: UNSUPPORTED_MESSAGE, status: 'unsupported' };

  if (tokens[0] !== 'git') return unsupported;
  const [, sub, ...args] = tokens;

  switch (sub) {
    case 'add':
      // オプション（-p など）は対応しない
      if (args.some((arg) => arg.startsWith('-'))) return unsupported;
      return add(session, args);
    case 'commit':
      // merge の途中は、-m なしで合体のコミットを作る。-m つきは扱わない（このコマンドはまだ使えません）
      if (session.repo.merge) return args.length === 0 ? commitMerge(session) : unsupported;
      if (args.length === 2 && args[0] === '-m') return commit(session, args[1]);
      return unsupported;
    case 'merge':
      if (args.length === 1 && args[0] === '--abort') return mergeAbort(session);
      if (args.length === 1 && !args[0].startsWith('-')) return merge(session, args[0]);
      return unsupported;
    case 'status':
      return args.length === 0 ? status(session) : unsupported;
    case 'diff':
      return args.length === 0 ? diff(session) : unsupported;
    case 'log':
      return args.length === 0 ? log(session) : unsupported;
    case 'switch':
      if (args.length === 1 && !args[0].startsWith('-')) return switchBranch(session, args[0]);
      return unsupported;
    case 'branch':
      if (args.length === 0) return listBranches(session);
      if (args.length === 1 && !args[0].startsWith('-')) return createBranch(session, args[0]);
      if (args.length === 3 && args[0] === '-m') return renameBranch(session, args[1], args[2]);
      if (args.length === 2 && args[0] === '-d') return deleteBranch(session, args[1]);
      return unsupported;
    case 'stash':
      if (args.length === 0) return stash(session);
      if (args.length === 1 && args[0] === 'pop') return stashPop(session);
      return unsupported;
    case 'remote':
      if (args.length === 3 && args[0] === 'add' && !args[1].startsWith('-')) return addRemote(session, args[1], args[2]);
      if (args.length === 1 && args[0] === '-v') return listRemotes(session);
      return unsupported;
    case 'push':
      // -u と --force はまだ対応しない
      if (args.some((arg) => arg.startsWith('-')) || args.length > 2) return unsupported;
      if (args.length < 2) return pushWithoutDestination(session);
      return push(session, args[0], args[1]);
    case 'pull':
      if (args.length !== 2 || args.some((arg) => arg.startsWith('-'))) return unsupported;
      return pull(session, args[0], args[1]);
    default:
      return unsupported;
  }
}

/** コマンドを順に実行する（event 用）。途中でエラーになっても最後まで実行し、各結果を返す */
export function executeAll(
  session: Session,
  commands: (string[] | string)[],
): { session: Session; results: ExecResult[] } {
  const results: ExecResult[] = [];
  let current = session;
  for (const command of commands) {
    const result = execute(current, command);
    results.push(result);
    current = result.session;
  }
  return { session: current, results };
}
