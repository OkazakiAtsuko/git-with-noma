/** リポジトリの状態（prototype-spec.md「シミュレーターの状態とコマンド」を、全話向けに広げた形） */
export type RepoState = {
  workingTree: Record<string, string>; // 作業フォルダ：ファイル名 → 中身
  staged: Record<string, string>; // 箱の中：addしたときの中身
  commits: Record<string, Commit>; // コミットID → コミット（手元とリモートで共有。リモートだけが持つものも含む）
  branches: Record<string, string>; // ブランチ名 → 先頭のコミットID
  head: string; // いまいるブランチ名
  stash: Record<string, string>[]; // 預けた変更（新しい順）
  remoteUrls: Record<string, string>; // 登録したリモートの住所：リモート名 → URL
  remotes: Record<string, Record<string, string>>; // GitHub側の状態：リモート名 → ブランチ名 → 先頭のコミットID
  remoteTracking: Record<string, string>; // 手元が記憶しているリモートの位置：origin/main など → コミットID
  merge: MergeState | null; // merge中の状態。merge中でなければ null
  reflog: ReflogEntry[]; // HEADの動きの記録（新しい順）
  pullRequests: PullRequest[];
};

/**
 * 話データの initialRepo に書く形。あとから足した項目は省略でき、省略すると「空」になる
 * （補うのは completeRepo）
 */
type OptionalInInitialRepo = 'remoteUrls' | 'remotes' | 'remoteTracking' | 'merge' | 'reflog' | 'pullRequests';
export type InitialRepo = Omit<RepoState, OptionalInInitialRepo | 'commits'> &
  Partial<Pick<RepoState, OptionalInInitialRepo>> & { commits: Record<string, InitialCommit> };

/** 話データに書くコミット。author を省略すると「野間」、date を省略すると空になる */
export type InitialCommit = Omit<Commit, 'author' | 'date'> & Partial<Pick<Commit, 'author' | 'date'>>;

export type Commit = {
  id: string; // 話データで決めた値を順に使う（ハッシュ計算はしない）
  message: string;
  author: string;
  date: string; // 台本の表示どおりの文字列（例：12月10日 15:20）。計算や並べ替えには使わない
  parents: string[]; // 親のコミットID。最初のコミットは空、mergeのコミットは2つ（1つ目が、mergeしたときにいた側）
  files: Record<string, string>; // その時点のファイルと中身
};

/**
 * merge の途中（衝突して止まっているあいだ）の状態。
 * 衝突したファイルの作業フォルダには、記号（<<<<<<< など）つきの中身を書く。
 * 両側の内容は、記号つきの文字列とは別に parts にデータとして持つ（GitHubの画面では上下が逆になるため）
 */
export type MergeState = {
  branch: string; // 取り込もうとした道
  commitId: string; // 取り込もうとした道の先端
  conflicts: string[]; // 衝突していて、まだ add していないファイル（add すると外れる）
  parts: Record<string, ConflictPart[]>; // 衝突したファイル → 中身を、共通の部分と衝突の部分に分けたもの
};

/** 衝突したファイルの中身の一部分。same は両側で決まった行、conflict は両側が別々に変えた行 */
export type ConflictPart =
  | { type: 'same'; lines: string[] }
  | { type: 'conflict'; ours: string[]; theirs: string[] }; // ours：今いる側、theirs：取り込む側

/** 衝突の解き方。head：今いる側を残す／theirs：取り込む側を残す／both：両方を並べる（ours が先） */
export type ConflictChoice = 'head' | 'theirs' | 'both';

export type ReflogEntry = {
  commitId: string; // 操作のあとに HEAD が指したコミットID
  message: string; // 操作の説明（commit: … / reset: moving to HEAD~2 など）
};

export type PullRequest = {
  number: number;
  title: string;
  from: string; // 入れる道
  into: string; // 入れ先
  description: string; // 説明欄。チェック欄（- [ ] …）も含むテキスト
  reviewer: string; // レビューする人
  conversation: ConversationItem[]; // 会話欄（古い順）
  state: 'open' | 'merged';
  /** false なら、入れる道と入れ先が衝突していて、Merge pull request を押せない。省略すると true（衝突なし） */
  mergeable?: boolean;
};

/** レビューの結果。変更をリクエスト／承認 */
export type ReviewResult = 'changes_requested' | 'approved';

export type ConversationItem =
  | { type: 'comment'; author: string; text: string }
  /** 入れる道に載ったコミット。push すると自動で増える */
  | { type: 'commit'; commitId: string }
  | { type: 'review'; author: string; result: ReviewResult }
  | { type: 'merged'; author: string };

/**
 * シミュレーターに渡す単位。RepoState は仕様の形のまま保ち、
 * 次に使うコミットIDの並び（話データで決めた値）を横に持つ。
 */
export type Session = {
  repo: RepoState;
  /** まだ使っていないコミットID。commit のたびに先頭から1つ使う */
  commitIds: string[];
};

/**
 * ok: コマンドが成功した（本物の git の終了コード 0 に相当）
 * error: 本物の git がエラーを返す場面。状態は変わらない
 * unsupported: 試作で対応していないコマンド。状態は変わらない
 */
export type ExecStatus = 'ok' | 'error' | 'unsupported';

export type ExecResult = {
  session: Session;
  output: string;
  status: ExecStatus;
};
