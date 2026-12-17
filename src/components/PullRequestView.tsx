import type { PullRequestDraft } from '../episodes';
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
};

/** プルリクエストの画面。GitHubの画面を簡単にしたもので、実物と同じにはしない */
export function PullRequestView({ repo, pullRequest: pr, draft }: Props) {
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
      <div className="pr-description">{pr.description}</div>
      <ul className="pr-conversation" aria-label="会話欄">
        {pr.conversation.map((item, i) => (
          <Item key={i} item={item} repo={repo} />
        ))}
      </ul>
    </div>
  );
}
