/**
 * git merge（Already up to date / Fast-forward / 衝突なしの合体 / 衝突）と、衝突のあとのコマンド
 * （add・-m なしの commit・merge --abort・status）、衝突を解く関数、GitHub側の衝突を確かめる。
 */
import { describe, expect, it } from 'vitest';
import {
  createSession,
  execute,
  executeAll,
  hasConflictMarkers,
  openPullRequest,
  pullRequestConflicts,
  resolveConflictFile,
  resolvePullRequestConflicts,
  threeWayMerge,
} from '..';
import type { Commit, RepoState, Session } from '..';
import { mergeLines } from '../merge';

const form = (style: string) => `<form${style}>\n  <h1>休暇申請</h1>\n  <input name="reason" required>\n</form>`;
const BASE = { 打刻画面: '<button>退勤する</button>', 休暇申請画面: form('') };
const commit = (id: string, parents: string[], files: Record<string, string>, message = id): Commit => ({
  id,
  message,
  author: '野間',
  date: '',
  parents,
  files,
});

/**
 * 4章の形を小さくしたもの。
 * base から、main（休暇申請画面の幅を 480px に）、clock（打刻画面に時刻表示）、phone（幅を 100% に）が分かれる
 */
function repo(): RepoState {
  const main = { ...BASE, 休暇申請画面: form(' style="max-width: 480px"') };
  const clock = { ...BASE, 打刻画面: '<button>退勤する</button>\n<p>18:00</p>' };
  const phone = { ...BASE, 休暇申請画面: form(' style="max-width: 100%"') };
  return {
    workingTree: { ...main },
    staged: {},
    commits: {
      base: commit('base', [], BASE),
      main1: commit('main1', ['base'], main, '幅を調整する'),
      clock1: commit('clock1', ['base'], clock, '退勤ボタンに時刻表示を追加する'),
      phone1: commit('phone1', ['base'], phone, 'スマホで幅を画面に合わせる'),
    },
    branches: { main: 'main1', clock: 'clock1', phone: 'phone1', old: 'base' },
    head: 'main',
    stash: [],
    remoteUrls: {},
    remotes: {},
    remoteTracking: {},
    merge: null,
    reflog: [],
    pullRequests: [],
  };
}

const session = (r: RepoState = repo()): Session => createSession(r, ['m1', 'm2']);

/** コマンドを順に実行し、どれも ok だったことを確かめて、最後の結果を返す */
function run(s: Session, ...commands: string[]) {
  const { session: next, results } = executeAll(s, commands);
  for (const r of results) expect(r.status, r.output).toBe('ok');
  return { session: next, output: results.at(-1)!.output };
}

