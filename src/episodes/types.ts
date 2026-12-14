/**
 * 話データの型（prototype-spec.md「話データの形」）。
 * 1話を1つのJSONにし、scenes を順に再生する。ミニワークは miniworks に置いて id で呼ぶ。
 */
import type { RepoState } from '../simulator';

export const SPEAKERS = ['野間', '土井', '茂木', '上司', '地の文'] as const;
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
export type DialogueScene = { type: 'dialogue'; cast?: Cast; lines: Line[] };

/** ミニワークを開始する。終わると次の場面へ進む */
export type MiniworkScene = { type: 'miniwork'; id: string };

/**
 * グラフ・ターミナル出力・ファイルの中身のどれかを、いまの状態から表示する。
 * text は what が terminal のときだけ使える。決まった文をそのまま出す（状態は使わない）
 */
export type ShowScene = {
  type: 'show';
  what: 'graph' | 'terminal' | 'files';
  text?: string;
  /** what が files のときだけ使える。直前のコマンドを実行する前と今の作業フォルダを並べて見せる */
  compare?: boolean;
};

/**
 * シミュレーターにコマンドを直接実行させる（台本で「野間がやったことにする」部分）。
 * edit があれば、run より先に作業フォルダのファイルをその中身に書き換える
 */
export type EventScene = { type: 'event'; edit?: Record<string, string>; run: string[] };

/** 台本で土井が画面に出すコマンドの書き方（例：git add ファイル名）。実行はしない */
export type CommandScene = { type: 'command'; text: string };

export type Scene = DialogueScene | MiniworkScene | ShowScene | EventScene | CommandScene;

export type WrongHint = {
  /** この並びを組み立てたときに出すヒント */
  match: string[];
  message: string;
};

export type CommandMiniwork = {
  id: string;
  type: 'command';
  prompt: string;
  /** カードとして並べる部品。落とし穴やダミーの部品も混ぜる */
  parts: string[];
  answer: string[];
  /** true なら開始時に状態をその話の初期状態に戻す。false なら前の問題の結果を引き継ぐ */
  resetRepo: boolean;
  onWrong?: WrongHint[];
  explanation: string;
  /** エラーが出ることが正解の問題（2-6 e） */
  expectError?: boolean;
};

export type ChoiceMiniwork = {
  id: string;
  type: 'choice';
  prompt: string;
  options: string[];
  answer: string;
  explanation: string;
};

export type Miniwork = CommandMiniwork | ChoiceMiniwork;

export type Episode = {
  id: string;
  title: string;
  initialRepo: RepoState;
  /** commit のたびに先頭から順に使うコミットID（ハッシュ計算はしない）。commit がない話では空 */
  commitIds: string[];
  /** true ならコミットグラフにブランチ名と「いまここ」を出さない（1-5。ブランチは2章で初めて出す） */
  hideBranchNames?: boolean;
  scenes: Scene[];
  miniworks: Miniwork[];
};
