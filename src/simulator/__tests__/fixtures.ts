/**
 * テスト用の4話の初期状態。prototype-spec.md「4話の仕様」の初期状態を書き起こした仮のデータ。
 * ファイルの中身とコミットIDは仮の値（話データのJSONは次の回で作る）。
 */
import type { Commit, RepoState } from '../types';

export const 打刻画面 = {
  ボタン大: '<div class="large">\n    <button>出勤する</button>\n    <button>退勤</button>\n</div>',
  退勤する: '<div class="large">\n    <button>出勤する</button>\n    <button>退勤する</button>\n</div>',
};

export const 勤務表画面 = '<table>勤務表</table>';

export const 休暇申請画面 = {
  作りかけ: '<form>\n  <h1>休暇申請</h1>\n</form>',
  日付あり: '<form>\n  <h1>休暇申請</h1>\n  <input type="date">\n</form>',
  幅を直した: '<form style="width: 100%">\n  <h1>休暇申請</h1>\n</form>',
};

const emptyRepo = (): RepoState => ({
  workingTree: {},
  staged: {},
  commits: {},
  branches: {},
  head: 'main',
  stash: [],
  remoteUrls: {},
  remotes: {},
  remoteTracking: {},
  merge: null,
  reflog: [],
  pullRequests: [],
});

/** 1-3：作業フォルダに『打刻画面』（ボタンを大きくした状態）と『休暇申請画面』（作りかけ）。コミットなし */
export function repo1_3(): RepoState {
  return {
    ...emptyRepo(),
    workingTree: { 打刻画面: 打刻画面.ボタン大, 休暇申請画面: 休暇申請画面.作りかけ },
  };
}

/** 1-5：staged に『打刻画面』（ボタンを大きくした状態）、作業フォルダは『退勤する』にも直した状態。休暇申請画面は管理外。コミットなし（1-4 も同じ） */
export function repo1_5(): RepoState {
  return {
    ...emptyRepo(),
    workingTree: { 打刻画面: 打刻画面.退勤する, 休暇申請画面: 休暇申請画面.作りかけ },
    staged: { 打刻画面: 打刻画面.ボタン大 },
  };
}
export const commitIds1_5 = ['a21c5f9', '4b7d8e0'];

/** 3つのコミット（打刻画面・勤務表画面・休暇申請画面を作った記録）。2-2 と 2-6 の土台 */
function baseCommits(): Record<string, Commit> {
  const c1 = { 打刻画面: 打刻画面.退勤する };
  const c2 = { ...c1, 勤務表画面 };
  const c3 = { ...c2, 休暇申請画面: 休暇申請画面.作りかけ };
  return {
    c1a0001: { id: 'c1a0001', message: '打刻画面を作成', author: '野間', date: '', parents: [], files: c1 },
    c2b0002: { id: 'c2b0002', message: '勤務表画面を作成', author: '野間', date: '', parents: ['c1a0001'], files: c2 },
    c3c0003: { id: 'c3c0003', message: '休暇申請画面を作成', author: '野間', date: '', parents: ['c2b0002'], files: c3 },
  };
}

/** 2-2：コミット3つ。main と leave-request が同じ先頭。head は main。作業フォルダは変更なし */
export function repo2_2(): RepoState {
  const commits = baseCommits();
  return {
    ...emptyRepo(),
    workingTree: { ...commits.c3c0003.files },
    commits,
    branches: { main: 'c3c0003', 'leave-request': 'c3c0003' },
  };
}
export const commitIds2_2 = ['d4d0004'];

/**
 * 2-6：feature/1-leave-reqeust（打ち間違い、main と同じ先頭）、
 * feature/1-leave-request（main より1つ先）、feature/2-smartphone-layout（main と同じ先頭）、main。
 * head は main、作業フォルダは変更なし
 */
export function repo2_6(): RepoState {
  const commits = baseCommits();
  const ahead: Commit = {
    id: 'd4d0004',
    message: '休暇申請画面に日付の入力欄を追加',
    author: '野間',
    date: '',
    parents: ['c3c0003'],
    files: { ...commits.c3c0003.files, 休暇申請画面: 休暇申請画面.日付あり },
  };
  return {
    ...emptyRepo(),
    workingTree: { ...commits.c3c0003.files },
    commits: { ...commits, [ahead.id]: ahead },
    branches: {
      main: 'c3c0003',
      'feature/1-leave-reqeust': 'c3c0003',
      'feature/1-leave-request': 'd4d0004',
      'feature/2-smartphone-layout': 'c3c0003',
    },
  };
}
