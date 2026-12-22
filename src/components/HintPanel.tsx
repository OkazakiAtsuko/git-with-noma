import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';

type Props = {
  /** 段階の順（1〜3件） */
  hints: string[];
  onClose: () => void;
  /** 閉じたときにフォーカスを戻す先（ヒントボタン） */
  returnFocusRef: RefObject<HTMLButtonElement | null>;
};

/** `…` で囲んだ部分を、等幅のチップにする */
function HintText({ text }: { text: string }) {
  return text.split('`').map((part, i) =>
    i % 2 === 1 ? (
      <code key={i} className="hint-chip">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

/**
 * ミニワークのヒント。開くたびに1段階目から見せ、「もっとヒントを見る」で次の段階を下に足す。
 * 読むだけで、ミニワークの状態は変えない。Esc で閉じる処理は EpisodePlayer にある（一覧に戻る Esc と分けるため）
 */
export function HintPanel({ hints, onClose, returnFocusRef }: Props) {
  const [shown, setShown] = useState(1);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  /** パネルの外でマウスを押し始めたか。本文を選択したまま外で離したときに、閉じないようにする */
  const pressedOutside = useRef(false);

  useEffect(() => {
    const button = returnFocusRef.current;
    panel.current?.focus({ preventScroll: true });
    return () => button?.focus({ preventScroll: true });
  }, [returnFocusRef]);

  // 足したヒントが見えるようにする。最後まで出すと「もっとヒントを見る」が消えるので、フォーカスをパネルに置き直す
  useEffect(() => {
    if (shown === 1) return;
    list.current?.lastElementChild?.scrollIntoView?.({ block: 'nearest' });
    if (shown === hints.length) panel.current?.focus({ preventScroll: true });
  }, [shown, hints.length]);

  const trapFocus = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const buttons = [...panel.current!.querySelectorAll('button')];
    const current = buttons.findIndex((b) => b === document.activeElement);
    const next = e.shiftKey ? (current <= 0 ? buttons.length - 1 : current - 1) : (current + 1) % buttons.length;
    buttons[next].focus();
  };

  return (
    <div
      className="modal-overlay"
      data-testid="hint-overlay"
      onMouseDown={(e) => {
        pressedOutside.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedOutside.current && e.target === e.currentTarget) onClose();
      }}
    >
      {/* 本文などを押してもフォーカスがパネルの外へ出ないように、tabIndex を付ける */}
      <div
        className="modal hint-panel"
        role="dialog"
        aria-modal="true"
        aria-label="ヒント"
        tabIndex={-1}
        ref={panel}
        onKeyDown={trapFocus}
      >
        <div className="modal-head">
          <h2>ヒント</h2>
          <button type="button" aria-label="✕ 閉じる" onClick={onClose}>
            ✕
          </button>
        </div>
        <ol className="hint-list" ref={list} aria-live="polite">
          {hints.slice(0, shown).map((hint, i) => (
            <li key={i}>
              <div className="hint-step">
                ヒント {i + 1}/{hints.length}
              </div>
              <div>
                <HintText text={hint} />
              </div>
            </li>
          ))}
        </ol>
        <div className="hint-actions">
          {shown < hints.length && (
            <button type="button" onClick={() => setShown(shown + 1)}>
              もっとヒントを見る
            </button>
          )}
          <button type="button" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
