// @vitest-environment jsdom
/**
 * 画面をクリックで操作して、全話を最後まで遊べることを確かめる。
 * 話の一覧から始め、台詞は「次へ」、選択は正解のボタン、コマンド組み立ては正解のカードを順にクリックして「実行」、
 * 仕分けはカードを正解の枠にドラッグして「確認」する。
 * 途中で、各話の山場（間違いのヒント、グラフ、ファイルの前後、エラーが正解の問題）の表示も確かめる。
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { EpisodePlayer } from '../EpisodePlayer';
import { episodes } from '../../episodes';
import type { Episode } from '../../episodes';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const click = (el: Element) => fireEvent.click(el);

function nextButton(): HTMLElement | null {
  return screen.queryAllByRole('button', { name: '次へ ▶' })[0] ?? null;
}

/** カード置き場から、まだ使っていないそのカードをクリックする */
function clickCard(miniwork: HTMLElement, text: string) {
  const pool = within(miniwork).getByLabelText('カード置き場');
  const card = within(pool)
    .getAllByRole('button')
    .find((b) => b.textContent === text && !(b as HTMLButtonElement).disabled);
  if (!card) throw new Error(`カード「${text}」がありません`);
  click(card);
}

/** 仕分けのカードを、枠にドラッグする */
function dragCard(miniwork: HTMLElement, text: string, bin: string) {
  const card = within(miniwork).getByText(text, { selector: '.sort-card-text' }).closest('.sort-card')!;
  const target = within(miniwork).getByRole('group', { name: bin });
  fireEvent.dragStart(card);
  fireEvent.dragOver(target);
  fireEvent.drop(target);
}

type Hooks = {
  /** ミニワークを解く前に呼ぶ（間違いを試すなど） */
  beforeSolve?: (id: string, miniwork: HTMLElement) => void;
  /** ミニワークを解いた直後に呼ぶ */
  afterSolve?: (id: string, miniwork: HTMLElement) => void;
  /** show の場面で呼ぶ */
  onShow?: (hint: string) => void;
};

/** いま開いている話を最後まで進める */
function playToEnd(episode: Episode, hooks: Hooks = {}) {
  for (let guard = 0; guard < 500; guard++) {
    if (screen.queryByText('この話はおしまい。おつかれさまでした！')) return;

    const miniwork = screen.queryByTestId('miniwork');
    if (miniwork && !within(miniwork).queryByText(/^正解！/)) {
      const id = miniwork.dataset.id!;
      const work = episode.miniworks.find((m) => m.id === id)!;
      hooks.beforeSolve?.(id, miniwork);
      if (work.type === 'choice') {
        click(within(miniwork).getByRole('button', { name: work.answer }));
      } else if (work.type === 'sort') {
        for (const el of within(miniwork).getAllByTestId('sort-card')) {
          if (el.getAttribute('draggable') === 'false') continue; // 正解して動かせなくなったカード
          const card = work.cards.find((c) => el.querySelector('.sort-card-text')!.textContent!.replace(/^[○×] /, '') === c.text)!;
          fireEvent.dragStart(el);
          fireEvent.drop(within(miniwork).getByRole('group', { name: card.answer }));
        }
        click(within(miniwork).getByRole('button', { name: '確認' }));
      } else {
        for (const token of work.answer) clickCard(miniwork, token);
        click(within(miniwork).getByRole('button', { name: '実行' }));
      }
      expect(within(miniwork).getByText(/^正解！/)).toBeTruthy();
      hooks.afterSolve?.(id, miniwork);
      continue;
    }

    const hint = screen.queryByText(/を見てみよう$/);
    if (hint) hooks.onShow?.(hint.textContent!);
    checkCast();

    const next = nextButton();
    if (!next) throw new Error(`${episode.id}: 進めるボタンがありません`);
    click(next);
  }
  throw new Error(`${episode.id}: 最後まで進みませんでした`);
}

/**
 * 立ち絵：野間は枠2、土井は枠3に立つ（1-1で上司が来ているあいだは、上司が枠1）。台詞の話し手だけが上がって明るく、
 * 地の文・ミニワーク・show などでは誰も話していない
 */
function checkCast() {
  const figures = screen.getAllByRole('img').filter((el) => el.closest('.cast-figure'));
  const boss = figures.length === 3 ? [['cast-frame-1', '上司']] : [];
  expect(figures.map((img) => [img.closest('[data-testid^="cast-frame-"]')!.getAttribute('data-testid'), img.getAttribute('alt')])).toEqual([
    ...boss,
    ['cast-frame-2', '野間'],
    ['cast-frame-3', '土井'],
  ]);
  const speaker = document.querySelector('.dialogue-speaker')?.textContent ?? null;
  const speaking = [...document.querySelectorAll('.cast-figure[data-speaking="true"]')].map((f) => f.getAttribute('data-name'));
  expect(speaking).toEqual(speaker === null ? [] : [speaker]);
  castChecks++;
}
let castChecks = 0;