describe('git merge の判定', () => {
  it('ない道は、本物の git と同じ文でエラー', () => {
    const r = execute(session(), 'git merge nope');
    expect(r).toMatchObject({ status: 'error', output: 'merge: nope - not something we can merge' });
  });

  it('取り込む道がもう入っていれば Already up to date.（状態は変えない）', () => {
    const s = session();
    const r = execute(s, 'git merge old');
    expect(r).toMatchObject({ status: 'ok', output: 'Already up to date.' });
    expect(r.session).toBe(s);
  });

  it('今いる道が取り込む道の先祖なら Fast-forward（印を進めるだけで、コミットは増えない）', () => {
    const s = run(session(), 'git switch old').session;
    const r = execute(s, 'git merge clock');
    expect(r.status).toBe('ok');
    expect(r.output).toBe('Updating base..clock1\nFast-forward');
    expect(r.session.repo.branches.old).toBe('clock1');
    expect(Object.keys(r.session.repo.commits)).toHaveLength(4);
    expect(r.session.repo.workingTree.打刻画面).toContain('18:00');
    expect(r.session.commitIds).toEqual(['m1', 'm2']);
    expect(r.session.repo.reflog[0]).toEqual({ commitId: 'clock1', message: 'merge clock: Fast-forward' });
  });

  it('衝突しない合体は、親が2つ（今いる道、取り込む道の順）のコミットを作る', () => {
    const r = execute(session(), 'git merge clock');
    expect(r.status).toBe('ok');
    expect(r.output).toBe("Merge made by the 'ort' strategy.");
    const { repo: next } = r.session;
    expect(next.branches.main).toBe('m1');
    expect(next.branches.clock).toBe('clock1'); // 取り込んだ道の名前は残る
    expect(next.commits.m1).toMatchObject({ message: "Merge branch 'clock'", parents: ['main1', 'clock1'] });
    // 両側の変更が入る
    expect(next.commits.m1.files.打刻画面).toContain('18:00');
    expect(next.commits.m1.files.休暇申請画面).toContain('480px');
    expect(next.workingTree).toEqual(next.commits.m1.files);
    expect(next.merge).toBeNull();
    expect(r.session.commitIds).toEqual(['m2']);
  });

  it('同じ行を両側が別々に変えていれば衝突。コミットは作らず、記号を書き込む（今いる道が上）', () => {
    const r = execute(session(), 'git merge phone');
    expect(r.status).toBe('ok');
    expect(r.output).toBe('CONFLICT\nAutomatic merge failed; fix conflicts and then commit the result.');
    const { repo: next } = r.session;
    expect(next.branches.main).toBe('main1');
    expect(Object.keys(next.commits)).toHaveLength(4);
    expect(r.session.commitIds).toEqual(['m1', 'm2']);
    expect(next.workingTree.休暇申請画面).toBe(
      [
        '<<<<<<< HEAD',
        '<form style="max-width: 480px">',
        '=======',
        '<form style="max-width: 100%">',
        '>>>>>>> phone',
        '  <h1>休暇申請</h1>',
        '  <input name="reason" required>',
        '</form>',
      ].join('\n'),
    );
    expect(next.merge).toEqual({
      branch: 'phone',
      commitId: 'phone1',
      conflicts: ['休暇申請画面'],
      parts: {
        休暇申請画面: [
          { type: 'conflict', ours: ['<form style="max-width: 480px">'], theirs: ['<form style="max-width: 100%">'] },
          { type: 'same', lines: ['  <h1>休暇申請</h1>', '  <input name="reason" required>', '</form>'] },
        ],
      },
    });
  });

  it('衝突しなかったファイルの変更は、箱に入れておく（衝突したファイルは入れない）', () => {
    // phone が、打刻画面（main は変えていない）も変えている
    const r = repo();
    const phone2 = { ...r.commits.phone1.files, 打刻画面: '<button>退勤</button>' };
    const changed: RepoState = {
      ...r,
      commits: { ...r.commits, phone2: commit('phone2', ['phone1'], phone2) },
      branches: { ...r.branches, phone: 'phone2' },
    };
    const next = execute(session(changed), 'git merge phone').session.repo;
    expect(next.merge?.conflicts).toEqual(['休暇申請画面']);
    expect(next.staged).toEqual({ 打刻画面: '<button>退勤</button>' });
    expect(next.workingTree.打刻画面).toBe('<button>退勤</button>');
    // 解いて add すると、両方のファイルの変更が合体のコミットに入る
    const s = { ...session(next), commitIds: ['m1'] };
    s.repo = resolveConflictFile(next, '休暇申請画面', 'theirs');
    const done = run(s, 'git add 休暇申請画面', 'git commit').session.repo;
    expect(done.commits.m1.files).toEqual(phone2);
  });

  it('両側が別々のファイルだけを変えていれば、どちらの道からでも衝突しない', () => {
    const clockFirst = run(session(), 'git switch clock').session;
    expect(execute(clockFirst, 'git merge phone').output).toBe("Merge made by the 'ort' strategy.");
  });

  it('未コミットの変更があれば止める（1行）', () => {
    const s = session({ ...repo(), workingTree: { ...repo().workingTree, 打刻画面: 'x' } });
    expect(execute(s, 'git merge clock')).toMatchObject({
      status: 'error',
      output: 'error: Your local changes would be overwritten by merge.',
    });
  });

  it('merge の途中に、もう一度 merge するとエラー', () => {
    const s = run(session(), 'git merge phone').session;
    expect(execute(s, 'git merge clock')).toMatchObject({
      status: 'error',
      output: 'error: Merging is not possible because you have unmerged files.',
    });
  });

  it('オプション（--no-ff など）は使えない', () => {
    expect(execute(session(), 'git merge --no-ff clock').status).toBe('unsupported');
  });
});

