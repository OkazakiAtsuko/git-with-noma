import type { ChoiceMiniwork } from '../episodes';
import type { Feedback } from '../player/playback';
import { FeedbackBox } from './FeedbackBox';

type Props = {
  work: ChoiceMiniwork;
  feedback: Feedback | null;
  onAnswer: (option: string) => void;
};

/** 選択のミニワーク */
export function ChoiceWork({ work, feedback, onAnswer }: Props) {
  const solved = feedback?.correct === true;
  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>
      <div className="choice-options">
        {work.options.map((option) => (
          <button
            key={option}
            type="button"
            className={`choice-option${solved && option === work.answer ? ' is-answer' : ''}`}
            disabled={solved}
            onClick={() => onAnswer(option)}
          >
            {option}
          </button>
        ))}
      </div>
      <FeedbackBox feedback={feedback} />
    </section>
  );
}
