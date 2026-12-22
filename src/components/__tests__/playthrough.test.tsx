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
import type { Episode, SortMiniwork } from '../../episodes';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const click = (el: Element) => fireEvent.click(el);

function nextButton(): HTMLElement | null {
  return screen.queryAllByRole('button', { name: '次へ Enter ↵' })[0] ?? null;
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

const SOLVED = /^(正解！|書けた！|レビューできた！)/;

/** 宙に浮いたコミットを、道の先にドラッグする */
function placeOn(miniwork: HTMLElement, branch: string) {
  const zone = within(miniwork).getByRole('group', { name: `${branch}の先` });
  fireEvent.dragStart(within(miniwork).getByTestId('floating-commit'));
  fireEvent.dragOver(zone);
  fireEvent.drop(zone);
}

/** 並べ替えのカードを、↑ を押して、上から cards の順にする */
function orderCards(miniwork: HTMLElement, cards: string[]) {
  cards.forEach((card, target) => {
    const now = () => within(miniwork).getAllByTestId('order-card').findIndex((el) => el.textContent!.includes(card));
    while (now() > target) click(within(miniwork).getByRole('button', { name: `${card} を上へ` }));
  });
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
        const name = !work.graphs ? work.answer : work.graphs.length === 2 ? rebaseSide() : graphSide(work.graphs.find((g) => g.name === work.answer)!.repo);
        click(within(miniwork).getByRole('button', { name }));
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
          const card = work.cards.find((c) => el.querySelector('.sort-card-text')!.textContent!.replace(/^(✔ OK|✖) /, '') === c.text)!;
          fireEvent.dragStart(el);
          fireEvent.drop(within(miniwork).getByRole('group', { name: card.answer }));
        }
        click(within(miniwork).getByRole('button', { name: '確認' }));
      } else if (work.type === 'freeText') {
        for (const f of work.fields) fireEvent.change(within(miniwork).getByLabelText(f.label), { target: { value: f.sample } });
        click(within(miniwork).getByRole('button', { name: '書けた' }));
      } else if (work.type === 'placeCommit') {
        placeOn(miniwork, work.answer);
      } else if (work.type === 'order') {
        orderCards(miniwork, work.cards);
        click(within(miniwork).getByRole('button', { name: '確認' }));
      } else if (work.type === 'reflog') {
        click(within(miniwork).getAllByTestId('reflog-line')[work.answer]);
      } else {
        // 2つ組み立てる問題で、beforeSolve が1つ目を済ませていれば、2つ目から
        const atSecond = screen.queryByTestId('command-step')?.textContent?.includes('2つ目') === true;
        for (const tokens of work.then ? (atSecond ? [work.then] : [work.answer, work.then]) : [work.answer]) {
          // 2つ目のコマンドは、作り直した組み立て欄で組む
          const builder = screen.getByTestId('miniwork');
          // 間違いを試したあとに残ったカードは、外してから並べる
          const clear = within(builder).getByRole('button', { name: 'クリア' }) as HTMLButtonElement;
          if (!clear.disabled) click(clear);
          for (const token of tokens) clickCard(builder, token);
          click(within(builder).getByRole('button', { name: '実行' }));
        }
      }
      // 2つ組み立てる問題は、2つ目で組み立て欄を作り直すので、探し直す
      const solved = screen.getByTestId('miniwork');
      expect(within(solved).getByText(SOLVED)).toBeTruthy();
      hooks.afterSolve?.(id, solved);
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

/** 3つ並べたグラフ（5-6）のうち、repo と同じコミットの点が並んでいる側 */
function graphSide(repo: { commits: Record<string, unknown> }): string {
  const ids = Object.keys(repo.commits).sort().join();
  const side = ['左', '中', '右'].find((label) => {
    const nodes = within(screen.getByTestId(`compare-${label}`)).getAllByTestId('graph-node');
    return nodes.map((n) => n.getAttribute('data-id')).sort().join() === ids;
  });
  if (!side) throw new Error('正解のグラフが見つかりません');
  return side;
}