describe('衝突のあとのコマンド', () => {
  const conflicted = () => run(session(), 'git merge phone').session;

  it('add すると、衝突の一覧から外れる（記号が残っていても止めない）', () => {
    const s = run(conflicted(), 'git add 休暇申請画面').session;
    expect(s.repo.merge?.conflicts).toEqual([]);
    expect(hasConflictMarkers(s.repo.staged.休暇申請画面)).toBe(true);
  });

  it('add . でも外れる', () => {
    expect(run(conflicted(), 'git add .').session.repo.merge?.conflicts).toEqual([]);
  });

  it('衝突の一覧が残っていると、-m なしの commit はエラー（1行）', () => {
    expect(execute(conflicted(), 'git commit')).toMatchObject({
      status: 'error',
      output: 'error: Committing is not possible because you have unmerged files.',
    });
  });

  it('解いて add してから -m なしで commit すると、親が2つのコミットができ、merge の状態が消える', () => {
    const resolved = { ...conflicted() };
    resolved.repo = resolveConflictFile(resolved.repo, '休暇申請画面', 'theirs');
    const { session: s, output } = run(resolved, 'git add 休暇申請画面', 'git commit');
    expect(output).toBe("[main m1] Merge branch 'phone'");
    expect(s.repo.commits.m1).toMatchObject({ message: "Merge branch 'phone'", parents: ['main1', 'phone1'] });
    expect(s.repo.commits.m1.files.休暇申請画面).toBe(form(' style="max-width: 100%"'));
    expect(s.repo.merge).toBeNull();
    expect(s.repo.staged).toEqual({});
    expect(s.repo.reflog[0]).toEqual({ commitId: 'm1', message: "commit (merge): Merge branch 'phone'" });
  });

  it('今いる側を残したときも（箱の中に変更がなくても）、合体のコミットはできる', () => {
    const resolved = { ...conflicted() };
    resolved.repo = resolveConflictFile(resolved.repo, '休暇申請画面', 'head');
    const s = run(resolved, 'git add 休暇申請画面', 'git commit').session;
    expect(s.repo.commits.m1.parents).toEqual(['main1', 'phone1']);
    expect(s.repo.commits.m1.files).toEqual(s.repo.commits.main1.files);
  });

  it('merge の途中の commit -m は使えない', () => {
    const s = run(conflicted(), 'git add 休暇申請画面').session;
    expect(execute(s, 'git commit -m "x"').status).toBe('unsupported');
  });

  it('merge の途中でなければ、-m なしの commit は、これまでどおり使えない', () => {
    expect(execute(session(), 'git commit').status).toBe('unsupported');
  });

  it('merge --abort で、merge を始める前の状態に戻る', () => {
    const before = session();
    const r = execute(conflicted(), 'git merge --abort');
    expect(r).toMatchObject({ status: 'ok', output: '' });
    expect(r.session.repo).toEqual(before.repo);
  });

  it('merge の途中でなければ、merge --abort はエラー', () => {
    expect(execute(session(), 'git merge --abort')).toMatchObject({
      status: 'error',
      output: 'fatal: There is no merge to abort (MERGE_HEAD missing).',
    });
  });

  it('status は、まだ add していない衝突を Unmerged paths に出す', () => {
    expect(execute(conflicted(), 'git status').output).toBe(
      'On branch main\nYou have unmerged paths.\n\nUnmerged paths:\n\tboth modified:   休暇申請画面',
    );
    const added = run(conflicted(), 'git add 休暇申請画面').session;
    expect(execute(added, 'git status').output).toBe(
      'On branch main\nAll conflicts fixed but you are still merging.\n\nChanges to be committed:\n\tmodified:   休暇申請画面',
    );
  });
});

describe('衝突を解く関数', () => {
  const parts = () => run(session(), 'git merge phone').session.repo;

  it('head / theirs / both で、記号を消して選んだ側の行にする（both は今いる側が先）', () => {
    const r = parts();
    expect(resolveConflictFile(r, '休暇申請画面', 'head').workingTree.休暇申請画面).toBe(form(' style="max-width: 480px"'));
    expect(resolveConflictFile(r, '休暇申請画面', 'theirs').workingTree.休暇申請画面).toBe(form(' style="max-width: 100%"'));
    const both = resolveConflictFile(r, '休暇申請画面', 'both').workingTree.休暇申請画面;
    expect(both.split('\n').slice(0, 2)).toEqual(['<form style="max-width: 480px">', '<form style="max-width: 100%">']);
    expect(hasConflictMarkers(both)).toBe(false);
  });

  it('解いても、add するまでは衝突の一覧から外れない', () => {
    expect(resolveConflictFile(parts(), '休暇申請画面', 'theirs').merge?.conflicts).toEqual(['休暇申請画面']);
  });

  it('hasConflictMarkers は、行の頭の記号だけを見る', () => {
    expect(hasConflictMarkers('a\n=======\nb')).toBe(true);
    expect(hasConflictMarkers('a <<<<<<< b')).toBe(false);
  });
});

