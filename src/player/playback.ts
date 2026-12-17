/**
 * 話データの scenes を順に再生する。画面（React）に依存しない純粋な関数。
 * 画面は PlayerState を表示し、操作に応じて advance / answerChoice / submitCommand / submitSort / submitFreeText / placeCommit を呼ぶ。
 */
import type {
  ChoiceMiniwork,
  CommandMiniwork,
  Episode,
  Folder,
  GithubAction,
  Issue,
  Miniwork,
  Panel,
  PullRequestDraft,
  Scene,
} from '../episodes';
import {
  UNSUPPORTED_MESSAGE,
  addComment,
  addReview,
  createSession,
  execute,
  mergePullRequest,
  openPullRequest,
  writeFile,
} from '../simulator';
import type { ExecStatus, RepoState, Session } from '../simulator';
import { sortPaths } from '../simulator/repo';

export const TRY_AGAIN_MESSAGE = 'もう一度考えてみよう';

export type TerminalEntry =
  | { kind: 'command'; command: string; output: string; status: ExecStatus }
  /** show の text（決まった文） */
  | { kind: 'fixed'; text: string }
  /** 問題の開始時に状態を戻したことの知らせ */
  | { kind: 'note'; text: string };

/** 仕分けのカード1枚の答え合わせ。bin は、確認したときに入れていた枠 */
export type SortResult = { bin: string; correct: boolean };

/**
 * sort は仕分けのときだけある（cards と同じ順）。解説はカードごとに出し、全体の explanation は書いてあるときだけ出す。
 * sent は自由入力のときだけ true（採点しないので「正解」とは言わない）
 */
export type Feedback =
  | { correct: true; explanation?: string; errorExpected?: boolean; sent?: boolean; sort?: SortResult[] }
  | { correct: false; message: string; sort?: SortResult[] };

const DEFAULT_PANELS: Panel[] = ['graph', 'terminal', 'files'];

export type PlayerState = {
  episode: Episode;
  sceneIndex: number;
  /** dialogue の何行目を表示しているか */
  lineIndex: number;
  session: Session;
  /** event の repo でほかのリポジトリを見ているあいだ、取っておく自分のリポジトリ */
  ownSession: Session | null;
  terminal: TerminalEntry[];
  /** 右側に出すパネル */
  panels: Panel[];
  /** folders パネルに並べるフォルダ */
  folders: Folder[];
  /** issues パネルに出すカード */
  issues: Issue[];
  /** 作成中のプルリクエスト。作り終えたら null */
  draft: PullRequestDraft | null;
  /** 自由入力で書いた文章（ミニワークの id → 欄ごとの文章） */
  written: Record<string, string[]>;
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

/** GitHubの画面でする操作（プルリクエスト）を、1つ反映する */
function applyGithub(state: PlayerState, action: GithubAction): PlayerState {
  const { repo } = state.session;
  const withRepo = (next: RepoState): PlayerState => ({ ...state, session: { ...state.session, repo: next } });
  switch (action.do) {
    case 'openPullRequest': {
      const { into, from, reviewer, written } = action;
      const work = findMiniwork(state.episode, written);
      const values = state.written[written];
      if (work.type !== 'freeText' || !values) throw new Error(`${written} で、まだ何も書いていません`);
      const description = work.fields.slice(1).map((f, i) => `【${f.label}】\n${values[i + 1]}`).join('\n\n');
      return { ...withRepo(openPullRequest(repo, { title: values[0], description, into, from, reviewer })), draft: null };
    }
    case 'comment':
      return withRepo(addComment(repo, action.author, action.text));
    case 'review':
      return withRepo(addReview(repo, action.author, action.result));
    case 'merge':
      return withRepo(mergePullRequest(repo, action.commitId));
  }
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
            ownSession: null,
            previous: null,
            terminal: [...s.terminal, { kind: 'note', text: 'この問題は、話のはじめの状態から始めます' }],
          };
        }
      }
      return s;
    }
    if (scene.repo === null) {
      s = { ...s, session: s.ownSession ?? s.session, ownSession: null, previous: null };
    } else if (scene.repo !== undefined) {
      const other = s.episode.repos?.[scene.repo];
      if (!other) throw new Error(`リポジトリ ${scene.repo} がありません`);
      s = { ...s, session: createSession(other), ownSession: s.ownSession ?? s.session, previous: null };
    }
    s = {
      ...s,
      panels: scene.panels ?? s.panels,
      folders: scene.folders ?? s.folders,
      issues: scene.issues ?? s.issues,
      draft: scene.draft ?? s.draft,
    };
    let repo = s.session.repo;
    for (const [path, content] of Object.entries(scene.edit ?? {})) {
      repo = writeFile(repo, path, content);
    }
    s = { ...s, session: { ...s.session, repo } };
    for (const command of scene.run) s = runCommand(s, command, command);
    for (const action of scene.github ?? []) s = applyGithub(s, action);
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
      ownSession: null,
      terminal: [],
      panels: episode.panels ?? DEFAULT_PANELS,
      folders: [],
      issues: [],
      draft: null,
      written: {},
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

