// @vitest-environment jsdom
/**
 * 画面をクリックで操作して、全話を最後まで遊べることを確かめる。
 * 話の一覧から始め、台詞は「次へ」、選択は正解のボタン、コマンド組み立ては正解のカードを順にクリックして「実行」、
 * 仕分けはカードを正解の枠にドラッグして「確認」、自由入力は見本を書いて「書けた」、グラフ操作は正解の道の先にドラッグする。
 * 途中で、各話の山場（間違いのヒント、グラフ、ファイルの前後、エラーが正解の問題）の表示も確かめる。
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { EpisodePlayer } from '../EpisodePlayer';
import { episodes } from '../../episodes';
import type { Episode } from '../../episodes';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const click = (el: Element) => fireEvent.click(el);

function nextButton(): HTMLElement | null {
  return screen.queryAllByRole('button', { name: '次へ ▶' })[0] ?? null;
}

/** カード置き場から、まだ使っていないそのカードをクリックする */
function clickCard(miniwork: HTMLElement, text: string) {
  const pool = within(miniwork).getByLabelText('カード置き場');
  const card = within(pool)
    .getAllByRole('button')
    .find((b) => b.textContent === text && !(b as HTMLButtonElement).disabled);
  if (!card) throw new Error(`カード「${text}」がありません`);
  click(card);
}

/** 仕分けのカードを、枠にドラッグする */
function dragCard(miniwork: HTMLElement, text: string, bin: string) {
  const card = within(miniwork).getByText(text, { selector: '.sort-card-text' }).closest('.sort-card')!;
  const target = within(miniwork).getByRole('group', { name: bin });
  fireEvent.dragStart(card);
  fireEvent.dragOver(target);
  fireEvent.drop(target);
}

const SOLVED = /^(正解！|書けた！)/;

/** 宙に浮いたコミットを、道の先にドラッグする */
function placeOn(miniwork: HTMLElement, branch: string) {
  const zone = within(miniwork).getByRole('group', { name: `${branch}の先` });
  fireEvent.dragStart(within(miniwork).getByTestId('floating-commit'));
  fireEvent.dragOver(zone);
  fireEvent.drop(zone);
}

type Hooks = {
  /** ミニワークを解く前に呼ぶ（間違いを試すなど） */
  beforeSolve?: (id: string, miniwork: HTMLElement) => void;
  /** ミニワークを解いた直後に呼ぶ */
  afterSolve?: (id: string, miniwork: HTMLElement) => void;
  /** show の場面で呼ぶ */
  onShow?: (hint: string) => void;
};

/** いま開いている話を最後まで進める */
function playToEnd(episode: Episode, hooks: Hooks = {}) {
  for (let guard = 0; guard < 500; guard++) {
    if (screen.queryByText('この話はおしまい。おつかれさまでした！')) return;

    const miniwork = screen.queryByTestId('miniwork');
    if (miniwork && !within(miniwork).queryByText(SOLVED)) {
      const id = miniwork.dataset.id!;
      const work = episode.miniworks.find((m) => m.id === id)!;
      hooks.beforeSolve?.(id, miniwork);
      if (work.type === 'choice') {
        click(within(miniwork).getByRole('button', { name: work.graphs ? rebaseSide() : work.answer }));
      } else if (work.type === 'conflict') {
        click(within(miniwork).getByRole('button', { name: work.options.find((o) => o.choice === work.answer)!.label }));
        if (work.style === 'local') click(within(miniwork).getByRole('button', { name: '決定' }));
        else {
          click(within(miniwork).getByRole('button', { name: 'Mark as resolved' }));
          click(within(miniwork).getByRole('button', { name: 'Commit merge' }));
        }
      } else if (work.type === 'sort') {
        for (const el of within(miniwork).getAllByTestId('sort-card')) {
          if (el.getAttribute('draggable') === 'false') continue; // 正解して動かせなくなったカード
          const card = work.cards.find((c) => el.querySelector('.sort-card-text')!.textContent!.replace(/^[○×] /, '') === c.text)!;
          fireEvent.dragStart(el);
          fireEvent.drop(within(miniwork).getByRole('group', { name: card.answer }));
        }
        click(within(miniwork).getByRole('button', { name: '確認' }));
      } else if (work.type === 'freeText') {
        for (const f of work.fields) fireEvent.change(within(miniwork).getByLabelText(f.label), { target: { value: f.sample } });
        click(within(miniwork).getByRole('button', { name: '書けた' }));
      } else if (work.type === 'placeCommit') {
        placeOn(miniwork, work.answer);
      } else {
        for (const token of work.answer) clickCard(miniwork, token);
        click(within(miniwork).getByRole('button', { name: '実行' }));
      }
      expect(within(miniwork).getByText(SOLVED)).toBeTruthy();
      hooks.afterSolve?.(id, miniwork);
      continue;
    }

    const hint = screen.queryByText(/を見てみよう$/);
    if (hint) hooks.onShow?.(hint.textContent!);
    checkCast();

    const next = nextButton();
    if (!next) throw new Error(`${episode.id}: 進めるボタンがありません`);
    // Resolve conflicts を押すまで進めない場面（4-4）
    if ((next as HTMLButtonElement).disabled) {
      click(screen.getByRole('button', { name: 'Resolve conflicts' }));
      continue;
    }
    click(next);
  }
  throw new Error(`${episode.id}: 最後まで進みませんでした`);
}

