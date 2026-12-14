import { useEffect, useRef } from 'react';
import type { TerminalEntry } from '../player/playback';

/** ターミナル出力。その話で実行したコマンドと出力を上から順に積む */
export function TerminalView({ entries }: { entries: TerminalEntry[] }) {
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'nearest' });
  }, [entries.length]);

  return (
    <div className="terminal" data-testid="terminal">
      {entries.length === 0 && <div className="terminal-empty">（まだ何も実行していません）</div>}
      {entries.map((entry, i) => {
        if (entry.kind === 'note') {
          return (
            <div key={i} className="terminal-note">
              {entry.text}
            </div>
          );
        }
        if (entry.kind === 'fixed') {
          return (
            <pre key={i} className="terminal-output">
              {entry.text}
            </pre>
          );
        }
        return (
          <div key={i}>
            <pre className="terminal-command">$ {entry.command}</pre>
            {entry.output === '' ? (
              <div className="terminal-note">実行しました（表示はありません）</div>
            ) : (
              <pre className={`terminal-output${entry.status === 'error' ? ' is-error' : ''}`}>{entry.output}</pre>
            )}
          </div>
        );
      })}
      <div ref={bottom} />
    </div>
  );
}
