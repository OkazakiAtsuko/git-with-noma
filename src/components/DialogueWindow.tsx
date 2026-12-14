import type { ReactNode } from 'react';

type Props = {
  /** 話し手の名前。地の文や、名前を出さない表示では null */
  speaker: string | null;
  children: ReactNode;
  onNext: () => void;
};

/** 台詞ウィンドウ。キャラ画像は使わず、名前だけを出す。「次へ」は Enter でも押せる（フォーカスを置く） */
export function DialogueWindow({ speaker, children, onNext }: Props) {
  return (
    <div className="dialogue" onClick={onNext}>
      {speaker !== null && <div className="dialogue-speaker">{speaker}</div>}
      <div className="dialogue-text">{children}</div>
      <button
        type="button"
        className="next-button"
        // 表示が変わるたびにフォーカスを置き直し、Enter で続けて進めるようにする
        ref={(el) => el?.focus()}
        onClick={(e) => {
          e.stopPropagation();
          onNext();
        }}
      >
        次へ ▶
      </button>
    </div>
  );
}
