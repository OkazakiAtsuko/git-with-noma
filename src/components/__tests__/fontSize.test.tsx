// @vitest-environment jsdom
/** 文字サイズのメニューの開閉と反映。開いているあいだ、物語やほかの画面が動かないことも確かめる */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import App from '../../App';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const trigger = () => screen.getByRole('button', { name: /^文字 / });
const menu = () => screen.queryByRole('menu', { name: '文字サイズ' });
const item = (name: string) => screen.getByRole('menuitemradio', { name });
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });

function openEpisode() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /^0-1/ }));
}

it('選ぶとすぐに反映して閉じ、ボタンにフォーカスが戻る。次に開いたときも引き継ぐ', () => {
  openEpisode();
  expect(trigger().textContent).toBe('文字 標準');
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(trigger());
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
  expect(item('標準').getAttribute('aria-checked')).toBe('true');
  expect(item('標準').textContent).toContain('✓');
  expect(document.activeElement).toBe(item('標準'));

  fireEvent.click(item('特大'));
  expect(menu()).toBeNull();
  expect(document.documentElement.style.fontSize).toBe('24px');
  expect(trigger().textContent).toBe('文字 特大');
  expect(document.activeElement).toBe(trigger());
  expect(screen.getByText(/^line 1\//)).toBeTruthy();

  cleanup();
  document.documentElement.style.fontSize = '';
  render(<App />);
  expect(document.documentElement.style.fontSize).toBe('24px');
});

it('Esc・Tab・メニューの外のクリックで閉じるだけで、一覧に戻ったり台詞が進んだりしない', () => {
  openEpisode();
  const closers = [
    () => press('Escape'),
    () => press('Tab'),
    () => fireEvent.click(screen.getByTestId('font-size-backdrop')),
  ];
  for (const close of closers) {
    fireEvent.click(trigger());
    expect(menu()).not.toBeNull();
    close();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(screen.getByText(/^line 1\//)).toBeTruthy();
  }
});

it('開いているあいだは L でバックログが開かない。上下の矢印で項目を移る', () => {
  openEpisode();
  fireEvent.click(trigger());
  press('l');
  expect(screen.queryByRole('dialog')).toBeNull();
  press('ArrowDown');
  expect(document.activeElement).toBe(item('大'));
  press('ArrowUp');
  press('ArrowUp');
  press('ArrowUp');
  expect(document.activeElement).toBe(item('特大'));
});
