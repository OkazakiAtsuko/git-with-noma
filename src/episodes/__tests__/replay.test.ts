/**
 * 話データから読み込んだ形で、場面を頭から順に再生する。
 * event はそのまま実行し、コマンドのミニワークは正解のカードの並びを実行して、
 * prototype-spec.md「4話の仕様」の「実行後」の状態になることを確かめる。
 */
import { describe, expect, it } from 'vitest';
import { episodes } from '..';
import type { Episode } from '..';
import { createSession, execute, executeAll, writeFile } from '../../simulator';
import type { ExecResult, Session } from '../../simulator';

type Step = {
  /** ミニワークを始めるときの状態（resetRepo を反映したあと） */
  before: Session;
  /** コマンドのミニワークを正解で実行した結果（選択のミニワークでは null） */
  result: ExecResult | null;
};

function replay(episode: Episode) {
  const initial = () => createSession(episode.initialRepo, episode.commitIds);
  let session = initial();
  const steps: Record<string, Step> = {};
  const events: ExecResult[][] = [];

  for (const scene of episode.scenes) {
    if (scene.type === 'event') {
      let repo = session.repo;
      for (const [path, content] of Object.entries(scene.edit ?? {})) {
        repo = writeFile(repo, path, content);
      }
      const { session: next, results } = executeAll({ ...session, repo }, scene.run);
      for (const r of results) expect(r.status, `${scene.run.join(' / ')}: ${r.output}`).toBe('ok');
      events.push(results);
      session = next;
    } else if (scene.type === 'miniwork') {
      const work = episode.miniworks.find((m) => m.id === scene.id);
      if (!work) throw new Error(`ミニワーク ${scene.id} がありません`);
      if (work.type === 'choice') {
        steps[work.id] = { before: session, result: null };
        continue;
      }
      if (work.resetRepo) session = initial();
      const before = session;
      const result = execute(session, work.answer);
      expect(result.status, `${work.id}: ${result.output}`).toBe(work.expectError ? 'error' : 'ok');
      steps[work.id] = { before, result };
      session = result.session;
    }
  }
  return { steps, events, final: session };
}

const byId = (id: string) => {
  const e = episodes.find((ep) => ep.id === id);
  if (!e) throw new Error(`話 ${id} がありません`);
  return e;
};

describe('1-3 addしてみよう！', () => {
  const ep = byId('1-3');
  const { steps } = replay(ep);

  it('a. git add 打刻画面 → staged = 打刻画面のみ。出力は空', () => {
    const r = steps['1-3-a'].result!;
    expect(Object.keys(r.session.repo.staged)).toEqual(['打刻画面']);
    expect(r.session.repo.staged.打刻画面).toBe(ep.initialRepo.workingTree.打刻画面);
    expect(r.output).toBe('');
  });

  it('b. （初期状態に戻して）git add . → staged = 両方のファイル。出力は空', () => {
    expect(steps['1-3-b'].before.repo.staged).toEqual({});
    const r = steps['1-3-b'].result!;
    expect(r.session.repo.staged).toEqual(ep.initialRepo.workingTree);
    expect(r.output).toBe('');
  });
});

describe('1-5 commitしてみよう！', () => {
  const ep = byId('1-5');
  const { steps, final } = replay(ep);

  it('a. コミット 4b7d8e0。staged は空。点が1つ。出力 [main (root-commit) 4b7d8e0] …', () => {
    const r = steps['1-5-a'].result!;
    expect(r.output).toBe('[main (root-commit) 4b7d8e0] ボタンを大きくした');
    expect(r.session.repo.staged).toEqual({});
    expect(Object.keys(r.session.repo.commits)).toEqual(['4b7d8e0']);
    expect(r.session.repo.commits['4b7d8e0'].files).toEqual(ep.initialRepo.staged);
  });

  it('b. 『退勤する』への直しは、今のコミットに入っていない（状態は変えない）', () => {
    const { repo } = steps['1-5-b'].before;
    expect(repo.commits['4b7d8e0'].files.打刻画面).not.toBe(repo.workingTree.打刻画面);
    expect(repo.workingTree.打刻画面).toContain('退勤する');
  });

  it('c. git add 打刻画面 → git commit … → コミット a21c5f9。点が2つ', () => {
    expect(steps['1-5-c1'].result!.session.repo.staged).toEqual({
      打刻画面: ep.initialRepo.workingTree.打刻画面,
    });
    const r = steps['1-5-c2'].result!;
    expect(r.output).toBe('[main a21c5f9] 退勤ボタンの文言を変更');
    expect(Object.keys(final.repo.commits)).toEqual(['4b7d8e0', 'a21c5f9']);
    expect(final.repo.commits.a21c5f9.parents).toEqual(['4b7d8e0']);
    expect(final.repo.commits.a21c5f9.files).toEqual(ep.initialRepo.workingTree);
    expect(final.repo.branches).toEqual({ main: 'a21c5f9' });
  });
});

