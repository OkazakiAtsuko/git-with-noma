import { useState } from 'react';
import type { CommandMiniwork } from '../episodes';
import type { Feedback } from '../player/playback';
import { FeedbackBox } from './FeedbackBox';

type Props = {
  work: CommandMiniwork;
  /** カード置き場に並べるカード */
  parts: string[];
  feedback: Feedback | null;
  onSubmit: (tokens: string[]) => void;
};

/**
 * コマンド組み立て。下のカード置き場のカードをクリックすると上の列に並び、
 * 並べたカードをクリックすると外れる。「実行」で確定する。
 * 問題が変わったら、親が key を変えて作り直す（並べたカードを消すため）。
 */
export function CommandBuilder({ work, parts: initialParts, feedback, onSubmit }: Props) {
  // 問題を始めたときのカード。正解して道の名前が変わっても、並べたカードはそのまま見せる
  const [parts] = useState(initialParts);
  // 並べたカード（parts の何番目か）
  const [chosen, setChosen] = useState<number[]>([]);
  const solved = feedback?.correct === true;

  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>

      <div className="command-line" aria-label="組み立てたコマンド">
        <span className="command-prompt">$</span>
        {chosen.length === 0 && <span className="command-placeholder">下のカードを順にクリックして並べよう</span>}
        {chosen.map((partIndex, i) => (
          <button
            key={`${partIndex}-${i}`}
            type="button"
            className="card card-placed"
            disabled={solved}
            title="クリックで外す"
            onClick={() => setChosen(chosen.filter((_, j) => j !== i))}
          >
            {parts[partIndex]}
          </button>
        ))}
      </div>

      <div className="card-pool" aria-label="カード置き場">
        {parts.map((part, partIndex) => (
          <button
            key={partIndex}
            type="button"
            className="card"
            disabled={solved || chosen.includes(partIndex)}
            onClick={() => setChosen([...chosen, partIndex])}
          >
            {part}
          </button>
        ))}
      </div>

      <div className="command-actions">
        <button type="button" disabled={solved || chosen.length === 0} onClick={() => setChosen([])}>
          クリア
        </button>
        <button
          type="button"
          className="run-button"
          disabled={solved || chosen.length === 0}
          onClick={() => onSubmit(chosen.map((i) => parts[i]))}
        >
          実行
        </button>
      </div>

      <FeedbackBox feedback={feedback} />
    </section>
  );
}
