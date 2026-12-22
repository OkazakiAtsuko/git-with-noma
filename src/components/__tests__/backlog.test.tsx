// @vitest-environment jsdom
/** バックログの開閉と、開いているあいだ物語が進まないことを確かめる */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { episodes } from '../../episodes';
import type { Episode } from '../../episodes';
import { EpisodePlayer } from '../EpisodePlayer';

afterEach(cleanup);

function open(id = '1-3') {
  const onExit = vi.fn();
  const episode = episodes.find((e) => e.id === id)!;
  render(
    <EpisodePlayer episode={episode} nextEpisode={null} onCleared={() => {}} onExit={onExit} onNext={() => {}} />,
  );
  return { onExit };
}
const logButton = () => screen.getByRole('button', { name: 'ログ L' });
const nextButton = () => screen.getByRole('button', { name: '次へ Enter ↵', hidden: true });
const dialog = () => screen.queryByRole('dialog', { name: 'バックログ' });
const pressL = (init = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'l', ...init });

it('ボタンを押すと開き、表示したセリフだけが並ぶ。物語は進まない', () => {
  open();
  fireEvent.click(nextButton());
  fireEvent.click(logButton());
  const list = within(dialog()!).getByRole('group', { name: 'これまでのセリフ' });
  expect(list.children).toHaveLength(2);
  expect(within(list).getByText('土井')).toBeTruthy();
  expect(within(list).getByText('野間')).toBeTruthy();
  fireEvent.click(nextButton());
  expect(screen.getByText('line 2/5')).toBeTruthy();
});

it('✕・Esc・パネルの外のクリックで閉じ、「次へ」にフォーカスが戻る。Esc で一覧には戻らない', () => {
  const { onExit } = open();
  const overlay = () => screen.getByTestId('backlog-overlay');
  const closers = [
    () => fireEvent.click(screen.getByRole('button', { name: '閉じる' })),
    () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' }),
    () => {
      fireEvent.mouseDown(overlay());
      fireEvent.click(overlay());
    },
  ];
  for (const close of closers) {
    pressL();
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    close();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(nextButton());
  }
  expect(onExit).not.toHaveBeenCalled();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(onExit).toHaveBeenCalledTimes(1);
});

it('「次へ」が押せない場面で閉じたときは、ログボタンにフォーカスが戻る', () => {
  const base = episodes.find((e) => e.id === '1-3')!;
  const episode: Episode = { ...base, scenes: [{ type: 'show', what: 'pullRequest', waitFor: 'resolveConflicts' }] };
  render(<EpisodePlayer episode={episode} nextEpisode={null} onCleared={() => {}} onExit={() => {}} onNext={() => {}} />);
  expect((nextButton() as HTMLButtonElement).disabled).toBe(true);
  pressL();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(document.activeElement).toBe(logButton());
});

it('本文を選択したままパネルの外で離しても閉じない', () => {
  open();
  pressL();
  fireEvent.mouseDown(screen.getByRole('group', { name: 'これまでのセリフ' }));
  fireEvent.click(screen.getByTestId('backlog-overlay'));
  expect(dialog()).not.toBeNull();
});

it('Tab を押してもフォーカスがパネルの外に出ない', () => {
  open();
  pressL();
  for (const shiftKey of [false, false, true, true]) {
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
    expect(dialog()!.contains(document.activeElement)).toBe(true);
  }
});

it('Ctrl+L などの組み合わせでは開かない', () => {
  open();
  pressL({ ctrlKey: true });
  pressL({ metaKey: true });
  expect(dialog()).toBeNull();
});
