import { useState } from 'react';
import { STAGE_BACKGROUND } from '../config/stage';
import { CHARACTER_IMAGES } from '../episodes/characters';
import { CastStage } from './CastStage';
import { DialogueWindow } from './DialogueWindow';

/**
 * dev 用の立ち絵の確認ページ（npm run dev のときだけ開ける）。
 *   ?dev=cast                              … 野間・土井・上司・営業の4人
 *   ?dev=cast&cast=野間,土井,-,上司          … 枠ごとに指定（- は立たせない）
 * 話し手のボタンで、上がる・暗くなる切り替えを確かめる。
 */
export function CastDemo({ param }: { param: string | null }) {
  const names = (param ?? '野間,土井,上司,営業').split(',').map((n) => n.trim());
  const cast = [0, 1, 2, 3].map((i) => {
    const name = names[i];
    return name && name !== '-' && name in CHARACTER_IMAGES ? name : null;
  });
  const unknown = names.filter((n) => n && n !== '-' && !(n in CHARACTER_IMAGES));
  const [slot, setSlot] = useState<number | null>(0);

  return (
    <div className="player">
      <header className="player-header">
        <h1>dev：立ち絵の確認</h1>
        <div className="cast-demo-buttons">
          {cast.map((name, i) => (
            <button key={i} type="button" disabled={name === null} aria-pressed={slot === i} onClick={() => setSlot(i)}>
              枠{i + 1}：{name ?? 'なし'}
            </button>
          ))}
          <button type="button" aria-pressed={slot === null} onClick={() => setSlot(null)}>
            地の文
          </button>
        </div>
      </header>
      <main className="stage" style={{ backgroundImage: `url("${STAGE_BACKGROUND}")` }}>
        <CastStage cast={cast} speakingSlot={slot} />
        <DialogueWindow
          speaker={slot === null ? null : cast[slot]}
          onNext={() => setSlot((s) => (s === null ? 0 : s === 3 ? null : s + 1))}
        >
          {slot === null ? '（地の文のときは、全員が暗くなり、誰も上がらない）' : `（枠${slot + 1}の${cast[slot]}が話している）`}
          {unknown.length > 0 && `\n対応表にない名前：${unknown.join('、')}`}
        </DialogueWindow>
      </main>
      <aside className="panels">
        <p>対応表の名前：{Object.keys(CHARACTER_IMAGES).join('、')}</p>
      </aside>
    </div>
  );
}
