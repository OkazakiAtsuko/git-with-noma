/**
 * 5章のコマンド：revert / commit --amend / diff ファイル名 / restore / reset --hard / reflog / switch -c（起点つき）、
 * 道が分かれたときの push の拒否
 */
import { describe, expect, it } from 'vitest';
import { PUSH_DIVERGED, UNSUPPORTED_MESSAGE, completeRepo, createSession, execute, executeAll, resolveRevision } from '..';
import type { InitialCommit, RepoState, Session } from '..';

const URL = 'https://github.com/nomad-inc/attendance-system.git';

const commit = (id: string, message: string, parents: string[], files: Record<string, string>): InitialCommit => ({
  id,
  message,
  parents,
  files,
});

// --- 5-1 の形：merge のコミットの下に、壊れたコミットがある ---
const 打刻画面 = {
  元: '<div class="clock">\n  <button>出勤する</button>\n  <button>退勤する</button>\n</div>',
  壊れた: '<div class="clock">\n  <SmartphoneParts />\n  <button>出勤する</button>\n  <button>退勤する</button>\n</div>',
};
const 休暇申請画面 = { 元: '<form>\n  <h1>休暇申請</h1>\n</form>', スマホ: '<form style="max-width: 100%">\n  <h1>休暇申請</h1>\n</form>' };

function brokenMain(): Session {
  const base = { 打刻画面: 打刻画面.元, 休暇申請画面: 休暇申請画面.元 };
  const narrow = { ...base, 休暇申請画面: 休暇申請画面.スマホ };
  const broken = { ...narrow, 打刻画面: 打刻画面.壊れた };
  const repo = completeRepo({
    workingTree: { ...broken },
    staged: {},
    commits: {
      d84a6f3: commit('d84a6f3', 'Merge pull request #4 from feature/3-clock-out', [], base),
      '5e2b790': commit('5e2b790', 'スマホ用の幅を調整する（Issue #2）', ['d84a6f3'], narrow),
      a3f9c21: commit('a3f9c21', 'スマホ表示の部品を足す（Issue #2）', ['5e2b790'], broken),
      '7c1e5d8': commit('7c1e5d8', 'Merge pull request #2 from feature/2-smartphone-layout', ['d84a6f3', 'a3f9c21'], broken),
    },
    branches: { main: '7c1e5d8' },
    head: 'main',
    stash: [],
  });
  return createSession(repo, ['6b0d2f4', 'f00b001']);
}

describe('git revert', () => {
  it('逆の変更のコミットを足す。元のコミットは残り、作業フォルダも戻る', () => {
    const s = executeAll(brokenMain(), ['git switch -c hotfix/white-screen', 'git revert a3f9c21']);
    const [switched, reverted] = s.results;
    expect(switched.output).toBe("Switched to a new branch 'hotfix/white-screen'");
    expect([reverted.status, reverted.output]).toEqual([
      'ok',
      '[hotfix/white-screen 6b0d2f4] Revert "スマホ表示の部品を足す（Issue #2）"',
    ]);
    const { repo } = s.session;
    expect(repo.branches).toEqual({ main: '7c1e5d8', 'hotfix/white-screen': '6b0d2f4' });
    expect(repo.commits['6b0d2f4'].parents).toEqual(['7c1e5d8']);
    // 打刻画面だけが元に戻り、ほかのコミット（5e2b790）の変更は残る
    expect(repo.commits['6b0d2f4'].files).toEqual({ 打刻画面: 打刻画面.元, 休暇申請画面: 休暇申請画面.スマホ });
    expect(repo.workingTree).toEqual(repo.commits['6b0d2f4'].files);
    expect(repo.commits.a3f9c21).toBeDefined();
    expect(repo.reflog[0]).toEqual({ commitId: '6b0d2f4', message: 'revert: Revert "スマホ表示の部品を足す（Issue #2）"' });
  });

  it('merge のコミットは、-m がないのでエラー。状態は変わらない', () => {
    const s = brokenMain();
    const r = execute(s, 'git revert 7c1e5d8');
    expect([r.status, r.output]).toEqual(['error', 'error: commit 7c1e5d8 is a merge but no -m option was given.']);
    expect(r.session).toBe(s);
  });

  it('逆の変更をあてられないときは、1行のエラーで止まる', () => {
    // a3f9c21 の行を、あとのコミットでさらに書き換えておく
    let s = brokenMain();
    s = { ...s, repo: { ...s.repo, workingTree: { ...s.repo.workingTree, 打刻画面: 打刻画面.壊れた.replace('SmartphoneParts', 'PhoneParts') } } };
    s = executeAll(s, ['git add 打刻画面', 'git commit -m "部品の名前を変える"']).session;
    const r = execute(s, 'git revert a3f9c21');
    expect([r.status, r.output]).toEqual(['error', 'error: could not revert a3f9c21... スマホ表示の部品を足す（Issue #2）']);
    expect(r.session).toBe(s);
  });

  it('知らないID・未コミットの変更があるときはエラー', () => {
    expect(execute(brokenMain(), 'git revert 0000000').output).toBe("fatal: bad revision '0000000'");
    const s = brokenMain();
    const dirty = { ...s, repo: { ...s.repo, workingTree: { ...s.repo.workingTree, 打刻画面: 'x' } } };
    expect(execute(dirty, 'git revert a3f9c21').output).toBe('error: your local changes would be overwritten by revert.');
  });
});

