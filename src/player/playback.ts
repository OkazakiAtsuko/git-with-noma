/**
 * 話データの scenes を順に再生する。画面（React）に依存しない純粋な関数。
 * 画面は PlayerState を表示し、操作に応じて advance / answerChoice / submitCommand / submitSort / submitFreeText / placeCommit を呼ぶ。
 */
import type {
  ChoiceMiniwork,
  ComparedGraph,
  CommandMiniwork,
  ConflictMiniwork,
  Episode,
  Folder,
  GithubAction,
  GraphNote,
  Issue,
  Miniwork,
  OrderMiniwork,
  Panel,
  PullRequestDraft,
  Scene,
  Speaker,
} from '../episodes';
import {
  UNSUPPORTED_MESSAGE,
  addComment,
  addReview,
  createSession,
  execute,
  hasConflictMarkers,
  mergePullRequest,
  openPullRequest,
  pullRequestConflicts,
  resolveConflictFile,
  resolveParts,
  resolvePullRequestConflicts,
  writeFile,
} from '../simulator';
import type { ConflictChoice, ConflictPart, ExecStatus, MarkerLabels, RepoState, Session } from '../simulator';
import { sortPaths } from '../simulator/repo';
import { graphLabels } from '../episodes/validate';

export const TRY_AGAIN_MESSAGE = 'もう一度考えてみよう';
/** 競合解決で、記号が残ったまま 決定 / Mark as resolved を押したとき */
export const MARKERS_LEFT_MESSAGE = '記号が残っています';

/** メッセージ画面の吹き出し1つ */
export type ChatMessage = { speaker: Speaker; text: string };

/** 競合解決のミニワークの途中の状態。choice は最後に押したボタン、marked は Mark as resolved を押したか（github） */
export type ConflictProgress = { choice: ConflictChoice | null; marked: boolean };

export type TerminalEntry =
  | { kind: 'command'; command: string; output: string; status: ExecStatus }
  /** show の text（決まった文） */
  | { kind: 'fixed'; text: string }
  /** 問題の開始時に状態を戻したことの知らせ */
  | { kind: 'note'; text: string };

/** 仕分けのカード1枚の答え合わせ。bin は、確認したときに入れていた枠。hint は、間違えた枠に合わせたヒント（5-3） */
export type SortResult = { bin: string; correct: boolean; hint?: string; related?: string };

/**
 * sort は仕分けのときだけある（cards と同じ順）。解説はカードごとに出し、全体の explanation は書いてあるときだけ出す。
 * sent は自由入力のときだけ true（採点しないので「正解」とは言わない）
 */
export type Feedback =
  | {
      correct: true;
      explanation?: string;
      errorExpected?: boolean;
      sent?: boolean;
      /** 採点しない仕分け（6-1）を、全部入れ終えた */
      reviewed?: boolean;
      sort?: SortResult[];
    }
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
  /** 乱数の種（選択肢の並べ替え、グラフの左右）。使うたびに次の値に進む。テストでは startEpisode で固定する */
  seed: number;
  /** 選択のミニワークで、画面に並べる選択肢の順（shuffle のときだけ。ほかは null） */
  choiceOrder: string[] | null;
  /**
   * グラフを2つ並べる選択（4-3）で、左・右に並べたグラフ。問題が終わっても、話の終わりまで右に出しておく
   * （そのあとの台詞で、グラフの話が続くため）
   */
  compared: ComparedGraph[] | null;
  /** 競合解決のミニワークの途中の状態（ほかは null） */
  conflict: ConflictProgress | null;
  /** プルリクエスト画面の Resolve conflicts を押して、GitHub風の編集画面を開いているか */
  conflictEditor: boolean;
  /** メッセージ画面に出した吹き出し（古い順） */
  chat: ChatMessage[];
  /** コミットグラフの点の横に出す注釈（event の notes で変える。5-1） */
  notes: Record<string, GraphNote>;
  /** reflog から選んだ、グラフに点線の丸で出すコミット（5-7①）。話の終わりまで残す */
  ghost: string | null;
  /** 2つ組み立てるコマンドの問題で、いま何番目（0か1）を組み立てているか */
  commandStep: number;
};

