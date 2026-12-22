import { useEffect, useRef } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import type { BacklogEntry } from '../player/backlog';
import { SpeakerTag } from './SpeakerTag';

type Props = {
  /** 古い順 */
  entries: BacklogEntry[];
  onClose: () => void;
  /** 「次へ」が押せない場面で閉じたときに、フォーカスを戻す先（ログボタン） */
  fallbackFocusRef: RefObject<HTMLButtonElement | null>;
};

/** バックログ。読むだけで、物語は動かさない。Esc で閉じる処理は EpisodePlayer にある（一覧に戻る Esc と分けるため） */
export function BacklogPanel({ entries, onClose, fallbackFocusRef }: Props) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** パネルの外でマウスを押し始めたか。本文を選択したまま外で離したときに、閉じないようにする */
  const pressedOutside = useRef(false);

  useEffect(() => {
    const fallback = fallbackFocusRef.current;
    if (list.current) {
      list.current.scrollTop = list.current.scrollHeight;
      // ✕ ではなくログに置く。すぐ矢印キーで読めて、Enter を押しても何も起きない
      list.current.focus({ preventScroll: true });
    }
    return () => {
      // 閉じると、会話ボックスが「次へ」にフォーカスを置き直す。「次へ」が押せず、どこにもないときだけログボタンに戻す
      if (document.activeElement === document.body) fallback?.focus({ preventScroll: true });
    };
  }, [fallbackFocusRef]);

  // フォーカスできるのは ✕ とログの2つだけなので、Tab でも Shift+Tab でも、もう片方へ移す
  const trapFocus = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const target = document.activeElement === closeButton.current ? list.current : closeButton.current;
    target?.focus();
  };

  return (
    <div
      className="modal-overlay"
      data-testid="backlog-overlay"
      onMouseDown={(e) => {
        pressedOutside.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedOutside.current && e.target === e.currentTarget) onClose();
      }}
    >
      {/* 見出しなどを押してもフォーカスがパネルの外へ出ないように、tabIndex を付ける */}
      <div
        className="modal backlog"
        role="dialog"
        aria-modal="true"
        aria-label="バックログ"
        tabIndex={-1}
        onKeyDown={trapFocus}
      >
        <div className="modal-head">
          <h2>バックログ</h2>
          <button type="button" ref={closeButton} aria-label="閉じる" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="backlog-list" ref={list} role="group" aria-label="これまでのセリフ" tabIndex={0}>
          {entries.map((entry, i) =>
            entry.kind === 'divider' ? (
              <div key={i} className="backlog-divider">
                {entry.text}
              </div>
            ) : (
              <div key={i} className={`backlog-line${entry.speaker === null ? ' is-narration' : ''}`}>
                {entry.speaker !== null && <SpeakerTag name={entry.speaker} />}
                <div className="backlog-text">{entry.text}</div>
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
