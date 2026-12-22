import { useState } from 'react';
import type { ReactNode } from 'react';
import type { OrderMiniwork } from '../episodes';
import type { Feedback } from '../player/playback';
import { FeedbackBox } from './FeedbackBox';
import { WorkActions } from './WorkActions';

type Props = {
  work: OrderMiniwork;
  /** 最初の並び（ばらばらにしたもの） */
  initialOrder: string[];
  feedback: Feedback | null;
  onSubmit: (order: string[]) => void;
  /** 「ヒント」ボタン（ヒントがないときは null） */
  hintButton?: ReactNode;
};

/**
 * 並べ替え（5-4）。カードの横の ↑ ↓ で1つずつ動かし、「確認」で答え合わせをする。
 * 問題が変わったら、親が key を変えて作り直す
 */
export function OrderWork({ work, initialOrder, feedback, onSubmit, hintButton }: Props) {
  const [order, setOrder] = useState(initialOrder);
  const solved = feedback?.correct === true;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length) return;
    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    setOrder(next);
  };

  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>
      <ol className="order-list">
        {order.map((card, i) => (
          <li key={card} className="order-card" data-testid="order-card">
            <span className="order-number">{i + 1}</span>
            <span className="order-text">{card}</span>
            <span className="order-buttons">
              <button type="button" aria-label={`${card} を上へ`} disabled={solved || i === 0} onClick={() => move(i, i - 1)}>
                ↑
              </button>
              <button
                type="button"
                aria-label={`${card} を下へ`}
                disabled={solved || i === order.length - 1}
                onClick={() => move(i, i + 1)}
              >
                ↓
              </button>
            </span>
          </li>
        ))}
      </ol>
      <WorkActions hintButton={hintButton}>
        <button type="button" className="run-button" disabled={solved} onClick={() => onSubmit(order)}>
          確認
        </button>
      </WorkActions>
      <FeedbackBox feedback={feedback} />
    </section>
  );
}