// --- 5-5 の形：道の上に、メッセージを間違えたコミット。src/App.css に未コミットの変更 ---
const css = {
  元: '.clock-button {\n  background: #2a7ae2;\n}',
  試し: '.clock-button {\n  background: #e2582a;\n}',
};

function typo(): Session {
  const files = { 'src/App.css': css.元 };
  const repo = completeRepo({
    workingTree: { 'src/App.css': css.試し },
    staged: {},
    commits: {
      '7c1e5d8': commit('7c1e5d8', 'Merge pull request #2 from feature/2-smartphone-layout', [], files),
      '9b4e1c7': commit('9b4e1c7', '打刻ボタンの色をを変える（Issue #4）', ['7c1e5d8'], files),
    },
    branches: { main: '7c1e5d8', 'feature/4-button-color': '9b4e1c7' },
    head: 'feature/4-button-color',
    stash: [],
  });
  return createSession(repo, ['e3a58f0']);
}

describe('git commit --amend -m', () => {
  it('同じ親・同じ中身で、メッセージとIDだけが変わる。前のコミットは commits に残る', () => {
    const r = execute(typo(), ['git', 'commit', '--amend', '-m', '"打刻ボタンの色を変える（Issue #4）"']);
    expect([r.status, r.output]).toEqual(['ok', '[feature/4-button-color e3a58f0] 打刻ボタンの色を変える（Issue #4）']);
    const { repo } = r.session;
    expect(repo.branches['feature/4-button-color']).toBe('e3a58f0');
    expect(repo.commits.e3a58f0).toEqual({ ...repo.commits['9b4e1c7'], id: 'e3a58f0', message: '打刻ボタンの色を変える（Issue #4）' });
    expect(repo.commits['9b4e1c7']).toBeDefined();
    // 未コミットの変更は、そのまま残る
    expect(repo.workingTree['src/App.css']).toBe(css.試し);
    expect(repo.reflog[0]).toEqual({ commitId: 'e3a58f0', message: 'commit (amend): 打刻ボタンの色を変える（Issue #4）' });
    expect(r.session.commitIds).toEqual([]);
  });

  it('-m のない --amend は扱わない', () => {
    expect(execute(typo(), 'git commit --amend').output).toBe(UNSUPPORTED_MESSAGE);
  });
});

describe('git diff ファイル名 / git restore', () => {
  it('diff はそのファイルだけを、git diff と同じ形で出す', () => {
    const s = typo();
    const withOther = { ...s, repo: { ...s.repo, workingTree: { ...s.repo.workingTree, 'src/App.tsx': 'x' } } };
    const expected = ['diff --git a/src/App.css b/src/App.css', '@@ -1,3 +1,3 @@', ' .clock-button {', '-  background: #2a7ae2;', '+  background: #e2582a;', ' }'].join('\n');
    expect(execute(withOther, 'git diff src/App.css').output).toBe(expected);
    expect(execute(s, 'git diff').output).toBe(expected);
    expect(execute(s, 'git diff src/nope.css').output).toMatch(/^fatal: ambiguous argument 'src\/nope.css'/);
  });

  it('restore ファイル名：変更を捨てて、何も出さない。status が空になる', () => {
    const r = execute(typo(), 'git restore src/App.css');
    expect([r.status, r.output]).toEqual(['ok', '']);
    expect(r.session.repo.workingTree['src/App.css']).toBe(css.元);
    expect(execute(r.session, 'git status').output).toBe('On branch feature/4-button-color\nnothing to commit, working tree clean');
  });

  it('restore .：管理しているファイルを全部戻す。まだ知らないファイルは残す', () => {
    const s = typo();
    const repo: RepoState = { ...s.repo, workingTree: { ...s.repo.workingTree, 'memo.txt': 'メモ' } };
    const r = execute({ ...s, repo }, 'git restore .');
    expect(r.session.repo.workingTree).toEqual({ 'src/App.css': css.元, 'memo.txt': 'メモ' });
  });

  it('restore：知らないファイルはエラー。--staged は扱わない', () => {
    expect(execute(typo(), 'git restore src/nope.css').output).toBe(
      "error: pathspec 'src/nope.css' did not match any file(s) known to git",
    );
    expect(execute(typo(), 'git restore --staged src/App.css').status).toBe('unsupported');
  });
});

