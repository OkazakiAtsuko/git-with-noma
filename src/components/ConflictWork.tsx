import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ConflictMiniwork } from '../episodes';
import type { ConflictProgress, ConflictView, Feedback } from '../player/playback';
import { renderConflict, resolveParts } from '../simulator';
import { FeedbackBox } from './FeedbackBox';
import { WorkActions } from './WorkActions';

type Props = {
  work: ConflictMiniwork;
  /** 衝突したファイルの中身と記号のラベル。始めたときのものを使う（github は Commit merge のあと null になる） */
  view: ConflictView | null;
  /** local のとき、今いる道の名前（「今いる道（main）」と見せる） */
  head: string;
  progress: ConflictProgress | null;
  feedback: Feedback | null;
  onChoose: (choice: ConflictMiniwork['answer']) => void;
  /** local は「決定」、github は「Mark as resolved」 */
  onConfirm: () => void;
  /** github の「Commit merge」 */
  onCommitMerge: () => void;
  /** 「ヒント」ボタン（ヒントがないときは null） */
  hintButton?: ReactNode;
};

/**
 * 競合解決。ファイル名、両側の内容、結果のプレビュー、残す側のボタンを出す。
 * local（4-2）は手元のエディタ風で、記号は HEAD と道の名前、上が今いる道。
 * github（4-4）は GitHub の Resolve conflicts の画面風で、記号は道の名前、上がプルリクエストの道。
 * ボタンを押すとプレビューに結果が出る。正解かどうかの判定と、確定は playback が行う。
 * 問題が変わったら、親が key を変えて作り直す。
 */
export function ConflictWork({ work, view: initialView, head, progress, feedback, onChoose, onConfirm, onCommitMerge, hintButton }: Props) {
  // Commit merge のあとは衝突がなくなるので、始めたときの中身を持っておく
  const [kept] = useState(initialView);
  if (!kept) throw new Error(`${work.id}: ${work.file} は衝突していません`);
  const view = kept;
  const solved = feedback?.correct === true;
  const marked = progress?.marked === true;
  const choice = progress?.choice ?? null;
  const github = work.style === 'github';

  const conflicts = view.parts.flatMap((p) => (p.type === 'conflict' ? [p] : []));
  const sides = [
    { mark: `<<<<<<< ${view.labels.top}`, name: github ? view.labels.top : `今いる道（${head}）`, lines: conflicts.flatMap((p) => p.ours) },
    { mark: `>>>>>>> ${view.labels.bottom}`, name: github ? view.labels.bottom : `取り込もうとした道（${view.labels.bottom}）`, lines: conflicts.flatMap((p) => p.theirs) },
  ];
  const preview = choice === null ? renderConflict(view.parts, view.labels) : resolveParts(view.parts, choice);

  return (
    <section className={`miniwork conflict conflict-${work.style}`} data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>

      {github && (
        <div className="conflict-github-header">
          Resolving conflicts between <code>{view.labels.top}</code> and <code>{view.labels.bottom}</code>
        </div>
      )}
      <div className="conflict-file">📄 {work.file}</div>

      <div className="conflict-sides">
        {sides.map((side, i) => (
          <div key={side.mark} className="conflict-side" data-testid={`conflict-side-${i === 0 ? 'top' : 'bottom'}`}>
            <div className="conflict-side-title">
              {i === 0 ? '上' : '下'}：{side.name}
            </div>
            <pre className="conflict-side-lines">{side.lines.join('\n')}</pre>
          </div>
        ))}
      </div>

      <div className="conflict-buttons">
        {work.options.map((o) => (
          <button
            key={o.choice}
            type="button"
            className={`choice-option${choice === o.choice ? ' is-selected' : ''}`}
            aria-pressed={choice === o.choice}
            disabled={solved || marked}
            onClick={() => onChoose(o.choice)}
          >
            {o.label}
          </button>
        ))}
      </div>

      <div className="conflict-preview-title">結果のプレビュー</div>
      <pre className="conflict-preview" data-testid="conflict-preview">
        {preview}
      </pre>

      <WorkActions hintButton={hintButton}>
        {github ? (
          <>
            <button type="button" disabled={solved || marked} onClick={onConfirm}>
              {marked ? '✓ Resolved' : 'Mark as resolved'}
            </button>
            <button type="button" className="run-button" disabled={solved || !marked} onClick={onCommitMerge}>
              Commit merge
            </button>
          </>
        ) : (
          <button type="button" className="run-button" disabled={solved} onClick={onConfirm}>
            決定
          </button>
        )}
      </WorkActions>

      <FeedbackBox feedback={feedback} />
    </section>
  );
}