const terminalText = () => screen.getByTestId('terminal').textContent ?? '';
const graphLabels = () => screen.queryAllByTestId('graph-label').map((l) => l.textContent);

it('話の一覧から全話を順に最後まで遊べて、進み具合が保存される', () => {
  render(<App />);
  const ep = (id: string) => episodes.find((e) => e.id === id)!;
  const nextEpisode = (id: string) => {
    click(screen.getByRole('button', { name: /次の話へ/ }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(`${id} `);
  };

  // 話の一覧：まだ何もクリアしていないので、1-1 に「つづき」
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
    '1-1gitってなあに？つづき',
    '1-2リポジトリとは？',
    '1-3addしてみよう！',
    '1-4状態と差分を確認してみよう！',
    '1-5commitしてみよう！',
    '1-6履歴を見てみよう！',
    '1-7コミットメッセージ',
    '1-8コミットするタイミングっていつよ？',
    '2-1ブランチを切ってみよう！',
    '2-2ブランチを切り替えよう！',
    '2-3Issueってなんだい？',
    '2-4ブランチ命名の使命',
    '2-5mainブランチはどうして汚さないのか',
    '2-6ブランチのあれこれ',
  ]);

  // ── 1-1 ──
  click(screen.getByRole('button', { name: /1-1/ }));
  expect(screen.queryByTestId('terminal')).toBeNull(); // 使わないパネルは出さない
  expect(screen.queryByTestId('folders')).toBeNull(); // 共有フォルダを開くまでは出さない
  playToEnd(ep('1-1'), {
    beforeSolve: () => {
      const folder = screen.getByRole('group', { name: '共有フォルダ' });
      expect(within(folder).getAllByRole('listitem')).toHaveLength(6);
      expect(folder.textContent).not.toContain('ボタンを大きくした'); // 作者メモは出さない
    },
  });
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '1-1' });

  // ── 1-2 ──
  nextEpisode('1-2');
  playToEnd(ep('1-2'), {
    beforeSolve: (id) => {
      if (id === '1-2-a') expect(screen.getByRole('group', { name: 'B' }).textContent).toContain('📁 .git');
      if (id === '1-2-b') expect(screen.queryByTestId('folders')).toBeNull();
    },
  });

  // ── 1-3 ──
  nextEpisode('1-3');
  expect(screen.getByText('土井')).toBeTruthy();
  expect(screen.queryByLabelText('コミットグラフ')).toBeNull(); // コミットがないのでグラフは出ない
  playToEnd(ep('1-3'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '1-3-a') return;
      // 落とし穴の『.』を選ぶとヒントが出て、状態は変わらない
      for (const t of ['git', 'add', '.']) clickCard(miniwork, t);
      click(within(miniwork).getByRole('button', { name: '実行' }));
      expect(within(miniwork).getByText('『.』だと、作りかけのファイルも入ってしまうよ')).toBeTruthy();
      expect(terminalText()).not.toContain('$ git add .');
      // 対応していないコマンド
      click(within(miniwork).getByRole('button', { name: 'クリア' }));
      for (const t of ['git', 'init']) clickCard(miniwork, t);
      click(within(miniwork).getByRole('button', { name: '実行' }));
      expect(within(miniwork).getByText('このコマンドはまだ使えません')).toBeTruthy();
      click(within(miniwork).getByRole('button', { name: 'クリア' }));
    },
    afterSolve: (id) => {
      if (id === '1-3-a') expect(terminalText()).toContain('実行しました（表示はありません）');
    },
  });

  // ── 1-4 ──
  nextEpisode('1-4');
  playToEnd(ep('1-4'), {
    afterSolve: (id) => {
      if (id === '1-4-a') expect(terminalText()).toContain('Changes not staged for commit:\n\tmodified:   打刻画面');
      if (id === '1-4-c') expect(terminalText()).toContain('+    <button>退勤する</button>');
    },
  });

  // ── 1-5 ──
  nextEpisode('1-5');
  playToEnd(ep('1-5'), {
    afterSolve: (id) => {
      if (id === '1-5-a') {
        expect(terminalText()).toContain('[main (root-commit) a21c5f9] ボタンを大きくした');
        expect(screen.getAllByTestId('graph-node')).toHaveLength(1);
      }
      if (id === '1-5-c2') expect(screen.getAllByTestId('graph-node')).toHaveLength(2);
    },
    onShow: () => {
      // 1-5 ではブランチ名と「いまここ」を出さない
      expect(graphLabels()).toEqual([]);
      expect(screen.getByLabelText('コミットグラフ').textContent).not.toContain('いまここ');
    },
  });

  // ── 1-6 ──
  nextEpisode('1-6');
  playToEnd(ep('1-6'), {
    afterSolve: (id) => {
      if (id === '1-6-a') expect(terminalText()).toContain('commit 4b7d8e0\nAuthor: 野間\nDate:   12月10日 15:20');
    },
    beforeSolve: (id) => {
      if (id === '1-6-a') return;
      // 後半は、チームの履歴をグラフ（名札とメモ）とログ（Author と Date も）で並べて見せるだけ
      expect(screen.queryByTestId('terminal')).toBeNull();
      expect(screen.getAllByTestId('history-node').map((n) => n.textContent)).toContain('b04d7c8入力欄の幅を広げた');
      expect(screen.getAllByTestId('history-node')).toHaveLength(5);
      expect(screen.getByTestId('history').textContent).toContain('Author: 茂木\nDate:   12月9日 17:40');
    },
  });

  // ── 1-7 ──
  nextEpisode('1-7');
  playToEnd(ep('1-7'), {
    beforeSolve: (_, miniwork) => {
      const check = () => within(miniwork).getByRole('button', { name: '確認' }) as HTMLButtonElement;
      const cards = () => within(miniwork).getAllByTestId('sort-card').map((c) => c.textContent);
      expect(check().disabled).toBe(true);
      // 全部を「分かりやすいメモ」に入れて確認すると、カードごとに結果と解説が出る
      const texts = cards() as string[];
      for (const text of texts) dragCard(miniwork, text, '分かりやすいメモ');
      click(check());
      expect(cards()).toContain('× 修正何を直したか分からない');
      expect(cards()).toContain('○ 入力欄の幅を広げた一つの変更を、短く書いている');
      expect(within(miniwork).getByText('もう一度考えてみよう')).toBeTruthy();
      expect(nextButton()).toBeNull();
      expect(check().disabled).toBe(true); // 何も動かさずに、もう一度は確認できない
      // 動かしたカードの結果は消える（残りは playToEnd が正解の枠に入れ直す）
      dragCard(miniwork, '修正', '分かりにくいメモ');
      expect(cards()).toContain('修正');
    },
  });

  // ── 1-8 ──
  nextEpisode('1-8');
  const points: number[] = [];
  playToEnd(ep('1-8'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '1-8-b1') return;
      for (const t of ['git', 'add', '.']) clickCard(miniwork, t);
      click(within(miniwork).getByRole('button', { name: '実行' }));
      expect(within(miniwork).getByText(/目的ごとに分けられない/)).toBeTruthy();
      click(within(miniwork).getByRole('button', { name: 'クリア' }));
    },
    afterSolve: () => {
      points.push(screen.getAllByTestId('graph-node').length);
      expect(graphLabels()).toEqual([]);
    },
  });
  expect(points).toEqual([3, 3, 4, 4, 5, 5, 6]); // コミットのたびに点が1つずつ増える

  // ── 2-1 ──
  nextEpisode('2-1');
  expect(screen.queryByLabelText('コミットグラフ')).toBeNull(); // 土井が見せるまでは出さない
  playToEnd(ep('2-1'), {
    onShow: () => expect(graphLabels()).toEqual(['main ← いまここ']), // ラベルが初めて出る
    afterSolve: (id) => {
      if (id === '2-1-a') expect(graphLabels()).toEqual(['main ← いまここ', 'leave-request']);
    },
  });

  // ── 2-2 ──
  nextEpisode('2-2');
  expect(graphLabels()).toEqual(['main ← いまここ', 'leave-request']);
  const compared: string[] = [];
  playToEnd(ep('2-2'), {
    afterSolve: (id) => {
      if (id === '2-2-a') expect(graphLabels()).toEqual(['main', 'leave-request ← いまここ']);
    },
    onShow: (hint) => {
      if (!hint.includes('ファイル')) return;
      // 切り替えの前後のファイルを並べて見せる
      const compare = screen.getByTestId('files-compare');
      expect(compare.textContent).toMatch(/git switch (main|leave-request) の前/);
      const [before, after] = compare.querySelectorAll('.file-list');
      const toMain = compare.textContent!.includes('git switch main');
      expect((toMain ? before : after).textContent).toContain('type="date"');
      expect((toMain ? after : before).textContent).not.toContain('type="date"');
      compared.push(toMain ? 'main' : 'leave-request');
    },
  });
  expect(compared).toEqual(['main', 'leave-request']);

  // ── 2-3 ──
  nextEpisode('2-3');
  const issues: string[] = [];
  playToEnd(ep('2-3'), {
    onShow: () => issues.push(screen.getByTestId('issue-card').textContent!), // 1枚ずつ出る
    beforeSolve: () => expect(screen.getByTestId('issue-card').textContent).toContain('#3'),
  });
  expect(issues.map((t) => t.slice(0, 2))).toEqual(['#1', '#3']);
  for (const text of issues) expect(text).toMatch(/やること.+理由.+終わりの条件.+/);

  // ── 2-4 ──
  nextEpisode('2-4');
  playToEnd(ep('2-4'), {
    beforeSolve: (id) => {
      if (id === '2-4-a') expect(graphLabels()).toEqual(['main ← いまここ', 'new', 'test', 'tmp']);
      if (id === '2-4-b') expect(graphLabels()).toEqual(['main', 'leave-request ← いまここ']);
    },
    afterSolve: (id, miniwork) => {
      if (id !== '2-4-b') return;
      expect(graphLabels()).toEqual(['main', 'feature/1-leave-request ← いまここ']);
      // 名前が変わっても、並べたカードはそのまま
      expect(within(miniwork).getByLabelText('組み立てたコマンド').textContent).toBe(
        '$gitbranch-mleave-requestfeature/1-leave-request',
      );
    },
  });

  // ── 2-5 ──
  nextEpisode('2-5');
  playToEnd(ep('2-5'), {
    afterSolve: (id) => {
      if (id !== '2-5-e') return;
      expect(graphLabels()).toEqual(['main ← いまここ', 'feature/2-smartphone-layout', 'feature/1-leave-request']);
    },
  });

  // ── 2-6 ──
  nextEpisode('2-6');
  playToEnd(ep('2-6'), {
    afterSolve: (id) => {
      if (id === '2-6-a') expect(terminalText()).toContain('* main');
      if (id === '2-6-c') expect(graphLabels()).not.toContain('feature/1-leave-reqeust');
      if (id === '2-6-e') {
        expect(screen.getByText('正解！ エラーが出ることを確かめられた')).toBeTruthy();
        expect(terminalText()).toContain('would be overwritten by checkout');
      }
      if (id === '2-6-g') expect(screen.getByTestId('terminal').textContent).toContain('modified:   休暇申請画面');
    },
  });
  expect(screen.queryByRole('button', { name: /次の話へ/ })).toBeNull(); // 最後の話

  // 一覧に戻ると、全部に「済」
  click(screen.getByRole('button', { name: '話の一覧へ' }));
  expect(screen.getAllByText('済')).toHaveLength(episodes.length);
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '2-6' });
  // 台詞・show などの場面ごとに、立ち絵を確かめた
  expect(castChecks).toBeGreaterThan(100);
});

