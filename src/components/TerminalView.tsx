import { Fragment, useEffect, useRef } from 'react';
import type { TerminalEntry } from '../player/playback';

/** CONFLICT で始まる行（merge の衝突）は、本物のターミナルと同じく赤字にする */
const RED_LINE = /^CONFLICT\b/;

/** 出力の文字列。赤字にする行があれば、行ごとに分けて色を付ける */
function Output({ text }: { text: string }) {
  const lines = text.split('\n');
  if (!lines.some((line) => RED_LINE.test(line))) return <>{text}</>;
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          <span className={RED_LINE.test(line) ? 'terminal-red' : undefined}>{line}</span>
          {i < lines.length - 1 && '\n'}
        </Fragment>
      ))}
    </>
  );
}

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
              <Output text={entry.text} />
            </pre>
          );
        }
        return (
          <div key={i}>
            <pre className="terminal-command">$ {entry.command}</pre>
            {entry.output === '' ? (
              <div className="terminal-note">実行しました（表示はありません）</div>
            ) : (
              <pre className={`terminal-output${entry.status === 'error' ? ' is-error' : ''}`}>
                <Output text={entry.output} />
              </pre>
            )}
          </div>
        );
      })}
      <div ref={bottom} />
    </div>
  );
}
