import type { Feedback } from '../player/playback';

/** ミニワークの正解・不正解の表示 */
export function FeedbackBox({ feedback }: { feedback: Feedback | null }) {
  if (feedback === null) return null;
  // 採点しない仕分けの間違いは、カードごとのヒントだけ（全体の一言は出さない）
  if (!feedback.correct && feedback.message === '') return null;
  if (!feedback.correct) {
    return (
      <div className="feedback feedback-wrong" role="status">
        {feedback.message}
      </div>
    );
  }
  return (
    <div className="feedback feedback-correct" role="status">
      <div className="feedback-title">
        {feedback.sent
          ? '書けた！ 見本と見比べてみよう'
          : feedback.reviewed
            ? 'レビューできた！'
          : feedback.errorExpected
            ? '正解！ エラーが出ることを確かめられた'
            : '正解！'}
      </div>
      {feedback.explanation && <div>{feedback.explanation}</div>}
    </div>
  );
}
