// @vitest-environment jsdom
/** ヒントの開閉と、ヒントを見てもミニワークの状態が変わらないことを確かめる */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { episodes } from '../../episodes';
import type { Episode } from '../../episodes';
import { EpisodePlayer } from '../EpisodePlayer';

afterEach(cleanup);

/** そのミニワークから始まる話にして開く */
function openWork(id: string, change: (e: Episode) => Episode = (e) => e) {
  const onExit = vi.fn();
  const base = episodes.find((e) => e.miniworks.some((m) => m.id === id))!;
  const episode = change({ ...base, scenes: [{ type: 'miniwork', id }] });
  render(<EpisodePlayer episode={episode} nextEpisode={null} onCleared={() => {}} onExit={onExit} onNext={() => {}} />);
  return { onExit };
}
const button = (name: string) => screen.getByRole('button', { name, hidden: true }) as HTMLButtonElement;
const dialog = () => screen.queryByRole('dialog', { name: 'ヒント' });
const steps = () => within(dialog()!).getAllByRole('listitem');
const more = () => screen.queryByRole('button', { name: 'もっとヒントを見る' });
const miniwork = () => screen.getByTestId('miniwork');

it('1段階目だけで開き、「もっとヒントを見る」で足していく。最後まで出すとボタンが消える', () => {
  openWork('1-3-a');
  expect(dialog()).toBeNull();
  fireEvent.click(button('ヒント'));
  expect(dialog()!.getAttribute('aria-modal')).toBe('true');
  expect(steps().map((s) => s.textContent!.slice(0, 7))).toEqual(['ヒント 1/3']);
  expect(within(dialog()!).getByText('git add').tagName).toBe('CODE');
  expect(dialog()!.textContent).not.toContain('`');
  fireEvent.click(more()!);
  fireEvent.click(more()!);
  expect(steps().map((s) => s.textContent!.slice(0, 7))).toEqual(['ヒント 1/3', 'ヒント 2/3', 'ヒント 3/3']);
  expect(more()).toBeNull();
  // 押したボタンが消えても、フォーカスはモーダルの中に残る（Esc で一覧に戻ってしまわないように）
  expect(dialog()!.contains(document.activeElement)).toBe(true);
  // 開き直すと、1段階目から
  fireEvent.click(button('閉じる'));
  fireEvent.click(button('ヒント'));
  expect(steps()).toHaveLength(1);
});

it('✕・「閉じる」・Esc・外のクリックで閉じ、ヒントボタンにフォーカスが戻る。Esc で一覧には戻らない', () => {
  const { onExit } = openWork('1-3-a');
  const overlay = () => screen.getByTestId('hint-overlay');
  const closers = [
    () => fireEvent.click(button('✕ 閉じる')),
    () => fireEvent.click(button('閉じる')),
    () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }),
    () => {
      fireEvent.mouseDown(overlay());
      fireEvent.click(overlay());
    },
  ];
  for (const close of closers) {
    fireEvent.click(button('ヒント'));
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    close();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('ヒント'));
  }
  expect(onExit).not.toHaveBeenCalled();
});

it('Tab を押してもフォーカスがモーダルの外に出ない', () => {
  openWork('1-3-a');
  fireEvent.click(button('ヒント'));
  const names = [false, false, false, false, true, true].map((shiftKey) => {
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
    return document.activeElement!.textContent;
  });
  expect(names).toEqual(['✕', 'もっとヒントを見る', '閉じる', '✕', '閉じる', 'もっとヒントを見る']);
});

it('コマンドを組み立てている途中でヒントを最後まで見ても、並べたカードも、そのあとの判定も変わらない', () => {
  openWork('1-3-a');
  const pool = () => within(miniwork()).getByLabelText('カード置き場');
  const clickCard = (text: string) => fireEvent.click(within(pool()).getByRole('button', { name: text }));
  clickCard('git');
  clickCard('add');
  const before = miniwork().innerHTML;
  fireEvent.click(button('ヒント'));
  fireEvent.click(more()!);
  fireEvent.click(more()!);
  expect(miniwork().innerHTML).toBe(before);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(miniwork().innerHTML).toBe(before);
  clickCard('打刻画面');
  fireEvent.click(button('実行'));
  expect(within(miniwork()).getByText('正解！')).toBeTruthy();
  expect(button('ヒント').disabled).toBe(true);
});

it('まちがえても、自動では開かない', () => {
  openWork('1-5-b');
  fireEvent.click(button('入っている'));
  expect(within(miniwork()).getByRole('status')).toBeTruthy();
  expect(dialog()).toBeNull();
});

it.each([
  ['コマンド組み立て', '1-3-a', ['ヒント', 'クリア', '実行']],
  ['選択', '1-5-b', ['ヒント']],
  ['仕分け', '1-7-a', ['ヒント', '確認']],
  ['グラフ操作', '3-6-a', ['ヒント']],
  ['競合解決（手元）', '4-2-b', ['ヒント', '決定']],
  ['競合解決（GitHub）', '4-4-b', ['ヒント', 'Mark as resolved', 'Commit merge']],
  ['並べ替え', '5-4-a', ['ヒント', '確認']],
  ['reflogの行選び', '5-7-a', ['ヒント']],
  ['自由入力', '3-4-b', ['書けた']],
])('%sの操作ボタンの並び', (_, id, names) => {
  openWork(id);
  const actions = miniwork().querySelector('.command-actions')!;
  expect([...actions.querySelectorAll('button')].map((b) => b.textContent)).toEqual(names);
});

it('ヒントのデータがないミニワークでは、ボタンを出さない', () => {
  openWork('1-5-b', (e) => ({ ...e, miniworks: e.miniworks.map((m) => ({ ...m, hints: undefined }) as typeof m) }));
  expect(screen.queryByRole('button', { name: 'ヒント' })).toBeNull();
  expect(miniwork().querySelector('.command-actions')).toBeNull();
});
