/**
 * prototype-spec.md「4話の仕様」の各問題を、正解のコマンド列で実行し、「実行後」の状態になるかを確かめる。
 * 「状態」列が「初期状態に戻す」の問題は初期状態から、「引き継ぐ」の問題は前の問題の結果から始める。
 * 選択問題（状態は変えない）は、選択の根拠になる状態や出力を確かめる。
 */
import { describe, expect, it } from 'vitest';
import { createSession, execute, executeAll, writeFile } from '..';
import type { Session } from '..';
import {
  commitIds1_5,
  commitIds2_2,
  repo1_3,
  repo1_5,
  repo2_2,
  repo2_6,
  休暇申請画面,
  打刻画面,
} from './fixtures';

/** 実行して、成功したことを確かめてから結果を返す */
function run(session: Session, tokens: string[]) {
  const result = execute(session, tokens);
  expect(result.status, result.output).toBe('ok');
  return result;
}

describe('1-3 addしてみよう！', () => {
  it('a. 『打刻画面』だけを箱に入れよう：git add 打刻画面', () => {
    const start = createSession(repo1_3());
    const r = run(start, ['git', 'add', '打刻画面']);
    expect(r.session.repo.staged).toEqual({ 打刻画面: 打刻画面.ボタン大 });
    expect(r.output).toBe('');
    // 元の状態は変わらない（純粋関数）
    expect(start.repo.staged).toEqual({});
  });

  it('b. すべてのファイルを箱に入れよう：git add .', () => {
    const r = run(createSession(repo1_3()), ['git', 'add', '.']);
    expect(r.session.repo.staged).toEqual({
      打刻画面: 打刻画面.ボタン大,
      休暇申請画面: 休暇申請画面.作りかけ,
    });
    expect(r.output).toBe('');
  });
});

describe('1-5 commitしてみよう！', () => {
  // a〜c はすべて「引き継ぐ」なので、1つの流れとして確かめる
  it('a → b → c を順に解く', () => {
    let s = createSession(repo1_5(), commitIds1_5);

    // a. 箱に入れたものを記録しよう
    const a = run(s, ['git', 'commit', '-m', 'ボタンを大きくした']);
    s = a.session;
    expect(a.output).toBe('[main (root-commit) a21c5f9] ボタンを大きくした');
    expect(s.repo.staged).toEqual({});
    expect(Object.keys(s.repo.commits)).toEqual(['a21c5f9']); // グラフに点が1つ
    expect(s.repo.commits['a21c5f9']).toEqual({
      id: 'a21c5f9',
      message: 'ボタンを大きくした',
      author: '野間',
      date: '',
      parents: [],
      files: { 打刻画面: 打刻画面.ボタン大 },
    });
    expect(s.repo.branches).toEqual({ main: 'a21c5f9' });

    // b. 『退勤する』への直しは、今のコミットに入っている？ → 入っていない（状態は変えない）
    expect(s.repo.commits['a21c5f9'].files.打刻画面).not.toBe(打刻画面.退勤する);
    expect(s.repo.workingTree.打刻画面).toBe(打刻画面.退勤する);

    // c. 退勤するへの直しも記録しよう（2回）
    s = run(s, ['git', 'add', '打刻画面']).session;
    const c = run(s, ['git', 'commit', '-m', '退勤ボタンの文言を変更']);
    s = c.session;
    expect(c.output).toBe('[main 4b7d8e0] 退勤ボタンの文言を変更');
    expect(Object.keys(s.repo.commits)).toHaveLength(2); // グラフの点が2つ
    expect(s.repo.commits['4b7d8e0']).toEqual({
      id: '4b7d8e0',
      message: '退勤ボタンの文言を変更',
      author: '野間',
      date: '',
      parents: ['a21c5f9'],
      files: { 打刻画面: 打刻画面.退勤する },
    });
    expect(s.repo.branches).toEqual({ main: '4b7d8e0' });
    expect(s.repo.staged).toEqual({});
    expect(s.commitIds).toEqual([]);
  });
});

