import { describe, expect, it } from 'vitest';
import { episodes } from '../../episodes';
import type { ChoiceMiniwork, CommandMiniwork, Episode, OrderMiniwork, SortMiniwork } from '../../episodes';
import { UNSUPPORTED_MESSAGE } from '../../simulator';
import {
  MARKERS_LEFT_MESSAGE,
  TRY_AGAIN_MESSAGE,
  advance,
  answerChoice,
  canAdvance,
  chooseConflict,
  commandParts,
  commitMergeOnGithub,
  confirmConflict,
  correctChoiceOption,
  currentMiniwork,
  currentScene,
  formatCommand,
  openConflictEditor,
  placeCommit,
  selectReflog,
  startEpisode,
  submitCommand,
  submitFreeText,
  submitOrder,
  submitSort,
} from '../playback';
import { layoutGraph } from '../graphLayout';
import type { PlayerState } from '../playback';

const byId = (id: string): Episode => episodes.find((e) => e.id === id)!;

/** 指定したミニワークに着くまで「次へ」で進める（途中のミニワークは正解で解く） */
/** 選択の正解の選択肢。グラフを並べる問題は、正解のグラフがある側（左・右） */
function correctOption(s: PlayerState, work: ChoiceMiniwork): string {
  return correctChoiceOption(work, s.compared);
}

/** 競合解決を正解で解く（github は Mark as resolved と Commit merge まで） */
function solveConflict(s: PlayerState, style: 'local' | 'github'): PlayerState {
  const work = currentMiniwork(s);
  if (work?.type !== 'conflict') throw new Error('競合解決ではありません');
  const confirmed = confirmConflict(chooseConflict(s, work.answer));
  return style === 'github' ? commitMergeOnGithub(confirmed) : confirmed;
}

function playUntil(episode: Episode, miniworkId: string | null): PlayerState {
  let s = startEpisode(episode);
  for (let guard = 0; guard < 1000 && !s.done; guard++) {
    const work = currentMiniwork(s);
    if (work && work.id === miniworkId && !s.feedback?.correct) return s;
    if (work && !s.feedback?.correct) {
      if (work.type === 'choice') s = answerChoice(s, correctOption(s, work));
      else if (work.type === 'sort') s = submitSort(s, work.cards.map((c) => c.answer));
      else if (work.type === 'freeText') s = submitFreeText(s, work.fields.map((f) => f.sample));
      else if (work.type === 'placeCommit') s = placeCommit(s, work.answer);
      else if (work.type === 'conflict') s = solveConflict(s, work.style);
      else if (work.type === 'order') s = submitOrder(s, work.cards);
      else if (work.type === 'reflog') s = selectReflog(s, work.answer);
      else {
        s = submitCommand(s, work.answer);
        if (work.then) s = submitCommand(s, work.then);
      }
    }
    // Resolve conflicts を押すまで進めない show（4-4）
    if (!canAdvance(s) && currentScene(s)?.type === 'show') s = openConflictEditor(s);
    s = advance(s);
  }
  if (miniworkId !== null) throw new Error(`${miniworkId} に着きませんでした`);
  return s;
}

describe('再生', () => {
  it.each(episodes.map((e) => [e.id, e] as const))('%s を正解だけで最後まで再生できる', (_, episode) => {
    const s = playUntil(episode, null);
    expect(s.done).toBe(true);
    expect(currentScene(s)).toBeNull();
  });

  it('ミニワークは正解するまで次へ進めない', () => {
    const s = playUntil(byId('1-3'), '1-3-a');
    expect(canAdvance(s)).toBe(false);
    expect(advance(s)).toBe(s);
  });

  it('event は自動で実行され、止まらずに次の場面へ進む', () => {
    // 2-2：b のあとの「git status」の event は、ターミナルに出力が積まれる
    const s = playUntil(byId('2-2'), '2-2-c');
    const commands = s.terminal.flatMap((t) => (t.kind === 'command' ? [t.command] : []));
    expect(commands).toEqual([
      'git switch leave-request',
      'git status',
      'git add 休暇申請画面',
      'git commit -m "休暇申請画面に日付の入力欄を追加"',
    ]);
  });
});

