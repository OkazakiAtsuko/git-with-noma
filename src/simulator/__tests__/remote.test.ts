/** リモートの登録、push、pull と、GitHub側の操作（event で使う） */
import { describe, expect, it } from 'vitest';
import {
  addComment,
  addReview,
  createSession,
  execute,
  executeAll,
  mergePullRequest,
  openPullRequest,
  refsByCommit,
  writeFile,
} from '..';
import type { RepoState, Session } from '..';
import { PULL_DIVERGED, PUSH_NO_DESTINATION } from '../remote';
import { 休暇申請画面, repo2_6 } from './fixtures';

const URL = 'https://github.com/nomad-inc/attendance-system.git';
const FEATURE = 'feature/1-leave-request';
const run = (session: Session, ...commands: string[]) => {
  const { session: next, results } = executeAll(session, commands);
  for (const r of results) expect(r.status, r.output).toBe('ok');
  return next;
};
const withRepo = (session: Session, f: (repo: RepoState) => RepoState): Session => ({ ...session, repo: f(session.repo) });

/** リモートを登録しただけ（GitHub側は空） */
const connected = () => run(createSession(repo2_6(), ['e5e0005', 'f6f0006']), `git remote add origin ${URL}`);
/** main と休暇申請の道を送ったところ */
const pushed = () => run(connected(), 'git push origin main', `git push origin ${FEATURE}`);
/** プルリクエストを Merge して、GitHubの main だけが進んだところ */
const merged = () =>
  withRepo(pushed(), (r) =>
    mergePullRequest(
      openPullRequest(r, { title: 't', description: 'd', from: FEATURE, into: 'main', reviewer: '茂木' }),
      'aaa0007',
    ),
  );

describe('git remote', () => {
  it('add：出力なしで登録される。GitHub側は空っぽのまま', () => {
    const r = execute(createSession(repo2_6()), `git remote add origin ${URL}`);
    expect([r.status, r.output]).toEqual(['ok', '']);
    expect(r.session.repo.remoteUrls).toEqual({ origin: URL });
    expect(r.session.repo.remotes).toEqual({ origin: {} });
    expect(r.session.repo.remoteTracking).toEqual({});
  });

  it('add：名前が重なったらエラー', () => {
    const s = connected();
    const r = execute(s, 'git remote add origin https://example.com/x.git');
    expect([r.status, r.output]).toEqual(['error', 'error: remote origin already exists.']);
    expect(r.session).toBe(s);
  });

  it('-v：fetch と push の2行。リモートがなければ何も出さない', () => {
    expect(execute(connected(), 'git remote -v').output).toBe(`origin\t${URL} (fetch)\norigin\t${URL} (push)`);
    expect(execute(createSession(repo2_6()), 'git remote -v')).toMatchObject({ status: 'ok', output: '' });
  });

  it.each(['git remote', 'git remote remove origin', 'git remote rename origin x', 'git fetch origin', `git clone ${URL}`])(
    '%s は対応しない',
    (command) => expect(execute(connected(), command).status).toBe('unsupported'),
  );
});

describe('git push', () => {
  it('リモートが空のとき：新しいブランチができ、origin/main の印が手元と同じ点に出る', () => {
    const r = execute(connected(), 'git push origin main');
    expect(r.output).toBe(`To ${URL}\n * [new branch]      main -> main`);
    expect(r.session.repo.remotes).toEqual({ origin: { main: 'c3c0003' } });
    expect(r.session.repo.remoteTracking).toEqual({ 'origin/main': 'c3c0003' });
  });

  it('新しいブランチ：送った道だけが増え、origin/main は動かない', () => {
    const { repo } = pushed();
    expect(repo.remotes.origin).toEqual({ main: 'c3c0003', [FEATURE]: 'd4d0004' });
    expect(repo.remoteTracking).toEqual({ 'origin/main': 'c3c0003', [`origin/${FEATURE}`]: 'd4d0004' });
  });

  it('すでにあるブランチを進める：commit では印が残り、push で追いつく', () => {
    let s = run(pushed(), `git switch ${FEATURE}`);
    s = run(withRepo(s, (r) => writeFile(r, '休暇申請画面', 'ラベルつき')), 'git add .', 'git commit -m "ラベル"');
    expect(s.repo.branches[FEATURE]).toBe('e5e0005');
    expect(s.repo.remoteTracking[`origin/${FEATURE}`]).toBe('d4d0004');
    const r = execute(s, `git push origin ${FEATURE}`);
    expect(r.output).toBe(`To ${URL}\n   d4d0004..e5e0005  ${FEATURE} -> ${FEATURE}`);
    expect(r.session.repo.remotes.origin[FEATURE]).toBe('e5e0005');
    expect(r.session.repo.remoteTracking[`origin/${FEATURE}`]).toBe('e5e0005');
  });

  it('何も進んでいなければ Everything up-to-date', () => {
    const s = pushed();
    const r = execute(s, 'git push origin main');
    expect([r.status, r.output]).toEqual(['ok', 'Everything up-to-date']);
    expect(r.session.repo).toEqual(s.repo);
  });

  it.each(['git push', 'git push origin'])('%s：行き先が足りないのでエラー', (command) => {
    const s = connected();
    const r = execute(s, command);
    expect([r.status, r.output]).toEqual(['error', PUSH_NO_DESTINATION]);
    expect(r.session).toBe(s);
  });

  it('リモートが先に進んでいると rejected。状態は変わらない', () => {
    // GitHub側の main が、手元の知らないうちに進んでいる
    const s = withRepo(pushed(), (r) => ({ ...r, remotes: { origin: { ...r.remotes.origin, main: 'd4d0004' } } }));
    const r = execute(s, 'git push origin main');
    expect([r.status, r.output]).toEqual([
      'error',
      `To ${URL}\n ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs to '${URL}'`,
    ]);
    expect(r.session).toBe(s);
    // 先に進んでいることを、もう知っているとき
    expect(execute(merged(), 'git push origin main').output).toContain('main -> main (non-fast-forward)');
  });

  it('ない道・登録していないリモートはエラー', () => {
    expect(execute(connected(), 'git push origin nope').output).toBe(
      `error: src refspec nope does not match any\nerror: failed to push some refs to '${URL}'`,
    );
    expect(execute(connected(), 'git push github main').output).toMatch(/^fatal: 'github' does not appear to be a git repository/);
  });

  it.each(['git push -u origin main', 'git push --force origin main'])('%s は対応しない', (command) =>
    expect(execute(connected(), command).status).toBe('unsupported'),
  );
});

