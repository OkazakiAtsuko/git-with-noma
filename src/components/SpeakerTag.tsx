/** 話者タグ。会話ボックスとバックログで使う */
export function SpeakerTag({ name }: { name: string }) {
  return <div className="dialogue-speaker">{name}</div>;
}