describe('コマンド組み立ての判定', () => {
  it('onWrong に一致すれば、そのメッセージを出し、状態は変えない（実行しない）', () => {
    const s = playUntil(byId('1-3'), '1-3-a');
    const wrong = submitCommand(s, ['git', 'add', '.']);
    expect(wrong.feedback).toEqual({ correct: false, message: '『.』だと、作りかけのファイルも入ってしまうよ' });
    expect(wrong.session).toBe(s.session);
    expect(wrong.terminal).toBe(s.terminal);
  });

  it('対応していないコマンドなら「このコマンドはまだ使えません」', () => {
    const s = playUntil(byId('1-3'), '1-3-a');
    expect(submitCommand(s, ['git', 'init']).feedback).toEqual({ correct: false, message: UNSUPPORTED_MESSAGE });
  });

  it('それ以外の間違いは「もう一度考えてみよう」で、実行しない', () => {
    const s = playUntil(byId('1-3'), '1-3-a');
    const wrong = submitCommand(s, ['git', 'add', '休暇申請画面']);
    expect(wrong.feedback).toEqual({ correct: false, message: TRY_AGAIN_MESSAGE });
    expect(wrong.session.repo.staged).toEqual({});
  });

  it('間違えたあとに正解すれば進める', () => {
    let s = playUntil(byId('1-3'), '1-3-a');
    s = submitCommand(s, ['git', 'add', '.']);
    s = submitCommand(s, ['git', 'add', '打刻画面']);
    expect(s.feedback?.correct).toBe(true);
    expect(canAdvance(s)).toBe(true);
  });

  it('resetRepo が true の問題は、開始時に状態を話のはじめに戻す', () => {
    const s = playUntil(byId('1-3'), '1-3-b');
    expect(s.session.repo.staged).toEqual({});
    expect(s.terminal.at(-1)).toEqual({ kind: 'note', text: 'この問題は、話のはじめの状態から始めます' });
  });

  it('expectError の問題は、エラーが出ることを正解として扱う', () => {
    const s = submitCommand(playUntil(byId('2-6'), '2-6-e'), ['git', 'switch', 'feature/1-leave-request']);
    expect(s.feedback).toMatchObject({ correct: true, errorExpected: true });
    expect(s.terminal.at(-1)).toMatchObject({ kind: 'command', status: 'error' });
    expect(s.session.repo.head).toBe('feature/2-smartphone-layout');
  });
});

describe('選択の判定', () => {
  it('不正解は「もう一度考えてみよう」、正解は解説', () => {
    const s = playUntil(byId('1-5'), '1-5-b');
    expect(answerChoice(s, '入っている').feedback).toEqual({ correct: false, message: TRY_AGAIN_MESSAGE });
    expect(answerChoice(s, '入っていない').feedback).toMatchObject({ correct: true });
  });
});

describe('仕分けの判定', () => {
  const start = () => playUntil(byId('1-7'), '1-7-a');
  const work = byId('1-7').miniworks[0];
  const answers = work.type === 'sort' ? work.cards.map((c) => c.answer) : [];

  it('全部入れ終えるまでは、答え合わせをしない', () => {
    const s = start();
    expect(submitSort(s, [null, ...answers.slice(1)])).toBe(s);
  });

  it('1枚でも違えば進めず、カードごとの結果が分かる', () => {
    const wrongBin = '分かりやすいメモ';
    const s = submitSort(start(), [wrongBin, ...answers.slice(1)]);
    expect(s.feedback).toMatchObject({ correct: false, message: TRY_AGAIN_MESSAGE });
    expect(s.feedback?.sort?.map((r) => r.correct)).toEqual([false, ...answers.slice(1).map(() => true)]);
    expect(canAdvance(s)).toBe(false);
  });

  it('全部合えば進める', () => {
    expect(canAdvance(submitSort(start(), answers))).toBe(true);
  });
});

describe('1章で足したもの', () => {
  it('alsoCorrect：1-8 は、ファイル名の順が逆でも正解。組み立てたとおりに実行する', () => {
    const s = submitCommand(playUntil(byId('1-8'), '1-8-b1'), ['git', 'add', '勤務表画面', '打刻画面']);
    expect(s.feedback?.correct).toBe(true);
    expect(s.terminal.at(-1)).toMatchObject({ command: 'git add 勤務表画面 打刻画面' });
    expect(Object.keys(s.session.repo.staged).sort()).toEqual(['勤務表画面', '打刻画面'].sort());
  });

  it('1-8 で git add . を組み立てると、目的ごとに分けられないと教え、実行しない', () => {
    const before = playUntil(byId('1-8'), '1-8-b1');
    const s = submitCommand(before, ['git', 'add', '.']);
    expect(s.feedback).toMatchObject({ correct: false, message: expect.stringContaining('目的ごとに分けられない') });
    expect(s.session).toBe(before.session);
  });

  it('event の repo と panels：1-6 の後半は、チームのリポジトリを履歴だけで見る', () => {
    expect(playUntil(byId('1-6'), '1-6-a').panels).toEqual(['graph', 'terminal', 'files']);
    const s = playUntil(byId('1-6'), '1-6-b');
    expect(s.session.repo).toBe(byId('1-6').repos!['チーム']);
    expect(s.panels).toEqual(['history']);
  });
});

