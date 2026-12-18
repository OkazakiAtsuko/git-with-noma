import type { PullRequestDraft } from '../episodes';
import { pullRequestConflicts, renderConflict } from '../simulator';
import type { ConversationItem, PullRequest, RepoState } from '../simulator';

const REVIEW_TEXT = { changes_requested: '変更をリクエスト', approved: '承認（Approve）' };
const STATE_TEXT = { open: 'Open', merged: 'Merged' };

/** 入れ先 ← 入れる道 */
export function PullRequestDirection({ into, from }: { into: string; from: string }) {
  return (
    <div className="pr-direction" data-testid="pr-direction">
      <code>{into}</code> ← <code>{from}</code>
    </div>
  );
}

function Item({ item, repo }: { item: ConversationItem; repo: RepoState }) {
  switch (item.type) {
    case 'comment':
      return (
        <li className="pr-comment">
          <div className="pr-author">{item.author}</div>
          <div>{item.text}</div>
        </li>
      );
    case 'commit':
      return (
        <li className="pr-event">
          ● {repo.commits[item.commitId].message} <code>{item.commitId}</code>
        </li>
      );
    case 'review':
      return (
        <li className={`pr-event pr-review-${item.result}`}>
          {item.author}のレビュー：{REVIEW_TEXT[item.result]}
        </li>
      );
    case 'merged':
      return <li className="pr-event pr-event-merged">{item.author}がMergeしました</li>;
  }
}

type Props = {
  repo: RepoState;
  pullRequest: PullRequest | null;
  /** まだ作っていないときに出す、作成画面 */
  draft: PullRequestDraft | null;
  /** true なら、Resolve conflicts を押したあとの編集画面（記号つきのファイル。読むだけ）を出す */
  conflictEditor?: boolean;
  /** Resolve conflicts を押したとき */
  onResolveConflicts?: () => void;
};

/** 開いているプルリクエストの、合体できるかどうかの欄。衝突があれば黄色い帯と Resolve conflicts、なければ緑のボタン */
function MergeBox({ pr, onResolveConflicts }: { pr: PullRequest; onResolveConflicts?: () => void }) {
  if (pr.mergeable === false) {
    return (
      <div className="pr-merge-box has-conflicts" data-testid="pr-merge-box">
        <div className="pr-conflict-band">このブランチには、解決が必要な衝突があります</div>
        <div className="pr-merge-actions">
          <button type="button" onClick={onResolveConflicts}>
            Resolve conflicts
          </button>
          <button type="button" className="pr-merge-button" disabled>
            Merge pull request
          </button>
        </div>
      </div>
    );
  }
  // 緑のボタンは、見せるだけ（Merge pull request は、話データの event で行う）
  return (
    <div className="pr-merge-box" data-testid="pr-merge-box">
      <div className="pr-merge-actions">
        <span className="pr-merge-button is-ready" title="この画面では押せません">
          Merge pull request
        </span>
      </div>
    </div>
  );
}

/** Resolve conflicts の編集画面（読むだけ）。記号は道の名前で、プルリクエストの道が上、入れ先が下 */
function ConflictEditor({ repo, pr }: { repo: RepoState; pr: PullRequest }) {
  return (
    <div className="pr-conflict-editor" data-testid="pr-conflict-editor">
      <div className="conflict-github-header">
        Resolving conflicts between <code>{pr.from}</code> and <code>{pr.into}</code>
      </div>
      {pullRequestConflicts(repo).map((f) => (
        <div key={f.path}>
          <div className="conflict-file">📄 {f.path}</div>
          <pre className="conflict-preview">{renderConflict(f.parts!, { top: pr.from, bottom: pr.into })}</pre>
        </div>
      ))}
    </div>
  );
}

/** プルリクエストの画面。GitHubの画面を簡単にしたもので、実物と同じにはしない */
export function PullRequestView({ repo, pullRequest: pr, draft, conflictEditor = false, onResolveConflicts }: Props) {
  if (draft) {
    return (
      <div className="pr" data-testid="pull-request">
        <PullRequestDirection {...draft} />
        <dl className="pr-draft">
          <dt>タイトル</dt>
          <dd>（まだ空っぽ）</dd>
          <dt>説明</dt>
          <dd>（まだ空っぽ）</dd>
        </dl>
        <div className="pr-reviewer">レビューする人：{draft.reviewer}</div>
      </div>
    );
  }
  if (!pr) return null;
  return (
    <div className="pr" data-testid="pull-request">
      <h4>
        <span className={`pr-state pr-state-${pr.state}`}>{STATE_TEXT[pr.state]}</span> {pr.title}
      </h4>
      <PullRequestDirection {...pr} />
      <div className="pr-reviewer">レビューする人：{pr.reviewer}</div>
      {conflictEditor && pr.state === 'open' && pr.mergeable === false && <ConflictEditor repo={repo} pr={pr} />}
      <div className="pr-description">{pr.description}</div>
      <ul className="pr-conversation" aria-label="会話欄">
        {pr.conversation.map((item, i) => (
          <Item key={i} item={item} repo={repo} />
        ))}
      </ul>
      {pr.state === 'open' && <MergeBox pr={pr} onResolveConflicts={onResolveConflicts} />}
    </div>
  );
}
