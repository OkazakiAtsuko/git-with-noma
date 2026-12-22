/**
 * 話データの型（prototype-spec.md「話データの形」）。
 * 1話を1つのJSONにし、scenes を順に再生する。ミニワークは miniworks に置いて id で呼ぶ。
 */
import type { ConflictChoice, RepoState, ReviewResult } from '../simulator';

export const SPEAKERS = ['野間', '土井', '茂木', '上司', '現場担当', '地の文'] as const;
export type Speaker = (typeof SPEAKERS)[number];

export type Line = {
  speaker: Speaker;
  text: string;
};

/** 立ち絵として立たせられるキャラ（地の文以外の話し手）。画像が対応表にあるキャラだけ使える */
export type CastMember = Exclude<Speaker, '地の文'>;

/** 立ち絵エリアの枠1〜枠4（左から）に立たせるキャラ。立たせない枠は null */
export type Cast = [CastMember | null, CastMember | null, CastMember | null, CastMember | null];

/**
 * 台詞の並び。cast を指定しない場面は、前の場面の cast を引き継ぐ。
 * 最初の場面で指定がなければ、誰も立たせない
 */
export type DialogueScene = {
  type: 'dialogue';
  cast?: Cast;
  /** true なら、台詞をメッセージ画面（chat パネル）にも出す（4-4、4-5の茂木とのやりとり） */
  chat?: boolean;
  lines: Line[];
};

/** ミニワークを開始する。終わると次の場面へ進む */
export type MiniworkScene = { type: 'miniwork'; id: string };

/**
 * 右側に出すパネル。
 * graph：コミットグラフ（コミットがあるときだけ出る）／terminal：ターミナル／files：作業フォルダのファイルと中身
 * history：グラフとログを並べた履歴（見るだけ。1-6）／folders：フォルダの一覧（1-1、1-2）
 * issues：Issueのカード（2-3）／pullRequest：プルリクエスト（3-4〜。作る前は、作成画面）
 * chat：メッセージ画面（4-4、4-5。茂木とのやりとり）
 * review：レビューするプルリクエスト（6-1。話データの review から描く。シミュレーターの状態は使わない）
 */
export const PANELS = ['graph', 'terminal', 'files', 'history', 'folders', 'issues', 'pullRequest', 'chat', 'review'] as const;
export type Panel = (typeof PANELS)[number];

/** フォルダの一覧に出す1行 */
export type FolderItem = {
  name: string;
  /** true ならファイルではなくフォルダ（.git など） */
  folder?: boolean;
  /** 作者メモ（中身の説明）。Folder の showMemo が true のときだけ画面に出す */
  memo?: string;
};

/** folders パネルに並べるフォルダ。シミュレーターの状態とは関係のない、見せるだけのもの */
export type Folder = { name: string; showMemo?: boolean; items: FolderItem[] };

/** issues パネルに出す、やることを書いたカード */
export type Issue = {
  number: number;
  title: string;
  /** やること */
  todo: string;
  /** 理由 */
  reason: string;
  /** 終わりの条件 */
  done: string;
};

/**
 * パネルのどれかに注目させて止まる。グラフ・ターミナル・ファイルなどは、いまの状態から表示する。
 * text は what が terminal のときだけ使える。決まった文をそのまま出す（状態は使わない）
 */
export type ShowScene = {
  type: 'show';
  what: Panel;
  text?: string;
  /** what が files のときだけ使える。直前のコマンドを実行する前と今の作業フォルダを並べて見せる */
  compare?: boolean;
  /**
   * what が pullRequest のときだけ使える。'resolveConflicts' なら、プルリクエスト画面の
   * Resolve conflicts を押すまで次へ進めない（押すと、GitHub風の編集画面が開く。4-4）
   */
  waitFor?: 'resolveConflicts';
};

/** プルリクエストの作成画面に出す、入れ先・入れる道・レビューする人 */
export type PullRequestDraft = { into: string; from: string; reviewer: string };

/**
 * GitHubの画面でする操作。git のコマンドではないので、run ではなくここに書く。
 * 対象は、いま開いているプルリクエスト。
 * openPullRequest の written は、タイトルと説明を書いた自由入力のミニワークの id
 */
export type GithubAction =
  | ({ do: 'openPullRequest'; written: string } & PullRequestDraft)
  | { do: 'comment'; author: string; text: string }
  | { do: 'review'; author: string; result: ReviewResult }
  /** Merge pull request。commitId は、GitHub側の入れ先に足すコミットのID */
  | { do: 'merge'; commitId: string };

