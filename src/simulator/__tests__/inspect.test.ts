/** status / diff / log。書式は、手元の git 2.53.0 の出力から案内の行などを省いたもの */
import { describe, expect, it } from 'vitest';
import { completeRepo, createSession, execute, writeFile } from '..';
import type { InitialCommit, RepoState } from '..';
import { repo1_3, repo1_5, repo2_2 } from './fixtures';

/** 実行して成功し、状態が変わらないことを確かめて、出力を返す */
function show(repo: RepoState, command: string): string {
  const s = createSession(repo);
  const r = execute(s, command);
  expect(r.status, r.output).toBe('ok');
  expect(r.session).toBe(s);
  return r.output;
}

const lines = (...l: string[]) => l.join('\n');

/** コミット1つ（a, b, c の3ファイル）から始まる状態 */
const base = (over: Partial<RepoState> = {}): RepoState => {
  const files = { b: 'b1', a: 'a1', c: 'c1' };
  return {
    ...completeRepo({
      workingTree: files,
      staged: {},
      commits: { x1: { id: 'x1', message: '最初', parents: [], files } },
      branches: { main: 'x1' },
      head: 'main',
      stash: [],
    }),
    ...over,
  };
};

describe('git status', () => {
  it('1-4：コミットがなく、箱の中・箱の外・まだ知らないファイルが混ざる（打刻画面は両方に出る）', () => {
    expect(show(repo1_5(), 'git status')).toBe(
      lines(
        'On branch main',
        '',
        'No commits yet',
        '',
        'Changes to be committed:',
        '\tnew file:   打刻画面',
        '',
        'Changes not staged for commit:',
        '\tmodified:   打刻画面',
        '',
        'Untracked files:',
        '\t休暇申請画面',
      ),
    );
  });

  it('コミットがあるとき：三つの塊が混ざり、ファイルはデータに書いた順に並ぶ', () => {
    const repo = base({ workingTree: { b: 'b2', a: 'a2', c: 'c2', z: 'z', d: 'd' }, staged: { a: 'a2', b: 'b2' } });
    expect(show(repo, 'git status')).toBe(
      lines(
        'On branch main',
        'Changes to be committed:',
        '\tmodified:   b',
        '\tmodified:   a',
        '',
        'Changes not staged for commit:',
        '\tmodified:   c',
        '',
        'Untracked files:',
        '\tz',
        '\td',
      ),
    );
  });

  it('空の塊は出さない', () => {
    expect(show(repo1_3(), 'git status')).toBe(
      lines('On branch main', '', 'No commits yet', '', 'Untracked files:', '\t打刻画面', '\t休暇申請画面'),
    );
  });

  it('箱に入れたあとで直前のコミットの中身に戻したファイルは、箱の中と外の両方に出る', () => {
    expect(show(base({ staged: { a: 'a2' } }), 'git status')).toBe(
      lines('On branch main', 'Changes to be committed:', '\tmodified:   a', '', 'Changes not staged for commit:', '\tmodified:   a'),
    );
  });

  it('作業フォルダから消えたファイルは deleted', () => {
    expect(show(base({ workingTree: { a: 'a1', b: 'b1' } }), 'git status')).toBe(
      lines('On branch main', 'Changes not staged for commit:', '\tdeleted:    c'),
    );
  });

  it('変更がない', () => {
    expect(show(repo2_2(), 'git status')).toBe('On branch main\nnothing to commit, working tree clean');
  });

  it('コミットもファイルもない', () => {
    expect(show({ ...repo1_3(), workingTree: {} }, 'git status')).toBe(
      'On branch main\n\nNo commits yet\n\nnothing to commit (create/copy files and use "git add" to track)',
    );
  });
});

