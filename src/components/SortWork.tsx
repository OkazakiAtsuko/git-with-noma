import { useState } from 'react';
import type { DragEvent, ReactNode } from 'react';
import type { SortMiniwork } from '../episodes';
import type { Feedback } from '../player/playback';
import { FeedbackBox } from './FeedbackBox';
import { WorkActions } from './WorkActions';

type Props = {
  work: SortMiniwork;
  feedback: Feedback | null;
  onSubmit: (placements: (string | null)[]) => void;
  /** カードを押したとき、そのカードの target（レビューするプルリクエストの項目）を渡す（6-1） */
  onFocusCard?: (target: string) => void;
  /** 「ヒント」ボタン（ヒントがないときは null） */
  hintButton?: ReactNode;
};

/** 並びをばらばらにした、新しい配列（Fisher–Yates） */
function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * 仕分け。カードをドラッグして枠に入れ、全部入れ終えたら「確認」で答え合わせをする。
 * 確認すると、カードごとに正解かどうかと解説が出る。正解のカードは動かせなくなり、違ったカードだけを入れ直す。
 * 問題が変わったら、親が key を変えて作り直す（入れたカードを戻すため）。
 */
export function SortWork({ work, feedback, onSubmit, onFocusCard, hintButton }: Props) {
  // カードごとの、いま入れている枠（まだなら null）
  const [placements, setPlacements] = useState<(string | null)[]>(() => work.cards.map(() => null));
  // カードを見せる順（cards の何番目か）。shuffle なら、始めるたびにばらばらにする
  const [order] = useState(() => {
    const indexes = work.cards.map((_, i) => i);
    return work.shuffle ? shuffled(indexes) : indexes;
  });
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);

  /** 答え合わせの結果。確認したあとで動かしたカードの結果は、もう出さない */
  const resultOf = (i: number) => {
    const result = feedback?.sort?.[i];
    return result && result.bin === placements[i] ? result : null;
  };

  const moveTo = (bin: string | null) => {
    if (dragging !== null) setPlacements(placements.map((p, i) => (i === dragging ? bin : p)));
    setDragging(null);
    setOver(null);
  };

  /** カードを置ける場所（枠か、カード置き場）に付ける属性 */
  const dropArea = (bin: string | null) => ({
    onDragOver: (e: DragEvent) => {
      e.preventDefault(); // これがないと drop できない
      setOver(bin);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      moveTo(bin);
    },
  });

  const cardsIn = (bin: string | null) =>
    order.map((i) => {
      const card = work.cards[i];
      if (placements[i] !== bin) return null;
      const result = resultOf(i);
      const locked = result?.correct === true;
      const mark = result === null ? '' : result.correct ? ' is-correct' : ' is-wrong';
      return (
        <div
          key={i}
          className={`sort-card${mark}${locked ? ' is-locked' : ''}`}
          data-testid="sort-card"
          draggable={!locked}
          onDragStart={(e) => {
            e.dataTransfer?.setData('text/plain', card.text); // Firefox はデータがないとドラッグできない
            setDragging(i);
          }}
          onDragEnd={() => {
            setDragging(null);
            setOver(null);
          }}
          onClick={card.target && onFocusCard ? () => onFocusCard(card.target!) : undefined}
        >
          <div className="sort-card-text">
            {result && !work.ungraded && <span className="sort-card-mark">{result.correct ? '✔ OK ' : '✖ '}</span>}
            {card.text}
          </div>
          {card.note && <div className="sort-card-note">{card.note}</div>}
          {result && (
            // 間違えた枠に合わせたヒントがあれば、解説の代わりに出す（解説は、正しい枠に入れたときに出る）
            <div className={result.hint ? 'sort-card-hint' : 'sort-card-explanation'}>
              {result.hint ?? card.explanation}
              {result.related && `（関連する話：${result.related}）`}
            </div>
          )}
        </div>
      );
    });

  const allPlaced = placements.every((p) => p !== null);
  // 違ったカードを1枚も動かしていないうちは、もう一度確認しても同じ結果になる
  const alreadyChecked = feedback?.sort !== undefined && work.cards.every((_, i) => resultOf(i) !== null);

  return (
    <section className="miniwork" data-testid="miniwork" data-id={work.id}>
      <h2 className="miniwork-prompt">{work.prompt}</h2>

      {!allPlaced && (
        <div className="sort-pool" aria-label="カード置き場" {...dropArea(null)}>
          {cardsIn(null)}
        </div>
      )}

      <div className="sort-bins">
        {work.bins.map((bin) => (
          <div
            key={bin}
            className={`sort-bin${dragging !== null && over === bin ? ' is-over' : ''}`}
            role="group"
            aria-label={bin}
            {...dropArea(bin)}
          >
            <h3>{bin}</h3>
            {cardsIn(bin)}
          </div>
        ))}
      </div>

      <WorkActions hintButton={hintButton}>
        <button
          type="button"
          className="run-button"
          disabled={!allPlaced || alreadyChecked}
          onClick={() => onSubmit(placements)}
        >
          確認
        </button>
        {!allPlaced && <span className="sort-hint">カードをドラッグして、全部を枠に入れよう</span>}
      </WorkActions>

      <FeedbackBox feedback={feedback} />

      {feedback?.correct && work.ungraded && (
        <div className="review-summary" data-testid="review-summary">
          <h3>解説と、関連する話</h3>
          <table>
            <tbody>
              {work.cards.map((card) => (
                <tr key={card.text}>
                  <th>{card.text}</th>
                  <td>{card.answer}</td>
                  <td>{card.explanation}</td>
                  <td>{card.related}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {work.cards.some((c) => c.comment) && (
            <>
              <h3>見本のコメント</h3>
              <ul className="review-comments">
                {work.cards.flatMap((card) =>
                  card.comment
                    ? [
                        <li key={card.text} className="pr-comment" data-testid="review-comment">
                          <div className="pr-author">{card.comment.author}</div>
                          <div className="review-comment-target">{card.text}</div>
                          <div>{card.comment.text}</div>
                        </li>,
                      ]
                    : [],
                )}
              </ul>
            </>
          )}
        </div>
      )}

      {feedback?.correct && work.listAfter && (
        <figure className="file-snippet" data-testid="sort-list-after">
          <figcaption>{work.listAfter.title}</figcaption>
          <pre>
            {work.cards
              .filter((c) => c.answer === work.listAfter!.bin)
              .map((c) => c.text)
              .join('\n')}
          </pre>
        </figure>
      )}
    </section>
  );
}
