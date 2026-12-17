import type { Issue } from '../episodes';

/** Issue のカード（2-3）。GitHub の画面ではなく、やることを書いたカードとして見せる */
export function IssueView({ issues }: { issues: Issue[] }) {
  return issues.map((issue) => (
    <article key={issue.number} className="issue-card" data-testid="issue-card">
      <h4>
        <span className="issue-number">#{issue.number}</span> {issue.title}
      </h4>
      <dl>
        <dt>やること</dt>
        <dd>{issue.todo}</dd>
        <dt>理由</dt>
        <dd>{issue.reason}</dd>
        <dt>終わりの条件</dt>
        <dd>{issue.done}</dd>
      </dl>
    </article>
  ));
}
