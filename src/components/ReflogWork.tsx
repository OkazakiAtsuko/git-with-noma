import type { ReactNode } from 'react';
import type { ReflogMiniwork } from '../episodes';
import type { Feedback } from '../player/playback';
import type { ReflogEntry } from '../simulator';
import { FeedbackBox } from './FeedbackBox';
import { WorkActions } from './WorkActions';

type Props = {
  work: ReflogMiniwork;
  /** いまの状態の記録（新しい順。git reflog と同じ並び） */
  reflog: ReflogEntry[];
  feedback: Feedback | null;
  onSelect: (line: number) => void;
  /** 「ヒント」ボタン（ヒントがないときは null） */
  hintButton?: ReactNode;
};

/**
 * reflog の行を選ぶ（5-7①）。行は git reflog の出力と同じ書き方。
 * 正解したら、行の横に説明（捨てたかったもの／必要だったもの）を出す
 */
export function ReflogWork({ work, reflog, feedback, onSelect, hintButton }: Props) {
  const solved = feedback?.correct === true;
  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>
      <div className="reflog-lines" role="list" aria-label="記録（reflog）">
        {reflog.map(({ commitId, message }, n) => {
          const note = solved ? work.notes.find((x) => x.line === n)?.text : undefined;
          return (
            <button
              key={n}
              type="button"
              role="listitem"
              className={`reflog-line${solved && n === work.answer ? ' is-answer' : ''}`}
              data-testid="reflog-line"
              disabled={solved}
              onClick={() => onSelect(n)}
            >
              <code>{`${commitId} HEAD@{${n}}: ${message}`}</code>
              {note && <span className="reflog-note">← {note}</span>}
            </button>
          );
        })}
      </div>
      <WorkActions hintButton={hintButton} />
      <FeedbackBox feedback={feedback} />
    </section>
  );
}
