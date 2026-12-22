import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { Topic } from '../episodes';
import { fitsRight, placeBelow, placeRight } from './popupPosition';

type Props = {
  /** 行の aria-describedby で指す id */
  id: string;
  topics: Topic[];
  open: boolean;
  /** そばに出す行 */
  rowRef: RefObject<HTMLElement | null>;
};

/** 分類は色ではなく文字で示す */
const KIND_LABEL: Record<Topic['kind'], string> = { git: 'git', github: 'GitHub' };

/**
 * 話の一覧で、行にマウスかフォーカスが当たったときに出す、その話のコマンドと機能。
 * 閉じているあいだも hidden で置いておく（行の説明として、いつでも読み上げられるように）
 */
export function TopicsPopup({ id, topics, open, rowRef }: Props) {
  const popup = useRef<HTMLDivElement>(null);

  // 大きさは中身と文字サイズで変わるので、出してから測って置く。
  // 行の下に出すときは、行と同じ幅にして高さを抑える
  useLayoutEffect(() => {
    const el = popup.current;
    const rowEl = rowRef.current;
    if (!open || !el || !rowEl) return;
    const place = () => {
      const row = rowEl.getBoundingClientRect();
      const view = { width: document.documentElement.clientWidth, height: window.innerHeight };
      el.style.width = '';
      const right = fitsRight(row, el.offsetWidth, view);
      if (!right) el.style.width = `${row.width}px`;
      const size = { width: el.offsetWidth, height: el.offsetHeight };
      const { left, top } = (right ? placeRight : placeBelow)(row, size, view);
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    };
    place();
    window.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [open, rowRef]);

  return (
    <div className="topics-popup" role="tooltip" id={id} ref={popup} hidden={!open}>
      <p className="topics-heading">この話で出てくるもの</p>
      <ul>
        {topics.map((topic) => (
          <li key={topic.name}>
            <span className="topic-kind">{KIND_LABEL[topic.kind]}</span> <code className="topic-name">{topic.name}</code>{' '}
            <span className="topic-note">{topic.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
