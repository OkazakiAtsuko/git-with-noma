/** 話の一覧のポップアップに出す topics が、決まりどおりに書かれていることを確かめる */
import { describe, expect, it } from 'vitest';
import { episodes, parseEpisode } from '..';

it('全37話が topics を持つ（ない話は空の配列）', () => {
  expect(episodes).toHaveLength(37);
  for (const e of episodes) expect(Array.isArray(e.topics), e.id).toBe(true);
  expect(episodes.find((e) => e.id === '0-1')!.topics).toEqual([]);
});

describe.each(episodes.map((e) => [e.id, e.topics] as const))('%s', (_, topics) => {
  it('6件以内で、重ならない', () => {
    expect(topics.length).toBeLessThanOrEqual(6);
    expect(new Set(topics.map((t) => t.name)).size).toBe(topics.length);
  });

  it('kind は git か github、note は20字以内', () => {
    for (const t of topics) {
      expect(['git', 'github']).toContain(t.kind);
      expect(t.name).not.toBe('');
      expect(t.note).not.toBe('');
      expect([...t.note].length, t.note).toBeLessThanOrEqual(20);
    }
  });
});

it.each([
  ['topics がない', undefined],
  ['kind が違う', [{ kind: 'svn', name: 'a', note: 'b' }]],
  ['note がない', [{ kind: 'git', name: 'a' }]],
])('%s話データは、読み込むときにエラーにする', (_, topics) => {
  const json = { ...JSON.parse(JSON.stringify(episodes[0])), topics };
  expect(() => parseEpisode(json)).toThrow(/topics/);
});