describe('git pull', () => {
  it('Fast-forward：手元の main とファイルが origin/main まで進む', () => {
    const s = merged();
    expect(s.repo.branches.main).toBe('c3c0003');
    const r = execute(s, 'git pull origin main');
    expect(r.output).toBe(
      'From https://github.com/nomad-inc/attendance-system\n' +
        ' * branch            main       -> FETCH_HEAD\nUpdating main\nFast-forward',
    );
    const { repo } = r.session;
    expect(repo.branches).toEqual({ ...s.repo.branches, main: 'aaa0007' });
    expect(repo.workingTree.休暇申請画面).toBe(休暇申請画面.日付あり);
    expect(repo.reflog[0]).toEqual({ commitId: 'aaa0007', message: 'pull origin main: Fast-forward' });
  });

  it('remoteTracking も最新になる（手元が古い位置を覚えているとき）', () => {
    const s = withRepo(merged(), (r) => ({ ...r, remoteTracking: { ...r.remoteTracking, 'origin/main': 'c3c0003' } }));
    expect(execute(s, 'git pull origin main').session.repo.remoteTracking['origin/main']).toBe('aaa0007');
  });

  it('Already up to date.', () => {
    const s = run(merged(), 'git pull origin main');
    const r = execute(s, 'git pull origin main');
    expect([r.status, r.output]).toEqual(['ok', 'Already up to date.']);
    expect(r.session.repo).toEqual(s.repo);
  });

  it('道が分かれているときはエラー。状態は変わらない', () => {
    const s = run(withRepo(merged(), (r) => writeFile(r, '勤務表画面', 'x')), 'git add .', 'git commit -m "x"');
    const r = execute(s, 'git pull origin main');
    expect([r.status, r.output]).toEqual(['error', PULL_DIVERGED]);
    expect(r.session).toBe(s);
  });

  it('未コミットの変更が上書きされるときはエラー', () => {
    const s = withRepo(merged(), (r) => writeFile(r, '休暇申請画面', '途中'));
    const r = execute(s, 'git pull origin main');
    expect(r.status).toBe('error');
    expect(r.output).toBe(
      'error: Your local changes to the following files would be overwritten by merge:\n\t休暇申請画面\n' +
        'Please commit your changes or stash them before you merge.\nAborting',
    );
    expect(r.session).toBe(s);
  });

  it('GitHubにない道はエラー', () => {
    expect(execute(connected(), 'git pull origin main').output).toBe("fatal: couldn't find remote ref main");
  });
});

describe('GitHub側の操作', () => {
  it('Merge pull request：origin の main に、親が2つのコミットが足される。手元の main は動かない', () => {
    const { repo } = merged();
    expect(repo.commits.aaa0007.parents).toEqual(['c3c0003', 'd4d0004']);
    expect(repo.remotes.origin.main).toBe('aaa0007');
    expect(repo.branches.main).toBe('c3c0003');
    expect(repo.pullRequests[0].state).toBe('merged');
  });

  it('プルリクエストは道にくっついていて、push すると会話欄にコミットが増える', () => {
    let s = withRepo(pushed(), (r) =>
      addReview(
        addComment(openPullRequest(r, { title: 't', description: 'd', from: FEATURE, into: 'main', reviewer: '茂木' }), '茂木', 'ラベルを'),
        '茂木',
        'changes_requested',
      ),
    );
    s = run(s, `git switch ${FEATURE}`);
    s = run(withRepo(s, (r) => writeFile(r, '休暇申請画面', 'ラベルつき')), 'git add .', 'git commit -m "ラベル"');
    expect(s.repo.pullRequests[0].conversation).toHaveLength(3);
    expect(run(s, `git push origin ${FEATURE}`).repo.pullRequests[0].conversation).toEqual([
      { type: 'commit', commitId: 'd4d0004' },
      { type: 'comment', author: '茂木', text: 'ラベルを' },
      { type: 'review', author: '茂木', result: 'changes_requested' },
      { type: 'commit', commitId: 'e5e0005' },
    ]);
  });
});

it('refsByCommit：手元のブランチ・origin/ の印・HEAD をコミットごとに取り出す', () => {
  expect(Object.fromEntries(refsByCommit(merged().repo))).toEqual({
    c3c0003: {
      branches: ['main', 'feature/1-leave-reqeust', 'feature/2-smartphone-layout'],
      remoteBranches: [],
      isHead: true,
    },
    d4d0004: { branches: [FEATURE], remoteBranches: [`origin/${FEATURE}`], isHead: false },
    aaa0007: { branches: [], remoteBranches: ['origin/main'], isHead: false },
  });
});
