import type { Folder } from '../episodes';

/** フォルダの一覧（1-1、1-2）。作者メモの列は、話データで showMemo を true にしたときだけ出す */
export function FolderView({ folders }: { folders: Folder[] }) {
  return (
    <div className="folders" data-testid="folders">
      {folders.map((folder) => (
        <div key={folder.name} className="folder" role="group" aria-label={folder.name}>
          <h4>📂 {folder.name}</h4>
          <ul>
            {folder.items.map((item) => (
              <li key={item.name}>
                <span>
                  {item.folder ? '📁' : '📄'} {item.name}
                </span>
                {folder.showMemo && item.memo && <span className="folder-memo">{item.memo}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
