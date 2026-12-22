import { Fragment, useEffect, useRef } from 'react';
import type { TerminalEntry } from '../player/playback';

/**
 * 行の種類ごとのクラス。色と [A] [M] の印は CSS で付け、出力の文字列そのものは変えない。
 * CONFLICT の行（merge の衝突）は、どのコマンドの出力でも目立たせる
 */
function lineClass(line: string, command: string): string | undefined {
  if (/^CONFLICT\b/.test(line)) return 'terminal-conflict';
  if (/^git status\b/.test(command)) {
    if (/^\tnew file:/.test(line)) return 'terminal-status-added';
    if (/^\t(both )?modified:/.test(line)) return 'terminal-status-modified';
  }
  if (/^git diff\b/.test(command)) {
    if (/^\+(?!\+\+ )/.test(line)) return 'terminal-diff-added';
    if (/^-(?!-- )/.test(line)) return 'terminal-diff-removed';
  }
  return undefined;
}

/** 出力の文字列。目立たせる行があれば、行ごとに分けて色を付ける */
function Output({ text, command = '' }: { text: string; command?: string }) {
  const lines = text.split('\n');
  if (!lines.some((line) => lineClass(line, command))) return <>{text}</>;
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          <span className={lineClass(line, command)}>{line}</span>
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
                <Output text={entry.output} command={entry.command} />
              </pre>
            )}
          </div>
        );
      })}
      <div ref={bottom} />
    </div>
  );
}
