import type { Episode } from '../episodes';

type Props = {
  episodes: Episode[];
  lastCleared: string | null;
  onSelect: (id: string) => void;
};

/** 話の一覧。クリアした話に「済」、次に遊ぶ話に「つづき」をつける。試作ではどの話も選べる */
export function EpisodeList({ episodes, lastCleared, onSelect }: Props) {
  const lastIndex = lastCleared === null ? -1 : episodes.findIndex((e) => e.id === lastCleared);
  return (
    <div className="episode-list">
      <h1>ノマ、開発のお作法はじめました。</h1>
      <p className="subtitle">試作版：1章の8話と、2章から2話</p>
      <ul>
        {episodes.map((episode, i) => (
          <li key={episode.id}>
            <button type="button" className="episode-button" onClick={() => onSelect(episode.id)}>
              <span className="episode-id">{episode.id}</span>
              <span className="episode-title">{episode.title}</span>
              {i <= lastIndex && <span className="badge badge-cleared">済</span>}
              {i === lastIndex + 1 && <span className="badge badge-next">つづき</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
