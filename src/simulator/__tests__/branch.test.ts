/** 2章のブランチ操作（branch / switch / stash）。エラー文は、手元の git 2.53.0 の出力に合わせている */
import { describe, expect, it } from 'vitest';
import { createSession, execute, writeFile } from '..';
import type { Session } from '..';
import { repo1_3, repo2_2, repo2_6, 休暇申請画面 } from './fixtures';

/** 順に実行し、どれも成功することを確かめる */
function run(session: Session, ...commands: string[]): Session {
  return commands.reduce((s, command) => {
    const r = execute(s, command);
    expect(r.status, `${command}: ${r.output}`).toBe('ok');
    return r.session;
  }, session);
}

const output = (s: Session, command: string) => execute(s, command).output;
const edit = (s: Session, content: string): Session => ({ ...s, repo: writeFile(s.repo, '休暇申請画面', content) });

function expectError(s: Session, command: string, message: string) {
  const r = execute(s, command);
  expect([r.status, r.output]).toEqual(['error', message]);
  expect(r.session).toBe(s); // 状態は変えない
}

describe('git branch 名前', () => {
  it('いまのコミットに名前を付ける。いまいる道も、status の1行目も変わらない', () => {
    const r = execute(createSession(repo2_2()), 'git branch topic');
    expect([r.status, r.output]).toEqual(['ok', '']);
    expect(r.session.repo.branches).toEqual({ main: 'c3c0003', 'leave-request': 'c3c0003', topic: 'c3c0003' });
    expect(r.session.repo.head).toBe('main');
    expect(output(r.session, 'git status').split('\n')[0]).toBe('On branch main');
  });

  it('main ではない道の上で切ると、その道の先頭から分かれる', () => {
    const s = run(createSession(repo2_6()), 'git switch feature/1-leave-request', 'git branch topic');
    expect(s.repo.branches.topic).toBe('d4d0004');
  });

  it('すでにある名前はエラー', () => {
    expectError(createSession(repo2_2()), 'git branch leave-request', "fatal: a branch named 'leave-request' already exists");
  });

  it('コミットがまだなければエラー', () => {
    expectError(createSession(repo1_3()), 'git branch topic', "fatal: not a valid object name: 'main'");
  });
});

describe('git branch（一覧）', () => {
  it('名前の順に並び、* は切り替えると移る', () => {
    const s = run(createSession(repo2_2()), 'git branch a-topic');
    expect(output(s, 'git branch')).toBe('  a-topic\n  leave-request\n* main');
    expect(output(run(s, 'git switch leave-request'), 'git branch')).toBe('  a-topic\n* leave-request\n  main');
  });
});

describe('git branch -m', () => {
  it('いまいる道の名前を変えると、いまここも新しい名前になる', () => {
    const s = run(createSession(repo2_2()), 'git switch leave-request', 'git branch -m leave-request feature/1-leave-request');
    expect(s.repo.branches).toEqual({ main: 'c3c0003', 'feature/1-leave-request': 'c3c0003' });
    expect(s.repo.head).toBe('feature/1-leave-request');
    expect(output(s, 'git status').split('\n')[0]).toBe('On branch feature/1-leave-request');
    expect(output(s, 'git branch')).toBe('* feature/1-leave-request\n  main');
  });

  it('ほかの道の名前を変えても、いまここは動かない', () => {
    const s = run(createSession(repo2_2()), 'git branch -m leave-request topic');
    expect(Object.keys(s.repo.branches).sort()).toEqual(['main', 'topic']);
    expect(s.repo.head).toBe('main');
  });

  it('古い名前がない、新しい名前がもうあるときはエラー', () => {
    const s = createSession(repo2_2());
    expectError(s, 'git branch -m nope topic', "fatal: no branch named 'nope'");
    expectError(s, 'git branch -m leave-request main', "fatal: a branch named 'main' already exists");
  });
});

describe('git branch -d', () => {
  it('合流済みかどうかは、main ではなく、いま立っている道で決まる', () => {
    const s = createSession(repo2_6());
    expectError(s, 'git branch -d feature/1-leave-request', "error: the branch 'feature/1-leave-request' is not fully merged");
    // 1つ先の道の上からなら、後ろにある main も消せる
    const ahead = run(s, 'git switch feature/1-leave-request', 'git branch -d main');
    expect(ahead.repo.branches).not.toHaveProperty('main');
  });
});

describe('git switch と未コミットの変更', () => {
  const start = () => createSession(repo2_6());

  it('箱に入れた変更も、切り替え先と中身が同じファイルなら、箱に入ったまま持ち越す', () => {
    const s = run(edit(start(), 休暇申請画面.幅を直した), 'git add .', 'git switch feature/2-smartphone-layout');
    expect(s.repo.staged).toEqual({ 休暇申請画面: 休暇申請画面.幅を直した });
    expect(s.repo.workingTree.休暇申請画面).toBe(休暇申請画面.幅を直した);
  });

  it('中身が違うファイルの変更があると止まり、箱の中も外も変えない', () => {
    const s = run(edit(start(), 休暇申請画面.幅を直した), 'git add .');
    const r = execute(s, 'git switch feature/1-leave-request');
    expect(r.status).toBe('error');
    expect(r.output).toContain('would be overwritten by checkout:\n\t休暇申請画面\n');
    expect(r.session).toBe(s);
  });
});

describe('git stash と git stash pop の往復', () => {
  it('預けると切り替えられるようになり、戻って pop すると変更が戻る', () => {
    let s = run(createSession(repo2_6()), 'git switch feature/2-smartphone-layout');
    s = edit(s, 休暇申請画面.幅を直した);
    expect(execute(s, 'git switch feature/1-leave-request').status).toBe('error');
    s = run(s, 'git stash', 'git switch feature/1-leave-request');
    expect(s.repo.workingTree.休暇申請画面).toBe(休暇申請画面.日付あり);
    s = run(s, 'git switch feature/2-smartphone-layout', 'git stash pop');
    expect(s.repo.workingTree.休暇申請画面).toBe(休暇申請画面.幅を直した);
    expect(s.repo.stash).toEqual([]);
    expectError(s, 'git stash pop', 'No stash entries found.');
  });

  it('箱の中の変更も預け、HEAD の状態に戻す', () => {
    const s = run(edit(createSession(repo2_2()), 休暇申請画面.日付あり), 'git add .', 'git stash');
    expect(s.repo.staged).toEqual({});
    expect(output(s, 'git status')).toBe('On branch main\nnothing to commit, working tree clean');
    expect(run(s, 'git stash pop').repo.workingTree.休暇申請画面).toBe(休暇申請画面.日付あり);
  });

  it('続けて預けると、新しいほうから戻る', () => {
    let s = run(edit(createSession(repo2_2()), 休暇申請画面.日付あり), 'git stash');
    s = run(edit(s, 休暇申請画面.幅を直した), 'git stash', 'git stash pop');
    expect(s.repo.workingTree.休暇申請画面).toBe(休暇申請画面.幅を直した);
    expect(s.repo.stash).toEqual([{ 休暇申請画面: 休暇申請画面.日付あり }]);
  });
});
