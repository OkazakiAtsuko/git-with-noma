import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { FONT_SCALES, labelOf } from '../player/fontScale';
import type { FontScale } from '../player/fontScale';

type Props = {
  value: FontScale;
  onChange: (value: FontScale) => void;
};

/** 文字サイズのボタンと選択メニュー。会話ボックスの中に置くので、クリックとキー操作を外に伝えない */
export function FontSizeControl({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  // 会話ボックスは画面の下端にあるので、メニューは上に開く。
  // 会話ボックスが高くて上に収まらないとき（ノートの表示など）だけ、下に開く
  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;
    const areaTop = trigger.current.closest('.stage')?.getBoundingClientRect().top ?? 0;
    const space = trigger.current.getBoundingClientRect().top - areaTop;
    setBelow(space < menu.current.offsetHeight + 8);
  }, [open]);

  // 開いたら今の段階に、閉じたらボタンにフォーカスを置く。
  // 選ぶと会話ボックスが「次へ」にフォーカスを置き直すので、そのあと（effect）で戻す
  useEffect(() => {
    if (!open) return;
    const button = trigger.current;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    return () => button?.focus();
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    // Esc で一覧に戻ったり、L でバックログが開いたりしないようにする
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = [...menu.current!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const current = items.findIndex((item) => item === document.activeElement);
      items[(current + step + items.length) % items.length].focus();
    }
  };

  return (
    <div className="font-size" onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        文字 {labelOf(value)}
      </button>
      {open && (
        <>
          {/* メニューの外を押したときは閉じるだけにして、下の「次へ」などは動かさない */}
          <div
            className="font-size-backdrop"
            data-testid="font-size-backdrop"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpen(false)}
          />
          <div
            className={`font-size-menu${below ? ' is-below' : ''}`}
            role="menu"
            aria-label="文字サイズ"
            ref={menu}
            tabIndex={-1}
          >
            {FONT_SCALES.map(({ name, label }) => (
              <button
                key={name}
                type="button"
                role="menuitemradio"
                aria-checked={name === value}
                tabIndex={-1}
                onClick={() => {
                  onChange(name);
                  setOpen(false);
                }}
              >
                <span className="font-size-mark" aria-hidden="true">
                  {name === value && '✓'}
                </span>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