/** 仕分けの「確認」。placements は、cards と同じ順の、入れた枠の名前。全部入れ終えるまでは答え合わせをしない */
export function submitSort(state: PlayerState, placements: (string | null)[]): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'sort' || state.feedback?.correct) return state;
  const sort = work.cards.flatMap((card, i): SortResult[] => {
    const bin = placements[i] ?? null;
    return bin === null ? [] : [{ bin, correct: bin === card.answer }];
  });
  if (sort.length < work.cards.length) return state;
  const feedback: Feedback = sort.every((r) => r.correct)
    ? { correct: true, explanation: work.explanation, sort }
    : { correct: false, message: TRY_AGAIN_MESSAGE, sort };
  return { ...state, feedback };
}

/** 自由入力の送信。採点はしない。全部の欄に何か書くまでは送れない */
export function submitFreeText(state: PlayerState, values: string[]): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'freeText' || state.feedback?.correct) return state;
  if (!work.fields.every((_, i) => values[i]?.trim())) return state;
  return {
    ...state,
    written: { ...state.written, [work.id]: values.map((v) => v.trim()) },
    feedback: { correct: true, sent: true },
  };
}

/**
 * グラフ操作：宙に浮いたコミットを、道（target）の先に置く。
 * 正解なら、いまいる道に本当にコミットする（add と commit は、台本では済んだことなので、ターミナルには出さない）
 */
export function placeCommit(state: PlayerState, target: string): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'placeCommit' || state.feedback?.correct) return state;
  if (target !== work.answer) {
    const hint = work.onWrong.find((h) => h.target === target);
    return { ...state, feedback: { correct: false, message: hint?.message ?? TRY_AGAIN_MESSAGE } };
  }
  let { session } = state;
  if (session.repo.head !== target) throw new Error(`${work.id}: いまいる道が ${target} ではありません`);
  for (const [path, content] of Object.entries(work.commit.edit)) {
    session = { ...session, repo: writeFile(session.repo, path, content) };
  }
  for (const tokens of [['git', 'add', ...Object.keys(work.commit.edit)], ['git', 'commit', '-m', work.commit.message]]) {
    const result = execute(session, tokens);
    if (result.status !== 'ok') throw new Error(`${work.id}: ${result.output}`);
    session = result.session;
  }
  return { ...state, session, feedback: { correct: true, explanation: work.explanation } };
}

const sameTokens = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);

/** 問題で並べるカード。branchParts なら、いまある道の名前を後ろに足す（parts にあるものは重ねない） */
export function commandParts(work: CommandMiniwork, repo: RepoState): string[] {
  if (!work.branchParts) return work.parts;
  return [...work.parts, ...sortPaths(Object.keys(repo.branches)).filter((name) => !work.parts.includes(name))];
}

/** 画面に出すコマンドの文字列。-m の次のカード（コミットのメモ）はダブルクォートで囲む */
export function formatCommand(tokens: string[]): string {
  return tokens.map((t, i) => (i > 0 && tokens[i - 1] === '-m' ? `"${t}"` : t)).join(' ');
}

/**
 * コマンド組み立ての「実行」。
 * 正解（answer か alsoCorrect のどれかと一致）なら、シミュレーターで実行して状態とターミナルを更新する。
 * 不正解なら実行せず（状態は変えない）、ヒントを返す。
 */
export function submitCommand(state: PlayerState, tokens: string[]): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'command' || state.feedback?.correct) return state;
  const cmd: CommandMiniwork = work;

  if ([cmd.answer, ...(cmd.alsoCorrect ?? [])].some((answer) => sameTokens(tokens, answer))) {
    const next = runCommand(state, formatCommand(tokens), tokens);
    return {
      ...next,
      feedback: { correct: true, explanation: cmd.explanation, errorExpected: cmd.expectError === true },
    };
  }

  const hint = cmd.onWrong?.find((h) => sameTokens(h.match, h.prefix ? tokens.slice(0, h.match.length) : tokens));
  if (hint) return { ...state, feedback: { correct: false, message: hint.message } };
  // 対応していないコマンドかどうかだけを確かめる（結果の状態は使わない）
  if (execute(state.session, tokens).status === 'unsupported') {
    return { ...state, feedback: { correct: false, message: UNSUPPORTED_MESSAGE } };
  }
  return { ...state, feedback: { correct: false, message: TRY_AGAIN_MESSAGE } };
}