describe('git diff', () => {
  it('1-4：箱の中身と作業フォルダを比べる（コミットがなくてもよい。まだ知らないファイルは出ない）', () => {
    expect(show(repo1_5(), 'git diff')).toBe(
      lines(
        'diff --git a/打刻画面 b/打刻画面',
        '@@ -1,4 +1,4 @@',
        ' <div class="large">',
        '     <button>出勤する</button>',
        '-    <button>退勤</button>',
        '+    <button>退勤する</button>',
        ' </div>',
      ),
    );
  });

  it('箱に入れていなければ直前のコミットと比べ、箱に入れ終えた変更は出ない', () => {
    const repo = base({ workingTree: { b: 'b2', a: 'a2', c: 'c1' }, staged: { a: 'a2' } });
    expect(show(repo, 'git diff')).toBe(lines('diff --git a/b b/b', '@@ -1 +1 @@', '-b1', '+b2'));
  });

  it('変更がなければ何も出さない', () => {
    expect(show(repo2_2(), 'git diff')).toBe('');
  });

  it('離れた変更は塊を分け、前後3行だけを見せる', () => {
    const before = Array.from({ length: 12 }, (_, i) => `${i + 1}`);
    const files = { f: before.join('\n') };
    const repo = base({
      commits: { x1: { id: 'x1', message: 'm', author: '', date: '', parents: [], files } },
      workingTree: { f: [...before.map((l) => (l === '1' ? 'X' : l)), '13'].join('\n') },
    });
    expect(show(repo, 'git diff')).toBe(
      lines(
        'diff --git a/f b/f',
        '@@ -1,4 +1,4 @@',
        '-1',
        '+X',
        ' 2',
        ' 3',
        ' 4',
        '@@ -10,3 +10,4 @@',
        ' 10',
        ' 11',
        ' 12',
        '+13',
      ),
    );
  });

  it('複数のファイルは、データに書いた順に続けて出す', () => {
    const output = show(base({ workingTree: { b: 'b2', a: 'a2', c: 'c1' } }), 'git diff');
    expect(output.split('\n').filter((l) => l.startsWith('diff'))).toEqual(['diff --git a/b b/b', 'diff --git a/a b/a']);
  });
});

describe('git log', () => {
  const withCommits = (commits: InitialCommit[], tip: string) =>
    completeRepo({
      workingTree: {},
      staged: {},
      commits: Object.fromEntries(commits.map((c) => [c.id, c])),
      branches: { main: tip },
      head: 'main',
      stash: [],
    });
  const c = (id: string, ...parents: string[]): InitialCommit => ({ id, message: id, parents, files: {} });
  const ids = (repo: RepoState) => [...show(repo, 'git log').matchAll(/^commit (.+)$/gm)].map((m) => m[1]);

  it('新しい順に、名札・名前・日時・メモを出す。author を省略すると「野間」、date を省略すると空', () => {
    const repo = withCommits(
      [c('a1'), { ...c('b2', 'a1'), message: '退勤ボタンの文言を変更', author: '土井', date: '12月10日 15:20' }],
      'b2',
    );
    expect(show(repo, 'git log')).toBe(
      lines(
        'commit b2',
        'Author: 土井',
        'Date:   12月10日 15:20',
        '',
        '    退勤ボタンの文言を変更',
        '',
        'commit a1',
        'Author: 野間',
        'Date:',
        '',
        '    a1',
      ),
    );
  });

  it('コミットがまだないとエラー', () => {
    const r = execute(createSession(repo1_3()), 'git log');
    expect(r.status).toBe('error');
    expect(r.output).toBe("fatal: your current branch 'main' does not have any commits yet");
  });

  it('いまのブランチからたどれるコミットだけを出す', () => {
    expect(ids(withCommits([c('a'), c('b', 'a'), c('other', 'a')], 'b'))).toEqual(['b', 'a']);
  });

  it('親が複数：両方の側を1回ずつ、子が必ず親より先になる順に出す', () => {
    // a ─ b ─ c ─ m ─ e、b から分かれた x ─ y を m で合体
    const repo = withCommits(
      [c('a'), c('b', 'a'), c('c', 'b'), c('x', 'b'), c('y', 'x'), c('m', 'c', 'y'), c('e', 'm')],
      'e',
    );
    expect(ids(repo)).toEqual(['e', 'm', 'y', 'x', 'c', 'b', 'a']);
  });
});

it('git add はファイル名を並べて入れられ、入れた分だけが箱の中に移る', () => {
  let repo = base();
  for (const p of ['a', 'b', 'c']) repo = writeFile(repo, p, `${p}2`);
  const r = execute(createSession(repo), 'git add a b');
  expect(r.session.repo.staged).toEqual({ a: 'a2', b: 'b2' });
  expect(execute(r.session, 'git status').output).toContain('Changes not staged for commit:\n\tmodified:   c');
});
