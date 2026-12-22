// @vitest-environment jsdom
/** 話の一覧のポップアップ：出る・閉じる条件と、置き場所の計算を確かめる */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { episodes } from '../../episodes';
import { EpisodeList } from '../EpisodeList';
import { fitsRight, placeBelow, placeRight } from '../popupPosition';

const onSelect = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  onSelect.mockClear();
  render(<EpisodeList episodes={episodes} lastCleared={null} onSelect={onSelect} />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const row = (id: string) => screen.getByText(id, { selector: '.episode-id' }).closest('button')!;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const popup = () => screen.queryByRole('tooltip');

describe('出る・閉じる', () => {
  it('マウスを乗せて150ms後に出て、離れると閉じる', () => {
    fireEvent.mouseEnter(row('1-3'));
    wait(149);
    expect(popup()).toBeNull();
    wait(1);
    expect(popup()!.textContent).toContain('この話で出てくるもの');
    expect(popup()!.textContent).toContain('git add .');
    expect(row('1-3').getAttribute('aria-describedby')).toBe(popup()!.id);
    fireEvent.mouseLeave(row('1-3'));
    expect(popup()).toBeNull();
  });

  it('すぐに離れたら出ない', () => {
    fireEvent.mouseEnter(row('1-3'));
    wait(100);
    fireEvent.mouseLeave(row('1-3'));
    wait(500);
    expect(popup()).toBeNull();
  });

  it('フォーカスでも出て、Esc とフォーカスが外れたときに閉じる', () => {
    fireEvent.focus(row('2-3'));
    wait(150);
    expect(popup()!.textContent).toContain('GitHub Issue');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(popup()).toBeNull();
    fireEvent.focus(row('2-4'));
    wait(150);
    expect(popup()).not.toBeNull();
    fireEvent.blur(row('2-4'));
    expect(popup()).toBeNull();
  });

  it('topics が空の話では出ない', () => {
    fireEvent.mouseEnter(row('0-1'));
    wait(500);
    expect(popup()).toBeNull();
    expect(row('0-1').hasAttribute('aria-describedby')).toBe(false);
  });

  it('出ているときも、行をクリックすると話に入る', () => {
    fireEvent.mouseEnter(row('1-3'));
    wait(150);
    fireEvent.click(row('1-3'));
    expect(onSelect).toHaveBeenCalledWith('1-3');
  });
});

describe('置き場所', () => {
  const view = { width: 1280, height: 720 };
  const at = (top: number) => ({ left: 320, right: 960, top, bottom: top + 60 });

  it('右に入るかは、すき間も含めて決める', () => {
    expect(fitsRight(at(0), 304, view)).toBe(true);
    expect(fitsRight(at(0), 305, view)).toBe(false);
  });

  it('右：行の上端にそろえ、下にはみ出すぶんだけ上げる', () => {
    expect(placeRight(at(100), { width: 300, height: 200 }, view)).toEqual({ left: 968, top: 100 });
    expect(placeRight(at(650), { width: 300, height: 200 }, view)).toEqual({ left: 968, top: 512 });
  });

  it('下：行のすぐ下。入らなければ、行のすぐ上', () => {
    expect(placeBelow(at(100), { width: 640, height: 200 }, view)).toEqual({ left: 320, top: 168 });
    expect(placeBelow(at(600), { width: 640, height: 200 }, view)).toEqual({ left: 320, top: 392 });
  });
});