/**
 * シミュレーターにコマンドを直接実行させる（台本で「野間がやったことにする」部分）。
 * edit があれば、run より先に作業フォルダのファイルをその中身に書き換える。
 * 画面に止まらずに次の場面へ進む
 */
export type EventScene = {
  type: 'event';
  /**
   * 見ているリポジトリを、Episode の repos にある名前のものに切り替える（edit と run より先）。
   * null なら、切り替える前の自分のリポジトリに、そのときの状態のまま戻る
   */
  repo?: string | null;
  /** 右側に出すパネルを、ここから変える */
  panels?: Panel[];
  /** folders パネルの中身を、ここから変える */
  folders?: Folder[];
  /** issues パネルの中身を、ここから変える */
  issues?: Issue[];
  /** プルリクエストの作成画面を出す */
  draft?: PullRequestDraft;
  edit?: Record<string, string>;
  /** コミットグラフの点の横に出す注釈（コミットID → 注釈）を、ここから変える。null なら消す（5-1） */
  notes?: Record<string, GraphNote> | null;
  /** run のあとに、GitHub側の状態を変える */
  github?: GithubAction[];
  run: string[];
};

/** コミットグラフの点の横に出す注釈。bad なら橙（5-1 の確認結果の ×） */
export type GraphNote = { text: string; bad?: boolean };

/** 台本で土井が画面に出すコマンドの書き方（例：git add ファイル名）。実行はしない */
export type CommandScene = { type: 'command'; text: string };

/** 野間のお作法ノート（6-1）。title と、・の項目を、ノート風のカードで見せる。読むだけ */
export type NoteScene = { type: 'note'; title: string; items: string[] };

/** 台本で画面に出すコードの一部（5-4 の const API_KEY = …）。file はファイル名。実行も保存もしない */
export type CodeScene = { type: 'code'; file: string; text: string };

export type Scene = DialogueScene | MiniworkScene | ShowScene | EventScene | CommandScene | CodeScene | NoteScene;

export type WrongHint = {
  /** この並びを組み立てたときに出すヒント */
  match: string[];
  /** true なら、match で始まる並びすべてに出す（「git pull ～」など）。上から順に見て、最初に合ったものを使う */
  prefix?: boolean;
  /** 2つ組み立てる問題（then があるもの）で、0なら1つ目、1なら2つ目を組み立てているときだけ出す */
  step?: number;
  /** この道にいるときだけ出す（5-1：main の上で revert しようとした） */
  head?: string;
  message: string;
};

/**
 * 「ヒント」ボタンで出すヒント（1〜3件、段階の順。1件60字以内）。書かなければ、ボタンを出さない。
 * `…` で囲んだ部分は、等幅のチップで出す。まちがえたときに出る onWrong・wrongHints などとは別のもの
 */
export type Hints = { hints?: string[] };

export type CommandMiniwork = Hints & {
  id: string;
  type: 'command';
  prompt: string;
  /** カードとして並べる部品。落とし穴やダミーの部品も混ぜる */
  parts: string[];
  /** true なら、問題を始めるときにある道（ブランチ）の名前を、parts のあとにカードとして足す */
  branchParts?: boolean;
  answer: string[];
  /**
   * 2つ目に組み立てるコマンド（5-1②・5-5②・5-7③）。answer を実行したあと、カードを並べ直して、これを組み立てる。
   * 2つとも実行したら正解
   */
  then?: string[];
  /** answer のほかに正解とする並び（ファイル名の順が違うだけのものなど）。組み立てたとおりに実行する */
  alsoCorrect?: string[][];
  /** true なら開始時に状態をその話の初期状態に戻す。false なら前の問題の結果を引き継ぐ */
  resetRepo: boolean;
  onWrong?: WrongHint[];
  explanation: string;
  /** エラーが出ることが正解の問題（2-6 e） */
  expectError?: boolean;
};

