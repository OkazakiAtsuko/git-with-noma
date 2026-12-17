import { expect, it } from 'vitest';
import { diffLines } from '..';

/** 「 」変わらない、「+」増えた、「-」減った の書き方にする */
const show = (before: string[], after: string[]) =>
  diffLines(before, after).map((l) => `${{ same: ' ', added: '+', removed: '-' }[l.type]}${l.text}`);

it.each<[string, string[], string[], string[]]>([
  ['変更なし', ['a', 'b'], ['a', 'b'], [' a', ' b']],
  ['途中に行が増える', ['a', 'c'], ['a', 'b', 'c'], [' a', '+b', ' c']],
  ['途中の行が減る', ['a', 'b', 'c'], ['a', 'c'], [' a', '-b', ' c']],
  [
    '書き換えは「減った → 増えた」の順',
    ['.form {', '  width: 480px;', '}'],
    ['.form {', '  width: 100%;', '}'],
    [' .form {', '-  width: 480px;', '+  width: 100%;', ' }'],
  ],
  ['続いた2行の書き換えは、減った行をまとめて先に出す', ['a', 'b'], ['x', 'y'], ['-a', '-b', '+x', '+y']],
  ['新しいファイル', [], ['a', 'b'], ['+a', '+b']],
  ['空になったファイル', ['a'], [], ['-a']],
  ['両方とも空', [], [], []],
])('%s', (_, before, after, expected) => {
  expect(show(before, after)).toEqual(expected);
});

it('同じ行が何度も出ても、増えた行の数は最小で、両方の中身を復元できる', () => {
  const before = ['a', 'a'];
  const after = ['a', 'b', 'a', 'a'];
  const lines = diffLines(before, after);
  expect(lines.filter((l) => l.type === 'added')).toHaveLength(2);
  expect(lines.filter((l) => l.type !== 'added').map((l) => l.text)).toEqual(before);
  expect(lines.filter((l) => l.type !== 'removed').map((l) => l.text)).toEqual(after);
});
