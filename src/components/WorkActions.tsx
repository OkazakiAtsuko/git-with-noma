import type { ReactNode } from 'react';

type Props = {
  /** 「ヒント」ボタン。ヒントのないミニワークでは null */
  hintButton?: ReactNode;
  /** そのミニワークの操作ボタン（クリア・実行・確認など）。ボタンのないミニワークでは省く */
  children?: ReactNode;
};

/** ミニワークの操作ボタンの並び。「ヒント」はいつも一番左に置く。並べるものがなければ、何も出さない */
export function WorkActions({ hintButton, children }: Props) {
  if (!hintButton && !children) return null;
  return (
    <div className="command-actions">
      {hintButton}
      {children}
    </div>
  );
}