// --- 5-7 の形：pull したあと、2つコミットしてから、2つ戻してしまう ---
const SCRIPT_REFLOG = [
  'd3b7f10 HEAD@{0}: reset: moving to HEAD~2',
  '8f3e0b6 HEAD@{1}: commit: 文字の太さを試す',
  '2c8d5a1 HEAD@{2}: commit: ダークモード用の色を変える（Issue #4）',
  'd3b7f10 HEAD@{3}: pull: Fast-forward',
].join('\n');

function beforePull(): Session {
  const files = { 'src/App.css': css.元 };
  const pulled = { 'src/App.css': css.元 + '\n.clock-button { color: #fff; }' };
  const repo = completeRepo({
    workingTree: { ...files },
    staged: {},
    commits: {
      '7c1e5d8': commit('7c1e5d8', 'Merge pull request #2 from feature/2-smartphone-layout', [], files),
      d3b7f10: commit('d3b7f10', 'ボタンの文字色を読みやすくする（茂木）を取り込む', ['7c1e5d8'], pulled),
    },
    branches: { main: '7c1e5d8', 'feature/4-button-color': '7c1e5d8' },
    head: 'feature/4-button-color',
    stash: [],
    remoteUrls: { origin: URL },
    remotes: { origin: { main: '7c1e5d8', 'feature/4-button-color': 'd3b7f10' } },
  });
  return createSession(repo, ['2c8d5a1', '8f3e0b6']);
}

/** pull → コミット2つ → reset --hard HEAD~2 */
function afterReset() {
  const s = beforePull();
  const edit = (session: Session, content: string): Session => ({
    ...session,
    repo: { ...session.repo, workingTree: { 'src/App.css': content } },
  });
  let next = execute(s, 'git pull origin feature/4-button-color').session;
  next = edit(next, next.repo.workingTree['src/App.css'] + '\n.dark { background: #222; }');
  next = executeAll(next, ['git add src/App.css', 'git commit -m "ダークモード用の色を変える（Issue #4）"']).session;
  next = edit(next, next.repo.workingTree['src/App.css'] + '\nbody { font-weight: bold; }');
  next = executeAll(next, ['git add src/App.css', 'git commit -m "文字の太さを試す"']).session;
  return execute(next, 'git reset --hard HEAD~2');
}

describe('git reset --hard / git reflog', () => {
  it('HEAD~2：二つ前に戻り、HEAD is now at を出す。戻したコミットは commits に残る', () => {
    const r = afterReset();
    expect([r.status, r.output]).toEqual(['ok', 'HEAD is now at d3b7f10 ボタンの文字色を読みやすくする（茂木）を取り込む']);
    const { repo } = r.session;
    expect(repo.branches['feature/4-button-color']).toBe('d3b7f10');
    expect(repo.workingTree).toEqual(repo.commits.d3b7f10.files);
    expect(repo.commits['2c8d5a1']).toBeDefined();
    expect(repo.commits['8f3e0b6']).toBeDefined();
  });

  it('reflog は、台本の4行と同じになる', () => {
    expect(execute(afterReset().session, 'git reflog').output).toBe(SCRIPT_REFLOG);
  });

  it('HEAD~N は1つ目の親をたどる。IDでも戻せる。知らないものはエラー', () => {
    const { repo } = brokenMain();
    expect(resolveRevision(repo, 'HEAD~1')).toBe('d84a6f3');
    expect(resolveRevision(repo, 'HEAD~')).toBe('d84a6f3');
    expect(resolveRevision(repo, 'HEAD~2')).toBeNull();
    expect(resolveRevision(repo, 'HEAD')).toBe('7c1e5d8');
    const r = execute(brokenMain(), 'git reset --hard 5e2b790');
    expect(r.output).toBe('HEAD is now at 5e2b790 スマホ用の幅を調整する（Issue #2）');
    expect(r.session.repo.reflog[0]).toEqual({ commitId: '5e2b790', message: 'reset: moving to 5e2b790' });
    expect(execute(brokenMain(), 'git reset --hard HEAD~5').output).toMatch(/^fatal: ambiguous argument 'HEAD~5'/);
  });

  it('reflog の文言：commit / checkout / merge の Fast-forward', () => {
    const s = executeAll(afterReset().session, [
      'git switch -c rescue/dark-mode 2c8d5a1',
      'git switch feature/4-button-color',
      'git merge rescue/dark-mode',
    ]).session;
    expect(execute(s, 'git reflog').output.split('\n').slice(0, 3)).toEqual([
      '2c8d5a1 HEAD@{0}: merge rescue/dark-mode: Fast-forward',
      'd3b7f10 HEAD@{1}: checkout: moving from rescue/dark-mode to feature/4-button-color',
      '2c8d5a1 HEAD@{2}: checkout: moving from feature/4-button-color to rescue/dark-mode',
    ]);
  });
});

