/**
 * エラーと、対応していないコマンドの扱い。
 * エラー文は、手元の git 2.53.0 で同じ状況を作って出た英語の出力に合わせている。
 */
import { describe, expect, it } from 'vitest';
import { UNSUPPORTED_MESSAGE, createSession, execute, tokenize, writeFile } from '..';
import type { Session } from '..';
import { repo1_3, repo1_5, repo2_2, repo2_6, 休暇申請画面 } from './fixtures';

function expectError(session: Session, tokens: string[], output: string) {
  const r = execute(session, tokens);
  expect(r.status).toBe('error');
  expect(r.output).toBe(output);
  expect(r.session).toBe(session); // 状態は変えない
}

describe('git switch の上書きエラー（2-6 e）', () => {
  it('未コミットの変更があり、中身が移り先と違うファイルがあるとエラー', () => {
    let s = createSession(repo2_6());
    s = execute(s, ['git', 'switch', 'feature/2-smartphone-layout']).session;
    s = { ...s, repo: writeFile(s.repo, '休暇申請画面', 休暇申請画面.幅を直した) };
    expectError(
      s,
      ['git', 'switch', 'feature/1-leave-request'],
      [
        'error: Your local changes to the following files would be overwritten by checkout:',
        '\t休暇申請画面',
        'Please commit your changes or stash them before you switch branches.',
        'Aborting',
      ].join('\n'),
    );
  });

  it('箱に入れた変更でも同じエラーになる', () => {
    let s = createSession(repo2_6());
    s = { ...s, repo: writeFile(s.repo, '休暇申請画面', 休暇申請画面.幅を直した) };
    s = execute(s, ['git', 'add', '休暇申請画面']).session;
    expect(execute(s, ['git', 'switch', 'feature/1-leave-request']).status).toBe('error');
  });

  it('移り先と今とで中身が同じファイルなら、変更を引き継いで切り替わる', () => {
    let s = createSession(repo2_6());
    s = { ...s, repo: writeFile(s.repo, '休暇申請画面', 休暇申請画面.幅を直した) };
    const r = execute(s, ['git', 'switch', 'feature/2-smartphone-layout']);
    expect(r.status).toBe('ok');
    // 本物の git は、引き継いだ変更を「M<TAB>ファイル名」で先に出す
    expect(r.output).toBe("M\t休暇申請画面\nSwitched to branch 'feature/2-smartphone-layout'");
    expect(r.session.repo.head).toBe('feature/2-smartphone-layout');
    expect(r.session.repo.workingTree.休暇申請画面).toBe(休暇申請画面.幅を直した);
  });

  it('未追跡のファイルが移り先のファイルを上書きしてしまうときもエラー', () => {
    // main には『休暇申請画面』がない状態を作るため、1-3 の初期状態から main に1つコミットし、
    // 休暇申請画面を含むブランチを用意する
    let s = createSession(repo1_3(), ['x000001']);
    s = execute(s, ['git', 'add', '打刻画面']).session;
    s = execute(s, ['git', 'commit', '-m', '打刻画面を作成']).session;
    const repo = s.repo;
    s = {
      ...s,
      repo: {
        ...repo,
        commits: {
          ...repo.commits,
          y000002: {
            id: 'y000002',
            message: '休暇申請画面を作成',
            author: '野間',
            date: '',
            parents: ['x000001'],
            files: { ...repo.commits.x000001.files, 休暇申請画面: 休暇申請画面.作りかけ },
          },
        },
        branches: { ...repo.branches, other: 'y000002' },
      },
    };
    expectError(
      s,
      ['git', 'switch', 'other'],
      [
        'error: The following untracked working tree files would be overwritten by checkout:',
        '\t休暇申請画面',
        'Please move or remove them before you switch branches.',
        'Aborting',
      ].join('\n'),
    );
  });

  it('存在しないブランチ', () => {
    expectError(createSession(repo2_2()), ['git', 'switch', 'nope'], 'fatal: invalid reference: nope');
  });

  it('いまいるブランチに切り替える', () => {
    const r = execute(createSession(repo2_2()), ['git', 'switch', 'main']);
    expect(r.status).toBe('ok');
    expect(r.output).toBe("Already on 'main'");
  });
});

describe('git branch -d', () => {
  it('合流していないブランチは not fully merged（状態は変えない）', () => {
    expectError(
      createSession(repo2_6()),
      ['git', 'branch', '-d', 'feature/1-leave-request'],
      "error: the branch 'feature/1-leave-request' is not fully merged",
    );
  });

  it('head が先のブランチにいれば、その先祖（main と同じ先頭）は消せる', () => {
    let s = createSession(repo2_6());
    s = execute(s, ['git', 'switch', 'feature/1-leave-request']).session;
    const r = execute(s, ['git', 'branch', '-d', 'feature/2-smartphone-layout']);
    expect(r.status).toBe('ok');
    expect(r.session.repo.branches).not.toHaveProperty('feature/2-smartphone-layout');
  });

  it('存在しないブランチ', () => {
    expectError(createSession(repo2_6()), ['git', 'branch', '-d', 'nope'], "error: branch 'nope' not found");
  });

  it('いまいるブランチは消せない', () => {
    const r = execute(createSession(repo2_6()), ['git', 'branch', '-d', 'main']);
    expect(r.status).toBe('error');
    expect(r.output).toMatch(/^error: cannot delete branch 'main' used by worktree at '.+'$/);
  });
});