/**
 * 立ち絵：野間は枠2、土井は枠3に立つ（1-1で上司が来ているあいだは、上司が枠1）。台詞の話し手だけが上がって明るく、
 * 地の文・ミニワーク・show などでは誰も話していない。茂木は話す場面だけ枠4に立つ。
 * 現場担当（電話の声）は立ち絵がないので、名前と台詞だけが出る
 */
function checkCast() {
  const figures = screen.getAllByRole('img').filter((el) => el.closest('.cast-figure'));
  const names = figures.map((img) => img.getAttribute('alt'));
  const boss = names.includes('上司') ? [['cast-frame-1', '上司']] : [];
  const mogi = names.includes('茂木') ? [['cast-frame-4', '茂木']] : [];
  expect(figures.map((img) => [img.closest('[data-testid^="cast-frame-"]')!.getAttribute('data-testid'), img.getAttribute('alt')])).toEqual([
    ...boss,
    ['cast-frame-2', '野間'],
    ['cast-frame-3', '土井'],
    ...mogi,
  ]);
  const speaker = document.querySelector('.dialogue-speaker')?.textContent ?? null;
  const speaking = [...document.querySelectorAll('.cast-figure[data-speaking="true"]')].map((f) => f.getAttribute('data-name'));
  expect(speaking).toEqual(speaker === null || speaker === '現場担当' ? [] : [speaker]);
  castChecks++;
}
let castChecks = 0;

/** 2つ並べたグラフのうち、「作り直し」の印があるほう（rebase）の側 */
function rebaseSide(): string {
  const left = within(screen.getByTestId('compare-左')).getAllByTestId('graph-id');
  return left.some((id) => id.getAttribute('data-rewritten') === 'true') ? '左' : '右';
}

const terminalText = () => screen.getByTestId('terminal').textContent ?? '';
const graphLabels = () => screen.queryAllByTestId('graph-label').map((l) => l.textContent);
/** GitHub側の印 → 付いているコミット */
const remoteLabels = () =>
  Object.fromEntries(screen.queryAllByTestId('graph-remote-label').map((l) => [l.textContent, l.getAttribute('data-commit')]));
const pullRequest = () => screen.getByTestId('pull-request').textContent!;

