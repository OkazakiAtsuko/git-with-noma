import { useEffect, useState } from 'react';
import type { Episode, ShowScene } from '../episodes';
import {
  advance,
  answerChoice,
  currentMiniwork,
  currentScene,
  startEpisode,
  submitCommand,
} from '../player/playback';
import { castAt, speakerSlot } from '../player/cast';
import { CastStage } from './CastStage';
import { ChoiceWork } from './ChoiceWork';
import { CommandBuilder } from './CommandBuilder';
import { CommitGraph } from './CommitGraph';
import { DialogueWindow } from './DialogueWindow';
import { FileView } from './FileView';
import { TerminalView } from './TerminalView';

type Props = {
  episode: Episode;
  /** 次の話（なければ null） */
  nextEpisode: Episode | null;
  onCleared: (id: string) => void;
  onExit: () => void;
  onNext: (id: string) => void;
};

const SHOW_LABEL: Record<ShowScene['what'], string> = {
  graph: 'コミットグラフ',
  terminal: 'ターミナル',
  files: 'ファイル',
};

/** 話データの scenes を順に再生する画面 */
export function EpisodePlayer({ episode, nextEpisode, onCleared, onExit, onNext }: Props) {
  const [state, setState] = useState(() => startEpisode(episode));
  const scene = currentScene(state);
  const work = currentMiniwork(state);
  const focus = scene?.type === 'show' ? scene.what : null;
  const compare = scene?.type === 'show' && scene.compare ? state.previous : null;
  const repo = state.session.repo;
  const hasCommits = Object.keys(repo.commits).length > 0;

  // 立ち絵：話し手がいるのは台詞の場面だけ。それ以外（地の文・コマンド表示・show・ミニワーク）は全員を暗くする
  const cast = castAt(episode, state.sceneIndex);
  const speaker = scene?.type === 'dialogue' ? scene.lines[state.lineIndex].speaker : null;
  const speaking = speakerSlot(cast, speaker);

  useEffect(() => {
    if (speaking.missing) {
      console.warn(
        `[立ち絵] ${episode.id} の場面 ${state.sceneIndex + 1}：話し手「${speaker}」が cast にいません。立たせずに台詞だけ出します`,
      );
    }
  }, [speaking.missing, speaker, episode.id, state.sceneIndex, state.lineIndex]);

  useEffect(() => {
    if (state.done) onCleared(episode.id);
  }, [state.done, episode.id, onCleared]);

  const next = () => setState((s) => advance(s));

  let stage;
  if (state.done) {
    stage = (
      <div className="episode-end">
        <p>この話はおしまい。おつかれさまでした！</p>
        <div className="episode-end-actions">
          <button type="button" onClick={onExit}>
            話の一覧へ
          </button>
          {nextEpisode && (
            <button type="button" className="run-button" onClick={() => onNext(nextEpisode.id)}>
              次の話へ（{nextEpisode.id} {nextEpisode.title}）
            </button>
          )}
        </div>
      </div>
    );
  } else if (scene?.type === 'dialogue') {
    const line = scene.lines[state.lineIndex];
    stage = (
      <DialogueWindow speaker={line.speaker === '地の文' ? null : line.speaker} onNext={next}>
        {line.text}
      </DialogueWindow>
    );
  } else if (scene?.type === 'command') {
    stage = (
      <DialogueWindow speaker={null} onNext={next}>
        <code className="command-display">{scene.text}</code>
      </DialogueWindow>
    );
  } else if (scene?.type === 'show') {
    stage = (
      <DialogueWindow speaker={null} onNext={next}>
        <span className="show-hint">→ 右の「{SHOW_LABEL[scene.what]}」を見てみよう</span>
      </DialogueWindow>
    );
  } else if (work) {
    stage = (
      <>
        {work.type === 'choice' ? (
          <ChoiceWork work={work} feedback={state.feedback} onAnswer={(o) => setState((s) => answerChoice(s, o))} />
        ) : (
          <CommandBuilder
            key={work.id}
            work={work}
            feedback={state.feedback}
            onSubmit={(tokens) => setState((s) => submitCommand(s, tokens))}
          />
        )}
        {state.feedback?.correct && (
          <button type="button" className="next-button" ref={(el) => el?.focus()} onClick={next}>
            次へ ▶
          </button>
        )}
      </>
    );
  }

  return (
    <div className="player">
      <header className="player-header">
        <h1>
          {episode.id} {episode.title}
        </h1>
        <button type="button" onClick={onExit}>
          一覧に戻る
        </button>
      </header>

      <main className="stage">
        <CastStage cast={cast} speakingSlot={speaking.slot} />
        {stage}
      </main>

      <aside className="panels">
        {hasCommits && (
          <section className={`panel${focus === 'graph' ? ' is-focused' : ''}`}>
            <h3>コミットグラフ</h3>
            <div className="graph-scroll">
              <CommitGraph repo={repo} hideBranchNames={episode.hideBranchNames === true} />
            </div>
          </section>
        )}
        <section className={`panel${focus === 'terminal' ? ' is-focused' : ''}`}>
          <h3>ターミナル</h3>
          <TerminalView entries={state.terminal} />
        </section>
        <section className={`panel${focus === 'files' ? ' is-focused' : ''}`}>
          <h3>ファイル（作業フォルダ）</h3>
          <FileView workingTree={repo.workingTree} compare={compare} />
        </section>
      </aside>
    </div>
  );
}
