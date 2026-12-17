/**
 * 話データから読み込んだ形で、場面を頭から順に再生する。
 * event はそのまま実行し、コマンドのミニワークは正解のカードの並びを実行して、
 * prototype-spec.md「4話の仕様」の「実行後」の状態になることを確かめる。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { episodes } from '..';
import type { Episode } from '..';
import { createSession, execute, executeAll, logOrder, writeFile } from '../../simulator';
import type { ExecResult, RepoState, Session } from '../../simulator';
import { commandParts } from '../../player/playback';

const scenario = readFileSync(new URL('../../../docs/scenario.md', import.meta.url), 'utf8');

type Step = {
  /** ミニワークを始めるときの状態（resetRepo を反映したあと） */
  before: Session;
  /** コマンドのミニワークを正解で実行した結果（選択と仕分けのミニワークでは null） */
  result: ExecResult | null;
};

function replay(episode: Episode) {
  const initial = () => createSession(episode.initialRepo, episode.commitIds);
  let session = initial();
  let own = session; // ほかのリポジトリを見ているあいだ、取っておく自分のリポジトリ
  const steps: Record<string, Step> = {};
  const events: ExecResult[][] = [];

  for (const scene of episode.scenes) {
    if (scene.type === 'event') {
      if (scene.repo === null) session = own;
      else if (scene.repo !== undefined) {
        own = session;
        session = createSession(episode.repos![scene.repo]);
      }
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
      if (work.type !== 'command') {
        steps[work.id] = { before: session, result: null };
        continue;
      }
      if (work.resetRepo) session = initial();
      const before = session;
      const parts = commandParts(work, session.repo);
      for (const token of work.answer) expect(parts, `${work.id}: ${token}`).toContain(token);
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

/** 台本の、その話の n 番目の ``` の塊（表示例） */
function scriptBlock(id: string, n: number): string {
  const start = scenario.indexOf(`\n## ${id}.`);
  return scenario.slice(start).split('```\n')[n * 2 + 1].trimEnd();
}
/** 台本の表示例はタブの代わりに空白8つで書いてある */
const spaces = (output: string) => output.replaceAll('\t', ' '.repeat(8));

describe('1-4 状態と差分を確認してみよう！', () => {
  const ep = byId('1-4');
  const { steps } = replay(ep);

  it('1-3 の a を解いたあとに「退勤する」へ直した状態から始まる', () => {
    const after13 = replay(byId('1-3')).steps['1-3-a'].result!.session.repo;
    expect(ep.initialRepo.staged).toEqual(after13.staged);
    expect(ep.initialRepo.workingTree.休暇申請画面).toBe(after13.workingTree.休暇申請画面);
    expect(ep.initialRepo.workingTree.打刻画面).toContain('退勤する');
  });

  it('1-5 は、同じ状態から始まる', () => {
    expect(byId('1-5').initialRepo).toEqual(ep.initialRepo);
  });

  it('a. git status は、On branch と No commits yet のあとに、台本の三つの塊と同じものを出す', () => {
    expect(spaces(steps['1-4-a'].result!.output)).toBe(`On branch main\n\nNo commits yet\n\n${scriptBlock('1-4', 0)}`);
  });

  it('c. git diff の増えた行と減った行は、台本と同じ', () => {
    const changed = steps['1-4-c'].result!.output.split('\n').filter((l) => /^[-+]/.test(l));
    expect(changed.join('\n')).toBe(scriptBlock('1-4', 1));
  });
});

describe('1-6 履歴を見てみよう！', () => {
  const ep = byId('1-6');
  const { steps, final } = replay(ep);

  it('a. git log は、台本の出力と同じ', () => {
    expect(steps['1-6-a'].result!.output).toBe(scriptBlock('1-6', 0));
  });

  it('野間の2件のIDとメモは、1-5 で作ったコミットと同じ', () => {
    const made = Object.values(replay(byId('1-5')).final.repo.commits);
    const shown = Object.values(ep.initialRepo.commits);
    const key = (c: (typeof made)[number]) => [c.id, c.message, c.parents, c.files];
    expect(shown.map(key)).toEqual(made.map(key));
  });

  it('後半はチームのリポジトリに切り替わり、5件の履歴が台本の表と同じ順に並ぶ', () => {
    const start = scenario.indexOf('| 名札 | 誰 | いつ | メモ |');
    const rows = scenario.slice(start).split('\n').slice(2, 7).map((l) => l.split('|').slice(1, 5).map((c) => c.trim()));
    const shown = logOrder(final.repo).map((id) => {
      const c = final.repo.commits[id];
      return [c.id, c.author, c.date, c.message];
    });
    expect(shown).toEqual(rows);
  });
});

describe('1-8 コミットするタイミングっていつよ？', () => {
  const ep = byId('1-8');
  const { steps, events, final } = replay(ep);

  it('はじめの git status は、On branch のあとに、台本と同じものを同じ順に出す', () => {
    expect(spaces(events[0][0].output)).toBe(`On branch main\n${scriptBlock('1-8', 0)}`);
  });

  it('目的ごとに3つのコミットができ、それぞれ、その目的のファイルだけが変わっている', () => {
    const made = logOrder(final.repo).slice(0, 3).reverse().map((id) => final.repo.commits[id]);
    const changed = made.map((c) => {
      const before = final.repo.commits[c.parents[0]].files;
      return [c.message, Object.keys(c.files).filter((p) => c.files[p] !== before[p])];
    });
    expect(changed).toEqual([
      ['ボタンの色を統一', ['打刻画面', '勤務表画面']],
      ['休暇申請に理由の入力欄を追加', ['休暇申請画面']],
      ['マニュアルの誤字を修正', ['操作マニュアル']],
    ]);
    expect(steps['1-8-d2'].result!.session.commitIds).toEqual([]);
    expect(execute(final, 'git status').output).toBe('On branch main\nnothing to commit, working tree clean');
  });
});

describe('1-5 commitしてみよう！', () => {
  const ep = byId('1-5');
  const { steps, final } = replay(ep);

  it('a. コミット a21c5f9。staged は空。点が1つ。出力 [main (root-commit) a21c5f9] …', () => {
    const r = steps['1-5-a'].result!;
    expect(r.output).toBe('[main (root-commit) a21c5f9] ボタンを大きくした');
    expect(r.session.repo.staged).toEqual({});
    expect(Object.keys(r.session.repo.commits)).toEqual(['a21c5f9']);
    expect(r.session.repo.commits['a21c5f9'].files).toEqual(ep.initialRepo.staged);
  });

  it('b. 『退勤する』への直しは、今のコミットに入っていない（状態は変えない）', () => {
    const { repo } = steps['1-5-b'].before;
    expect(repo.commits['a21c5f9'].files.打刻画面).not.toBe(repo.workingTree.打刻画面);
    expect(repo.workingTree.打刻画面).toContain('退勤する');
  });

  it('c. git add 打刻画面 → git commit … → コミット 4b7d8e0。点が2つ', () => {
    expect(steps['1-5-c1'].result!.session.repo.staged).toEqual({
      打刻画面: ep.initialRepo.workingTree.打刻画面,
    });
    const r = steps['1-5-c2'].result!;
    expect(r.output).toBe('[main 4b7d8e0] 退勤ボタンの文言を変更');
    expect(Object.keys(final.repo.commits)).toEqual(['a21c5f9', '4b7d8e0']);
    expect(final.repo.commits['4b7d8e0'].parents).toEqual(['a21c5f9']);
    // 休暇申請画面は、まだ管理していない
    expect(final.repo.commits['4b7d8e0'].files).toEqual({ 打刻画面: ep.initialRepo.workingTree.打刻画面 });
    expect(execute(final, 'git status').output).toBe('On branch main\nUntracked files:\n\t休暇申請画面');
    expect(final.repo.branches).toEqual({ main: '4b7d8e0' });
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
    expect(steps['2-2-d'].before.repo.workingTree).toEqual(ep.initialRepo.workingTree);
  });

  it('event. 台詞のとおり leave-request に戻ると、入力欄が戻ってくる', () => {
    expect(final.repo.head).toBe('leave-request');
    expect(final.repo.workingTree.休暇申請画面).toContain('type="date"');
  });
});

describe('2-1 ブランチを切ってみよう！', () => {
  it('a. 最新の点に leave-request の名前が増える。いまここは main のまま', () => {
    const r = replay(byId('2-1')).steps['2-1-a'].result!;
    expect(r.output).toBe('');
    expect(r.session.repo.branches).toEqual({ main: 'f60b8e5', 'leave-request': 'f60b8e5' });
    expect(r.session.repo.head).toBe('main');
  });
});

describe('2-4 ブランチ命名の使命', () => {
  it('b. 今いる道の名前が変わり、いまここも新しい名前になる', () => {
    const r = replay(byId('2-4')).steps['2-4-b'].result!;
    expect(r.session.repo.branches).toEqual({ main: 'f60b8e5', 'feature/1-leave-request': 'd1e2f3a' });
    expect(r.session.repo.head).toBe('feature/1-leave-request');
  });
});

describe('2-5 mainブランチはどうして汚さないのか', () => {
  it('d → e. main に戻って切るので、スマホ対応の道は main と同じ点にある', () => {
    const { final } = replay(byId('2-5'));
    expect(final.repo.branches).toEqual({
      main: 'f60b8e5',
      'feature/1-leave-request': 'd1e2f3a',
      'feature/2-smartphone-layout': 'f60b8e5',
    });
    expect(final.repo.head).toBe('main');
    expect(final.repo.workingTree.休暇申請画面).not.toContain('type="date"');
  });
});

describe('話から話への、状態のつながり', () => {
  /** 記録（reflog）は、話ごとに空から始める */
  const state = (repo: RepoState) => ({ ...repo, reflog: [] });

  // 2-3 は git を使わないので、2-4 は 2-2 の終わりから続く
  it.each([
    ['1-8', '2-1'],
    ['2-1', '2-2'],
    ['2-2', '2-4'],
    ['2-4', '2-5'],
  ])('%s の終わりは、%s の初期状態と同じ', (from, to) => {
    expect(state(byId(to).initialRepo)).toEqual(state(replay(byId(from)).final.repo));
  });

  it('2-6 の初期状態は、2-5 の終わりに、打ち間違えた道を main と同じ位置に足したもの', () => {
    const end = replay(byId('2-5')).final.repo;
    const branches = { ...end.branches, 'feature/1-leave-reqeust': end.branches.main };
    expect(state(byId('2-6').initialRepo)).toEqual(state({ ...end, branches }));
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
      'Saved working directory and index state WIP on feature/2-smartphone-layout: f60b8e5 マニュアルの誤字を修正',
    );
    expect(r.session.repo.stash).toHaveLength(1);
    expect(execute(r.session, 'git status').output).toBe(
      'On branch feature/2-smartphone-layout\nnothing to commit, working tree clean',
    );
  });

  it('event. 2つの switch がエラーなしで実行される', () => {
    expect([...events[2], ...events[3]].map((r) => r.output)).toEqual([
      "Switched to branch 'feature/1-leave-request'",
      "Switched to branch 'feature/2-smartphone-layout'",
    ]);
  });

  it('⑤g. stash が空になり、『休暇申請画面』に幅の変更が戻る', () => {
    expect(final.repo.stash).toEqual([]);
    expect(final.repo.head).toBe('feature/2-smartphone-layout');
    expect(final.repo.workingTree.休暇申請画面).toBe(steps['2-6-e'].before.repo.workingTree.休暇申請画面);
    expect(final.repo.workingTree.休暇申請画面).toContain('width');
  });
});
