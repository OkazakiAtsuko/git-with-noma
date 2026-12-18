/**
 * 立ち絵の対応表と、話データの cast を確かめる。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { episodes, parseEpisode } from '..';
import type { Episode } from '..';
import { CHARACTER_IMAGES } from '../characters';
import type { CharacterImage } from '../characters';
import { castAt, speakerSlot } from '../../player/cast';

describe('キャラクター名と画像の対応表', () => {
  it.each(Object.entries(CHARACTER_IMAGES))('%s：画像があり、大きさと範囲が合っている', (_, image: CharacterImage) => {
    const png = readFileSync(new URL(`../../../public/${image.file}`, import.meta.url));
    // PNG の IHDR から幅と高さを読む
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([image.width, image.height]);
    const { left, top, right, bottom } = image.box;
    expect(0 <= left && left < right && right < image.width).toBe(true);
    expect(0 <= top && top < bottom && bottom < image.height).toBe(true);
  });

  it('現場担当（電話の声だけ）は、立ち絵の対応表にない', () => {
    expect(CHARACTER_IMAGES).not.toHaveProperty('現場担当');
  });
});

describe.each(episodes.map((e) => [e.id, e] as const))('%s の cast', (_, episode: Episode) => {
  it('同じキャラは、話の中でいつも同じ枠にいる', () => {
    const slots = new Map<string, Set<number>>();
    episode.scenes.forEach((_, i) =>
      castAt(episode, i).forEach((name, slot) => {
        if (name !== null) slots.set(name, (slots.get(name) ?? new Set()).add(slot));
      }),
    );
    for (const [name, set] of slots) expect([name, set.size]).toEqual([name, 1]);
  });

  it('台詞の話し手（地の文を除く）は、みんな立っている', () => {
    episode.scenes.forEach((scene, i) => {
      if (scene.type !== 'dialogue') return;
      const cast = castAt(episode, i);
      for (const line of scene.lines) {
        expect(speakerSlot(cast, line.speaker).missing, `${line.speaker}「${line.text}」`).toBe(false);
      }
    });
  });

  it('野間は枠2、土井は枠3', () => {
    expect(castAt(episode, 0)).toEqual([null, '野間', '土井', null]);
  });
});

describe('cast の形が違うデータは読み込まない', () => {
  const withCast = (cast: unknown) => {
    const e = JSON.parse(JSON.stringify(episodes[0]));
    e.scenes[0].cast = cast;
    return e;
  };
  it.each([
    ['長さが4でない', ['野間', '土井']],
    ['話し手の型にない名前', ['営業', null, null, null]],
    ['地の文', ['地の文', null, null, null]],
    ['立ち絵がない（現場担当）', ['現場担当', null, null, null]],
    ['同じキャラが2つの枠に', ['野間', '野間', null, null]],
  ])('%s', (_, cast) => {
    expect(() => parseEpisode(withCast(cast))).toThrow(/cast/);
  });

  it('上司・野間・土井の3人が立つ cast は読み込める（話し手で立ち絵があるのは3人）', () => {
    expect(() => parseEpisode(withCast(['上司', '野間', '土井', null]))).not.toThrow();
  });
});
