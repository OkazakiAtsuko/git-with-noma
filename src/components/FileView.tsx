import { sortPaths } from '../simulator/repo';

type Props = {
  workingTree: Record<string, string>;
  /** 並べて見せるときの、前の作業フォルダと、そのあとに実行したコマンド */
  compare: { workingTree: Record<string, string>; command: string } | null;
};

function FileList({ files, changed }: { files: Record<string, string>; changed: Set<string> }) {
  const paths = sortPaths(Object.keys(files));
  if (paths.length === 0) return <div className="files-empty">（ファイルはありません）</div>;
  return (
    <ul className="file-list">
      {paths.map((path) => (
        <li key={path} className={changed.has(path) ? 'is-changed' : undefined}>
          <div className="file-name">📄 {path}</div>
          <pre className="file-content">{files[path]}</pre>
        </li>
      ))}
    </ul>
  );
}

/** ファイル表示。compare があれば、コマンドの前と後を左右に並べ、中身が変わったファイルに印をつける */
export function FileView({ workingTree, compare }: Props) {
  if (compare === null) return <FileList files={workingTree} changed={new Set()} />;

  const before = compare.workingTree;
  const changed = new Set(
    [...Object.keys(before), ...Object.keys(workingTree)].filter((p) => before[p] !== workingTree[p]),
  );
  return (
    <div className="files-compare" data-testid="files-compare">
      <div>
        <h4>
          <code>{compare.command}</code> の前
        </h4>
        <FileList files={before} changed={changed} />
      </div>
      <div>
        <h4>
          <code>{compare.command}</code> の後（いま）
        </h4>
        <FileList files={workingTree} changed={changed} />
      </div>
    </div>
  );
}
