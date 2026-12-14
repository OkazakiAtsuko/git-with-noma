import { describe, expect, it } from 'vitest';
import { episodes } from '../../episodes';
import type { Cast, Episode } from '../../episodes';
import { CHARACTER_IMAGES, boxHeight, boxWidth } from '../../episodes/characters';
import { EMPTY_CAST, castAt, speakerSlot } from '../cast';
import { FRAME_FILL, MAX_HEIGHT, castScale } from '../castLayout';

const line = (speaker: '野間' | '土井') => ({ speaker, text: '…' });
const testEpisode = (scenes: Episode['scenes']): Episode => ({
  ...episodes[0],
  scenes,
});

describe('castAt', () => {
  const a: Cast = ['土井', null, '野間', null];
  const b: Cast = [null, '野間', null, null];
  const ep = testEpisode([
    { type: 'dialogue', lines: [line('野間')] }, // 0：まだ指定がない
    { type: 'dialogue', cast: a, lines: [line('野間')] }, // 1
    { type: 'show', what: 'graph' }, // 2：引き継ぐ
    { type: 'dialogue', lines: [line('土井')] }, // 3：引き継ぐ
    { type: 'dialogue', cast: b, lines: [line('野間')] }, // 4
    { type: 'miniwork', id: '1-3-a' }, // 5：引き継ぐ
  ]);

  it('最初の場面で指定がなければ、誰も立たせない', () => {
    expect(castAt(ep, 0)).toEqual(EMPTY_CAST);
  });
  it('指定しない場面は、前の場面の cast を引き継ぐ（台詞以外の場面も）', () => {
    expect([1, 2, 3].map((i) => castAt(ep, i))).toEqual([a, a, a]);
    expect([4, 5].map((i) => castAt(ep, i))).toEqual([b, b]);
  });
  it('話の終わり（場面の数を超えた位置）は、最後の cast のまま', () => {
    expect(castAt(ep, 99)).toEqual(b);
  });
});

describe('speakerSlot', () => {
  const cast: Cast = [null, '野間', '土井', null];
  it('話し手の枠を返す', () => {
    expect(speakerSlot(cast, '野間')).toEqual({ slot: 1, missing: false });
    expect(speakerSlot(cast, '土井')).toEqual({ slot: 2, missing: false });
  });
  it('地の文や、台詞以外の場面（null）は、誰も話していない', () => {
    expect(speakerSlot(cast, '地の文')).toEqual({ slot: null, missing: false });
    expect(speakerSlot(cast, null)).toEqual({ slot: null, missing: false });
  });
  it('cast にいない話し手は missing', () => {
    expect(speakerSlot(cast, '上司')).toEqual({ slot: null, missing: true });
  });
});

describe('castScale', () => {
  const widest = Math.max(...Object.values(CHARACTER_IMAGES).map(boxWidth));
  const tallest = Math.max(...Object.values(CHARACTER_IMAGES).map(boxHeight));

  it('枠が狭いときは、一番横に広いキャラが枠の幅に収まる', () => {
    const s = castScale(150, 1000);
    expect(widest * s).toBeCloseTo(150 * FRAME_FILL);
    expect(tallest * s).toBeLessThanOrEqual(MAX_HEIGHT);
  });
  it('枠が広いときは、一番背の高いキャラの高さが MAX_HEIGHT で止まる', () => {
    const s = castScale(1000, 1000);
    expect(tallest * s).toBeCloseTo(MAX_HEIGHT);
  });
  it('立ち絵エリアが低いときは、その高さに収まる', () => {
    const s = castScale(1000, 100);
    expect(tallest * s).toBeLessThanOrEqual(100);
  });
});
