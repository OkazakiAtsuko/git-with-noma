/** リポジトリの状態（prototype-spec.md「シミュレーターの状態とコマンド」の形のまま） */
export type RepoState = {
  workingTree: Record<string, string>; // 作業フォルダ：ファイル名 → 中身
  staged: Record<string, string>; // 箱の中：addしたときの中身
  commits: Record<string, Commit>; // コミットID → コミット
  branches: Record<string, string>; // ブランチ名 → 先頭のコミットID
  head: string; // いまいるブランチ名
  stash: Record<string, string>[]; // 預けた変更（新しい順）
};

export type Commit = {
  id: string; // 話データで決めた値を順に使う（ハッシュ計算はしない）
  message: string;
  parent: string | null;
  files: Record<string, string>; // その時点のファイルと中身
};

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
