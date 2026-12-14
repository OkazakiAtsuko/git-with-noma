// @vitest-environment jsdom
/**
 * 画面をクリックで操作して、4話を最後まで遊べることを確かめる。
 * 話の一覧から始め、台詞は「次へ」、選択は正解のボタン、コマンド組み立ては正解のカードを順にクリックして「実行」する。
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
 * 立ち絵：野間は枠2、土井は枠3に立つ。台詞の話し手だけが上がって明るく、
 * 地の文・ミニワーク・show などでは誰も話していない
 */
function checkCast() {
  const figures = screen.getAllByRole('img').filter((el) => el.closest('.cast-figure'));
  expect(figures.map((img) => [img.closest('[data-testid^="cast-frame-"]')!.getAttribute('data-testid'), img.getAttribute('alt')])).toEqual([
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

it('話の一覧から4話を順に最後まで遊べて、進み具合が保存される', () => {
  render(<App />);
  const [ep13, ep15, ep22, ep26] = episodes;

  // 話の一覧：まだ何もクリアしていないので、1-3 に「つづき」
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
    '1-3addしてみよう！つづき',
    '1-5commitしてみよう！',
    '2-2ブランチを切り替えよう！',
    '2-6ブランチのあれこれ',
  ]);

  // ── 1-3 ──
  click(screen.getByRole('button', { name: /1-3/ }));
  expect(screen.getByText('土井')).toBeTruthy();
  expect(screen.queryByLabelText('コミットグラフ')).toBeNull(); // コミットがないのでグラフは出ない
  playToEnd(ep13, {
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
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '1-3' });

  // ── 1-5（「次の話へ」から） ──
  click(screen.getByRole('button', { name: /次の話へ/ }));
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1-5 commitしてみよう！');
  playToEnd(ep15, {
    afterSolve: (id) => {
      if (id === '1-5-a') {
        expect(terminalText()).toContain('[main (root-commit) 4b7d8e0] ボタンを大きくした');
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

  // ── 2-2 ──
  click(screen.getByRole('button', { name: /次の話へ/ }));
  expect(graphLabels()).toEqual(['main ← いまここ', 'leave-request']);
  let sawCompare = false;
  playToEnd(ep22, {
    afterSolve: (id) => {
      if (id === '2-2-a') expect(graphLabels()).toEqual(['main', 'leave-request ← いまここ']);
    },
    onShow: (hint) => {
      if (!hint.includes('ファイル')) return;
      // 切り替えの前後のファイルを並べて見せる
      const compare = screen.getByTestId('files-compare');
      expect(compare.textContent).toContain('git switch main の前');
      const [before, after] = compare.querySelectorAll('.file-list');
      expect(before.textContent).toContain('type="date"');
      expect(after.textContent).not.toContain('type="date"');
      sawCompare = true;
    },
  });
  expect(sawCompare).toBe(true);

  // ── 2-6 ──
  click(screen.getByRole('button', { name: /次の話へ/ }));
  playToEnd(ep26, {
    afterSolve: (id) => {
      if (id === '2-6-a') expect(terminalText()).toContain('* main');
      if (id === '2-6-e') {
        expect(screen.getByText('正解！ エラーが出ることを確かめられた')).toBeTruthy();
        expect(terminalText()).toContain('would be overwritten by checkout');
      }
      if (id === '2-6-g') expect(screen.getByTestId('terminal').textContent).toContain('modified:   休暇申請画面');
    },
  });
  expect(screen.queryByRole('button', { name: /次の話へ/ })).toBeNull(); // 最後の話

  // 一覧に戻ると、4話とも「済」
  click(screen.getByRole('button', { name: '話の一覧へ' }));
  expect(screen.getAllByText('済')).toHaveLength(4);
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
  expect(screen.getAllByText('済')).toHaveLength(2);
  expect(screen.getByRole('button', { name: /2-2/ }).textContent).toContain('つづき');

  click(screen.getByRole('button', { name: /2-6/ }));
  playToEnd(episodes[3]);
  click(screen.getByRole('button', { name: '話の一覧へ' }));
  // 2-6 をクリアしたので、そこまで進んだことになる
  expect(screen.getAllByText('済')).toHaveLength(4);
});
