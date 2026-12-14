/**
 * 話データの scenes を順に再生する。画面（React）に依存しない純粋な関数。
 * 画面は PlayerState を表示し、操作に応じて advance / answerChoice / submitCommand を呼ぶ。
 */
import type { ChoiceMiniwork, CommandMiniwork, Episode, Miniwork, Scene } from '../episodes';
import { UNSUPPORTED_MESSAGE, createSession, execute, writeFile } from '../simulator';
import type { ExecStatus, Session } from '../simulator';

export const TRY_AGAIN_MESSAGE = 'もう一度考えてみよう';

export type TerminalEntry =
  | { kind: 'command'; command: string; output: string; status: ExecStatus }
  /** show の text（決まった文） */
  | { kind: 'fixed'; text: string }
  /** 問題の開始時に状態を戻したことの知らせ */
  | { kind: 'note'; text: string };

export type Feedback =
  | { correct: true; explanation: string; errorExpected?: boolean }
  | { correct: false; message: string };

export type PlayerState = {
  episode: Episode;
  sceneIndex: number;
  /** dialogue の何行目を表示しているか */
  lineIndex: number;
  session: Session;
  terminal: TerminalEntry[];
  /** 直前にコマンドを実行する前の作業フォルダと、そのコマンド（show files の compare で使う） */
  previous: { workingTree: Record<string, string>; command: string } | null;
  /** いまのミニワークの結果（正解するまで、最後に答えたものの結果） */
  feedback: Feedback | null;
  done: boolean;
};

export function currentScene(state: PlayerState): Scene | null {
  return state.done ? null : state.episode.scenes[state.sceneIndex];
}

export function findMiniwork(episode: Episode, id: string): Miniwork {
  const work = episode.miniworks.find((m) => m.id === id);
  if (!work) throw new Error(`ミニワーク ${id} がありません`);
  return work;
}

export function currentMiniwork(state: PlayerState): Miniwork | null {
  const scene = currentScene(state);
  return scene?.type === 'miniwork' ? findMiniwork(state.episode, scene.id) : null;
}

const initialSession = (episode: Episode) => createSession(episode.initialRepo, episode.commitIds);

/** コマンドを実行して、ターミナルと「直前の作業フォルダ」に記録する */
function runCommand(state: PlayerState, command: string, tokens: string[] | string): PlayerState {
  const result = execute(state.session, tokens);
  return {
    ...state,
    session: result.session,
    terminal: [...state.terminal, { kind: 'command', command, output: result.output, status: result.status }],
    previous: { workingTree: state.session.repo.workingTree, command },
  };
}

/**
 * 新しい場面に入ったときの処理。event は実行して次へ進み、止まる場面（台詞・ミニワーク・show・command）で止まる
 */
function enter(state: PlayerState, index: number): PlayerState {
  let s: PlayerState = { ...state, sceneIndex: index, lineIndex: 0, feedback: null };
  while (s.sceneIndex < s.episode.scenes.length) {
    const scene = s.episode.scenes[s.sceneIndex];
    if (scene.type !== 'event') {
      if (scene.type === 'show' && scene.text !== undefined) {
        s = { ...s, terminal: [...s.terminal, { kind: 'fixed', text: scene.text }] };
      }
      if (scene.type === 'miniwork') {
        const work = findMiniwork(s.episode, scene.id);
        if (work.type === 'command' && work.resetRepo) {
          s = {
            ...s,
            session: initialSession(s.episode),
            previous: null,
            terminal: [...s.terminal, { kind: 'note', text: 'この問題は、話のはじめの状態から始めます' }],
          };
        }
      }
      return s;
    }
    let repo = s.session.repo;
    for (const [path, content] of Object.entries(scene.edit ?? {})) {
      repo = writeFile(repo, path, content);
    }
    s = { ...s, session: { ...s.session, repo } };
    for (const command of scene.run) s = runCommand(s, command, command);
    s = { ...s, sceneIndex: s.sceneIndex + 1 };
  }
  return { ...s, done: true };
}

export function startEpisode(episode: Episode): PlayerState {
  return enter(
    {
      episode,
      sceneIndex: 0,
      lineIndex: 0,
      session: initialSession(episode),
      terminal: [],
      previous: null,
      feedback: null,
      done: false,
    },
    0,
  );
}

/** ミニワークに正解するまでは次へ進めない */
export function canAdvance(state: PlayerState): boolean {
  const scene = currentScene(state);
  if (scene === null) return false;
  if (scene.type === 'miniwork') return state.feedback?.correct === true;
  return true;
}

/** 「次へ」：台詞なら次の行、それ以外（と台詞の最後の行）は次の場面へ */
export function advance(state: PlayerState): PlayerState {
  const scene = currentScene(state);
  if (scene === null || !canAdvance(state)) return state;
  if (scene.type === 'dialogue' && state.lineIndex < scene.lines.length - 1) {
    return { ...state, lineIndex: state.lineIndex + 1 };
  }
  return enter(state, state.sceneIndex + 1);
}

export function answerChoice(state: PlayerState, option: string): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'choice' || state.feedback?.correct) return state;
  const choice: ChoiceMiniwork = work;
  const feedback: Feedback =
    option === choice.answer
      ? { correct: true, explanation: choice.explanation }
      : { correct: false, message: TRY_AGAIN_MESSAGE };
  return { ...state, feedback };
}

const sameTokens = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);

/** 画面に出すコマンドの文字列。-m の次のカード（コミットのメモ）はダブルクォートで囲む */
export function formatCommand(tokens: string[]): string {
  return tokens.map((t, i) => (i > 0 && tokens[i - 1] === '-m' ? `"${t}"` : t)).join(' ');
}

/**
 * コマンド組み立ての「実行」。
 * 正解（answer と一致）なら、シミュレーターで実行して状態とターミナルを更新する。
 * 不正解なら実行せず（状態は変えない）、ヒントを返す。
 */
export function submitCommand(state: PlayerState, tokens: string[]): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'command' || state.feedback?.correct) return state;
  const cmd: CommandMiniwork = work;

  if (sameTokens(tokens, cmd.answer)) {
    const next = runCommand(state, formatCommand(tokens), tokens);
    return {
      ...next,
      feedback: { correct: true, explanation: cmd.explanation, errorExpected: cmd.expectError === true },
    };
  }

  const hint = cmd.onWrong?.find((h) => sameTokens(h.match, tokens));
  if (hint) return { ...state, feedback: { correct: false, message: hint.message } };
  // 対応していないコマンドかどうかだけを確かめる（結果の状態は使わない）
  if (execute(state.session, tokens).status === 'unsupported') {
    return { ...state, feedback: { correct: false, message: UNSUPPORTED_MESSAGE } };
  }
  return { ...state, feedback: { correct: false, message: TRY_AGAIN_MESSAGE } };
}
