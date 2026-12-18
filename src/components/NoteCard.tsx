type Props = { title: string; items: string[] };

/** 野間のお作法ノート（6-1）。ノート風のカードに、項目を並べる。読むだけ */
export function NoteCard({ title, items }: Props) {
  return (
    <figure className="note-card" data-testid="note-card">
      <figcaption>{title}</figcaption>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </figure>
  );
}
