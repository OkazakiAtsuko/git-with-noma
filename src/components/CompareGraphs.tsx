import type { ComparedGraph } from '../episodes';
import { CommitGraph } from './CommitGraph';

type Props = {
  /** 左・右の順に並べたグラフ */
  graphs: ComparedGraph[];
  /** true なら、どちらが merge / rebase かを見出しに出す（問題に答えたあと） */
  revealed: boolean;
};

const SIDES = ['左', '右'];

/**
 * 固定のグラフを2つ、左右に並べる（4-3）。シミュレーターの状態とは関係のない、見せるだけのもの。
 * 「作り直し」されたコミットは、IDの横にダッシュ（′）が付く
 */
export function CompareGraphs({ graphs, revealed }: Props) {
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
