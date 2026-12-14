import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { boxHeight, boxWidth, characterImage } from '../episodes/characters';
import { DIM_FILTER, SPEAK_LIFT, TRANSITION, castScale } from '../player/castLayout';

type Props = {
  /** 枠1〜枠4（左から）に立たせるキャラ名。立たせない枠は null。dev 用の確認ページでは対応表のどの名前も使える */
  cast: readonly (string | null)[];
  /** 話しているキャラの枠（0〜3）。null なら全員を暗くして誰も上げない */
  speakingSlot: number | null;
};

/** 立ち絵エリア。横に4等分した枠1〜枠4に、キャラを中央・足元をそろえて立たせる */
export function CastStage({ cast, speakingSlot }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = castScale(size.width / 4, size.height);

  return (
    <div className="cast-stage" ref={area} data-testid="cast-stage">
      {cast.map((name, slot) => {
        const image = name === null ? undefined : characterImage(name);
        const speaking = slot === speakingSlot;
        return (
          <div key={slot} className="cast-frame" data-testid={`cast-frame-${slot + 1}`}>
            {name !== null && image && (
              <div
                className="cast-figure"
                data-name={name}
                data-speaking={speaking}
                style={
                  {
                    width: boxWidth(image) * scale,
                    height: boxHeight(image) * scale,
                    transform: speaking ? `translateY(-${SPEAK_LIFT}px)` : 'none',
                    filter: speaking ? 'none' : DIM_FILTER,
                    transition: `transform ${TRANSITION}, filter ${TRANSITION}`,
                  } satisfies CSSProperties
                }
              >
                <img
                  src={import.meta.env.BASE_URL + image.file}
                  alt={name}
                  draggable={false}
                  style={{
                    width: image.width * scale,
                    height: image.height * scale,
                    left: -image.box.left * scale,
                    top: -image.box.top * scale,
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
