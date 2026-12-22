import { useCallback, useLayoutEffect, useState } from 'react';
import { CastDemo } from './components/CastDemo';
import { EpisodeList } from './components/EpisodeList';
import { EpisodePlayer } from './components/EpisodePlayer';
import { episodes } from './episodes';
import { loadFontScale, rootFontSize, saveFontScale } from './player/fontScale';
import type { FontScale } from './player/fontScale';
import { loadLastCleared, saveCleared } from './player/progress';

const order = episodes.map((e) => e.id);

const params = new URLSearchParams(window.location.search);
/** dev 用の確認ページ（npm run dev のときだけ）。例：?dev=cast&cast=野間,土井,上司,営業 */
const devPage = import.meta.env.DEV ? params.get('dev') : null;

export default function App() {
  if (devPage === 'cast') return <CastDemo param={params.get('cast')} />;
  return <Game />;
}

function Game() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [lastCleared, setLastCleared] = useState(() => loadLastCleared(order));
  const [fontScale, setFontScale] = useState(loadFontScale);

  // 文字サイズは CSS で rem にしてあるので、<html> の font-size を変えると画面全体に効く
  useLayoutEffect(() => {
    document.documentElement.style.fontSize = rootFontSize(fontScale);
  }, [fontScale]);

  const onFontScaleChange = useCallback((next: FontScale) => {
    setFontScale(next);
    saveFontScale(next);
  }, []);

  const onCleared = useCallback((id: string) => setLastCleared(saveCleared(id, order)), []);

  const index = playing === null ? -1 : order.indexOf(playing);
  if (index < 0) {
    return <EpisodeList episodes={episodes} lastCleared={lastCleared} onSelect={setPlaying} />;
  }
  return (
    <EpisodePlayer
      // 話が変わったら最初から再生し直す
      key={playing}
      episode={episodes[index]}
      nextEpisode={episodes[index + 1] ?? null}
      onCleared={onCleared}
      onExit={() => setPlaying(null)}
      onNext={setPlaying}
      fontScale={fontScale}
      onFontScaleChange={onFontScaleChange}
    />
  );
}