describe('行ごとの3方向の合体', () => {
  const base = ['a', 'b', 'c', 'd'];

  it('離れた行の変更は、両方取る', () => {
    expect(mergeLines(base, ['A', 'b', 'c', 'd'], ['a', 'b', 'c', 'D'])).toEqual([
      { type: 'same', lines: ['A', 'b', 'c', 'D'] },
    ]);
  });

  it('両側が同じ変更なら、そのまま', () => {
    expect(mergeLines(base, ['A', 'b', 'c', 'd'], ['A', 'b', 'c', 'd'])).toEqual([
      { type: 'same', lines: ['A', 'b', 'c', 'd'] },
    ]);
  });

  it('隣り合う行を両側が変えたら、本物の git と同じく衝突', () => {
    expect(mergeLines(base, ['A', 'b', 'c', 'd'], ['a', 'B', 'c', 'd'])).toEqual([
      { type: 'conflict', ours: ['A', 'b'], theirs: ['a', 'B'] },
      { type: 'same', lines: ['c', 'd'] },
    ]);
  });

  it('片側が行を足し、もう片側が離れた行を変えたら、両方取る', () => {
    expect(mergeLines(base, ['a', 'b', 'x', 'c', 'd'], ['A', 'b', 'c', 'd'])).toEqual([
      { type: 'same', lines: ['A', 'b', 'x', 'c', 'd'] },
    ]);
  });

  it('threeWayMerge は、片側だけが変えたファイルをその側にする', () => {
    const r = repo();
    const result = threeWayMerge(r, 'main1', 'clock1');
    expect(result.every((f) => f.parts === null)).toBe(true);
    expect(Object.fromEntries(result.map((f) => [f.path, f.content]))).toEqual({
      休暇申請画面: r.commits.main1.files.休暇申請画面,
      打刻画面: r.commits.clock1.files.打刻画面,
    });
  });
});

describe('GitHub側の衝突', () => {
  /** origin に main（480px）と phone（100%）があり、phone → main のプルリクエストが開いている */
  function github(): RepoState {
    const r: RepoState = {
      ...repo(),
      remoteUrls: { origin: 'https://github.com/x/kintai.git' },
      remotes: { origin: { main: 'main1', phone: 'phone1' } },
      remoteTracking: { 'origin/main': 'main1', 'origin/phone': 'phone1' },
    };
    return openPullRequest(r, { title: 'スマホ', description: '', from: 'phone', into: 'main', reviewer: '土井' });
  }

  it('衝突するプルリクエストは mergeable が false', () => {
    expect(github().pullRequests[0].mergeable).toBe(false);
  });

  it('衝突しないプルリクエストは mergeable を持たない（省略は衝突なし）', () => {
    const r: RepoState = { ...github(), pullRequests: [], remotes: { origin: { main: 'main1', clock: 'clock1' } } };
    const opened = openPullRequest(r, { title: 'x', description: '', from: 'clock', into: 'main', reviewer: '土井' });
    expect(opened.pullRequests[0]).not.toHaveProperty('mergeable');
  });

  it('GitHubの画面の衝突は、入れる道が ours（上）、入れ先が theirs（下）', () => {
    expect(pullRequestConflicts(github())).toEqual([
      {
        path: '休暇申請画面',
        content: null,
        parts: [
          { type: 'conflict', ours: ['<form style="max-width: 100%">'], theirs: ['<form style="max-width: 480px">'] },
          { type: 'same', lines: ['  <h1>休暇申請</h1>', '  <input name="reason" required>', '</form>'] },
        ],
      },
    ]);
  });

  it('Commit merge で、入れる道に親が2つのコミットが1つ増え、衝突がなくなる', () => {
    const r = resolvePullRequestConflicts(github(), { 休暇申請画面: 'head' }, 'g1');
    expect(r.commits.g1).toMatchObject({
      message: "Merge branch 'main' into phone",
      parents: ['phone1', 'main1'],
    });
    expect(r.commits.g1.files.休暇申請画面).toBe(form(' style="max-width: 100%"'));
    expect(r.remotes.origin.phone).toBe('g1');
    expect(r.remoteTracking['origin/phone']).toBe('g1');
    expect(r.remotes.origin.main).toBe('main1');
    expect(r.pullRequests[0]).not.toHaveProperty('mergeable');
    expect(r.pullRequests[0].conversation.at(-1)).toEqual({ type: 'commit', commitId: 'g1' });
    // 手元の道は動かない
    expect(r.branches).toEqual(github().branches);
  });

  it('push で入れ先が進んで衝突すると、mergeable が false になる', () => {
    const r: RepoState = {
      ...repo(),
      remoteUrls: { origin: 'https://github.com/x/kintai.git' },
      remotes: { origin: { main: 'base', phone: 'phone1' } },
      remoteTracking: { 'origin/main': 'base', 'origin/phone': 'phone1' },
    };
    const opened = openPullRequest(r, { title: 'x', description: '', from: 'phone', into: 'main', reviewer: '土井' });
    expect(opened.pullRequests[0]).not.toHaveProperty('mergeable');
    const pushed = execute(session(opened), 'git push origin main').session.repo;
    expect(pushed.pullRequests[0].mergeable).toBe(false);
  });
});