/** 0以上1未満の乱数と、次の種（mulberry32） */
export function random(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

/** 並べ替えた配列と、次の種（Fisher–Yates） */
export function shuffled<T>(items: T[], seed: number): [T[], number] {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    const [r, next] = random(s);
    s = next;
    const j = Math.floor(r * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return [out, s];
}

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
  let s: PlayerState = {
    ...state,
    sceneIndex: index,
    lineIndex: 0,
    feedback: null,
    choiceOrder: null,
    conflict: null,
    commandStep: 0,
  };
  while (s.sceneIndex < s.episode.scenes.length) {
    const scene = s.episode.scenes[s.sceneIndex];
    if (scene.type !== 'event') {
      if (scene.type === 'show' && scene.text !== undefined) {
        s = { ...s, terminal: [...s.terminal, { kind: 'fixed', text: scene.text }] };
      }
      if (scene.type === 'dialogue') s = addChatLine(s, scene, 0);
      if (scene.type === 'miniwork') {
        const work = findMiniwork(s.episode, scene.id);
        s = setUpMiniwork(s, work);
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
      notes: scene.notes === null ? {} : (scene.notes ?? s.notes),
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

/** chat の台詞なら、その行をメッセージ画面にも出す */
function addChatLine(state: PlayerState, scene: Scene, lineIndex: number): PlayerState {
  if (scene.type !== 'dialogue' || !scene.chat) return state;
  return { ...state, chat: [...state.chat, scene.lines[lineIndex]] };
}

/** ミニワークを始めるときの準備（選択肢の並べ替え、グラフの左右、競合解決の状態） */
function setUpMiniwork(state: PlayerState, work: Miniwork): PlayerState {
  if (work.type === 'conflict') return { ...state, conflict: { choice: null, marked: false } };
  if (work.type === 'order') {
    const [order, seed] = shuffledOrder(work, state.seed);
    return { ...state, choiceOrder: order, seed };
  }
  if (work.type !== 'choice') return state;
  let s = state;
  if (work.shuffle) {
    const [order, seed] = shuffled(work.options, s.seed);
    s = { ...s, choiceOrder: order, seed };
  }
  if (work.graphs) {
    const [compared, seed] = shuffled(work.graphs, s.seed);
    s = { ...s, compared, seed };
  }
  return s;
}

/** 並べ替えの最初の並び。たまたま正しい順になったときは、1つずらす */
function shuffledOrder(work: OrderMiniwork, seed: number): [string[], number] {
  const [order, next] = shuffled(work.cards, seed);
  const solved = order.every((card, i) => card === work.cards[i]);
  return [solved ? [...order.slice(1), order[0]] : order, next];
}

/** 乱数の種を決めずに始めたときの種 */
const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

/** seed を渡すと、選択肢の並べ替えとグラフの左右が毎回同じになる（テスト用） */
export function startEpisode(episode: Episode, seed: number = randomSeed()): PlayerState {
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
      seed,
      choiceOrder: null,
      compared: null,
      conflict: null,
      conflictEditor: false,
      chat: [],
      notes: {},
      ghost: null,
      commandStep: 0,
    },
    0,
  );
}

/** ミニワークに正解するまでは次へ進めない */
export function canAdvance(state: PlayerState): boolean {
  const scene = currentScene(state);
  if (scene === null) return false;
  if (scene.type === 'miniwork') return state.feedback?.correct === true;
  if (scene.type === 'show' && scene.waitFor === 'resolveConflicts') return state.conflictEditor;
  return true;
}

/** プルリクエスト画面の Resolve conflicts：GitHub風の編集画面を開く */
export function openConflictEditor(state: PlayerState): PlayerState {
  const pr = state.session.repo.pullRequests.findLast((p) => p.state === 'open');
  if (pr?.mergeable !== false) return state;
  return { ...state, conflictEditor: true };
}

/** 「次へ」：台詞なら次の行、それ以外（と台詞の最後の行）は次の場面へ */
export function advance(state: PlayerState): PlayerState {
  const scene = currentScene(state);
  if (scene === null || !canAdvance(state)) return state;
  if (scene.type === 'dialogue' && state.lineIndex < scene.lines.length - 1) {
    return addChatLine({ ...state, lineIndex: state.lineIndex + 1 }, scene, state.lineIndex + 1);
  }
  return enter(state, state.sceneIndex + 1);
}

/** 並べたグラフのうち、選択肢の名前（左・中・右）の位置にあるもの */
function graphAt(compared: ComparedGraph[], option: string): ComparedGraph {
  const graph = compared[graphLabels(compared.length).indexOf(option)];
  if (!graph) throw new Error(`グラフの選択肢 ${option} がありません`);
  return graph;
}

/** グラフを並べる選択で、正解のグラフがある位置の名前。グラフでなければ answer のまま */
export function correctChoiceOption(work: ChoiceMiniwork, compared: ComparedGraph[] | null): string {
  if (!work.graphs || !compared) return work.answer;
  return graphLabels(compared.length)[compared.findIndex((g) => g.name === work.answer)];
}

export function answerChoice(state: PlayerState, option: string): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'choice' || state.feedback?.correct) return state;
  const choice: ChoiceMiniwork = work;
  // グラフを並べる問題は「左」「右」（3つなら「中」も）で答える。答えは、その位置にあるグラフの name
  const picked = choice.graphs && state.compared ? graphAt(state.compared, option).name : option;
  if (picked !== choice.answer) {
    const hint = choice.onWrong?.find((h) => h.option === option);
    return { ...state, feedback: { correct: false, message: hint?.message ?? TRY_AGAIN_MESSAGE } };
  }
  const chat = choice.reply ? [...state.chat, { speaker: '野間' as const, text: option }] : state.chat;
  return { ...state, chat, feedback: { correct: true, explanation: choice.explanation } };
}

/** 競合解決の画面に出す、衝突したファイルの中身と記号のラベル。ours（parts の ours）が上 */
export type ConflictView = { parts: ConflictPart[]; labels: MarkerLabels };

/** 衝突していなければ null（github で Commit merge を押したあとなど） */
export function conflictView(repo: RepoState, work: ConflictMiniwork): ConflictView | null {
  if (work.style === 'local') {
    const parts = repo.merge?.parts[work.file];
    return repo.merge && parts ? { parts, labels: { top: 'HEAD', bottom: repo.merge.branch } } : null;
  }
  const pr = repo.pullRequests.findLast((p) => p.state === 'open');
  if (!pr || pr.mergeable !== false) return null;
  const file = pullRequestConflicts(repo).find((f) => f.path === work.file);
  return file?.parts ? { parts: file.parts, labels: { top: pr.from, bottom: pr.into } } : null;
}

/** 競合解決のボタン：結果をプレビューに出す。間違いならヒントを出す（選び直せる） */
export function chooseConflict(state: PlayerState, choice: ConflictChoice): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'conflict' || state.feedback?.correct || state.conflict?.marked) return state;
  const conflict = { choice, marked: false };
  if (choice === work.answer) return { ...state, conflict, feedback: null };
  const hint = work.options.find((o) => o.choice === choice)?.hint ?? TRY_AGAIN_MESSAGE;
  return { ...state, conflict, feedback: { correct: false, message: hint } };
}

