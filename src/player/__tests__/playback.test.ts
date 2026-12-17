import { describe, expect, it } from 'vitest';
import { episodes } from '../../episodes';
import type { CommandMiniwork, Episode } from '../../episodes';
import { UNSUPPORTED_MESSAGE } from '../../simulator';
import {
  TRY_AGAIN_MESSAGE,
  advance,
  answerChoice,
  canAdvance,
  commandParts,
  currentMiniwork,
  currentScene,
  formatCommand,
  startEpisode,
  submitCommand,
  submitSort,
} from '../playback';
import type { PlayerState } from '../playback';

const byId = (id: string): Episode => episodes.find((e) => e.id === id)!;

/** 指定したミニワークに着くまで「次へ」で進める（途中のミニワークは正解で解く） */
function playUntil(episode: Episode, miniworkId: string | null): PlayerState {
  let s = startEpisode(episode);
  for (let guard = 0; guard < 1000 && !s.done; guard++) {
    const work = currentMiniwork(s);
    if (work && work.id === miniworkId && !s.feedback?.correct) return s;
    if (work && !s.feedback?.correct) {
      if (work.type === 'choice') s = answerChoice(s, work.answer);
      else if (work.type === 'sort') s = submitSort(s, work.cards.map((c) => c.answer));
      else s = submitCommand(s, work.answer);
    }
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