export type ChoiceMiniwork = Hints & {
  id: string;
  type: 'choice';
  prompt: string;
  options: string[];
  answer: string;
  explanation: string;
  /** 不正解の選択肢ごとの解説。書いていない選択肢は、共通の「もう一度考えてみよう」 */
  onWrong?: { option: string; message: string }[];
  /** true なら、始めるたびに選択肢をばらばらに並べる（4-5。正解がいつも同じ位置にならないように） */
  shuffle?: boolean;
  /** true なら、正解した選択肢を、野間の返事としてメッセージ画面に出す（4-5） */
  reply?: boolean;
  /**
   * 並べて見せる固定のグラフ（4-3は2つ、5-6は3つ）。シミュレーターは動かさない。
   * 並びは始めるたびにばらばらにし、options は「左」「右」（3つなら「左」「中」「右」）、answer は正解のグラフの name にする
   */
  graphs?: ComparedGraph[];
};

/** 並べて見せる固定のグラフ。rewritten は「作り直し」の印（ダッシュ）を付けるコミット */
export type ComparedGraph = { name: string; repo: RepoState; rewritten?: string[] };

/** 競合解決の画面のボタン1つ。choice は残す側（head は記号の ours 側、theirs は取り込む側） */
export type ConflictOption = { choice: ConflictChoice; label: string; hint?: string };

/**
 * 競合解決：衝突したファイルの両側から、残す側を選ぶ。
 * local（4-2）：手元の merge の衝突。記号は HEAD と道の名前で、今いる道が上。「決定」で作業フォルダに反映する。
 * github（4-4）：プルリクエストの衝突。記号は道の名前で、プルリクエストの道が上、入れ先が下。
 * 「Mark as resolved」のあと「Commit merge」で、プルリクエストの道に合体のコミット（commitId）を足す
 */
export type ConflictMiniwork = Hints & {
  id: string;
  type: 'conflict';
  prompt: string;
  style: 'local' | 'github';
  file: string;
  /** ボタン（画面に並べる順） */
  options: ConflictOption[];
  answer: ConflictChoice;
  explanation: string;
  /** github のときだけ。Commit merge で足すコミットのID */
  commitId?: string;
};

export type SortCard = {
  text: string;
  /** カードに、text の下に小さく出す説明（5-3） */
  note?: string;
  /** レビューするプルリクエストの、このカードに当たる項目（ReviewItem の id）。カードを押すと、その項目を目立たせる（6-1） */
  target?: string;
  /** 関連する話（台本の表記のまま。例：5-3、3-6・4-4）。間違いのヒントと、仕分けのあとの一覧に出す（6-1） */
  related?: string;
  /**
   * 仕分けのあとに出す、茂木の見本コメント（6-1。読むだけ）。
   * todo があれば、台本にまだ本文がなく、text は仮（解説の文）であることの印
   */
  comment?: { author: string; text: string; todo?: string };
  /** 正解の枠（bins のどれか） */
  answer: string;
  explanation: string;
};

/** 仕分け：カードをドラッグして枠に入れ、「確認」で全部まとめて答え合わせをする。解説はカードごとに出す */
export type SortMiniwork = Hints & {
  id: string;
  type: 'sort';
  prompt: string;
  bins: string[];
  /** 画面に並べる順に書く（正解ごとに固まらないように混ぜておく） */
  cards: SortCard[];
  /** true なら、カードを始めるたびにばらばらに並べる */
  shuffle?: boolean;
  /** 全部正解したときに出す一言（カードごとの解説とは別） */
  explanation?: string;
  /**
   * 間違えて入れた枠ごとのヒント（5-3）。bin に入れたカードが、そこが正解でないときに、カードの解説の代わりに出す。
   * 書いていなければ、間違えたカードにも解説を出す
   */
  wrongHints?: { bin: string; message: string; withRelated?: boolean }[];
  /** 全部正解したら、bin に入れたカードの text を、title（ファイル名）の中身として出す（5-3 の .gitignore） */
  listAfter?: { title: string; bin: string };
  /**
   * true なら採点しない（6-1）。「正解！」「もう一度考えてみよう」を出さず、全部入れ終えたら「レビューできた！」。
   * 間違えたカードには、ヒントと関連する話だけを出す。仕分けのあとに、全カードの解説と関連する話の一覧を出す
   */
  ungraded?: boolean;
};

/**
 * 並べ替えのヒント。card を position 番目（0から）に置いたとき、
 * または card を before のカードより前に置いたときに出す。上から順に見て、最初に合ったものを使う
 */
export type OrderHint = { card: string; position?: number; before?: string; message: string };

/** 並べ替え（5-4）：カードを正しい順に並べて「確認」。最初の並びは、始めるたびにばらばらにする */
export type OrderMiniwork = Hints & {
  id: string;
  type: 'order';
  prompt: string;
  /** 正しい順に書く */
  cards: string[];
  onWrong: OrderHint[];
  explanation: string;
};

