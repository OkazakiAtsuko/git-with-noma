import type { Episode } from '../episodes';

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

/** 話の一覧。クリアした話に「済」、次に遊ぶ話に「途中」、その先の話に「未」をつける。試作ではどの話も選べる */
export function EpisodeList({ episodes, lastCleared, onSelect }: Props) {
  const lastIndex = lastCleared === null ? -1 : episodes.findIndex((e) => e.id === lastCleared);
  return (
    <div className="episode-list">
      <h1>ノマ、開発のお作法はじめました。</h1>
      <ul>
        {episodes.map((episode, i) => {
          const status = i <= lastIndex ? 'cleared' : i === lastIndex + 1 ? 'next' : 'todo';
          return (
            <li key={episode.id}>
              <button type="button" className={`episode-button is-${status}`} onClick={() => onSelect(episode.id)}>
                <span className="episode-id">{episode.id}</span>
                <span className="episode-title">{episode.title}</span>
                <span className={`badge badge-${status}`}>
                  <span aria-hidden="true">{STATUS[status].mark}</span> {STATUS[status].label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
