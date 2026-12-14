import { expect, it } from 'vitest';
import { episodes } from '../../episodes';
import { layoutGraph } from '../graphLayout';

it('2-6 の初期状態：main の3つが0段目、feature/1-leave-request の1つが1段目。同じ点のブランチ名はまとめる', () => {
  const repo = episodes.find((e) => e.id === '2-6')!.initialRepo;
  const layout = layoutGraph(repo);
  expect(layout.nodes.map((n) => [n.id, n.x, n.lane])).toEqual([
    ['3c1d2e4', 0, 0],
    ['7f8a9b0', 1, 0],
    ['b5c6d7e', 2, 0],
    ['d1e2f3a', 3, 1],
  ]);
  expect(layout.lanes).toBe(2);
  expect(layout.edges).toContainEqual({ from: 'b5c6d7e', to: 'd1e2f3a' });
  expect(layout.labels).toEqual([
    { commitId: 'b5c6d7e', names: ['main', 'feature/1-leave-reqeust', 'feature/2-smartphone-layout'] },
    { commitId: 'd1e2f3a', names: ['feature/1-leave-request'] },
  ]);
  expect(layout.headCommit).toBe('b5c6d7e');
});

it('コミットがなければ何も置かない', () => {
  const repo = episodes.find((e) => e.id === '1-3')!.initialRepo;
  expect(layoutGraph(repo)).toMatchObject({ nodes: [], edges: [], labels: [], headCommit: null, lanes: 0 });
});