describe('2章で足したもの', () => {
  it('event の repo が null なら、自分のリポジトリに、そのときの状態のまま戻る', () => {
    const during = playUntil(byId('2-4'), '2-4-a');
    expect(Object.keys(during.session.repo.branches)).toEqual(['main', 'test', 'tmp', 'new']);
    const after = playUntil(byId('2-4'), '2-4-b');
    expect(after.session.repo).toEqual(byId('2-4').initialRepo);
    expect(after.ownSession).toBeNull();
  });

  it('branchParts：いまある道の名前がカードになる。消した道は、次の問題のカードに出ない', () => {
    const partsAt = (id: string) => {
      const s = playUntil(byId('2-6'), id);
      return commandParts(currentMiniwork(s) as CommandMiniwork, s.session.repo);
    };
    expect(partsAt('2-6-c')).toContain('feature/1-leave-reqeust');
    expect(partsAt('2-6-e')).not.toContain('feature/1-leave-reqeust');
    expect(partsAt('2-6-e')).toContain('feature/1-leave-request');
  });

  it('2-6：stash が成功したあと、続けて切り替えが実行され、そこで止まって見せる', () => {
    let s = advance(submitCommand(playUntil(byId('2-6'), '2-6-f'), ['git', 'stash']));
    expect(s.terminal.at(-1)).toMatchObject({ command: 'git switch feature/1-leave-request', status: 'ok' });
    expect(s.session.repo.head).toBe('feature/1-leave-request');
    expect(currentScene(s)).toEqual({ type: 'show', what: 'terminal' });
    s = advance(s);
    expect(currentScene(s)).toEqual({ type: 'show', what: 'files', compare: true });
  });
});