it('話し手が cast にいないときは、立たせずに台詞だけ出し、コンソールに警告する', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const base = episodes[0];
  const episode: Episode = {
    ...base,
    scenes: [{ type: 'dialogue', cast: [null, '野間', null, null], lines: [{ speaker: '上司', text: 'やあ、順調かい？' }] }],
  };
  render(<EpisodePlayer episode={episode} nextEpisode={null} onCleared={() => {}} onExit={() => {}} onNext={() => {}} />);
  expect(screen.getByText('やあ、順調かい？')).toBeTruthy();
  expect(screen.getByText('上司')).toBeTruthy();
  expect(screen.queryByAltText('上司')).toBeNull();
  expect(document.querySelectorAll('.cast-figure[data-speaking="true"]')).toHaveLength(0);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('話し手「上司」が cast にいません'));
  warn.mockRestore();
});

it('保存された進み具合を読み込み、途中の話から選んで遊べる', () => {
  localStorage.setItem('git-with-noma:progress', JSON.stringify({ lastCleared: '1-5' }));
  render(<App />);
  expect(screen.getAllByText('済')).toHaveLength(5); // 1-1〜1-5
  expect(screen.getByRole('button', { name: /1-6/ }).textContent).toContain('つづき');

  click(screen.getByRole('button', { name: /2-6/ }));
  playToEnd(episodes.find((e) => e.id === '2-6')!);
  click(screen.getByRole('button', { name: '話の一覧へ' }));
  // 2-6 をクリアしたので、そこまで進んだことになる
  expect(screen.getAllByText('済')).toHaveLength(episodes.length);
});
