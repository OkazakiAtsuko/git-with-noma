import { useEffect, useRef, useState } from 'react';
import type { Episode } from '../episodes';
import { TopicsPopup } from './TopicsPopup';

type Props = {
  episodes: Episode[];
  lastCleared: string | null;
  onSelect: (id: string) => void;
};

/** 話の状態の記号と文字（色だけで区別しない） */
const STATUS = {
  cleared: { mark: '✓', label: '済' },
  next: { mark: '◐', label: '途中' },
  todo: { mark: '○', label: '未' },
} as const;

/** 行にマウスかフォーカスが当たってから、ポップアップを出すまでの時間（ms） */
const POPUP_DELAY = 150;

/** 話の一覧。クリアした話に「済」、次に遊ぶ話に「途中」、その先の話に「未」をつける。試作ではどの話も選べる */
export function EpisodeList({ episodes, lastCleared, onSelect }: Props) {
  const lastIndex = lastCleared === null ? -1 : episodes.findIndex((e) => e.id === lastCleared);
  // ポップアップを出している話。同時に出すのは1つだけ
  const [openId, setOpenId] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const openLater = (id: string) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpenId(id), POPUP_DELAY);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setOpenId(null);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <div className="episode-list">
      <h1>ノマ、開発のお作法はじめました。</h1>
      <ul>
        {episodes.map((episode, i) => {
          const status = i <= lastIndex ? 'cleared' : i === lastIndex + 1 ? 'next' : 'todo';
          return (
            <EpisodeRow
              key={episode.id}
              episode={episode}
              status={status}
              open={openId === episode.id}
              onEnter={() => openLater(episode.id)}
              onLeave={close}
              onSelect={() => onSelect(episode.id)}
            />
          );
        })}
      </ul>
    </div>
  );
}

type RowProps = {
  episode: Episode;
  status: keyof typeof STATUS;
  /** ポップアップを出しているか */
  open: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onSelect: () => void;
};

/** 一覧の1行。topics が空の話では、ポップアップを出さない */
function EpisodeRow({ episode, status, open, onEnter, onLeave, onSelect }: RowProps) {
  const row = useRef<HTMLButtonElement>(null);
  const popupId = `topics-${episode.id}`;
  const hasTopics = episode.topics.length > 0;
  return (
    <li>
      <button
        type="button"
        ref={row}
        className={`episode-button is-${status}`}
        aria-describedby={hasTopics ? popupId : undefined}
        onClick={onSelect}
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
        onFocus={onEnter}
        onBlur={onLeave}
      >
        <span className="episode-id">{episode.id}</span>
        <span className="episode-title">{episode.title}</span>
        <span className={`badge badge-${status}`}>
          <span aria-hidden="true">{STATUS[status].mark}</span> {STATUS[status].label}
        </span>
      </button>
      {hasTopics && <TopicsPopup id={popupId} topics={episode.topics} open={open} rowRef={row} />}
    </li>
  );
}