describe('3章', () => {
  const F1 = 'feature/1-leave-request';
  const chapter = episodes.filter((e) => e.id.startsWith('3-'));
  const repoAt = (id: string, work: string | null) => playUntil(byId(id), work).session.repo;

  it('前の話の終わりの状態から、次の話が始まる（3-4で書いた文章は、3-5では見本にする）', () => {
    chapter.slice(1).forEach((next, i) => {
      const end = playUntil(chapter[i], null).session.repo;
      const strip = (r: typeof end) => ({ ...r, reflog: [] });
      expect(strip(end), `${chapter[i].id} → ${next.id}`).toEqual(strip(next.initialRepo));
    });
  });

  it('2-6の終わりから3-1へ：コミットと道は同じ。途中だった幅の変更は、預けてある', () => {
    const end = playUntil(byId('2-6'), null).session.repo;
    const start = byId('3-1').initialRepo;
    expect(start.commits).toEqual(end.commits);
    expect(start.branches).toEqual(end.branches);
    expect(start.stash).toEqual([{ 休暇申請画面: end.workingTree.休暇申請画面 }]);
  });

  it('ヒントの前方一致：git pull で始まる並びなら、どれにも同じヒントを出す', () => {
    const s = playUntil(byId('3-3'), '3-3-a');
    for (const rest of [[], ['origin'], ['origin', 'main']]) {
      expect(submitCommand(s, ['git', 'pull', ...rest]).feedback).toMatchObject({ message: expect.stringContaining('受け取るコマンド') });
    }
    expect(submitCommand(s, ['git', 'push']).feedback).toMatchObject({ message: expect.stringContaining('行き先まで書こう') });
    expect(submitCommand(s, ['git', 'push', 'origin']).feedback).toMatchObject({ message: TRY_AGAIN_MESSAGE });
  });

  it('3-4：全部の欄を書くまで送れない。書いた文章でプルリクエストができる', () => {
    const s = playUntil(byId('3-4'), '3-4-b');
    expect(submitFreeText(s, ['題', '何', ' ', '所'])).toBe(s);
    let t = submitFreeText(s, ['題', '何', '理由', '所']);
    expect(t.feedback).toEqual({ correct: true, sent: true });
    while (!t.done) t = advance(t);
    expect(t.session.repo.pullRequests).toMatchObject([
      { title: '題', description: '【何をしたか】\n何\n\n【なぜしたか】\n理由\n\n【確認してほしいところ】\n所', state: 'open' },
    ]);
    expect(t.draft).toBeNull();
  });

  it('3-6①：違う道に置くとヒントが出て状態は変わらない。正解なら道だけが進み、origin/ の印は残る', () => {
    const s = playUntil(byId('3-6'), '3-6-a');
    for (const [target, message] of [['main', '確認を通る前に'], ['feature/2-smartphone-layout', '別の道だよ']]) {
      const wrong = placeCommit(s, target);
      expect(wrong.feedback).toMatchObject({ correct: false, message: expect.stringContaining(message) });
      expect(wrong.session).toBe(s.session);
    }
    const { repo } = placeCommit(s, F1).session;
    expect(repo.branches[F1]).toBe('e5a9c41');
    expect(repo.remoteTracking[`origin/${F1}`]).toBe('d1e2f3a');
  });

  it('3-7：手元の main が古いあいだも、GitHubの合体のコミットがグラフに出る。pull で main が追いつく', () => {
    const before = layoutGraph(repoAt('3-7', '3-7-a'));
    expect(before.nodes.find((n) => n.id === '9b2d7f6')).toMatchObject({ x: 8, lane: 0 });
    expect(before.edges).toContainEqual({ from: 'f60b8e5', to: '9b2d7f6' });
    expect(before.edges).toContainEqual({ from: 'e5a9c41', to: '9b2d7f6' });
    expect(before.remoteLabels).toContainEqual({ commitId: '9b2d7f6', names: ['origin/main'] });
    expect(before.labels).toContainEqual({ commitId: 'f60b8e5', names: ['main', 'feature/2-smartphone-layout'] });

    const on = repoAt('3-7', '3-7-b');
    expect(on.workingTree.休暇申請画面).not.toContain('type="date"');
    const after = repoAt('3-7', null);
    expect(after.workingTree.休暇申請画面).toContain('type="date"');
    expect(layoutGraph(after).labels).toContainEqual({ commitId: '9b2d7f6', names: ['main'] });
  });

  it('3-8：push の出力は、動いたコミットのIDも出す', () => {
    expect(playUntil(byId('3-8'), '3-8-a').terminal.at(-1)).toMatchObject({
      command: 'git push origin main',
      output: 'To https://github.com/nomad-inc/attendance-system.git\n   9b2d7f6..c7e3a58  main -> main',
    });
  });
});

describe('show', () => {
  it('2-2 の show files（compare）では、git switch main の前の作業フォルダを持っている', () => {
    let s = playUntil(byId('2-2'), '2-2-d');
    s = advance(answerChoice(s, 'ない'));
    const scene = currentScene(s);
    expect(scene).toEqual({ type: 'show', what: 'files', compare: true });
    expect(s.previous?.command).toBe('git switch main');
    expect(s.previous?.workingTree.休暇申請画面).toContain('type="date"');
    expect(s.session.repo.workingTree.休暇申請画面).not.toContain('type="date"');
  });

  it('2-6 の show の text は、ターミナルに決まった文として出る', () => {
    const s = playUntil(byId('2-6'), '2-6-c');
    expect(s.terminal).toContainEqual({
      kind: 'fixed',
      text: "$ git branch -d feature/1-leave-request\nerror: the branch 'feature/1-leave-request' is not fully merged",
    });
  });
});

it('formatCommand は -m の次のカードだけをダブルクォートで囲む', () => {
  expect(formatCommand(['git', 'commit', '-m', 'ボタンを大きくした'])).toBe('git commit -m "ボタンを大きくした"');
  expect(formatCommand(['git', 'add', '.'])).toBe('git add .');
});