/** 選んだ結果が、確定できるものか。できないときは、出すヒント */
function conflictProblem(state: PlayerState, work: ConflictMiniwork): string | null {
  const choice = state.conflict?.choice ?? null;
  if (choice === null) return MARKERS_LEFT_MESSAGE;
  const view = conflictView(state.session.repo, work);
  if (!view) throw new Error(`${work.id}: ${work.file} は衝突していません`);
  const result = resolveParts(view.parts, choice);
  if (hasConflictMarkers(result)) return MARKERS_LEFT_MESSAGE;
  if (choice !== work.answer) return work.options.find((o) => o.choice === choice)?.hint ?? TRY_AGAIN_MESSAGE;
  return null;
}

/**
 * 「決定」（local）／「Mark as resolved」（github）。
 * 記号が残っていれば警告、間違いならヒント。正しければ、local は作業フォルダに反映して正解にする。
 * github は、Commit merge を押せるようにする
 */
export function confirmConflict(state: PlayerState): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'conflict' || state.feedback?.correct || state.conflict?.marked) return state;
  const problem = conflictProblem(state, work);
  if (problem !== null) return { ...state, feedback: { correct: false, message: problem } };
  if (work.style === 'github') return { ...state, conflict: { choice: work.answer, marked: true }, feedback: null };
  const repo = resolveConflictFile(state.session.repo, work.file, work.answer);
  return { ...state, session: { ...state.session, repo }, feedback: { correct: true, explanation: work.explanation } };
}

/** 「Commit merge」（github）：プルリクエストの道に、合体のコミットを足す。編集画面は閉じる */
export function commitMergeOnGithub(state: PlayerState): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'conflict' || work.style !== 'github' || !state.conflict?.marked || state.feedback?.correct) {
    return state;
  }
  const repo = resolvePullRequestConflicts(state.session.repo, { [work.file]: work.answer }, work.commitId!);
  return {
    ...state,
    session: { ...state.session, repo },
    conflictEditor: false,
    feedback: { correct: true, explanation: work.explanation },
  };
}

