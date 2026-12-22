import type { ReactNode, RefObject } from 'react';
import { DEFAULT_FONT_SCALE } from '../player/fontScale';
import type { FontScale } from '../player/fontScale';
import { FontSizeControl } from './FontSizeControl';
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
  fontScale?: FontScale;
  /** 省略すると、文字サイズのボタンを出さない（dev 用の確認ページ） */
  onFontScaleChange?: (value: FontScale) => void;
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
  fontScale = DEFAULT_FONT_SCALE,
  onFontScaleChange,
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
        <div className="dialogue-tools">
          {onOpenLog && (
            <button
              type="button"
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
          {onFontScaleChange && <FontSizeControl value={fontScale} onChange={onFontScaleChange} />}
        </div>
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