const work53 = () => episodes.find((e) => e.id === '5-3')!.miniworks[0] as SortMiniwork;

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

  // 話の一覧：まだ何もクリアしていないので、最初の話の 0-1 に「途中」。見出しの下の説明は出さない
  expect(document.querySelector('.subtitle')).toBeNull();
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
    '0-1開発に携わるノマについて◐ 途中',
    '1-1gitってなあに？○ 未',
    '1-2リポジトリとは？○ 未',
    '1-3addしてみよう！○ 未',
    '1-4状態と差分を確認してみよう！○ 未',
    '1-5commitしてみよう！○ 未',
    '1-6履歴を見てみよう！○ 未',
    '1-7コミットメッセージ○ 未',
    '1-8コミットするタイミングっていつよ？○ 未',
    '2-1ブランチを切ってみよう！○ 未',
    '2-2ブランチを切り替えよう！○ 未',
    '2-3Issueってなんだい？○ 未',
    '2-4ブランチ命名の使命○ 未',
    '2-5mainブランチはどうして汚さないのか○ 未',
    '2-6ブランチのあれこれ○ 未',
    '3-1GitHubの登場！gitとの違いは？○ 未',
    '3-2リポジトリを繋いでみよう！○ 未',
    '3-3pushしてみよう！○ 未',
    '3-4プルリクエストを送ろう！○ 未',
    '3-5レビュー○ 未',
    '3-6レビューを直したらどうなるの？○ 未',
    '3-7pullでソースコードを手元に○ 未',
    '3-8mainへ直接pushしちゃった！？○ 未',
    '3-9すでにあるプロジェクトに参加する場合はどうすればいいの？○ 未',
    '4-1mergeさせてみよう○ 未',
    '4-2衝突してしまったソースコード○ 未',
    '4-3mergeとrebaseの違いは？○ 未',
    '4-4プルリクエストで衝突！？○ 未',
    '4-5話し合いで解決できそう？○ 未',
    '5-1機能が壊れた！どうしよう？○ 未',
    '5-2なぜ壊れたのか、確かめる仕組み○ 未',
    '5-3これはpushしたくない！という話○ 未',
    '5-4秘密情報を上げてしまった！○ 未',
    '5-5コミットの修正と、変更の破棄○ 未',
    '5-6強制pushの危険性○ 未',
    '5-7あれ、コミットが消えた！○ 未',
    '6-1野間たちと一緒に開発してみよう！○ 未',
  ]);

  // ── 0-1 ──（台詞と立ち絵だけ。右側のパネルは出さない）
  click(screen.getByRole('button', { name: /0-1/ }));
  expect(screen.getByText('広島県にそびえるビルの中。ここにノマド株式会社があります。')).toBeTruthy();
  expect(document.querySelectorAll('.panel')).toHaveLength(0);
  playToEnd(ep('0-1'));
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '0-1' });
  // 最後に4人が立っている（上司は枠1、茂木は枠4）
  expect(screen.getAllByRole('img').filter((el) => el.closest('.cast-figure')).map((img) => img.getAttribute('alt'))).toEqual(['上司', '野間', '土井', '茂木']);

  // ── 1-1 ──（0-1 の「次の話へ」から続けて入る）
  nextEpisode('1-1');
  expect(screen.getByText('さて、野間。最初の仕事を頼もうかな')).toBeTruthy();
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
      expect(cards()).toContain('✖ 修正何を直したか分からない');
      expect(cards()).toContain('✔ OK 入力欄の幅を広げた一つの変更を、短く書いている');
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
        '~/clock-app (leave-request) $gitbranch-mleave-requestfeature/1-leave-request',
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

  expect(screen.queryAllByTestId('graph-id')).toHaveLength(0);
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
  // 終わりの merge は衝突し、CONFLICT の行だけを目立たせる
  expect([...document.querySelectorAll('.terminal-conflict')].map((e) => e.textContent)).toEqual(['CONFLICT']);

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

  // ── 5-1 ──
  nextEpisode('5-1');
  // IDを選ぶ問題があるので、グラフの点にコミットIDも出す（4章までは出さない）
  expect(screen.getAllByTestId('graph-id').map((n) => n.textContent).sort()).toEqual(['5e2b790', '7c1e5d8', 'a3f9c21', 'd84a6f3']);
  const notes = () => Object.fromEntries(screen.queryAllByTestId('graph-note').map((n) => [n.closest('[data-id]')!.getAttribute('data-id'), n.textContent]));
  const builderOf = () => screen.getByTestId('miniwork');
  /** 並べたカードを外してから、tokens を並べて実行する */
  const runCards = (tokens: string[]) => {
    const clear = within(builderOf()).getByRole('button', { name: 'クリア' }) as HTMLButtonElement;
    if (!clear.disabled) click(clear);
    for (const token of tokens) clickCard(builderOf(), token);
    click(within(builderOf()).getByRole('button', { name: '実行' }));
  };
  playToEnd(ep('5-1'), {
    beforeSolve: (id) => {
      if (id === '5-1-a') {
        expect(notes()).toEqual({ d84a6f3: '○ 表示される', '5e2b790': '○ 表示される', a3f9c21: '× 真っ白', '7c1e5d8': '× 真っ白 ← mergeしたところ' });
        expect(screen.getAllByTestId('graph-note').filter((n) => n.getAttribute('class')!.includes('is-bad'))).toHaveLength(2);
      }
      if (id !== '5-1-b') return;
      // main の上で revert：状態で出るヒント（実行しない）
      runCards(['git', 'revert', 'a3f9c21']);
      expect(within(builderOf()).getByText('mainは直接触らないお作法だったね。道を切ってから')).toBeTruthy();
      runCards(['git', 'reset', 'a3f9c21']);
      expect(within(builderOf()).getByText('履歴ごと消す方法は、共有した履歴では使わないよ')).toBeTruthy();
      expect(terminalText()).not.toContain('revert');
      // 1つ目を実行したら、2つ目。原因でないコミットの revert にはヒント
      runCards(['git', 'switch', '-c', 'hotfix/white-screen']);
      expect(within(builderOf()).getByTestId('command-step').textContent).toContain('2つ目');
      runCards(['git', 'revert', '7c1e5d8']);
      expect(within(builderOf()).getByText('取り消したいのは、原因のコミットのほうだよ')).toBeTruthy();
      click(within(builderOf()).getByRole('button', { name: 'クリア' }));
    },
    afterSolve: (id) => {
      if (id !== '5-1-b') return;
      expect(terminalText()).toContain('[hotfix/white-screen 6b0d2f4] Revert "スマホ表示の部品を足す（Issue #2）"');
      expect(graphLabels()).toContain('hotfix/white-screen ← いまここ');
    },
  });

  // ── 5-2 ──
  nextEpisode('5-2');
  playToEnd(ep('5-2'));

  // ── 5-3 ──
  nextEpisode('5-3');
  playToEnd(ep('5-3'), {
    beforeSolve: (id, miniwork) => {
      // .env を「コミットする」に、src/App.tsx を「しない」に入れると、入れた枠に合わせたヒント
      for (const card of work53().cards) dragCard(miniwork, card.text, card.text === '.env' ? 'コミットする' : card.text === 'src/App.tsx' ? 'コミットしない（.gitignoreに書く）' : card.answer);
      click(within(miniwork).getByRole('button', { name: '確認' }));
      expect(within(miniwork).getByText('GitHubに載せたら、困る人はいないかな？')).toBeTruthy();
      expect(within(miniwork).getByText('これがないと、ほかの人は動かせないよ')).toBeTruthy();
      expect(within(miniwork).getByText('データベースのパスワードが書かれている')).toBeTruthy(); // カードの説明
      expect(id).toBe('5-3-a');
    },
    afterSolve: () => {
      expect(screen.getByTestId('sort-list-after').textContent).toBe('.gitignore.env\nnode_modules/\ndist/\n打刻データ_実データ.csv');
    },
  });

  // ── 5-4 ──
  nextEpisode('5-4');
  playToEnd(ep('5-4'), {
    beforeSolve: (_, miniwork) => {
      const cards = ep('5-4').miniworks[0].type === 'order' ? (ep('5-4').miniworks[0] as { cards: string[] }).cards : [];
      // 「コードを直す」を最初に置いた
      orderCards(miniwork, [cards[2], cards[0], cards[1], cards[3], cards[4], cards[5]]);
      click(within(miniwork).getByRole('button', { name: '確認' }));
      expect(within(miniwork).getByText('直しても、履歴には前のキーが残っているよ。使えなくするのが先だね')).toBeTruthy();
      // 「無効にする」を報告の前に置いた
      orderCards(miniwork, [cards[1], cards[0], cards[2], cards[3], cards[4], cards[5]]);
      click(within(miniwork).getByRole('button', { name: '確認' }));
      expect(within(miniwork).getByText(/一人で動く前に、まず知らせよう/)).toBeTruthy();
    },
  });
  expect(screen.queryByText('const API_KEY', { exact: false })).toBeNull(); // コードは、その場面でだけ出す

  // ── 5-5 ──
  nextEpisode('5-5');
  expect(remoteLabels()).toEqual({ '☁ origin/main': '7c1e5d8' }); // origin/feature/4-button-color は、まだない
  playToEnd(ep('5-5'), {
    beforeSolve: (id) => {
      if (id === '5-5-a') {
        runCards(['git', 'commit', '-m', '"打刻ボタンの色を変える（Issue #4）"']);
        expect(within(builderOf()).getByText('同じコミットを直すのではなく、新しいコミットが、もう一つ増えるよ')).toBeTruthy();
        }
      if (id === '5-5-b') {
        expect(terminalText()).toContain('modified:   src/App.css'); // 台本どおり、git status を打った
        runCards(['git', 'restore', 'src/App.css']);
        expect(within(builderOf()).getByText('消える内容を、先に見よう')).toBeTruthy();
          runCards(['git', 'reset', '--hard']);
        expect(within(builderOf()).getByText('強すぎるよ。コミットも一緒に消えてしまう')).toBeTruthy();
        }
    },
    afterSolve: (id) => {
      if (id === '5-5-a') {
        expect(terminalText()).toContain('[feature/4-button-color e3a58f0] 打刻ボタンの色を変える（Issue #4）');
        expect(screen.getAllByTestId('graph-node').map((n) => n.getAttribute('data-id'))).toEqual(['7c1e5d8', 'e3a58f0']);
      }
      if (id === '5-5-b') expect(terminalText()).toContain('-  background: #1f8a4c;\n+  background: #e2582a;');
    },
  });

  // ── 5-6 ──
  nextEpisode('5-6');
  playToEnd(ep('5-6'), {
    beforeSolve: (id) => {
      if (id === '5-6-a') {
        expect(terminalText()).toContain('! [rejected]  feature/4-button-color -> feature/4-button-color\n  (non-fast-forward)');
        expect(terminalText()).toContain('hint: リモートに、手元にないコミットがあります');
        // 手元とリモートの道が分かれて見える
        expect(remoteLabels()['☁ origin/feature/4-button-color']).toBe('a1d7e44');
        expect(graphLabels()).toContain('feature/4-button-color ← いまここ');
      }
      if (id === '5-6-b') expect(screen.getByTestId('compare-graphs').querySelectorAll('figure')).toHaveLength(3);
    },
    afterSolve: (id) => {
      if (id === '5-6-b') expect(screen.getByTestId('compare-graphs').textContent).toContain('（e3a58f0とa1d7e44が消える）');
    },
  });

  // ── 5-7 ──
  nextEpisode('5-7');
  expect(screen.queryByRole('img', { name: 'コミットグラフ' })).toBeNull(); // reset するまでは、グラフを出さない
  playToEnd(ep('5-7'), {
    beforeSolve: (id, miniwork) => {
      if (id === '5-7-a') {
        expect(terminalText()).toContain('HEAD is now at d3b7f10');
        const lines = within(miniwork).getAllByTestId('reflog-line');
        expect(lines.map((l) => l.textContent)).toEqual([
          'd3b7f10 HEAD@{0}: reset: moving to HEAD~2',
          '8f3e0b6 HEAD@{1}: commit: 文字の太さを試す',
          '2c8d5a1 HEAD@{2}: commit: ダークモード用の色を変える（Issue #4）',
          'd3b7f10 HEAD@{3}: pull: Fast-forward',
        ]);
        click(lines[1]);
        expect(within(miniwork).getByText(/これは、捨てたかった試しのコミットだよ/)).toBeTruthy();
        expect(within(miniwork).queryByText(/捨てたかったもの/)).toBeNull(); // 説明は、正解したあとだけ
        // reset のあとのグラフには、消えた2つのコミットは出ない。間違えた行では、点線の丸も出さない
        expect(screen.getAllByTestId('graph-node').map((n) => n.getAttribute('data-id'))).toEqual(['7c1e5d8', 'd3b7f10']);
        expect(document.querySelector('[data-ghost="true"]')).toBeNull();
      }
      if (id === '5-7-b') {
        runCards(['git', 'switch', 'rescue/dark-mode']);
        expect(within(builderOf()).getByText('『-c』がないと、まだない道には、移れないよ')).toBeTruthy();
        }
      if (id === '5-7-c') {
        runCards(['git', 'merge', 'rescue/dark-mode']);
        expect(within(builderOf()).getByText('合体させるのは、受け取る側の道にいるときだよ')).toBeTruthy();
        }
    },
    afterSolve: (id, miniwork) => {
      if (id === '5-7-a') {
        expect(within(miniwork).getByText('← 必要だったもの')).toBeTruthy();
        expect(within(miniwork).getByText('← 捨てたかったもの')).toBeTruthy();
        // 2c8d5a1 が、点線の丸と、親への線で出る
        expect(document.querySelector('[data-ghost="true"]')!.getAttribute('data-id')).toBe('2c8d5a1');
        expect(document.querySelector('.graph-edge.is-ghost')!.getAttribute('data-from')).toBe('d3b7f10');
      }
      if (id === '5-7-c') {
        expect(terminalText()).toContain('Updating d3b7f10..2c8d5a1\nFast-forward');
        expect(graphLabels()).toContain('feature/4-button-color ← いまここ');
        expect(document.querySelector('[data-ghost="true"]')).toBeNull(); // たどれるようになったので、ふつうの点
        expect(screen.queryAllByTestId('graph-node').map((n) => n.getAttribute('data-id'))).not.toContain('8f3e0b6');
      }
    },
  });

  // ── 6-1 ──（最終話。コマンドもグラフもなく、プルリクエストの画面をレビューする）
  nextEpisode('6-1');
  const work61 = ep('6-1').miniworks[0] as SortMiniwork;
  const reviewItem = (id: string) => document.querySelector(`[data-review-item="${id}"]`)!;
  playToEnd(ep('6-1'), {
    beforeSolve: (_, miniwork) => {
      expect(screen.queryByTestId('terminal')).toBeNull();
      expect(screen.queryByTestId('command-builder')).toBeNull();
      // 差分は、カードを選ぶまで閉じている
      expect(screen.queryAllByTestId('review-diff')).toHaveLength(0);
      // カードをクリックすると、プルリクエストの対応する項目が強調され、差分が開く
      click(within(miniwork).getByText('⑤ src/Approve.tsx にキーが直書きされている', { selector: '.sort-card-text' }).closest('.sort-card')!);
      expect(reviewItem('file-src/Approve.tsx').classList.contains('is-focused')).toBe(true);
      const diff = screen.getByLabelText('src/Approve.tsx の差分');
      expect(diff.querySelector('.diff-added')!.textContent).toBe('+const API_KEY = "sk-yyyy-yyyy";');
      click(within(miniwork).getByText('⑥ src/App.css に衝突の記号が残っている', { selector: '.sort-card-text' }).closest('.sort-card')!);
      expect(reviewItem('file-src/Approve.tsx').classList.contains('is-focused')).toBe(false);
      expect(screen.getByLabelText('src/App.css の差分').textContent).toContain('<<<<<<< HEAD');
      expect(screen.getByLabelText('src/App.css の差分').querySelector('.diff-removed')).toBeTruthy();

      // ③（指摘する）を「このままでOK」に、①（このままでOK）を「指摘する」に入れる。採点の言葉は出さない
      for (const card of work61.cards) {
        const wrong = card.text.startsWith('③') ? 'このままでOK' : card.text.startsWith('①') ? '指摘する' : card.answer;
        dragCard(miniwork, card.text, wrong);
      }
      click(within(miniwork).getByRole('button', { name: '確認' }));
      expect(within(miniwork).getByText('このままだと、困る人はいないかな？（関連する話：1章）')).toBeTruthy();
      expect(within(miniwork).getByText('ここは、ちゃんとできているよ')).toBeTruthy();
      expect(within(miniwork).queryByText(/正解|もう一度考えてみよう|○|×/)).toBeNull();
      expect(within(miniwork).queryByTestId('review-summary')).toBeNull();
    },
    afterSolve: (_, miniwork) => {
      expect(within(miniwork).getByText('レビューできた！')).toBeTruthy();
      expect(within(miniwork).queryByText(/正解/)).toBeNull();
      // 全カードの解説と関連する話
      const summary = within(miniwork).getByTestId('review-summary');
      expect(summary.querySelectorAll('tbody tr')).toHaveLength(9);
      expect(summary.textContent).toContain('3-6・4-4');
      // 「指摘する」の5つに、茂木の見本のコメント
      const comments = within(miniwork).getAllByTestId('review-comment');
      expect(comments.map((c) => c.textContent!.slice(0, 2))).toEqual(['茂木', '茂木', '茂木', '茂木', '茂木']);
      expect(comments.map((c) => c.querySelector('.review-comment-target')!.textContent![0])).toEqual(['③', '④', '⑤', '⑥', '⑧']);
    },
  });
  // お作法ノートは、その場面で10項目を出した（いまは、おしまいの画面）
  expect(screen.queryByTestId('note-card')).toBeNull();
  expect(screen.queryByRole('button', { name: /次の話へ/ })).toBeNull(); // 最後の話
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '6-1' });
  // 「このまま続ける」で、今の話をはじめから
  click(screen.getByRole('button', { name: 'このまま続ける（今の話をもう一度）' }));
  expect(screen.queryByText('この話はおしまい。おつかれさまでした！')).toBeNull();
  expect(screen.getByText('5-7の続き。最終話。野間が、自分だけで作ったプルリクエストを、初めて送る日だ')).toBeTruthy();
  playToEnd(ep('6-1'));

  // 一覧に戻ると、全部に「済」
  click(screen.getByRole('button', { name: '話の一覧に戻る' }));
  expect(screen.getAllByText('済')).toHaveLength(episodes.length);
  expect(JSON.parse(localStorage.getItem('git-with-noma:progress')!)).toEqual({ lastCleared: '6-1' });
  // 台詞・show などの場面ごとに、立ち絵を確かめた
  expect(castChecks).toBeGreaterThan(100);
}, 20_000); // 37話を1件で通すので、既定の5秒では足りない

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
  expect(screen.getAllByText('済')).toHaveLength(6); // 0-1、1-1〜1-5
  expect(screen.getByRole('button', { name: /1-6/ }).textContent).toContain('途中');

  click(screen.getByRole('button', { name: /2-6/ }));
  playToEnd(episodes.find((e) => e.id === '2-6')!);
  click(screen.getByRole('button', { name: '話の一覧へ' }));
  // 2-6 をクリアしたので、そこまで進んだことになる。途中は 3-1
  expect(screen.getAllByText('済')).toHaveLength(15);
  expect(screen.getByRole('button', { name: /3-1/ }).textContent).toContain('途中');
});