describe('2-2 ブランチを切り替えよう！', () => {
  it('a. 休暇申請の道に移ろう：git switch leave-request', () => {
    const r = run(createSession(repo2_2(), commitIds2_2), ['git', 'switch', 'leave-request']);
    expect(r.session.repo.head).toBe('leave-request');
    expect(r.output).toBe("Switched to branch 'leave-request'");
  });

  it('a → b → event → c → d を順に解く', () => {
    let s = createSession(repo2_2(), commitIds2_2);
    s = run(s, ['git', 'switch', 'leave-request']).session;

    // b. status の1行目に出る名前は？ → leave-request
    const b = run(s, ['git', 'status']);
    expect(b.output.split('\n')[0]).toBe('On branch leave-request');
    expect(b.output).toBe('On branch leave-request\nnothing to commit, working tree clean');

    // （間にイベント）日付の入力欄を足して add と commit。leave-request だけが1つ先に進む
    s = { ...s, repo: writeFile(s.repo, '休暇申請画面', 休暇申請画面.日付あり) };
    const event = executeAll(s, [
      'git add 休暇申請画面',
      'git commit -m "休暇申請画面に日付の入力欄を追加"',
    ]);
    expect(event.results.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(event.results[1].output).toBe('[leave-request d4d0004] 休暇申請画面に日付の入力欄を追加');
    s = event.session;
    expect(s.repo.branches).toEqual({ main: 'c3c0003', 'leave-request': 'd4d0004' });
    expect(s.repo.commits.d4d0004.parents).toEqual(['c3c0003']);

    // c. main に戻ろう
    const before = s.repo.workingTree.休暇申請画面;
    const c = run(s, ['git', 'switch', 'main']);
    s = c.session;
    expect(c.output).toBe("Switched to branch 'main'");
    expect(s.repo.head).toBe('main');

    // d. main に戻ったとき、日付の入力欄は？ → ない（切り替え前後の中身）
    expect(before).toContain('type="date"');
    expect(s.repo.workingTree.休暇申請画面).toBe(休暇申請画面.作りかけ);
    expect(s.repo.workingTree.休暇申請画面).not.toContain('type="date"');

    // 台本：leave-request に戻ると入力欄が戻ってくる
    const back = run(s, ['git', 'switch', 'leave-request']);
    expect(back.session.repo.workingTree.休暇申請画面).toBe(休暇申請画面.日付あり);
  });
});

describe('2-6 ブランチのあれこれ', () => {
  it('①a. 今ある道を一覧で見よう：git branch（名前順、main に *）', () => {
    const r = run(createSession(repo2_6()), ['git', 'branch']);
    expect(r.output).toBe(
      [
        '  feature/1-leave-reqeust',
        '  feature/1-leave-request',
        '  feature/2-smartphone-layout',
        '* main',
      ].join('\n'),
    );
    // ①b. * がついているのは？ → main
    expect(r.session.repo.head).toBe('main');
  });

  it('② 解説用：-d で本物の道を消そうとすると not fully merged（状態は変えない）', () => {
    const start = createSession(repo2_6());
    const r = execute(start, ['git', 'branch', '-d', 'feature/1-leave-request']);
    expect(r.status).toBe('error');
    expect(r.output.split('\n')[0]).toBe(
      "error: the branch 'feature/1-leave-request' is not fully merged",
    );
    expect(r.session).toBe(start);
  });

  it('②c. 打ち間違えた道を消そう：git branch -d feature/1-leave-reqeust', () => {
    const r = run(createSession(repo2_6()), ['git', 'branch', '-d', 'feature/1-leave-reqeust']);
    expect(r.output).toBe('Deleted branch feature/1-leave-reqeust');
    expect(Object.keys(r.session.repo.branches).sort()).toEqual([
      'feature/1-leave-request',
      'feature/2-smartphone-layout',
      'main',
    ]);
  });

  it('②c → ②d → event → ③e → ④f → event → ⑤g を順に解く', () => {
    let s = createSession(repo2_6());
    s = run(s, ['git', 'branch', '-d', 'feature/1-leave-reqeust']).session;

    // ②d. -d で本物の道が消せなかった理由は？ → まだ main に合流していない変更がある
    const d = execute(s, ['git', 'branch', '-d', 'feature/1-leave-request']);
    expect(d.status).toBe('error');
    expect(d.output).toContain('is not fully merged');

    // （間にイベント）head を feature/2-smartphone-layout にし、『休暇申請画面』に未コミットの変更を入れる
    s = run(s, ['git', 'switch', 'feature/2-smartphone-layout']).session;
    s = { ...s, repo: writeFile(s.repo, '休暇申請画面', 休暇申請画面.幅を直した) };
    expect(s.repo.head).toBe('feature/2-smartphone-layout');

    // ③e. 休暇申請の道に切り替えよう → エラー（状態は変えない）
    const e = execute(s, ['git', 'switch', 'feature/1-leave-request']);
    expect(e.status).toBe('error');
    expect(e.output).toBe(
      [
        'error: Your local changes to the following files would be overwritten by checkout:',
        '\t休暇申請画面',
        'Please commit your changes or stash them before you switch branches.',
        'Aborting',
      ].join('\n'),
    );
    expect(e.session).toBe(s);

    // ④f. 途中の変更を一時的に預けよう：git stash
    const f = run(s, ['git', 'stash']);
    s = f.session;
    expect(f.output).toBe(
      'Saved working directory and index state WIP on feature/2-smartphone-layout: c3c0003 休暇申請画面を作成',
    );
    expect(s.repo.stash).toEqual([{ 休暇申請画面: 休暇申請画面.幅を直した }]);
    expect(s.repo.workingTree.休暇申請画面).toBe(休暇申請画面.作りかけ); // 作業フォルダがきれい
    expect(run(s, ['git', 'status']).output).toBe(
      'On branch feature/2-smartphone-layout\nnothing to commit, working tree clean',
    );

    // （間にイベント）エラーなしで切り替えられることを見せる
    const event = executeAll(s, [
      'git switch feature/1-leave-request',
      'git switch feature/2-smartphone-layout',
    ]);
    expect(event.results.map((r) => r.output)).toEqual([
      "Switched to branch 'feature/1-leave-request'",
      "Switched to branch 'feature/2-smartphone-layout'",
    ]);
    expect(event.results[0].session.repo.workingTree.休暇申請画面).toBe(休暇申請画面.日付あり);
    s = event.session;

    // ⑤g. 預けた変更を取り出そう：git stash pop
    const g = run(s, ['git', 'stash', 'pop']);
    s = g.session;
    expect(g.output).toBe('\tmodified:   休暇申請画面');
    expect(s.repo.stash).toEqual([]);
    expect(s.repo.workingTree.休暇申請画面).toBe(休暇申請画面.幅を直した);
    expect(s.repo.head).toBe('feature/2-smartphone-layout');
  });
});
