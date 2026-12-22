import { useEffect, useRef, useState } from 'react';
import { STAGE_BACKGROUND } from '../config/stage';
import type { Episode, Panel } from '../episodes';
import {
  advance,
  answerChoice,
  canAdvance,
  chooseConflict,
  commandParts,
  commitMergeOnGithub,
  confirmConflict,
  conflictView,
  correctChoiceOption,
  currentMiniwork,
  currentScene,
  openConflictEditor,
  placeCommit,
  selectReflog,
  startEpisode,
  submitCommand,
  submitFreeText,
  submitOrder,
  submitSort,
} from '../player/playback';
import { buildBacklog } from '../player/backlog';
import { castAt, speakerSlot } from '../player/cast';
import { DEFAULT_FONT_SCALE } from '../player/fontScale';
import type { FontScale } from '../player/fontScale';
import { isAncestor } from '../simulator';
import { BacklogPanel } from './BacklogPanel';
import { CastStage } from './CastStage';
import { ChatView } from './ChatView';
import { ChoiceWork } from './ChoiceWork';
import { CommandBuilder } from './CommandBuilder';
import { CommitGraph } from './CommitGraph';
import { CompareGraphs } from './CompareGraphs';
import { ConflictWork } from './ConflictWork';
import { DialogueWindow } from './DialogueWindow';
import { FileView } from './FileView';
import { FolderView } from './FolderView';
import { FreeTextWork } from './FreeTextWork';
import { HintPanel } from './HintPanel';
import { HistoryView } from './HistoryView';
import { IssueView } from './IssueView';
import { NoteCard } from './NoteCard';
import { OrderWork } from './OrderWork';
import { PlaceCommitWork } from './PlaceCommitWork';
import { PullRequestView } from './PullRequestView';
import { ReflogWork } from './ReflogWork';
import { ReviewPullRequestView } from './ReviewPullRequestView';
import { SortWork } from './SortWork';
import { TerminalView } from './TerminalView';

type Props = {
  episode: Episode;
  /** 次の話（なければ null） */
  nextEpisode: Episode | null;
  onCleared: (id: string) => void;
  onExit: () => void;
  onNext: (id: string) => void;
  fontScale?: FontScale;
  /** 省略すると、文字サイズのボタンを出さない */
  onFontScaleChange?: (value: FontScale) => void;
};

const PANEL_LABEL: Record<Panel, string> = {
  graph: 'コミットグラフ',
  terminal: 'ターミナル',
  files: 'ファイル',
  history: '履歴',
  folders: 'フォルダ',
  issues: 'Issue',
  pullRequest: 'プルリクエスト',
  chat: 'メッセージ',
  review: 'レビューするプルリクエスト',
};

