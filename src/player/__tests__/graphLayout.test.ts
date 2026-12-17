import { expect, it } from 'vitest';
import { episodes } from '../../episodes';
import { layoutGraph } from '../graphLayout';

it('2-6 の初期状態：main の6つが0段目、feature/1-leave-request の1つが1段目。同じ点のブランチ名はまとめる', () => {
  const repo = episodes.find((e) => e.id === '2-6')!.initialRepo;
  const layout = layoutGraph(repo);
  expect(layout.nodes.map((n) => [n.id, n.x, n.lane])).toEqual([
    ['a21c5f9', 0, 0],
    ['4b7d8e0', 1, 0],
    ['5c8a1d7', 2, 0],
    ['c4f7b29', 3, 0],
    ['1d9e6a3', 4, 0],
    ['f60b8e5', 5, 0],
    ['d1e2f3a', 6, 1],
  ]);
  expect(layout.lanes).toBe(2);
  expect(layout.edges).toContainEqual({ from: 'f60b8e5', to: 'd1e2f3a' });
  expect(layout.labels).toEqual([
    { commitId: 'f60b8e5', names: ['main', 'feature/1-leave-reqeust', 'feature/2-smartphone-layout'] },
    { commitId: 'd1e2f3a', names: ['feature/1-leave-request'] },
  ]);
  expect(layout.headCommit).toBe('f60b8e5');
});

it('コミットがなければ何も置かない', () => {
  const repo = episodes.find((e) => e.id === '1-3')!.initialRepo;
  expect(layoutGraph(repo)).toMatchObject({ nodes: [], edges: [], labels: [], headCommit: null, lanes: 0 });
});

it('親が2つあるコミットには、両方の親から線を引く。横の位置は深いほうの親の次', () => {
  const base = episodes.find((e) => e.id === '2-6')!.initialRepo;
  const m = { id: 'm', message: '合体', author: '', date: '', parents: ['f60b8e5', 'd1e2f3a'], files: {} };
  const repo = { ...base, commits: { ...base.commits, m }, branches: { ...base.branches, main: 'm' } };
  const layout = layoutGraph(repo);
  expect(layout.nodes.find((n) => n.id === 'm')).toMatchObject({ x: 7, lane: 0 });
  expect(layout.edges).toContainEqual({ from: 'f60b8e5', to: 'm' });
  expect(layout.edges).toContainEqual({ from: 'd1e2f3a', to: 'm' });
});
