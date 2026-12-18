/** 状態を見るだけのコマンド（status / diff / log）。どれも状態を変えない */
import { diffLines } from './diff';
import type { DiffLine } from './diff';
import {
  headCommitId,
  headFiles,
  inDataOrder,
  indexFiles,
  selfAndAncestors,
  stagedChanges,
  unstagedChanges,
  untrackedFiles,
} from './repo';
import type { ExecResult, RepoState, Session } from './types';

/** 本物の git が、知らない名前・ID を渡されたときに出す文（reset・diff など） */
export const ambiguousArgument = (argument: string) =>
  [
    `fatal: ambiguous argument '${argument}': unknown revision or path not in the working tree.`,
    "Use '--' to separate paths from revisions, like this:",
    "'git <command> [<revision>...] -- [<file>...]'",
  ].join('\n');

/**
 * git status。本物の git から（use "git add" …）などの案内を省いた簡略版。
 * 箱の中／箱の外／まだ知らない の三つの塊を、空のものは飛ばして出す。
 */
export function status(session: Session): ExecResult {
  const { repo } = session;
  const head = headFiles(repo);
  const unborn = headCommitId(repo) === null;

  // merge の途中で、まだ add していない衝突のファイル（「箱の外」ではなく Unmerged paths に出す）
  const unmerged = repo.merge?.conflicts ?? [];
  const block = (title: string, lines: string[]) =>
    lines.length === 0 ? [] : [[title, ...lines.map((line) => `\t${line}`)].join('\n')];
  const blocks = [
    ...block(
      'Changes to be committed:',
      inDataOrder(repo, stagedChanges(repo)).map((path) => `${path in head ? 'modified:' : 'new file:'}   ${path}`),
    ),
    ...block(
      'Unmerged paths:',
      unmerged.map((path) => `both modified:   ${path}`),
    ),
    ...block(
      'Changes not staged for commit:',
      unstagedChanges(repo)
        .filter((path) => !unmerged.includes(path))
        .map((path) => `${path in repo.workingTree ? 'modified:' : 'deleted: '}   ${path}`),
    ),
    ...block('Untracked files:', inDataOrder(repo, untrackedFiles(repo))),
  ];
  if (blocks.length === 0 && !repo.merge) {
    blocks.push(
      unborn
        ? 'nothing to commit (create/copy files and use "git add" to track)'
        : 'nothing to commit, working tree clean',
    );
  }

  let header = `On branch ${repo.head}\n${unborn ? '\nNo commits yet\n\n' : ''}`;
  if (repo.merge) {
    // 本物は、続けて（fix conflicts and run "git commit"）などの案内も出すが、省く
    header += unmerged.length > 0 ? 'You have unmerged paths.\n\n' : 'All conflicts fixed but you are still merging.\n\n';
  }
  return { session, output: header + blocks.join('\n\n'), status: 'ok' };
}

/** 変更の前後に何行の「変わらない行」を見せるか（本物の git と同じ） */
const CONTEXT = 3;

const MARK: Record<DiffLine['type'], string> = { same: ' ', added: '+', removed: '-' };

const toLines = (content: string | undefined) => (content ? content.split('\n') : []);

/** 差分を、離れた変更ごとの塊（@@ の見出しつき）に分けた文字列にする */
function formatHunks(lines: DiffLine[]): string[] {
  // 変更のある行から CONTEXT 行以内だけを見せる。続いている範囲が1つの塊になる
  const visible = lines.map((_, i) =>
    lines.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some((line) => line.type !== 'same'),
  );

  const output: string[] = [];
  let before = 0; // ここまでに通った、変更前・変更後の行数
  let after = 0;
  for (let i = 0; i < lines.length; ) {
    if (!visible[i]) {
      before += 1;
      after += 1;
      i += 1;
      continue;
    }
    const gap = visible.indexOf(false, i);
    const hunk = lines.slice(i, gap < 0 ? lines.length : gap);
    const beforeCount = hunk.filter((line) => line.type !== 'added').length;
    const afterCount = hunk.filter((line) => line.type !== 'removed').length;
    output.push(`@@ -${range(before, beforeCount)} +${range(after, afterCount)} @@`);
    output.push(...hunk.map((line) => MARK[line.type] + line.text));
    before += beforeCount;
    after += afterCount;
    i += hunk.length;
  }
  return output;
}

/** @@ の見出しの「開始行,行数」。本物の git と同じく、1行なら行数を省き、0行なら1つ前の行を指す */
function range(passed: number, count: number): string {
  if (count === 1) return `${passed + 1}`;
  return `${count === 0 ? passed : passed + 1},${count}`;
}

/**
 * git diff / git diff ファイル名（箱の外の変更だけ）。本物の git から index・---・+++ の行を省いた簡略版。
 * ファイル名を書くと、そのファイルだけを出す
 */
export function diff(session: Session, path: string | null = null): ExecResult {
  const { repo } = session;
  const index = indexFiles(repo);
  if (path !== null && !(path in index) && !(path in repo.workingTree)) {
    return { session, output: ambiguousArgument(path), status: 'error' };
  }
  const paths = unstagedChanges(repo).filter((p) => path === null || p === path);
  const output = paths.flatMap((path) => [
    `diff --git a/${path} b/${path}`,
    ...formatHunks(diffLines(toLines(index[path]), toLines(repo.workingTree[path]))),
  ]);
  return { session, output: output.join('\n'), status: 'ok' };
}

/**
 * いまのブランチの先頭からたどれるコミットIDを、新しい順に並べる。
 * 日時は表示用の文字列なので使わず、「子は必ず親より先」になるように並べる。
 * 合体のコミットの次には、取り込んだ側（2つ目の親）のコミットを先に出す。
 */
export function logOrder(repo: RepoState): string[] {
  const head = headCommitId(repo);
  if (head === null) return [];

  // まだ並べていない子の数。0 になったコミットから並べられる
  const waiting = new Map<string, number>();
  for (const id of selfAndAncestors(repo, head)) {
    for (const parent of repo.commits[id].parents) waiting.set(parent, (waiting.get(parent) ?? 0) + 1);
  }
  const order: string[] = [];
  const ready = [head];
  while (ready.length > 0) {
    const id = ready.pop()!;
    order.push(id);
    for (const parent of repo.commits[id].parents) {
      const rest = waiting.get(parent)! - 1;
      waiting.set(parent, rest);
      if (rest === 0) ready.push(parent);
    }
  }
  return order;
}

/** git log。本物の git から（HEAD -> main）や Merge: の行を省いた簡略版 */
export function log(session: Session): ExecResult {
  const { repo } = session;
  const order = logOrder(repo);
  if (order.length === 0) {
    const output = `fatal: your current branch '${repo.head}' does not have any commits yet`;
    return { session, output, status: 'error' };
  }
  const entries = order.map((id) => {
    const { author, date, message } = repo.commits[id];
    return [`commit ${id}`, `Author: ${author}`, `Date:   ${date}`.trimEnd(), '', `    ${message}`].join('\n');
  });
  return { session, output: entries.join('\n\n'), status: 'ok' };
}
