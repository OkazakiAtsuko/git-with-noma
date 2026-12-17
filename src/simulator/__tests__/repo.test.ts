/** 状態の補助関数（isAncestor、mergeBase、completeRepo）と、コマンドが足す記録（reflog） */
import { describe, expect, it } from 'vitest';
import { completeRepo, createSession, execute, isAncestor, mergeBase } from '..';
import type { RepoState } from '..';
import { commitIds1_5, repo1_5, repo2_2, repo2_6 } from './fixtures';

/** コミットID → 親 の表から、グラフの形だけを持つ状態を作る */
function graph(parents: Record<string, string[]>): RepoState {
  return completeRepo({
    workingTree: {},
    staged: {},
    commits: Object.fromEntries(
      Object.entries(parents).map(([id, p]) => [id, { id, message: id, parents: p, files: {} }]),
    ),
    branches: {},
    head: 'main',
    stash: [],
  });
}

/**
 * a ─ b ─ c ─ m ─ e   （m は c と y を合体したコミット）
 *      └ x ─ y ┘
 *             └ z      z は合体のあとに y から伸びた道。lone はつながりのないコミット
 */
const merged = graph({
  a: [],
  b: ['a'],
  c: ['b'],
  x: ['b'],
  y: ['x'],
  m: ['c', 'y'],
  e: ['m'],
  z: ['y'],
  lone: [],
});

describe('isAncestor', () => {
  it.each([
    ['a', 'c', true],
    ['c', 'a', false],
    ['c', 'y', false],
    ['c', 'm', true], // 1つ目の親
    ['y', 'm', true], // 2つ目の親
    ['x', 'e', true], // 2つ目の親の、さらに先祖
    ['z', 'e', false],
    ['lone', 'e', false],
    ['m', 'm', true], // 自身も先祖に数える
  ])('%s は %s の先祖か → %s', (a, b, expected) => {
    expect(isAncestor(merged, a, b)).toBe(expected);
  });

  it('コミットがまだないとき（null）は false', () => {
    expect(isAncestor(merged, 'a', null)).toBe(false);
  });
});

describe('mergeBase', () => {
  it.each([
    ['c', 'y', 'b'], // 分かれた道
    ['a', 'c', 'a'], // 一方が他方の先祖（Fast-forward できる形）
    ['c', 'c', 'c'],
    ['e', 'z', 'y'], // 合体のあとは、2つ目の親の側が共通の先祖になる
    ['lone', 'e', null],
  ])('%s と %s → %s（逆順でも同じ）', (a, b, expected) => {
    expect(mergeBase(merged, a, b)).toBe(expected);
    expect(mergeBase(merged, b, a)).toBe(expected);
  });

  it('近道があっても、先祖の先祖ではなく一番新しい共通の先祖を返す', () => {
    // q の1つ目の親は古い a、2つ目の親は新しい b
    const repo = graph({ a: [], b: ['a'], p: ['b'], q: ['a', 'b'] });
    expect(mergeBase(repo, 'p', 'q')).toBe('b');
    expect(mergeBase(repo, 'q', 'p')).toBe('b');
  });
});

describe('git branch -d と合体のコミット', () => {
  it('2つ目の親として取り込んだ道は、合流済みなので消せる', () => {
    const repo: RepoState = { ...merged, branches: { main: 'm', feature: 'y', ahead: 'z' } };
    expect(execute(createSession(repo), 'git branch -d feature').output).toBe('Deleted branch feature');
    expect(execute(createSession(repo), 'git branch -d ahead').output).toContain('is not fully merged');
  });
});

describe('completeRepo', () => {
  const { workingTree, staged, commits, branches, head, stash } = repo2_2();
  const initial = { workingTree, staged, commits, branches, head, stash };

  it('省略した項目は「空」になる', () => {
    expect(completeRepo(initial)).toEqual({
      ...initial,
      remoteUrls: {},
      remotes: {},
      remoteTracking: {},
      merge: null,
      reflog: [],
      pullRequests: [],
    });
  });

  it('書いてある項目はそのまま残る', () => {
    const remotes = { origin: { main: 'c3c0003' } };
    expect(completeRepo({ ...initial, remotes }).remotes).toEqual(remotes);
  });
});

/** 文言は、手元の git 2.53.0 の git reflog の出力に合わせている */
describe('reflog', () => {
  it('コミットを新しい順に記録する。最初のコミットは commit (initial)', () => {
    let s = createSession(repo1_5(), commitIds1_5);
    s = execute(s, 'git commit -m "1つ目"').session;
    s = execute(s, 'git add .').session;
    s = execute(s, 'git commit -m "2つ目"').session;
    expect(s.repo.reflog).toEqual([
      { commitId: '4b7d8e0', message: 'commit: 2つ目' },
      { commitId: 'a21c5f9', message: 'commit (initial): 1つ目' },
    ]);
  });

  it('switch は移り先の先頭コミットを記録する。いまいるブランチへの switch も記録する', () => {
    let s = createSession(repo2_6());
    s = execute(s, 'git switch feature/1-leave-request').session;
    s = execute(s, 'git switch feature/1-leave-request').session;
    expect(s.repo.reflog).toEqual([
      { commitId: 'd4d0004', message: 'checkout: moving from feature/1-leave-request to feature/1-leave-request' },
      { commitId: 'd4d0004', message: 'checkout: moving from main to feature/1-leave-request' },
    ]);
  });

  it('失敗したコマンドと、HEAD を動かさないコマンドは記録しない', () => {
    let s = createSession(repo2_6());
    for (const c of ['git switch nope', 'git commit -m "x"', 'git status', 'git branch', 'git add .']) {
      s = execute(s, c).session;
    }
    expect(s.repo.reflog).toEqual([]);
  });
});
