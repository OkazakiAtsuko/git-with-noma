import type { ReactNode } from 'react';
import type { ChoiceMiniwork } from '../episodes';
import type { Feedback } from '../player/playback';
import { FeedbackBox } from './FeedbackBox';
import { WorkActions } from './WorkActions';

type Props = {
  work: ChoiceMiniwork;
  /** 画面に並べる選択肢の順（並べ替えたとき）。省略すると、データに書いた順 */
  order?: string[] | null;
  /** 正解の選択肢（グラフを並べる問題では、正解のグラフがある側）。正解したあとに印を付ける */
  correctOption?: string;
  feedback: Feedback | null;
  onAnswer: (option: string) => void;
  /** 「ヒント」ボタン（ヒントがないときは null） */
  hintButton?: ReactNode;
};

/** 選択のミニワーク */
export function ChoiceWork({ work, order, correctOption = work.answer, feedback, onAnswer, hintButton }: Props) {
  const solved = feedback?.correct === true;
  const options = order ?? work.options;
  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>
      <div className="choice-options">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={`choice-option${solved && option === correctOption ? ' is-answer' : ''}`}
            disabled={solved}
            onClick={() => onAnswer(option)}
          >
            {option}
          </button>
        ))}
      </div>
      <WorkActions hintButton={hintButton} />
      <FeedbackBox feedback={feedback} />
    </section>
  );
}
