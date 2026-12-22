/** 「ヒント」ボタンで出す hints が、決まりどおりに書かれていることを確かめる */
import { expect, it } from 'vitest';
import { episodes, parseEpisode } from '..';

const works = episodes.flatMap((e) => e.miniworks);
const withHints = works.flatMap((w) => (w.type !== 'freeText' && w.hints ? [[w.id, w.hints] as const] : []));

it('自由入力のほかは、全部のミニワークがヒントを持つ', () => {
  expect(withHints.map(([id]) => id)).toEqual(works.filter((w) => w.type !== 'freeText').map((w) => w.id));
});

it.each(withHints)('%s：1〜3件で、1件は60字以内。空文字がない', (_, hints) => {
  expect(hints.length).toBeGreaterThanOrEqual(1);
  expect(hints.length).toBeLessThanOrEqual(3);
  for (const hint of hints) {
    expect(hint.trim()).not.toBe('');
    // チップの印の ` は、画面に出ないので数えない
    expect([...hint.replaceAll('`', '')].length, hint).toBeLessThanOrEqual(60);
  }
});

it('コマンド組み立てのヒントに、正解の並びをそのまま書かない', () => {
  for (const w of works) {
    if (w.type !== 'command') continue;
    // 引数のないもの（git status など）は、コマンド名がそのまま正解になる
    for (const answer of [w.answer, w.then ?? w.answer]) {
      for (const hint of w.hints ?? []) expect(hint.replaceAll('`', ''), w.id).not.toContain(answer.join(' '));
    }
  }
});

it.each([
  ['0件', []],
  ['4件', ['a', 'b', 'c', 'd']],
  ['空文字', ['']],
  ['61字', ['あ'.repeat(61)]],
  ['` が閉じていない', ['`git add を使います']],
  ['配列ではない', 'a'],
])('%sの hints は、読み込むときにエラーにする', (_, hints) => {
  const json = JSON.parse(JSON.stringify(episodes.find((e) => e.id === '1-3')));
  json.miniworks[0].hints = hints;
  expect(() => parseEpisode(json)).toThrow(/hints/);
});