describe('2-2 ブランチを切り替えよう！', () => {
  const ep = byId('2-2');
  const { steps, events, final } = replay(ep);

  it('a. head = leave-request。出力 Switched to branch \'leave-request\'', () => {
    const r = steps['2-2-a'].result!;
    expect(r.session.repo.head).toBe('leave-request');
    expect(r.output).toBe("Switched to branch 'leave-request'");
  });

  it('b. status の1行目は On branch leave-request（ターミナルに表示する event）', () => {
    expect(steps['2-2-b'].before.repo.head).toBe('leave-request');
    expect(events[0][0].output.split('\n')[0]).toBe('On branch leave-request');
  });

  it('event. 日付の入力欄を足して add と commit。leave-request だけが1つ先に進む', () => {
    const commit = events[1][1];
    expect(commit.output).toBe('[leave-request d1e2f3a] 休暇申請画面に日付の入力欄を追加');
    expect(commit.session.repo.branches).toEqual({
      main: ep.initialRepo.branches.main,
      'leave-request': 'd1e2f3a',
    });
  });

  it('c. head = main。作業フォルダの『休暇申請画面』から日付の入力欄が消える', () => {
    const r = steps['2-2-c'].result!;
    expect(steps['2-2-c'].before.repo.workingTree.休暇申請画面).toContain('type="date"');
    expect(r.session.repo.head).toBe('main');
    expect(r.output).toBe("Switched to branch 'main'");
    expect(r.session.repo.workingTree.休暇申請画面).not.toContain('type="date"');
  });

  it('d. main に戻ったとき、日付の入力欄はない（状態は変えない）', () => {
    expect(final.repo.workingTree.休暇申請画面).toBe(ep.initialRepo.workingTree.休暇申請画面);
  });
});

describe('2-6 ブランチのあれこれ', () => {
  const ep = byId('2-6');
  const { steps, events, final } = replay(ep);

  it('①a. ブランチ名4つを名前順に表示。main に *', () => {
    expect(steps['2-6-a'].result!.output).toBe(
      '  feature/1-leave-reqeust\n  feature/1-leave-request\n  feature/2-smartphone-layout\n* main',
    );
  });

  it('①b. * がついているのは main（状態は変えない）', () => {
    expect(steps['2-6-b'].before.repo.head).toBe('main');
  });

  it('② 固定のターミナル表示は、シミュレーターのエラーの1行目と同じ', () => {
    const show = ep.scenes.find((s) => s.type === 'show' && s.text !== undefined);
    expect(show?.type).toBe('show');
    const text = show?.type === 'show' ? show.text! : '';
    const [prompt, error] = text.split('\n');
    const r = execute(createSession(ep.initialRepo), prompt.replace(/^\$ /, ''));
    expect(r.status).toBe('error');
    expect(r.output.split('\n')[0]).toBe(error);
  });

  it('②c. feature/1-leave-reqeust を削除。出力 Deleted branch feature/1-leave-reqeust', () => {
    const r = steps['2-6-c'].result!;
    expect(r.output).toBe('Deleted branch feature/1-leave-reqeust');
    expect(r.session.repo.branches).not.toHaveProperty('feature/1-leave-reqeust');
  });

  it('②d. 本物の道は、まだ main に合流していないので -d で消せない', () => {
    const r = execute(steps['2-6-d'].before, ['git', 'branch', '-d', 'feature/1-leave-request']);
    expect(r.output).toContain('is not fully merged');
  });

  it('event. head が feature/2-smartphone-layout になり、『休暇申請画面』に未コミットの変更が入る', () => {
    const { repo } = steps['2-6-e'].before;
    expect(repo.head).toBe('feature/2-smartphone-layout');
    expect(repo.workingTree.休暇申請画面).toContain('width');
  });

  it('③e. エラー（状態は変えない）', () => {
    const { before, result } = steps['2-6-e'];
    expect(result!.output).toBe(
      'error: Your local changes to the following files would be overwritten by checkout:\n' +
        '\t休暇申請画面\n' +
        'Please commit your changes or stash them before you switch branches.\n' +
        'Aborting',
    );
    expect(result!.session).toBe(before);
  });

  it('④f. stash に1件積まれ、作業フォルダがきれいになる', () => {
    const r = steps['2-6-f'].result!;
    expect(r.output).toBe(
      'Saved working directory and index state WIP on feature/2-smartphone-layout: b5c6d7e 休暇申請画面を作成',
    );
    expect(r.session.repo.stash).toHaveLength(1);
    expect(execute(r.session, 'git status').output).toBe(
      'On branch feature/2-smartphone-layout\nnothing to commit, working tree clean',
    );
  });

  it('event. 2つの switch がエラーなしで実行される', () => {
    expect(events[1].map((r) => r.output)).toEqual([
      "Switched to branch 'feature/1-leave-request'",
      "Switched to branch 'feature/2-smartphone-layout'",
    ]);
  });

  it('⑤g. stash が空になり、『休暇申請画面』に幅の変更が戻る', () => {
    expect(final.repo.stash).toEqual([]);
    expect(final.repo.head).toBe('feature/2-smartphone-layout');
    expect(final.repo.workingTree.休暇申請画面).toBe(events[0][0].session.repo.workingTree.休暇申請画面);
    expect(final.repo.workingTree.休暇申請画面).toContain('width');
  });
});
