import type { ReactNode } from 'react';

type Props = {
  /** 話し手の名前。地の文や、名前を出さない表示では null */
  speaker: string | null;
  /** 台詞の場面で、いま何行目か（1から）と、その場面の行数 */
  line?: { current: number; total: number };
  children: ReactNode;
  onNext: () => void;
  /** true なら「次へ」を押せない（4-4で、Resolve conflicts を押すのを待つあいだ） */
  disabled?: boolean;
};

/** 台詞ウィンドウ。キャラ画像は使わず、名前だけを出す。「次へ」は Enter でも押せる（フォーカスを置く） */
export function DialogueWindow({ speaker, line, children, onNext, disabled = false }: Props) {
  return (
    <div className="dialogue" onClick={disabled ? undefined : onNext}>
      {(speaker !== null || line) && (
        <div className="dialogue-head">
          {speaker !== null && <div className="dialogue-speaker">{speaker}</div>}
          {line && (
            <div className="dialogue-line">
              line {line.current}/{line.total}
            </div>
          )}
        </div>
      )}
      <div className="dialogue-text">{children}</div>
      <button
        type="button"
        className="next-button"
        disabled={disabled}
        // 表示が変わるたびにフォーカスを置き直し、Enter で続けて進めるようにする
        ref={(el) => el?.focus()}
        onClick={(e) => {
          e.stopPropagation();
          onNext();
        }}
      >
        次へ <kbd>Enter ↵</kbd>
      </button>
    </div>
  );
}