describe('4章', () => {
  /** 正解だけで最後まで遊んだときの状態 */
  const endOf = (id: string) => playUntil(byId(id), null);

  it.each([
    ['4-1', '4-2'],
    ['4-2', '4-3'],
    ['4-3', '4-4'],
    ['4-4', '4-5'],
  ])('%s の終わりの状態が、%s の初期状態と同じ', (from, to) => {
    expect(endOf(from).session.repo).toEqual(byId(to).initialRepo);
  });

  it('4-1：①の merge で合体のコミットができ、終わりの merge は衝突する（CONFLICT の2行）', () => {
    const s = endOf('4-1');
    expect(s.terminal.filter((e) => e.kind === 'command').map((e) => [e.command, e.output])).toEqual([
      ['git merge feature/3-clock-out', "Merge made by the 'ort' strategy."],
      ['git merge feature/2-smartphone-layout', 'CONFLICT\nAutomatic merge failed; fix conflicts and then commit the result.'],
    ]);
    const { repo } = s.session;
    expect(repo.commits.b1f5d93.parents).toEqual(['c7e3a58', '3d7f1b2']);
    expect(repo.branches['feature/3-clock-out']).toBe('3d7f1b2'); // 名前は残る
    expect(repo.merge?.conflicts).toEqual(['休暇申請画面']);
  });

  it('4-1：①の間違いは実行せず、台本のヒントを出す', () => {
    const s = playUntil(byId('4-1'), '4-1-a');
    expect(submitCommand(s, ['git', 'merge', 'main']).feedback).toMatchObject({ correct: false, message: expect.stringContaining('mainに、mainを') });
    const pulled = submitCommand(s, ['git', 'pull', 'feature/3-clock-out']);
    expect(pulled.feedback).toMatchObject({ correct: false, message: expect.stringContaining('GitHubからは') });
    expect(pulled.session).toBe(s.session);
  });

  describe('4-2：競合解決（ローカル）', () => {
    const at = () => playUntil(byId('4-2'), '4-2-b');

    it('何も選ばずに「決定」を押すと、記号が残っていると警告する', () => {
      expect(confirmConflict(at()).feedback).toEqual({ correct: false, message: MARKERS_LEFT_MESSAGE });
    });

    it('間違いのボタンは、台本のヒントを出し、選び直せる', () => {
      const head = chooseConflict(at(), 'head');
      expect(head.feedback).toMatchObject({ correct: false, message: expect.stringContaining('480px') });
      const both = chooseConflict(head, 'both');
      expect(both.feedback).toMatchObject({ correct: false, message: expect.stringContaining('二つ書く') });
      // 間違いのまま「決定」しても、確定しない
      expect(confirmConflict(both).feedback?.correct).toBe(false);
      expect(confirmConflict(both).session).toBe(both.session);
      const right = confirmConflict(chooseConflict(both, 'theirs'));
      expect(right.feedback?.correct).toBe(true);
      expect(right.session.repo.workingTree.休暇申請画面.split('\n')[0]).toBe('<form style="max-width: 100%">');
    });

    it('③は add のあとに commit（-m なし）で、親が2つのコミットができる', () => {
      const repo = endOf('4-2').session.repo;
      expect(repo.commits.e2c8a47).toMatchObject({
        message: "Merge branch 'feature/2-smartphone-layout'",
        parents: ['b1f5d93', '8a4c6e0'],
      });
      expect(repo.merge).toBeNull();
    });

    it('③で commit を先にすると、台本のヒント', () => {
      const s = playUntil(byId('4-2'), '4-2-c1');
      expect(submitCommand(s, ['git', 'commit']).feedback).toMatchObject({ message: '解決したと伝える前に、commitしようとしているよ' });
    });
  });

  describe('4-3：グラフを2つ並べる', () => {
    it('左右は乱数の種で決まり、同じ種なら同じ並びになる', () => {
      const order = (seed: number) => {
        let s = startEpisode(byId('4-3'), seed);
        while (currentMiniwork(s)?.id !== '4-3-a') s = advance(s);
        return s.compared!.map((g) => g.name);
      };
      expect(order(7)).toEqual(order(7));
      const seen = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => order(seed).join()));
      expect(seen).toEqual(new Set(['merge,rebase', 'rebase,merge']));
    });

    it('答えは「左」「右」で、rebase のグラフがある側が正解', () => {
      const s = playUntil(byId('4-3'), '4-3-a');
      const side = s.compared![0].name === 'rebase' ? '左' : '右';
      const other = side === '左' ? '右' : '左';
      expect(answerChoice(s, other).feedback?.correct).toBe(false);
      expect(answerChoice(s, side).feedback?.correct).toBe(true);
    });

    it('並べたグラフは、問題が終わっても話の終わりまで残る', () => {
      expect(endOf('4-3').compared).toHaveLength(2);
    });
  });

  describe('4-4：プルリクエストの衝突', () => {
    it('Resolve conflicts を押すまで、次へ進めない', () => {
      let s = startEpisode(byId('4-4'));
      while (!(currentScene(s)?.type === 'show' && !canAdvance(s))) s = advance(s);
      expect(s.session.repo.pullRequests.at(-1)?.mergeable).toBe(false);
      s = openConflictEditor(s);
      expect(s.conflictEditor).toBe(true);
      expect(canAdvance(s)).toBe(true);
    });

    it('Mark as resolved の前は Commit merge が効かない。押すと、プルリクエストの道に合体のコミットが増えて、衝突がなくなる', () => {
      const s = chooseConflict(playUntil(byId('4-4'), '4-4-b'), 'head');
      expect(commitMergeOnGithub(s)).toBe(s);
      const marked = confirmConflict(s);
      expect(marked.conflict).toEqual({ choice: 'head', marked: true });
      const done = commitMergeOnGithub(marked);
      const { repo } = done.session;
      expect(repo.commits['5f9e3c1']).toMatchObject({
        message: "Merge branch 'main' into feature/2-smartphone-layout",
        parents: ['8a4c6e0', 'c7e3a58'],
      });
      expect(repo.remotes.origin['feature/2-smartphone-layout']).toBe('5f9e3c1');
      expect(repo.pullRequests.at(-1)).not.toHaveProperty('mergeable');
      expect(done.conflictEditor).toBe(false);
      expect(done.feedback?.correct).toBe(true);
    });

    it('終わりに、野間のコメントがプルリクエストに1件増え、茂木のメッセージがメッセージ画面に出る', () => {
      const s = endOf('4-4');
      expect(s.session.repo.pullRequests.at(-1)?.conversation.at(-1)).toEqual({
        type: 'comment',
        author: '野間',
        text: '衝突を解決しました。幅は100%を残しています',
      });
      expect(s.chat.map((m) => m.speaker)).toEqual(['茂木']);
    });
  });

  describe('4-5：メッセージ画面', () => {
    it('選択肢の並びは種で決まる（正解がいつも先頭にならない）', () => {
      const firsts = new Set(
        [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
          let s = startEpisode(byId('4-5'), seed);
          while (currentMiniwork(s)?.id !== '4-5-a') s = advance(s);
          return s.choiceOrder![0];
        }),
      );
      expect(firsts.size).toBeGreaterThan(1);
    });

    it('間違いは解説を出して選び直し、正解は野間の吹き出しになる', () => {
      const s = playUntil(byId('4-5'), '4-5-a');
      const work = currentMiniwork(s) as ChoiceMiniwork;
      const wrong = answerChoice(s, work.options[1]);
      expect(wrong.feedback).toMatchObject({ correct: false, message: expect.stringContaining('一方的') });
      expect(wrong.chat).toEqual(s.chat);
      const right = answerChoice(wrong, work.answer);
      expect(right.chat.at(-1)).toEqual({ speaker: '野間', text: work.answer });
    });

    it('終わりに Merge pull request され、GitHubの main に親が2つのコミットが増える', () => {
      const s = endOf('4-5');
      const { repo } = s.session;
      expect(repo.pullRequests.at(-1)?.state).toBe('merged');
      expect(repo.remotes.origin.main).toBe('7c2b8d4');
      expect(repo.commits['7c2b8d4'].parents).toEqual(['c7e3a58', '5f9e3c1']);
      // 茂木の台詞と、選んだ野間の返事が、順にメッセージ画面に並ぶ
      // 茂木 → 返事① → 茂木 → 返事② → 茂木・野間・茂木 → 返事③ → 茂木・野間・茂木
      expect(s.chat.map((m) => m.speaker)).toEqual(['茂木', '野間', '茂木', '野間', '茂木', '野間', '茂木', '野間', '茂木', '野間', '茂木']);
    });
  });
});