/**
 * reflog の行を選ぶ（5-7①）。行は、いまの状態の git reflog の出力（HEAD@{n} の n で指す）。
 * 正解すると、選んだ行のコミットを、グラフに点線の丸で出す（たどれないとき）。
 * notes は、正解したあとに行の横に出す説明（捨てたかったもの／必要だったもの）
 */
export type ReflogMiniwork = Hints & {
  id: string;
  type: 'reflog';
  prompt: string;
  answer: number;
  onWrong: { line: number; message: string }[];
  notes: { line: number; text: string }[];
  /** 台本に解説がないので省略できる（説明は notes で出す） */
  explanation?: string;
};

export type FreeTextField = { label: string; sample: string; multiline?: boolean };

/** 自由入力：採点はしない。書いたあとに、見本と並べて、checks を自分で見比べる。1つ目の欄がタイトル、残りが説明 */
export type FreeTextMiniwork = {
  id: string;
  type: 'freeText';
  prompt: string;
  pullRequest: PullRequestDraft;
  fields: FreeTextField[];
  checks: { label: string; text: string }[];
};

/** グラフ操作：宙に浮いたコミットを、道の先にドラッグして置く。正解なら、いまいる道（answer と同じ）に載る */
export type PlaceCommitMiniwork = Hints & {
  id: string;
  type: 'placeCommit';
  prompt: string;
  commit: { message: string; edit: Record<string, string> };
  /** 置き場所の候補（ブランチ名） */
  targets: string[];
  answer: string;
  onWrong: { target: string; message: string }[];
  explanation: string;
};

export type Miniwork =
  | CommandMiniwork
  | ChoiceMiniwork
  | SortMiniwork
  | FreeTextMiniwork
  | PlaceCommitMiniwork
  | ConflictMiniwork
  | OrderMiniwork
  | ReflogMiniwork;

/** レビューするプルリクエストの、変更されたファイル。lines は差分の行（added は青、removed は橙） */
export type ReviewFile = { path: string; lines: { type: 'same' | 'added' | 'removed'; text: string }[] };

/**
 * レビューする側から見るプルリクエスト（6-1）。シミュレーターの状態とは関係なく、話データだけで描く。
 * 項目の id（branch・commit-0・file-ファイル名・description・checks・into など）を、仕分けのカードの target で指す
 */
export type ReviewPullRequest = {
  number: number;
  title: string;
  author: string;
  from: string;
  into: string;
  commits: { id: string; message: string }[];
  /** 説明欄の本文（何を・なぜ） */
  description: string;
  /** 説明欄の「確認した画面」のチェック欄 */
  checks: { label: string; checked: boolean }[];
  files: ReviewFile[];
};

/** その話で教える、またはミニワークで使う、git のコマンドか GitHub の機能。話の一覧のポップアップに出す */
export type Topic = {
  kind: 'git' | 'github';
  /** オプションまで含めた書き方か、GitHub の画面で使う名前（例：git commit -m、Pull Request） */
  name: string;
  /** 初心者向けの一言説明（20字以内） */
  note: string;
};

export type Episode = {
  id: string;
  title: string;
  /** 出てくる順に6件まで。ない話も、省略せずに空の配列を書く */
  topics: Topic[];
  initialRepo: RepoState;
  /** 話の途中で event の repo で切り替える、ほかのリポジトリ（1-6のチームのリポジトリ、2-4と2-5の「もしも」）。名前 → 状態 */
  repos?: Record<string, RepoState>;
  /** 右側に出すパネル。省略すると graph・terminal・files */
  panels?: Panel[];
  /** commit のたびに先頭から順に使うコミットID（ハッシュ計算はしない）。commit がない話では空 */
  commitIds: string[];
  /** true ならコミットグラフにブランチ名と「いまここ」を出さない（1章。ブランチは2章で初めて出す） */
  hideBranchNames?: boolean;
  /** true ならコミットグラフの点に、メモの下にコミットIDも出す（IDを選ぶ・打つ問題がある 5-1・5-5〜5-7） */
  showCommitIds?: boolean;
  /** review パネルに出す、レビューするプルリクエスト（6-1） */
  review?: ReviewPullRequest;
  scenes: Scene[];
  miniworks: Miniwork[];
};
