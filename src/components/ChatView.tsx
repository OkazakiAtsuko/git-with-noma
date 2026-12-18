import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../player/playback';

/** メッセージ画面（4-4、4-5）。野間の吹き出しは右、相手（茂木）の吹き出しは左に並べる */
export function ChatView({ messages }: { messages: ChatMessage[] }) {
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'nearest' });
  }, [messages.length]);

  return (
    <div className="chat" data-testid="chat">
      {messages.length === 0 && <div className="chat-empty">（まだメッセージはありません）</div>}
      {messages.map((m, i) => (
        <div key={i} className={`chat-message${m.speaker === '野間' ? ' is-mine' : ''}`} data-testid="chat-message">
          <div className="chat-speaker">{m.speaker}</div>
          <div className="chat-bubble">{m.text}</div>
        </div>
      ))}
      <div ref={bottom} />
    </div>
  );
}