/** 仕分けの「確認」。placements は、cards と同じ順の、入れた枠の名前。全部入れ終えるまでは答え合わせをしない */
export function submitSort(state: PlayerState, placements: (string | null)[]): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'sort' || state.feedback?.correct) return state;
  const sort = work.cards.flatMap((card, i): SortResult[] => {
    const bin = placements[i] ?? null;
    if (bin === null) return [];
    if (bin === card.answer) return [{ bin, correct: true }];
    const wrong = work.wrongHints?.find((h) => h.bin === bin);
    if (!wrong) return [{ bin, correct: false }];
    // withRelated なら、関連する話も一緒に示す（6-1：「指摘する」を「このままでOK」に入れたとき）
    return [wrong.withRelated && card.related ? { bin, correct: false, hint: wrong.message, related: card.related } : { bin, correct: false, hint: wrong.message }];
  });
  if (sort.length < work.cards.length) return state;
  // 採点しない仕分け（6-1）は、全体の「正解！」「もう一度考えてみよう」を出さない（カードごとのヒントだけ）
  const feedback: Feedback = sort.every((r) => r.correct)
    ? work.ungraded
      ? { correct: true, reviewed: true, sort }
      : { correct: true, explanation: work.explanation, sort }
    : { correct: false, message: work.ungraded ? '' : TRY_AGAIN_MESSAGE, sort };
  return { ...state, feedback };
}

/**
 * 並べ替えの「確認」。order はカードの今の並び（上から）。
 * 違っていれば、onWrong を上から見て、最初に合ったヒントを出す（なければ共通の一言）
 */
export function submitOrder(state: PlayerState, order: string[]): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'order' || state.feedback?.correct) return state;
  if (order.length !== work.cards.length) return state;
  if (order.every((card, i) => card === work.cards[i])) {
    return { ...state, feedback: { correct: true, explanation: work.explanation } };
  }
  const hint = work.onWrong.find((h) =>
    h.position !== undefined ? order[h.position] === h.card : order.indexOf(h.card) < order.indexOf(h.before!),
  );
  return { ...state, feedback: { correct: false, message: hint?.message ?? TRY_AGAIN_MESSAGE } };
}

/** reflog の行を選ぶ（5-7①）。正解なら、その行のコミットをグラフに点線の丸で出す */
export function selectReflog(state: PlayerState, line: number): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'reflog' || state.feedback?.correct) return state;
  const entry = state.session.repo.reflog[line];
  if (!entry) return state;
  if (line !== work.answer) {
    const hint = work.onWrong.find((h) => h.line === line);
    return { ...state, feedback: { correct: false, message: hint?.message ?? TRY_AGAIN_MESSAGE } };
  }
  return { ...state, ghost: entry.commitId, feedback: { correct: true, explanation: work.explanation } };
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
  // カードがもともとクォートつき（5-5）なら、そのまま出す
  return tokens.map((t, i) => (i > 0 && tokens[i - 1] === '-m' && !t.startsWith('"') ? `"${t}"` : t)).join(' ');
}

/** 2つ組み立てる問題で、いま組み立てているコマンドの正解 */
export function commandAnswer(work: CommandMiniwork, step: number): string[] {
  return step === 1 && work.then ? work.then : work.answer;
}

/**
 * コマンド組み立ての「実行」。
 * 正解（answer か alsoCorrect のどれかと一致）なら、シミュレーターで実行して状態とターミナルを更新する。
 * then がある問題は、1つ目の正解を実行したら、2つ目（then）を組み立てる。2つとも実行したら正解。
 * 不正解なら実行せず（状態は変えない）、ヒントを返す。ヒントは、組み立てている順番（step）と
 * いまいる道（head）でも絞る（5-1：main の上で revert しようとした）
 */
export function submitCommand(state: PlayerState, tokens: string[]): PlayerState {
  const work = currentMiniwork(state);
  if (work?.type !== 'command' || state.feedback?.correct) return state;
  const cmd: CommandMiniwork = work;
  const step = state.commandStep;
  const answers = step === 0 ? [cmd.answer, ...(cmd.alsoCorrect ?? [])] : [commandAnswer(cmd, step)];

  if (answers.some((answer) => sameTokens(tokens, answer))) {
    const next = runCommand(state, formatCommand(tokens), tokens);
    if (cmd.then && step === 0) return { ...next, commandStep: 1, feedback: null };
    return {
      ...next,
      feedback: { correct: true, explanation: cmd.explanation, errorExpected: cmd.expectError === true },
    };
  }

  const hint = cmd.onWrong?.find(
    (h) =>
      (h.step === undefined || h.step === step) &&
      (h.head === undefined || h.head === state.session.repo.head) &&
      sameTokens(h.match, h.prefix ? tokens.slice(0, h.match.length) : tokens),
  );
  if (hint) return { ...state, feedback: { correct: false, message: hint.message } };
  // 対応していないコマンドかどうかだけを確かめる（結果の状態は使わない）
  if (execute(state.session, tokens).status === 'unsupported') {
    return { ...state, feedback: { correct: false, message: UNSUPPORTED_MESSAGE } };
  }
  return { ...state, feedback: { correct: false, message: TRY_AGAIN_MESSAGE } };
}