/** 話データの scenes を順に再生する画面 */
export function EpisodePlayer({
  episode,
  nextEpisode,
  onCleared,
  onExit,
  onNext,
  fontScale = DEFAULT_FONT_SCALE,
  onFontScaleChange,
}: Props) {
  const [state, setState] = useState(() => startEpisode(episode));
  // 仕分けのカードを押して目立たせている、レビューするプルリクエストの項目（6-1）
  const [reviewFocus, setReviewFocus] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const logButton = useRef<HTMLButtonElement>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const hintButtonRef = useRef<HTMLButtonElement>(null);
  const scene = currentScene(state);
  const work = currentMiniwork(state);
  const focus = scene?.type === 'show' ? scene.what : null;
  const compare = scene?.type === 'show' && scene.compare ? state.previous : null;
  const repo = state.session.repo;
  const commitCount = Object.keys(repo.commits).length;
  const pullRequest = repo.pullRequests.at(-1) ?? null;
  const shows = (panel: Panel) => state.panels.includes(panel);
  const panelClass = (panel: Panel) => `panel${focus === panel ? ' is-focused' : ''}`;

  // コミットが増えたとき・グラフが途中から出たとき・文字サイズでグラフの幅が変わったときは、新しい点（右端）が見えるようにする
  const graphShown = shows('graph');
  const graphScroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (graphScroll.current) graphScroll.current.scrollLeft = graphScroll.current.scrollWidth;
  }, [commitCount, graphShown, fontScale]);

  // show で注目させるパネルが画面の外にあれば、見える位置まで動かす。ミニワークに入ったら上に戻す
  const panels = useRef<HTMLElement>(null);
  const sceneType = scene?.type;
  useEffect(() => {
    if (sceneType === 'show') panels.current?.querySelector('.is-focused')?.scrollIntoView?.({ block: 'nearest' });
    if (sceneType === 'miniwork' && panels.current) panels.current.scrollTop = 0;
  }, [sceneType, state.sceneIndex]);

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

  // Esc でも一覧に戻る（バックログかヒントを開いているときは、それを閉じるだけ）。L でバックログを開く。
  // 文章の入力欄では、変換の取り消しや文字の入力に使うので、どちらも効かせない
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing) return;
      if (e.target instanceof Element && e.target.matches('textarea, input[type="text"]')) return;
      if (e.key === 'Escape') {
        if (logOpen) setLogOpen(false);
        else if (hintOpen) setHintOpen(false);
        else onExit();
      }
      // ログボタンが出ている（会話ボックスがある）ときだけ開く
      const withModifier = e.ctrlKey || e.metaKey || e.altKey;
      if (e.key.toLowerCase() === 'l' && !withModifier && logButton.current) setLogOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExit, logOpen, hintOpen]);

  const next = () => {
    if (!logOpen) setState((s) => advance(s));
  };
  const windowProps = {
    onNext: next,
    onOpenLog: () => setLogOpen(true),
    logButtonRef: logButton,
    fontScale,
    onFontScaleChange,
  };

  // ヒントのないミニワークと自由入力では、ボタンを出さない
  const hints = work && work.type !== 'freeText' ? work.hints : undefined;
  const hintButton = hints && (
    <button
      type="button"
      ref={hintButtonRef}
      aria-haspopup="dialog"
      disabled={state.feedback?.correct === true}
      onClick={() => setHintOpen(true)}
    >
      ヒント
    </button>
  );
  /** 重ねて出すパネルを開いているあいだは、後ろの画面を操作できないようにする（inert） */
  const covered = logOpen || hintOpen;

  let stage;
  if (state.done) {
    stage = (
      <div className="episode-end">
        <p>この話はおしまい。おつかれさまでした！</p>
        {nextEpisode ? (
          <div className="episode-end-actions">
            <button type="button" onClick={onExit}>
              話の一覧へ
            </button>
            <button type="button" className="run-button" onClick={() => onNext(nextEpisode.id)}>
              次の話へ（{nextEpisode.id} {nextEpisode.title}）
            </button>
          </div>
        ) : (
          // 最後の話（6-1）。評価やスコアは出さない
          <div className="episode-end-actions">
            <button
              type="button"
              onClick={() => {
                setReviewFocus(null);
                setState(startEpisode(episode));
              }}
            >
              このまま続ける（今の話をもう一度）
            </button>
            <button type="button" className="run-button" onClick={onExit}>
              話の一覧に戻る
            </button>
          </div>
        )}
      </div>
    );
  } else if (scene?.type === 'dialogue') {
    const line = scene.lines[state.lineIndex];
    stage = (
      <DialogueWindow
        speaker={line.speaker === '地の文' ? null : line.speaker}
        line={{ current: state.lineIndex + 1, total: scene.lines.length }}
        {...windowProps}
      >
        {line.text}
      </DialogueWindow>
    );
  } else if (scene?.type === 'command') {
    stage = (
      <DialogueWindow speaker={null} {...windowProps}>
        <code className="command-display">{scene.text}</code>
      </DialogueWindow>
    );
  } else if (scene?.type === 'note') {
    stage = (
      <DialogueWindow speaker={null} {...windowProps}>
        <NoteCard title={scene.title} items={scene.items} />
      </DialogueWindow>
    );
  } else if (scene?.type === 'code') {
    stage = (
      <DialogueWindow speaker={null} {...windowProps}>
        <figure className="file-snippet code-display">
          <figcaption>{scene.file}</figcaption>
          <pre>{scene.text}</pre>
        </figure>
      </DialogueWindow>
    );
  } else if (scene?.type === 'show') {
    const waiting = !canAdvance(state);
    stage = (
      <DialogueWindow speaker={null} {...windowProps} disabled={waiting}>
        <span className="show-hint">
          {scene.waitFor === 'resolveConflicts' && waiting
            ? `→ 右の「${PANEL_LABEL[scene.what]}」の、Resolve conflicts を押してみよう`
            : `→ 右の「${PANEL_LABEL[scene.what]}」を見てみよう`}
        </span>
      </DialogueWindow>
    );
  } else if (work) {
    stage = (
      <>
        {work.type === 'choice' ? (
          <ChoiceWork
            key={work.id}
            work={work}
            hintButton={hintButton}
            order={state.choiceOrder}
            correctOption={correctChoiceOption(work, state.compared)}
            feedback={state.feedback}
            onAnswer={(o) => setState((s) => answerChoice(s, o))}
          />
        ) : work.type === 'conflict' ? (
          <ConflictWork
            key={work.id}
            work={work}
            hintButton={hintButton}
            view={conflictView(repo, work)}
            head={repo.head}
            progress={state.conflict}
            feedback={state.feedback}
            onChoose={(choice) => setState((s) => chooseConflict(s, choice))}
            onConfirm={() => setState((s) => confirmConflict(s))}
            onCommitMerge={() => setState((s) => commitMergeOnGithub(s))}
          />
        ) : work.type === 'sort' ? (
          <SortWork
            key={work.id}
            work={work}
            hintButton={hintButton}
            feedback={state.feedback}
            onSubmit={(placements) => setState((s) => submitSort(s, placements))}
            onFocusCard={setReviewFocus}
          />
        ) : work.type === 'freeText' ? (
          <FreeTextWork
            key={work.id}
            work={work}
            feedback={state.feedback}
            onSubmit={(values) => setState((s) => submitFreeText(s, values))}
          />
        ) : work.type === 'placeCommit' ? (
          <PlaceCommitWork
            key={work.id}
            work={work}
            hintButton={hintButton}
            repo={repo}
            feedback={state.feedback}
            onPlace={(target) => setState((s) => placeCommit(s, target))}
          />
        ) : work.type === 'order' ? (
          <OrderWork
            key={work.id}
            work={work}
            hintButton={hintButton}
            initialOrder={state.choiceOrder ?? work.cards}
            feedback={state.feedback}
            onSubmit={(order) => setState((s) => submitOrder(s, order))}
          />
        ) : work.type === 'reflog' ? (
          <ReflogWork
            key={work.id}
            work={work}
            hintButton={hintButton}
            reflog={repo.reflog}
            feedback={state.feedback}
            onSelect={(line) => setState((s) => selectReflog(s, line))}
          />
        ) : (
          <CommandBuilder
            key={`${work.id}-${state.commandStep}`}
            work={work}
            hintButton={hintButton}
            parts={commandParts(work, repo)}
            branch={repo.head}
            feedback={state.feedback}
            step={state.commandStep}
            onSubmit={(tokens) => setState((s) => submitCommand(s, tokens))}
          />
        )}
        {state.feedback?.correct && (
          <button type="button" className="next-button" ref={(el) => el?.focus()} onClick={next}>
            次へ <kbd>Enter ↵</kbd>
          </button>
        )}
      </>
    );
  }

  return (
    <div className="player">
      <header className="player-header" inert={covered}>
        <h1>
          <span className="breadcrumb">
            noma / ch{episode.id.split('-')[0]} / {episode.id}
          </span>{' '}
          {episode.title}
        </h1>
        <button type="button" onClick={onExit}>
          <kbd>esc</kbd> 一覧に戻る
        </button>
      </header>

      <main className="stage" style={{ backgroundImage: `url("${STAGE_BACKGROUND}")` }} inert={covered}>
        <CastStage cast={cast} speakingSlot={speaking.slot} />
        {stage}
      </main>

      <aside className="panels" ref={panels} inert={covered}>
        {state.compared && (
          <section className={`panel${work?.type === 'choice' && work.graphs ? ' is-focused' : ''}`}>
            <h3>グラフを比べる</h3>
            <CompareGraphs
              graphs={state.compared}
              revealed={!(work?.type === 'choice' && work.graphs && !state.feedback?.correct)}
            />
          </section>
        )}
        {shows('review') && episode.review && (
          <section className={panelClass('review')}>
            <h3>GitHub：プルリクエスト（レビュー）</h3>
            <ReviewPullRequestView review={episode.review} focus={reviewFocus} />
          </section>
        )}
        {shows('chat') && (
          <section className={panelClass('chat')}>
            <h3>メッセージ</h3>
            <ChatView messages={state.chat} />
          </section>
        )}
        {shows('folders') && state.folders.length > 0 && (
          <section className={panelClass('folders')}>
            <h3>フォルダ</h3>
            <FolderView folders={state.folders} />
          </section>
        )}
        {shows('issues') && state.issues.length > 0 && (
          <section className={panelClass('issues')}>
            <h3>Issue</h3>
            <IssueView issues={state.issues} />
          </section>
        )}
        {shows('history') && (
          <section className={panelClass('history')}>
            <h3>履歴（グラフとログ）</h3>
            <HistoryView repo={repo} />
          </section>
        )}
        {shows('graph') && commitCount > 0 && (
          <section className={panelClass('graph')}>
            <h3>コミットグラフ</h3>
            <div className="graph-scroll" ref={graphScroll}>
              <CommitGraph
                repo={repo}
                hideBranchNames={episode.hideBranchNames === true}
                showIds={episode.showCommitIds === true}
                notes={state.notes}
                ghost={state.ghost}
              />
            </div>
            {Object.keys(repo.remoteTracking).length > 0 && (
              <div className="graph-legend">☁ が付いた名前は、GitHubにある道の位置を示す印</div>
            )}
            {state.ghost && !Object.values(repo.branches).some((tip) => isAncestor(repo, state.ghost!, tip)) && (
              <div className="graph-legend">点線の丸は、どの道からもたどれなくなったコミット（記録から見つけたもの）</div>
            )}
          </section>
        )}
        {shows('pullRequest') && (state.draft || pullRequest) && (
          <section className={panelClass('pullRequest')}>
            <h3>GitHub：プルリクエスト</h3>
            <PullRequestView
              repo={repo}
              pullRequest={pullRequest}
              draft={state.draft}
              conflictEditor={state.conflictEditor}
              onResolveConflicts={() => setState((s) => openConflictEditor(s))}
            />
          </section>
        )}
        {shows('terminal') && (
          <section className={panelClass('terminal')}>
            <h3>ターミナル</h3>
            <TerminalView entries={state.terminal} />
          </section>
        )}
        {shows('files') && (
          <section className={panelClass('files')}>
            <h3>ファイル（作業フォルダ）</h3>
            <FileView workingTree={repo.workingTree} compare={compare} />
          </section>
        )}
      </aside>

      {logOpen && (
        <BacklogPanel
          entries={buildBacklog(episode, state)}
          onClose={() => setLogOpen(false)}
          fallbackFocusRef={logButton}
        />
      )}
      {hintOpen && hints && (
        <HintPanel hints={hints} onClose={() => setHintOpen(false)} returnFocusRef={hintButtonRef} />
      )}
    </div>
  );
}