describe('git add', () => {
  it('存在しないファイル（1つでもあれば何も箱に入れない）', () => {
    expectError(
      createSession(repo1_3()),
      ['git', 'add', '打刻画面', '勤務表画面'],
      "fatal: pathspec '勤務表画面' did not match any files",
    );
  });

  it('ファイル名なし（本物の git どおり、エラーではなくヒントを出す）', () => {
    const r = execute(createSession(repo1_3()), ['git', 'add']);
    expect(r.status).toBe('ok');
    expect(r.output.split('\n')[0]).toBe('Nothing specified, nothing added.');
    expect(r.session.repo.staged).toEqual({});
  });

  it('ファイル名を並べて複数入れられる', () => {
    const r = execute(createSession(repo1_3()), ['git', 'add', '打刻画面', '休暇申請画面']);
    expect(Object.keys(r.session.repo.staged).sort()).toEqual(['休暇申請画面', '打刻画面']);
  });
});

describe('git commit', () => {
  it('箱が空ならエラー（変更なし）', () => {
    expectError(
      createSession(repo2_2(), ['zzzzzzz']),
      ['git', 'commit', '-m', 'メモ'],
      'On branch main\nnothing to commit, working tree clean',
    );
  });

  it('箱が空で、箱の外に変更がある', () => {
    const base = createSession(repo2_2(), ['zzzzzzz']);
    const s = { ...base, repo: writeFile(base.repo, '休暇申請画面', 休暇申請画面.日付あり) };
    expectError(
      s,
      ['git', 'commit', '-m', 'メモ'],
      'On branch main\nno changes added to commit (use "git add" and/or "git commit -a")',
    );
  });

  it('コミットがまだなく、未追跡のファイルだけがある', () => {
    expectError(
      createSession(repo1_3(), ['zzzzzzz']),
      ['git', 'commit', '-m', 'メモ'],
      'On branch main\n\nInitial commit\n\nnothing added to commit but untracked files present (use "git add" to track)',
    );
  });

  it('コミットIDが足りないときは、話データの不備として例外を出す', () => {
    expect(() => execute(createSession(repo1_5(), []), ['git', 'commit', '-m', 'メモ'])).toThrow(
      /コミットIDが足りません/,
    );
  });
});

describe('git stash / git stash pop', () => {
  it('変更がないときの stash（本物の git どおり、エラーではない）', () => {
    const s = createSession(repo2_6());
    const r = execute(s, ['git', 'stash']);
    expect(r.status).toBe('ok');
    expect(r.output).toBe('No local changes to save');
    expect(r.session).toBe(s);
  });

  it('stash が空のときの pop', () => {
    expectError(createSession(repo2_6()), ['git', 'stash', 'pop'], 'No stash entries found.');
  });

  it('同じファイルに未コミットの変更があるときの pop', () => {
    let s = createSession(repo2_6());
    s = { ...s, repo: writeFile(s.repo, '休暇申請画面', 休暇申請画面.幅を直した) };
    s = execute(s, ['git', 'stash']).session;
    s = { ...s, repo: writeFile(s.repo, '休暇申請画面', 休暇申請画面.日付あり) };
    expectError(
      s,
      ['git', 'stash', 'pop'],
      [
        'error: Your local changes to the following files would be overwritten by merge:',
        '\t休暇申請画面',
        'Please commit your changes or stash them before you merge.',
        'Aborting',
        'The stash entry is kept in case you need it again.',
      ].join('\n'),
    );
  });
});

describe('対応していないコマンド', () => {
  it.each([
    [['git', 'init']],
    [['git', 'log', '--oneline']],
    [['git', 'diff', '--staged']],
    [['git', 'branch', '-a']],
    [['git', 'branch', '-m', 'a']],
    [['git', 'branch', '-D', 'feature/1-leave-request']],
    [['git', 'switch', '-C', 'x']],
    // 5章でも扱わないもの
    [['git', 'reset', '--soft', 'HEAD~1']],
    [['git', 'reset', '--mixed', 'HEAD~1']],
    [['git', 'reset', '--hard']],
    [['git', 'revert', '-m', '1', 'a1a0001']],
    [['git', 'cherry-pick', 'a1a0001']],
    [['git', 'restore', '--staged', '打刻画面']],
    [['git', 'checkout', '--', '打刻画面']],
    [['git', 'rm', '--cached', '打刻画面']],
    [['git', 'push', '--force', 'origin', 'main']],
    [['git', 'push', '--force-with-lease', 'origin', 'main']],
    [['git', 'commit', '--amend']],
    [['git', 'commit']],
    [['git', 'add', '-p']],
    [['git', 'stash', 'list']],
    [['add', '打刻画面']],
    [[]],
  ])('%j', (tokens) => {
    const s = createSession(repo2_6());
    const r = execute(s, tokens);
    expect(r.status).toBe('unsupported');
    expect(r.output).toBe(UNSUPPORTED_MESSAGE);
    expect(r.session).toBe(s);
  });
});

describe('tokenize', () => {
  it('ダブルクォートで囲んだメモは1つのトークンになる', () => {
    expect(tokenize('git commit -m "休暇申請画面に 日付の入力欄を追加"')).toEqual([
      'git',
      'commit',
      '-m',
      '休暇申請画面に 日付の入力欄を追加',
    ]);
  });
});