it('話の一覧から全話を順に最後まで遊べて、進み具合が保存される', () => {
  render(<App />);
  const ep = (id: string) => episodes.find((e) => e.id === id)!;
  const nextEpisode = (id: string) => {
    click(screen.getByRole('button', { name: /次の話へ/ }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(`${id} `);
  };

  // 話の一覧：まだ何もクリアしていないので、1-1 に「つづき」
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
    '1-1gitってなあに？つづき',
    '1-2リポジトリとは？',
    '1-3addしてみよう！',
    '1-4状態と差分を確認してみよう！',
    '1-5commitしてみよう！',
    '1-6履歴を見てみよう！',
    '1-7コミットメッセージ',
    '1-8コミットするタイミングっていつよ？',
    '2-1ブランチを切ってみよう！',
    '2-2ブランチを切り替えよう！',
    '2-3Issueってなんだい？',
    '2-4ブランチ命名の使命',
    '2-5mainブランチはどうして汚さないのか',
    '2-6ブランチのあれこれ',
    '3-1GitHubの登場！gitとの違いは？',
    '3-2リポジトリを繋いでみよう！',
    '3-3pushしてみよう！',
    '3-4プルリクエストを送ろう！',
    '3-5レビュー',
    '3-6レビューを直したらどうなるの？',
    '3-7pullでソースコードを手元に',
    '3-8mainへ直接pushしちゃった！？',
    '3-9すでにあるプロジェクトに参加する場合はどうすればいいの？',
    '4-1mergeさせてみよう',
    '4-2衝突してしまったソースコード',
    '4-3mergeとrebaseの違いは？',
    '4-4プルリクエストで衝突！？',
    '4-5話し合いで解決できそう？',
  ]);

  // ── 1-1 ──
  click(screen.getByRole('button', { name: /1-1/ }));
  expect(screen.queryByTestId('terminal')).toBeNull(); // 使わないパネルは出さない
  expect(screen.queryByTestId('folders')).toBeNull(); // 共有フォルダを開くまでは出さない
  playToEnd(ep('1-1'), {
    beforeSolve: () => {
      const folder = screen.getByRole('group', { name: '共有フォルダ' });
      expect(within(folder).getAllByRole('listitem')).toHaveLength(6);
      expect(folder.textContent).not.toContain('ボタンを大きくした'); // 作者メモは出さない
    },
  });
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '1-1' });

  // ── 1-2 ──
  nextEpisode('1-2');
  playToEnd(ep('1-2'), {
    beforeSolve: (id) => {
      if (id === '1-2-a') expect(screen.getByRole('group', { name: 'B' }).textContent).toContain('📁 .git');
      if (id === '1-2-b') expect(screen.queryByTestId('folders')).toBeNull();
    },
  });

  // ── 1-3 ──
  nextEpisode('1-3');
  expect(screen.getByText('土井')).toBeTruthy();
  expect(screen.queryByLabelText('コミットグラフ')).toBeNull(); // コミットがないのでグラフは出ない
  playToEnd(ep('1-3'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '1-3-a') return;
      // 落とし穴の『.』を選ぶとヒントが出て、状態は変わらない
      for (const t of ['git', 'add', '.']) clickCard(miniwork, t);
      click(within(miniwork).getByRole('button', { name: '実行' }));
      expect(within(miniwork).getByText('『.』だと、作りかけのファイルも入ってしまうよ')).toBeTruthy();
      expect(terminalText()).not.toContain('$ git add .');
      // 対応していないコマンド
      click(within(miniwork).getByRole('button', { name: 'クリア' }));
      for (const t of ['git', 'init']) clickCard(miniwork, t);
      click(within(miniwork).getByRole('button', { name: '実行' }));
      expect(within(miniwork).getByText('このコマンドはまだ使えません')).toBeTruthy();
      click(within(miniwork).getByRole('button', { name: 'クリア' }));
    },
    afterSolve: (id) => {
      if (id === '1-3-a') expect(terminalText()).toContain('実行しました（表示はありません）');
    },
  });

  // ── 1-4 ──
  nextEpisode('1-4');
  playToEnd(ep('1-4'), {
    afterSolve: (id) => {
      if (id === '1-4-a') expect(terminalText()).toContain('Changes not staged for commit:\n\tmodified:   打刻画面');
      if (id === '1-4-c') expect(terminalText()).toContain('+    <button>退勤する</button>');
    },
  });

  // ── 1-5 ──
  nextEpisode('1-5');
  playToEnd(ep('1-5'), {
    afterSolve: (id) => {
      if (id === '1-5-a') {
        expect(terminalText()).toContain('[main (root-commit) a21c5f9] ボタンを大きくした');
        expect(screen.getAllByTestId('graph-node')).toHaveLength(1);
      }
      if (id === '1-5-c2') expect(screen.getAllByTestId('graph-node')).toHaveLength(2);
    },
    onShow: () => {
      // 1-5 ではブランチ名と「いまここ」を出さない
      expect(graphLabels()).toEqual([]);
      expect(screen.getByLabelText('コミットグラフ').textContent).not.toContain('いまここ');
    },
  });

  // ── 1-6 ──
  nextEpisode('1-6');
  playToEnd(ep('1-6'), {
    afterSolve: (id) => {
      if (id === '1-6-a') expect(terminalText()).toContain('commit 4b7d8e0\nAuthor: 野間\nDate:   12月10日 15:20');
    },
    beforeSolve: (id) => {
      if (id === '1-6-a') return;
      // 後半は、チームの履歴をグラフ（名札とメモ）とログ（Author と Date も）で並べて見せるだけ
      expect(screen.queryByTestId('terminal')).toBeNull();
      expect(screen.getAllByTestId('history-node').map((n) => n.textContent)).toContain('b04d7c8入力欄の幅を広げた');
      expect(screen.getAllByTestId('history-node')).toHaveLength(5);
      expect(screen.getByTestId('history').textContent).toContain('Author: 茂木\nDate:   12月9日 17:40');
    },
  });

  // ── 1-7 ──
  nextEpisode('1-7');
  playToEnd(ep('1-7'), {
    beforeSolve: (_, miniwork) => {
      const check = () => within(miniwork).getByRole('button', { name: '確認' }) as HTMLButtonElement;
      const cards = () => within(miniwork).getAllByTestId('sort-card').map((c) => c.textContent);
      expect(check().disabled).toBe(true);
      // 全部を「分かりやすいメモ」に入れて確認すると、カードごとに結果と解説が出る
      const texts = cards() as string[];
      for (const text of texts) dragCard(miniwork, text, '分かりやすいメモ');
      click(check());
      expect(cards()).toContain('× 修正何を直したか分からない');
      expect(cards()).toContain('○ 入力欄の幅を広げた一つの変更を、短く書いている');
      expect(within(miniwork).getByText('もう一度考えてみよう')).toBeTruthy();
      expect(nextButton()).toBeNull();
      expect(check().disabled).toBe(true); // 何も動かさずに、もう一度は確認できない
      // 動かしたカードの結果は消える（残りは playToEnd が正解の枠に入れ直す）
      dragCard(miniwork, '修正', '分かりにくいメモ');
      expect(cards()).toContain('修正');
    },
  });

  // ── 1-8 ──
  nextEpisode('1-8');
  const points: number[] = [];
  playToEnd(ep('1-8'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '1-8-b1') return;
      for (const t of ['git', 'add', '.']) clickCard(miniwork, t);
      click(within(miniwork).getByRole('button', { name: '実行' }));
      expect(within(miniwork).getByText(/目的ごとに分けられない/)).toBeTruthy();
      click(within(miniwork).getByRole('button', { name: 'クリア' }));
    },
    afterSolve: () => {
      points.push(screen.getAllByTestId('graph-node').length);
      expect(graphLabels()).toEqual([]);
    },
  });
  expect(points).toEqual([3, 3, 4, 4, 5, 5, 6]); // コミットのたびに点が1つずつ増える

  // ── 2-1 ──
  nextEpisode('2-1');
  expect(screen.queryByLabelText('コミットグラフ')).toBeNull(); // 土井が見せるまでは出さない
  playToEnd(ep('2-1'), {
    onShow: () => expect(graphLabels()).toEqual(['main ← いまここ']), // ラベルが初めて出る
    afterSolve: (id) => {
      if (id === '2-1-a') expect(graphLabels()).toEqual(['main ← いまここ', 'leave-request']);
    },
  });

  // ── 2-2 ──
  nextEpisode('2-2');
  expect(graphLabels()).toEqual(['main ← いまここ', 'leave-request']);
  const compared: string[] = [];
  playToEnd(ep('2-2'), {
    afterSolve: (id) => {
      if (id === '2-2-a') expect(graphLabels()).toEqual(['main', 'leave-request ← いまここ']);
    },
    onShow: (hint) => {
      if (!hint.includes('ファイル')) return;
      // 切り替えの前後のファイルを並べて見せる
      const compare = screen.getByTestId('files-compare');
      expect(compare.textContent).toMatch(/git switch (main|leave-request) の前/);
      const [before, after] = compare.querySelectorAll('.file-list');
      const toMain = compare.textContent!.includes('git switch main');
      expect((toMain ? before : after).textContent).toContain('type="date"');
      expect((toMain ? after : before).textContent).not.toContain('type="date"');
      compared.push(toMain ? 'main' : 'leave-request');
    },
  });
  expect(compared).toEqual(['main', 'leave-request']);

  // ── 2-3 ──
  nextEpisode('2-3');
  const issues: string[] = [];
  playToEnd(ep('2-3'), {
    onShow: () => issues.push(screen.getByTestId('issue-card').textContent!), // 1枚ずつ出る
    beforeSolve: () => expect(screen.getByTestId('issue-card').textContent).toContain('#3'),
  });
  expect(issues.map((t) => t.slice(0, 2))).toEqual(['#1', '#3']);
  for (const text of issues) expect(text).toMatch(/やること.+理由.+終わりの条件.+/);

  // ── 2-4 ──
  nextEpisode('2-4');
  playToEnd(ep('2-4'), {
    beforeSolve: (id) => {
      if (id === '2-4-a') expect(graphLabels()).toEqual(['main ← いまここ', 'new', 'test', 'tmp']);
      if (id === '2-4-b') expect(graphLabels()).toEqual(['main', 'leave-request ← いまここ']);
    },
    afterSolve: (id, miniwork) => {
      if (id !== '2-4-b') return;
      expect(graphLabels()).toEqual(['main', 'feature/1-leave-request ← いまここ']);
      // 名前が変わっても、並べたカードはそのまま
      expect(within(miniwork).getByLabelText('組み立てたコマンド').textContent).toBe(
        '$gitbranch-mleave-requestfeature/1-leave-request',
      );
    },
  });

  // ── 2-5 ──
  nextEpisode('2-5');
  playToEnd(ep('2-5'), {
    afterSolve: (id) => {
      if (id !== '2-5-e') return;
      expect(graphLabels()).toEqual(['main ← いまここ', 'feature/2-smartphone-layout', 'feature/1-leave-request']);
    },
  });

  // ── 2-6 ──
  nextEpisode('2-6');
  playToEnd(ep('2-6'), {
    afterSolve: (id) => {
      if (id === '2-6-a') expect(terminalText()).toContain('* main');
      if (id === '2-6-c') expect(graphLabels()).not.toContain('feature/1-leave-reqeust');
      if (id === '2-6-e') {
        expect(screen.getByText('正解！ エラーが出ることを確かめられた')).toBeTruthy();
        expect(terminalText()).toContain('would be overwritten by checkout');
      }
      if (id === '2-6-g') expect(screen.getByTestId('terminal').textContent).toContain('modified:   休暇申請画面');
    },
  });

  // ── 3-1 ──
  nextEpisode('3-1');
  playToEnd(ep('3-1'));

  // ── 3-2 ──
  nextEpisode('3-2');
  playToEnd(ep('3-2'), {
    afterSolve: (id) => {
      if (id === '3-2-a') expect(terminalText()).toContain('実行しました（表示はありません）');
      if (id === '3-2-b') expect(terminalText()).toContain('attendance-system.git (fetch)');
    },
  });

  // ── 3-3 ──
  nextEpisode('3-3');
  expect(remoteLabels()).toEqual({});
  playToEnd(ep('3-3'), {
    afterSolve: (id) => {
      if (id === '3-3-a') expect(remoteLabels()).toEqual({ '☁ origin/main': 'f60b8e5' });
      if (id === '3-3-b') {
        expect(remoteLabels()).toEqual({ '☁ origin/main': 'f60b8e5', '☁ origin/feature/1-leave-request': 'd1e2f3a' });
      }
    },
  });

  // ── 3-4 ──
  nextEpisode('3-4');
  expect(screen.queryByTestId('pull-request')).toBeNull();
  playToEnd(ep('3-4'), {
    beforeSolve: (id, miniwork) => {
      expect(screen.getByTestId('pr-direction').textContent).toBe('main ← feature/1-leave-request');
      if (id === '3-4-b') expect((within(miniwork).getByRole('button', { name: '書けた' }) as HTMLButtonElement).disabled).toBe(true);
    },
    afterSolve: (id, miniwork) => {
      if (id !== '3-4-b') return;
      // 自分の文章と見本が並び、3つの項目を自分で見比べる
      expect(within(miniwork).getAllByText('休暇申請画面を追加する')).toHaveLength(2);
      expect(within(miniwork).getAllByRole('checkbox')).toHaveLength(3);
    },
  });
  expect(pullRequest()).toContain('Open 休暇申請画面を追加する');

  // ── 3-5 ──
  nextEpisode('3-5');
  playToEnd(ep('3-5'), {
    beforeSolve: () => {
      expect(pullRequest()).toContain('茂木のレビュー：変更をリクエスト');
      expect(document.querySelectorAll('.pr-comment')).toHaveLength(3);
    },
    afterSolve: () => expect(screen.getByText('野間「コメントの種類で、やることが違うっす」')).toBeTruthy(),
  });

  // ── 3-6 ──
  nextEpisode('3-6');
  const F1 = '☁ origin/feature/1-leave-request';
  playToEnd(ep('3-6'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '3-6-a') return;
      placeOn(miniwork, 'main');
      expect(within(miniwork).getByText('確認を通る前に、mainに変更が入ってしまうよ')).toBeTruthy();
      expect(within(miniwork).getByTestId('floating-commit')).toBeTruthy(); // 置き直せる
    },
    afterSolve: (id) => {
      const commits = () => document.querySelectorAll('.pr-conversation code').length;
      if (id === '3-6-a') expect([remoteLabels()[F1], commits()]).toEqual(['d1e2f3a', 1]); // 印は一つ手前に残る
      if (id === '3-6-b') expect([remoteLabels()[F1], commits()]).toEqual(['e5a9c41', 2]); // 追いつく
    },
  });
  expect(pullRequest()).toContain('Merged');
  expect(remoteLabels()['☁ origin/main']).toBe('9b2d7f6');

  // ── 3-7 ──
  nextEpisode('3-7');
  playToEnd(ep('3-7'), {
    afterSolve: (id) => {
      const main = screen.getAllByTestId('graph-label').find((l) => l.textContent!.startsWith('main'))!;
      expect(main.getAttribute('data-commit')).toBe(id === '3-7-a' ? 'f60b8e5' : '9b2d7f6');
      expect(screen.getByText(/勤務表画面/).closest('.panel')!.textContent!.includes('type="date"')).toBe(id === '3-7-b');
    },
  });

  // ── 3-8 ──
  nextEpisode('3-8');
  playToEnd(ep('3-8'), {
    beforeSolve: (id) => {
      if (id !== '3-8-a') return;
      expect(terminalText()).toContain('9b2d7f6..c7e3a58  main -> main');
      expect(remoteLabels()['☁ origin/main']).toBe('c7e3a58');
      expect(graphLabels()).toContain('main ← いまここ');
    },
  });

  // ── 3-9（読むだけ） ──
  nextEpisode('3-9');
  playToEnd(ep('3-9'));

  // ── 4-1 ──
  nextEpisode('4-1');
  // 合体していない道が3本、mainから分かれて見える。origin の印は main と スマホ対応の道
  expect(graphLabels()).toEqual(['main ← いまここ', 'feature/1-leave-request', 'feature/2-smartphone-layout', 'feature/3-clock-out']);
  playToEnd(ep('4-1'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '4-1-a') return;
      clickCard(miniwork, 'git');
      clickCard(miniwork, 'switch');
      clickCard(miniwork, 'feature/3-clock-out');
      click(within(miniwork).getByRole('button', { name: '実行' }));
      expect(within(miniwork).getByText('道を移るコマンドだよ。合体させるには、別のコマンドを使おう')).toBeTruthy();
      expect(terminalText()).not.toContain('git switch'); // 間違いは実行しない
      click(within(miniwork).getByRole('button', { name: 'クリア' }));
    },
    afterSolve: (id) => {
      if (id !== '4-1-a') return;
      // 合体のコミットからは2本の線。退勤ボタンの道の名前は残る
      expect(document.querySelectorAll('.graph-edge[data-to="b1f5d93"]')).toHaveLength(2);
      expect(graphLabels()).toContain('feature/3-clock-out');
      expect(screen.getByText(/退勤した時刻/)).toBeTruthy();
    },
  });
  // 終わりの merge は衝突し、CONFLICT の行だけが赤字
  expect([...document.querySelectorAll('.terminal-red')].map((e) => e.textContent)).toEqual(['CONFLICT']);

  // ── 4-2 ──
  nextEpisode('4-2');
  playToEnd(ep('4-2'), {
    beforeSolve: (id, miniwork) => {
      if (id === '4-2-a') {
        // 記号つきのファイルを、色分けせずに見せる
        const file = screen.getByText(/<<<<<<< HEAD/, { selector: '.file-content' });
        expect(file.textContent).toContain('>>>>>>> feature/2-smartphone-layout');
        expect(file.querySelector('span')).toBeNull();
      }
      if (id !== '4-2-b') return;
      const preview = () => within(miniwork).getByTestId('conflict-preview').textContent!;
      expect(preview()).toContain('<<<<<<< HEAD');
      click(within(miniwork).getByRole('button', { name: '決定' }));
      expect(within(miniwork).getByText('記号が残っています')).toBeTruthy();
      click(within(miniwork).getByRole('button', { name: '両方残す' }));
      expect(within(miniwork).getByText('同じ項目の値を、二つ書くことになるよ。どちらかを選ぼう')).toBeTruthy();
      expect(preview()).toContain('max-width: 480px');
      expect(preview()).toContain('max-width: 100%');
      // 上が今いる道（main）、下が取り込もうとした道
      expect(within(miniwork).getByTestId('conflict-side-top').textContent).toContain('今いる道（main）');
      expect(within(miniwork).getByTestId('conflict-side-top').textContent).toContain('480px');
    },
    afterSolve: (id, miniwork) => {
      if (id === '4-2-b') {
        expect(within(miniwork).getByTestId('conflict-preview').textContent).not.toContain('480px');
        expect(screen.queryByText(/<<<<<<< HEAD/, { selector: '.file-content' })).toBeNull(); // 作業フォルダから記号が消えた
      }
      if (id === '4-2-c2') expect(terminalText()).toContain("[main e2c8a47] Merge branch 'feature/2-smartphone-layout'");
    },
  });

  // ── 4-3 ──
  nextEpisode('4-3');
  playToEnd(ep('4-3'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '4-3-a') return;
      expect(screen.getByTestId('compare-graphs').textContent).not.toContain('rebase'); // 答える前は、どちらか出さない
      click(within(miniwork).getByRole('button', { name: rebaseSide() === '左' ? '右' : '左' }));
      expect(within(miniwork).getByText('もう一度考えてみよう')).toBeTruthy();
    },
    afterSolve: (id) => {
      if (id === '4-3-a') expect(screen.getByTestId('compare-graphs').textContent).toContain('（rebase）');
    },
  });

  // ── 4-4 ──
  nextEpisode('4-4');
  expect(pullRequest()).toContain('このブランチには、解決が必要な衝突があります');
  expect((screen.getByRole('button', { name: 'Merge pull request' }) as HTMLButtonElement).disabled).toBe(true);
  playToEnd(ep('4-4'), {
    beforeSolve: (id, miniwork) => {
      if (id === '4-4-a') {
        // 編集画面の記号は道の名前で、プルリクエストの道が上
        const editor = screen.getByTestId('pr-conflict-editor').textContent!;
        expect(editor.indexOf('<<<<<<< feature/2-smartphone-layout')).toBeLessThan(editor.indexOf('>>>>>>> main'));
      }
      if (id !== '4-4-b') return;
      expect((within(miniwork).getByRole('button', { name: 'Commit merge' }) as HTMLButtonElement).disabled).toBe(true);
      click(within(miniwork).getByRole('button', { name: 'Mark as resolved' }));
      expect(within(miniwork).getByText('記号が残っています')).toBeTruthy();
    },
    afterSolve: (id) => {
      if (id !== '4-4-b') return;
      expect(pullRequest()).not.toContain('解決が必要な衝突');
      expect(pullRequest()).toContain("Merge branch 'main' into feature/2-smartphone-layout");
      expect(remoteLabels()['☁ origin/feature/2-smartphone-layout']).toBe('5f9e3c1');
    },
  });
  expect(pullRequest()).toContain('衝突を解決しました。幅は100%を残しています');
  expect(screen.getAllByTestId('chat-message').map((m) => m.textContent)).toEqual([
    expect.stringMatching(/^茂木野間、さっきのスマホ対応のプルリクエスト/),
  ]);

  // ── 4-5 ──
  nextEpisode('4-5');
  expect(screen.queryByRole('img', { name: 'コミットグラフ' })).toBeNull(); // グラフは出さない
  playToEnd(ep('4-5'), {
    beforeSolve: (id, miniwork) => {
      if (id !== '4-5-a') return;
      click(within(miniwork).getByRole('button', { name: '僕の変更はスマホ対応です。こちらを残してください' }));
      expect(within(miniwork).getByText('一方的で、相手の目的を聞いていないよ')).toBeTruthy();
    },
    afterSolve: (id) => {
      if (id === '4-5-a') expect(screen.getAllByTestId('chat-message').at(-1)!.textContent).toContain('茂木さんの変更は、何のためですか？');
    },
  });
  expect(pullRequest()).toContain('Merged');
  expect(screen.queryByRole('button', { name: /次の話へ/ })).toBeNull(); // 最後の話

  // 一覧に戻ると、全部に「済」
  click(screen.getByRole('button', { name: '話の一覧へ' }));
  expect(screen.getAllByText('済')).toHaveLength(episodes.length);
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '4-5' });
  // 台詞・show などの場面ごとに、立ち絵を確かめた
  expect(castChecks).toBeGreaterThan(100);
});

