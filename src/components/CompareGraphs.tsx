import type { ComparedGraph } from '../episodes';
import { graphLabels } from '../episodes/validate';
import { CommitGraph } from './CommitGraph';

type Props = {
  /** 左から順に並べたグラフ（2つか3つ） */
  graphs: ComparedGraph[];
  /** true なら、それぞれのグラフの名前を見出しに出す（問題に答えたあと） */
  revealed: boolean;
};

/**
 * 固定のグラフを、左から並べる（4-3は2つ、5-6は3つ）。シミュレーターの状態とは関係のない、見せるだけのもの。
 * 「作り直し」されたコミットは、IDの横にダッシュ（′）が付く
 */
export function CompareGraphs({ graphs, revealed }: Props) {
  const SIDES = graphLabels(graphs.length);
  return (
    <div className="compare-graphs" data-testid="compare-graphs">
      {graphs.map((g, i) => (
        <figure key={g.name} className="compare-graph" data-testid={`compare-${SIDES[i]}`}>
          <figcaption>
            {SIDES[i]}
            {revealed && `（${g.name}）`}
          </figcaption>
          <CommitGraph repo={g.repo} hideBranchNames={false} showIds rewritten={g.rewritten} hideHead fit />
        </figure>
      ))}
    </div>
  );
}
