import type { ReactNode, RefObject } from 'react';
import { SpeakerTag } from './SpeakerTag';

type Props = {
  /** 話し手の名前。地の文や、名前を出さない表示では null */
  speaker: string | null;
  /** 台詞の場面で、いま何行目か（1から）と、その場面の行数 */
  line?: { current: number; total: number };
  children: ReactNode;
  onNext: () => void;
  /** true なら「次へ」を押せない（4-4で、Resolve conflicts を押すのを待つあいだ） */
  disabled?: boolean;
  /** 「ログ」ボタンを押したとき。省略するとボタンを出さない（dev 用の確認ページ） */
  onOpenLog?: () => void;
  /** 「次へ」が押せない場面でバックログを閉じたときに、フォーカスを戻すため */
  logButtonRef?: RefObject<HTMLButtonElement | null>;
};

/** 台詞ウィンドウ。キャラ画像は使わず、名前だけを出す。「次へ」は Enter でも押せる（フォーカスを置く） */
export function DialogueWindow({
  speaker,
  line,
  children,
  onNext,
  disabled = false,
  onOpenLog,
  logButtonRef,
}: Props) {
  return (
    <div className="dialogue" onClick={disabled ? undefined : onNext}>
      <div className="dialogue-head">
        {speaker !== null && <SpeakerTag name={speaker} />}
        {line && (
          <div className="dialogue-line">
            line {line.current}/{line.total}
          </div>
        )}
        {onOpenLog && (
          <button
            type="button"
            className="log-button"
            ref={logButtonRef}
            aria-haspopup="dialog"
            onClick={(e) => {
              e.stopPropagation();
              onOpenLog();
            }}
          >
            ログ <kbd>L</kbd>
          </button>
        )}
      </div>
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