it('話し手が cast にいないときは、立たせずに台詞だけ出し、コンソールに警告する', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const base = episodes[0];
  const episode: Episode = {
    ...base,
    scenes: [{ type: 'dialogue', cast: [null, '野間', null, null], lines: [{ speaker: '上司', text: 'やあ、順調かい？' }] }],
  };
  render(<EpisodePlayer episode={episode} nextEpisode={null} onCleared={() => {}} onExit={() => {}} onNext={() => {}} />);
  expect(screen.getByText('やあ、順調かい？')).toBeTruthy();
  expect(screen.getByText('上司')).toBeTruthy();
  expect(screen.queryByAltText('上司')).toBeNull();
  expect(document.querySelectorAll('.cast-figure[data-speaking="true"]')).toHaveLength(0);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('話し手「上司」が cast にいません'));
  warn.mockRestore();
});

it('保存された進み具合を読み込み、途中の話から選んで遊べる', () => {
  localStorage.setItem('git-with-noma:progress', JSON.stringify({ lastCleared: '1-5' }));
  render(<App />);
  expect(screen.getAllByText('済')).toHaveLength(5); // 1-1〜1-5
  expect(screen.getByRole('button', { name: /1-6/ }).textContent).toContain('つづき');

  click(screen.getByRole('button', { name: /2-6/ }));
  playToEnd(episodes.find((e) => e.id === '2-6')!);
  click(screen.getByRole('button', { name: '話の一覧へ' }));
  // 2-6 をクリアしたので、そこまで進んだことになる。つづきは 3-1
  expect(screen.getAllByText('済')).toHaveLength(14);
  expect(screen.getByRole('button', { name: /3-1/ }).textContent).toContain('つづき');
});