describe('5章', () => {
  const endOf = (id: string) => playUntil(byId(id), null);
  /** 2つ組み立てる問題の、1つ目を正解で済ませた状態 */
  const atSecondStep = (id: string) => {
    const s = playUntil(byId(id.slice(0, 3)), id);
    const work = currentMiniwork(s) as CommandMiniwork;
    return { s: submitCommand(s, work.answer), work };
  };

  it.each([
    ['5-1', '5-2'],
    ['5-2', '5-3'],
    ['5-3', '5-4'],
  ])('%s の終わりの状態が、%s の初期状態と同じ', (from, to) => {
    expect(endOf(from).session.repo).toEqual(byId(to).initialRepo);
  });

  it('5-1①：グラフの注釈（○・×）が、問題の前に付く', () => {
    const s = playUntil(byId('5-1'), '5-1-a');
    expect(s.notes.a3f9c21).toEqual({ text: '× 真っ白', bad: true });
    expect(s.notes.d84a6f3).toEqual({ text: '○ 表示される' });
  });

  it('5-1②：main の上の revert は、実行せずに状態のヒント。道を切ったあとの revert 7c1e5d8 は別のヒント', () => {
    const s = playUntil(byId('5-1'), '5-1-b');
    const onMain = submitCommand(s, ['git', 'revert', 'a3f9c21']);
    expect(onMain.feedback).toEqual({ correct: false, message: 'mainは直接触らないお作法だったね。道を切ってから' });
    expect(onMain.session).toBe(s.session);
    const { s: second } = atSecondStep('5-1-b');
    expect(second.commandStep).toBe(1);
    expect(second.feedback).toBeNull();
    expect(second.session.repo.head).toBe('hotfix/white-screen');
    expect(submitCommand(second, ['git', 'revert', '7c1e5d8']).feedback).toMatchObject({ message: '取り消したいのは、原因のコミットのほうだよ' });
    // 2つ目の場面では、1つ目の答えはもう正解ではない
    expect(submitCommand(second, ['git', 'switch', '-c', 'hotfix/white-screen']).feedback?.correct).toBe(false);
    const done = submitCommand(second, ['git', 'revert', 'a3f9c21']);
    expect(done.feedback?.correct).toBe(true);
    expect(done.session.repo.commits['6b0d2f4'].message).toBe('Revert "スマホ表示の部品を足す（Issue #2）"');
  });

  it('5-3：間違えた枠ごとにヒントが変わる', () => {
    const s = playUntil(byId('5-3'), '5-3-a');
    const work = currentMiniwork(s) as SortMiniwork;
    const placements = work.cards.map((c) => (c.text === '.env' ? 'コミットする' : c.text === 'package.json' ? 'コミットしない（.gitignoreに書く）' : c.answer));
    const sort = submitSort(s, placements).feedback!.sort!;
    expect(sort.filter((r) => !r.correct)).toEqual([
      { bin: 'コミットしない（.gitignoreに書く）', correct: false, hint: 'これがないと、ほかの人は動かせないよ' },
      { bin: 'コミットする', correct: false, hint: 'GitHubに載せたら、困る人はいないかな？' },
    ]);
  });

  it('6-1：採点しない仕分け。間違いはヒントだけ（指摘をOKにしたときは関連する話も）、全部合えば「レビューできた」', () => {
    const s = playUntil(byId('6-1'), '6-1-a');
    const work = currentMiniwork(s) as SortMiniwork;
    const placements = work.cards.map((c) => (c.text.startsWith('④') ? 'このままでOK' : c.text.startsWith('⑦') ? '指摘する' : c.answer));
    const wrong = submitSort(s, placements);
    expect(wrong.feedback).toMatchObject({ correct: false, message: '' });
    expect(wrong.feedback!.sort!.filter((r) => !r.correct)).toEqual([
      { bin: 'このままでOK', correct: false, hint: 'このままだと、困る人はいないかな？', related: '5-3' },
      { bin: '指摘する', correct: false, hint: 'ここは、ちゃんとできているよ' },
    ]);
    expect(canAdvance(wrong)).toBe(false);
    const done = submitSort(s, work.cards.map((c) => c.answer));
    expect(done.feedback).toMatchObject({ correct: true, reviewed: true });
    expect(canAdvance(done)).toBe(true);
  });

  it('5-4：最初の並びは正解と違い、種で決まる。位置のヒントと、前後のヒントが出る', () => {
    const s = playUntil(byId('5-4'), '5-4-a');
    const work = currentMiniwork(s) as OrderMiniwork;
    expect(s.choiceOrder).not.toEqual(work.cards);
    expect([...s.choiceOrder!].sort()).toEqual([...work.cards].sort());
    const [R, K, F, E, P, L] = work.cards;
    expect(submitOrder(s, [F, R, K, E, P, L]).feedback).toMatchObject({ message: expect.stringContaining('使えなくするのが先') });
    expect(submitOrder(s, [L, R, K, F, E, P]).feedback).toMatchObject({ message: expect.stringContaining('記録は、対応が終わってから') });
    expect(submitOrder(s, [K, R, F, E, P, L]).feedback).toMatchObject({ message: expect.stringContaining('まず知らせよう') });
    expect(submitOrder(s, [R, K, E, F, P, L]).feedback).toEqual({ correct: false, message: TRY_AGAIN_MESSAGE });
    expect(submitOrder(s, work.cards).feedback?.correct).toBe(true);
  });

  it('5-5：amend でIDだけが変わり、diff のあと restore で変更が消える。いきなり restore はヒント', () => {
    const a = endOf('5-5');
    expect(a.session.repo.branches['feature/4-button-color']).toBe('e3a58f0');
    expect(a.session.repo.workingTree['src/App.css']).toBe(a.session.repo.commits.e3a58f0.files['src/App.css']);
    const s = playUntil(byId('5-5'), '5-5-b');
    expect(submitCommand(s, ['git', 'restore', 'src/App.css']).feedback).toMatchObject({ message: '消える内容を、先に見よう' });
    expect(submitCommand(s, ['git', 'restore', '.']).feedback).toMatchObject({ message: expect.stringContaining('全部のファイル') });
  });

  it('5-6：台本どおりの push が拒否され、状態は変わらない。3つのグラフから選ぶ', () => {
    const s = playUntil(byId('5-6'), '5-6-b');
    const push = s.terminal.find((e) => e.kind === 'command')!;
    expect(push).toMatchObject({ status: 'error', output: expect.stringContaining('hint: リモートに、手元にないコミットがあります') });
    expect(s.session.repo).toEqual(byId('5-6').initialRepo);
    expect(s.compared).toHaveLength(3);
    const work = currentMiniwork(s) as ChoiceMiniwork;
    const right = correctChoiceOption(work, s.compared);
    expect(['左', '中', '右']).toContain(right);
    expect(answerChoice(s, right).feedback?.correct).toBe(true);
    expect(answerChoice(s, ['左', '中', '右'].find((o) => o !== right)!).feedback?.correct).toBe(false);
  });

  it('5-7：話の中の reset のあとの reflog は、台本の4行と同じ。正しい行を選ぶと点線の丸が出る', () => {
    const s = playUntil(byId('5-7'), '5-7-a');
    const reflog = s.terminal.filter((e) => e.kind === 'command').at(-1)!;
    expect(reflog).toMatchObject({
      command: 'git reflog',
      output: [
        'd3b7f10 HEAD@{0}: reset: moving to HEAD~2',
        '8f3e0b6 HEAD@{1}: commit: 文字の太さを試す',
        '2c8d5a1 HEAD@{2}: commit: ダークモード用の色を変える（Issue #4）',
        'd3b7f10 HEAD@{3}: pull: Fast-forward',
      ].join('\n'),
    });
    const wrong = selectReflog(s, 1);
    expect(wrong.feedback).toMatchObject({ correct: false, message: expect.stringContaining('捨てたかった試しのコミット') });
    expect(wrong.ghost).toBeNull();
    expect(selectReflog(s, 3).feedback).toEqual({ correct: false, message: TRY_AGAIN_MESSAGE });
    const right = selectReflog(s, 2);
    expect(right.ghost).toBe('2c8d5a1');
    const layout = layoutGraph(right.session.repo, right.ghost);
    expect(layout.nodes.find((n) => n.id === '2c8d5a1')).toMatchObject({ ghost: true });
    expect(layout.edges).toContainEqual({ from: 'd3b7f10', to: '2c8d5a1' });
    expect(layout.nodes.map((n) => n.id)).not.toContain('8f3e0b6');
  });

  it('5-7③：先に merge するとヒント。switch のあとの merge は Fast-forward', () => {
    const s = playUntil(byId('5-7'), '5-7-c');
    expect(submitCommand(s, ['git', 'merge', 'rescue/dark-mode']).feedback).toMatchObject({ message: '合体させるのは、受け取る側の道にいるときだよ' });
    const end = endOf('5-7');
    expect(end.session.repo.branches['feature/4-button-color']).toBe('2c8d5a1');
    expect(end.terminal.at(-1)).toMatchObject({ command: 'git merge rescue/dark-mode', output: 'Updating d3b7f10..2c8d5a1\nFast-forward' });
  });
});
