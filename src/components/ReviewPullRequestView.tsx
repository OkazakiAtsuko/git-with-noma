import { useState } from 'react';
import type { ReviewFile, ReviewPullRequest } from '../episodes';
import { PullRequestDirection } from './PullRequestView';

type Props = {
  review: ReviewPullRequest;
  /** 目立たせる項目の id（仕分けのカードを押したとき）。なければ null */
  focus: string | null;
};

const MARK = { same: ' ', added: '+', removed: '−' } as const;

/** 変更されたファイル1つ。ファイル名を押すと、差分（追加は青、削除は橙）を開く */
function FileDiff({ file, open, onToggle }: { file: ReviewFile; open: boolean; onToggle: () => void }) {
  const added = file.lines.filter((l) => l.type === 'added').length;
  const removed = file.lines.filter((l) => l.type === 'removed').length;
  return (
    <div className="review-file">
      <button type="button" className="review-file-name" aria-expanded={open} onClick={onToggle}>
        {open ? '▼' : '▶'} 📄 {file.path}
        <span className="review-file-count">
          <span className="diff-added-count">+{added}</span> <span className="diff-removed-count">−{removed}</span>
        </span>
      </button>
      {open && (
        <pre className="review-diff" data-testid="review-diff" aria-label={`${file.path} の差分`}>
          {file.lines.map((line, i) => (
            <div key={i} className={`diff-line diff-${line.type}`}>
              <span className="diff-mark">{MARK[line.type]}</span>
              {line.text}
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}

/**
 * レビューする側から見るプルリクエスト（6-1）。話データだけで描く（シミュレーターの状態は使わない）。
 * 見た目は3・4章のプルリクエスト画面に合わせ、項目ごとに id を付けて、仕分けのカードから目立たせられるようにする
 */
export function ReviewPullRequestView({ review, focus }: Props) {
  // ファイルごとの開き閉じ。押していないファイルは、カードで目立たせているあいだだけ開く
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const item = (id: string) => ({
    'data-review-item': id,
    className: `review-item${focus === id ? ' is-focused' : ''}`,
  });

  return (
    <div className="pr review-pr" data-testid="review-pr">
      <h4>
        <span className="pr-state pr-state-open">Open</span> {review.title} <span className="review-number">#{review.number}</span>
      </h4>
      <div className="pr-reviewer">作った人：{review.author}　レビューする人：君</div>
      <PullRequestDirection into={review.into} from={review.from} />
      <dl className="review-items">
        <div {...item('branch')}>
          <dt>道の名前</dt>
          <dd>
            <code>{review.from}</code>
          </dd>
        </div>
        <div {...item('into')}>
          <dt>合体先</dt>
          <dd>
            <code>{review.into}</code>（プルリクエスト経由）
          </dd>
        </div>
      </dl>

      <h5 className="review-heading">コミット</h5>
      <ul className="review-commits">
        {review.commits.map((c, i) => (
          <li key={c.id} {...item(`commit-${i}`)}>
            ● {c.message} <code>{c.id}</code>
          </li>
        ))}
      </ul>

      <h5 className="review-heading">説明欄</h5>
      <div {...item('description')}>
        <div className="pr-description">{review.description}</div>
      </div>
      <div {...item('checks')}>
        <div className="review-checks-title">確認した画面</div>
        <ul className="review-checks">
          {review.checks.map((c) => (
            <li key={c.label}>
              {c.checked ? '☑' : '☐'} {c.label}
            </li>
          ))}
        </ul>
      </div>

      <h5 className="review-heading">変更されたファイル（{review.files.length}）</h5>
      {review.files.map((file) => {
        const id = `file-${file.path}`;
        const isOpen = open[file.path] ?? focus === id;
        return (
          <div key={file.path} {...item(id)}>
            <FileDiff file={file} open={isOpen} onToggle={() => setOpen({ ...open, [file.path]: !isOpen })} />
          </div>
        );
      })}
    </div>
  );
}