it('0-1 だけクリアしたあとの一覧では、1-1 に「途中」が付く', () => {
  localStorage.setItem('git-with-noma:progress', JSON.stringify({ lastCleared: '0-1' }));
  render(<App />);
  expect(screen.getAllByText('済')).toHaveLength(1);
  expect(screen.getByRole('button', { name: /0-1/ }).textContent).toContain('済');
  expect(screen.getByRole('button', { name: /1-1/ }).textContent).toContain('途中');
});

it('Esc キーで一覧に戻る。文章の入力欄にいるあいだと、変換中は戻らない', () => {
  render(<App />);
  click(screen.getByRole('button', { name: /0-1/ }));
  fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true });
  expect(screen.getByRole('button', { name: 'esc 一覧に戻る' })).toBeTruthy();
  fireEvent.keyDown(nextButton()!, { key: 'Escape' });
  expect(screen.queryByRole('button', { name: 'esc 一覧に戻る' })).toBeNull();
  expect(screen.getByRole('button', { name: /1-1/ })).toBeTruthy();
  cleanup();

  const onExit = vi.fn();
  const base = episodes.find((e) => e.id === '3-4')!;
  const work = base.miniworks.find((w) => w.type === 'freeText')!;
  const episode: Episode = { ...base, scenes: [{ type: 'miniwork', id: work.id }] };
  render(<EpisodePlayer episode={episode} nextEpisode={null} onCleared={() => {}} onExit={onExit} onNext={() => {}} />);
  for (const field of screen.getAllByRole('textbox')) fireEvent.keyDown(field, { key: 'Escape' });
  expect(onExit).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(onExit).toHaveBeenCalledTimes(1);
});

it('6-1：お作法ノートは、台本の10項目を、読むだけのカードで出す', () => {
  const episode = episodes.find((e) => e.id === '6-1')!;
  render(<EpisodePlayer episode={episode} nextEpisode={null} onCleared={() => {}} onExit={() => {}} onNext={() => {}} />);
  for (let guard = 0; guard < 100 && !screen.queryByTestId('note-card'); guard++) {
    const miniwork = screen.queryByTestId('miniwork');
    if (miniwork && !within(miniwork).queryByText('レビューできた！')) {
      for (const card of (episode.miniworks[0] as SortMiniwork).cards) dragCard(miniwork, card.text, card.answer);
      click(within(miniwork).getByRole('button', { name: '確認' }));
      continue;
    }
    click(nextButton()!);
  }
  const note = screen.getByTestId('note-card');
  expect(note.querySelector('figcaption')!.textContent).toBe('【野間のお作法ノート】');
  const items = [...note.querySelectorAll('li')].map((li) => li.textContent);
  expect(items).toHaveLength(10);
  expect(items[0]).toBe('・意味が分かる単位で、コミットを残す');
  expect(note.querySelectorAll('input, textarea, button')).toHaveLength(0);
});