describe('git switch -c 道 ID（救出）', () => {
  it('たどれないコミットからも道を切れる。試しのコミットは戻らない', () => {
    const r = execute(afterReset().session, 'git switch -c rescue/dark-mode 2c8d5a1');
    expect([r.status, r.output]).toEqual(['ok', "Switched to a new branch 'rescue/dark-mode'"]);
    const { repo } = r.session;
    expect(repo.head).toBe('rescue/dark-mode');
    expect(repo.branches['rescue/dark-mode']).toBe('2c8d5a1');
    expect(repo.workingTree).toEqual(repo.commits['2c8d5a1'].files);
  });

  it('戻ってから merge すると Fast-forward で、印が 2c8d5a1 まで進む', () => {
    const s = executeAll(afterReset().session, ['git switch -c rescue/dark-mode 2c8d5a1', 'git switch feature/4-button-color']);
    const r = execute(s.session, 'git merge rescue/dark-mode');
    expect([r.status, r.output]).toEqual(['ok', 'Updating d3b7f10..2c8d5a1\nFast-forward']);
    expect(r.session.repo.branches['feature/4-button-color']).toBe('2c8d5a1');
    expect(r.session.repo.workingTree).toEqual(r.session.repo.commits['2c8d5a1'].files);
  });

  it('知らないID・すでにある道はエラー。起点を省くと今いる場所から', () => {
    const s = afterReset().session;
    expect(execute(s, 'git switch -c rescue/dark-mode 0000000').output).toBe('fatal: invalid reference: 0000000');
    expect(execute(s, 'git switch -c main 2c8d5a1').output).toBe("fatal: a branch named 'main' already exists");
    const r = execute(s, 'git switch -c topic');
    expect(r.session.repo.branches.topic).toBe('d3b7f10');
    expect(r.session.repo.reflog[0]).toEqual({ commitId: 'd3b7f10', message: 'checkout: moving from feature/4-button-color to topic' });
  });
});

describe('道が分かれたときの push の拒否（5-6）', () => {
  function diverged(): Session {
    const files = { 'src/App.css': css.元 };
    const repo = completeRepo({
      workingTree: { ...files },
      staged: {},
      commits: {
        '7c1e5d8': commit('7c1e5d8', 'Merge pull request #2 from feature/2-smartphone-layout', [], files),
        e3a58f0: commit('e3a58f0', '打刻ボタンの色を変える（Issue #4）', ['7c1e5d8'], files),
        a1d7e44: commit('a1d7e44', 'ボタンの文字色を読みやすくする（茂木）', ['e3a58f0'], files),
        '5d2c9b8': commit('5d2c9b8', '打刻ボタンの色を変える（Issue #4）', ['7c1e5d8'], files),
      },
      branches: { main: '7c1e5d8', 'feature/4-button-color': '5d2c9b8' },
      head: 'feature/4-button-color',
      stash: [],
      remoteUrls: { origin: URL },
      remotes: { origin: { main: '7c1e5d8', 'feature/4-button-color': 'a1d7e44' } },
      remoteTracking: { 'origin/main': '7c1e5d8', 'origin/feature/4-button-color': 'e3a58f0' },
    });
    return createSession(repo);
  }

  it('台本の4行で拒否される。状態は変わらない', () => {
    const s = diverged();
    const r = execute(s, 'git push origin feature/4-button-color');
    expect([r.status, r.output]).toEqual([
      'error',
      [
        '! [rejected]  feature/4-button-color -> feature/4-button-color',
        '  (non-fast-forward)',
        'error: failed to push some refs',
        'hint: リモートに、手元にないコミットがあります',
      ].join('\n'),
    ]);
    expect(r.output).toBe(PUSH_DIVERGED('feature/4-button-color'));
    expect(r.session).toBe(s);
  });
});
