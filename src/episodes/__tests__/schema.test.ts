/**
 * 話データのJSONが型に合うこと、ミニワークの中身が矛盾していないこと、
 * 台詞が台本（docs/scenario.md）から省略・言い換えなしに写されていることを確かめる。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { episodes, parseEpisode } from '..';
import type { CommandMiniwork, Episode, Issue, Panel } from '..';
import type { ConflictPart, PullRequest } from '../../simulator';

const scenario = readFileSync(new URL('../../../docs/scenario.md', import.meta.url), 'utf8');

/**
 * 台本の、その話の本文（「## 1-3.」から、ミニワーク詳細の「### 」の手前まで）。Markdown の \ を外す。
 * ミニワークのない話（3-9）は、次の話の「## 」の手前まで
 */
function scriptSection(id: string): string[] {
  const start = scenario.indexOf(`\n## ${id}.`);
  const end = Math.min(...['\n### ', '\n## '].map((mark) => scenario.indexOf(mark, start + 1)).filter((i) => i >= 0));
  expect(start).toBeGreaterThanOrEqual(0);
  return scenario
    .slice(start, end)
    .split('\n')
    .map((line) => line.replace(/\\$/, '').replace(/\\([*_])/g, '$1'));
}

/** 電話の声とプルリクエストのコメントは、台本では『』で書かれている */
const CHARACTER_LINE = /^(野間|土井|茂木|上司|現場担当)(?:「(.*)」|『(.*)』)$/;

/**
 * 台本から変えた台詞（台本 → 話データ）。休暇申請画面は 1-8 で main に入っているので、
 * 3-7で「まだ無い」「出た」のは日付の入力欄にした。
 * 4-3では、2つのグラフの左右を毎回入れ替えるので、「左」「右」と言わないようにした
 */
const CHANGED_LINES: Record<string, string> = {
  '左が、さっき実際にやった、merge。右が、rebase。どっちがどっちか、分かるかな？':
    '片方が、さっき実際にやった、merge。もう片方が、rebase。どっちがどっちか、分かるかな？',
  '右のグラフは、本当に、一直線っすね！ 見やすいっす。でも、よく見ると、『退勤ボタンに時刻表示を追加する』のコミットの、横に、小さなダッシュが、付いているっす':
    '一直線のグラフは、本当に、見やすいっす。でも、よく見ると、『退勤ボタンに時刻表示を追加する』のコミットの、横に、小さなダッシュが、付いているっす',
  'mainにいるっす。ファイルを見ても、休暇申請の画面は、まだ無いっすね':
    'mainにいるっす。ファイルを見ても、日付の入力欄は、まだ無いっすね',
  'あっ、グラフの印が、追いついたっす！ ファイルの一覧にも、休暇申請の画面が出たっす！':
    'あっ、グラフの印が、追いついたっす！ ファイルにも、日付の入力欄が出たっす！',
};

describe.each(episodes.map((e) => [e.id, e] as const))('%s', (id, episode: Episode) => {
  it('型に合う', () => {
    expect(() => parseEpisode(JSON.parse(JSON.stringify(episode)), id)).not.toThrow();
  });

  it('ミニワークの id は話の id で始まり、重ならず、場面からちょうど1回ずつ呼ばれる', () => {
    const ids = episode.miniworks.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const mid of ids) expect(mid.startsWith(`${id}-`)).toBe(true);
    const called = episode.scenes.flatMap((s) => (s.type === 'miniwork' ? [s.id] : []));
    expect(called).toEqual(ids);
  });

  it('正解のカードが parts にそろっていて、ヒントの並びは正解と違う', () => {
    for (const m of episode.miniworks) {
      if (m.type === 'choice') {
        if (m.graphs) expect(m.graphs.map((g) => g.name)).toContain(m.answer);
        else expect(m.options).toContain(m.answer);
        continue;
      }
      if (m.type === 'conflict') {
        expect(m.options.map((o) => o.choice)).toContain(m.answer);
        continue;
      }
      if (m.type === 'sort') {
        // どの枠にも、入るカードがある
        expect(new Set(m.cards.map((c) => c.answer))).toEqual(new Set(m.bins));
        continue;
      }
      if (m.type === 'freeText') continue;
      if (m.type === 'placeCommit') {
        // 正解のほかの置き場所には、どれもヒントがある
        expect([m.answer, ...m.onWrong.map((h) => h.target)].sort()).toEqual([...m.targets].sort());
        continue;
      }
      const cmd: CommandMiniwork = m;
      // branchParts の問題は、カードが状態で決まるので replay.test.ts で確かめる
      if (!cmd.branchParts) for (const token of [cmd.answer, ...(cmd.alsoCorrect ?? [])].flat()) expect(cmd.parts, `${m.id}: ${token}`).toContain(token);
      for (const hint of cmd.onWrong ?? []) expect(hint.match).not.toEqual(cmd.answer);
    }
  });

  it('キャラクターの台詞は、台本と同じ文で、同じ順に、すべてある', () => {
    const fromScript = scriptSection(id).flatMap((line) => {
      const m = CHARACTER_LINE.exec(line);
      if (!m) return [];
      const text = m[2] ?? m[3];
      return [{ speaker: m[1], text: CHANGED_LINES[text] ?? text }];
    });
    const fromData = episode.scenes
      .flatMap((s) => (s.type === 'dialogue' ? s.lines : []))
      .filter((line) => line.speaker !== '地の文');
    expect(fromData).toEqual(fromScript);
  });

  it('地の文は、台本の本文にある文をそのまま使っている（順も同じ）', () => {
    const section = scriptSection(id).join('\n');
    let from = 0;
    for (const s of episode.scenes) {
      if (s.type !== 'dialogue') continue;
      for (const line of s.lines) {
        if (line.speaker !== '地の文') continue;
        const at = section.indexOf(line.text, from);
        expect(at, line.text).toBeGreaterThanOrEqual(0);
        from = at;
      }
    }
  });

  it('コマンドの表示は、台本で `…` の行（3-9の clone は ``` の塊）になっているものと同じ', () => {
    const fromScript = scriptSection(id).flatMap((line) => {
      const m = /^`([^`]+)`$/.exec(line) ?? /^(git clone .+)$/.exec(line);
      return m ? [m[1]] : [];
    });
    const fromData = episode.scenes.flatMap((s) => (s.type === 'command' ? [s.text] : []));
    expect(fromData).toEqual(fromScript);
  });
});

describe('型に合わないデータは読み込まない', () => {
  const base = () => JSON.parse(JSON.stringify(episodes.find((e) => e.id === '1-3'))) as Record<string, unknown> & Episode;

  it.each([
    ['使えない話し手', (e: Episode) => ((e.scenes[0] as { lines: { speaker: string }[] }).lines[0].speaker = 'ノマ')],
    ['知らない場面の種類', (e: Episode) => ((e.scenes[0] as { type: string }).type = 'movie')],
    ['graph の show に text', (e: Episode) => e.scenes.push({ type: 'show', what: 'graph', text: 'x' })],
    ['resetRepo がない', (e: Episode) => delete (e.miniworks[0] as Partial<CommandMiniwork>).resetRepo],
    ['commitIds がない', (e: Episode) => delete (e as Partial<Episode>).commitIds],
    ['ないコミットを指すブランチ', (e: Episode) => (e.initialRepo.branches.main = 'nope')],
    ['ないリポジトリへの切り替え', (e: Episode) => e.scenes.push({ type: 'event', repo: 'nope', run: [] })],
    ['欄が足りない Issue', (e: Episode) => e.scenes.push({ type: 'event', issues: [{ number: 1 } as Issue], run: [] })],
    ['知らないパネル', (e: Episode) => (e.panels = ['movie' as Panel])],
    ['ない枠が正解の仕分け', (e: Episode) =>
      e.miniworks.push({ id: 'x', type: 'sort', prompt: 'x', bins: ['A', 'B'], cards: [{ text: 'x', answer: 'C', explanation: 'x' }] })],
    ['ないコミットを指すリモート', (e: Episode) => (e.initialRepo.remotes = { origin: { main: 'nope' } })],
    ['ないコミットを指す origin/main', (e: Episode) => (e.initialRepo.remoteTracking = { 'origin/main': 'nope' })],
    ['ないコミットを指す記録', (e: Episode) => (e.initialRepo.reflog = [{ commitId: 'nope', message: 'x' }])],
    ['片側の中身がない衝突', (e: Episode) => {
      const commitId = e.initialRepo.branches.main;
      e.initialRepo.merge = { branch: 'x', commitId, conflicts: ['f'], parts: { f: [{ type: 'conflict', ours: ['a'] } as ConflictPart] } };
    }],
    ['parts にないファイルが衝突の一覧にある', (e: Episode) => {
      const commitId = e.initialRepo.branches.main;
      e.initialRepo.merge = { branch: 'x', commitId, conflicts: ['f'], parts: {} };
    }],
    ['項目が足りないプルリクエスト', (e: Episode) => (e.initialRepo.pullRequests = [{ number: 1 } as PullRequest])],
    ['書き間違えたキー', (e: Episode) => ((e.miniworks[0] as unknown as Record<string, unknown>).anwser = [])],
  ])('%s', (_, breakIt) => {
    const e = base();
    breakIt(e);
    expect(() => parseEpisode(e)).toThrow(/話データが型に合いません/);
  });
});

describe('initialRepo の、省略できる項目', () => {
  const json = () => JSON.parse(JSON.stringify(episodes.find((e) => e.id === '2-6'))) as Episode;
  const added = {
    remoteUrls: { origin: 'https://example.com/x.git' },
    remotes: { origin: { main: 'f60b8e5' } },
    remoteTracking: { 'origin/main': '5c8a1d7' },
    merge: {
      branch: 'feature/1-leave-request',
      commitId: 'f60b8e5',
      conflicts: ['休暇申請画面'],
      parts: { 休暇申請画面: [{ type: 'conflict' as const, ours: ['a'], theirs: ['b'] }, { type: 'same' as const, lines: ['c'] }] },
    },
    reflog: [{ commitId: 'f60b8e5', message: 'commit: 休暇申請画面を作成' }],
    pullRequests: [
      {
        number: 1,
        title: '日付の入力欄を追加',
        from: 'feature/1-leave-request',
        into: 'main',
        description: '- [ ] 表示を確かめた',
        reviewer: '茂木',
        conversation: [{ type: 'comment', author: '茂木', text: 'いいですね' }],
        state: 'open' as const,
        mergeable: false,
      },
    ],
  };

  it('書いてあれば、そのまま読み込む', () => {
    const e = json();
    Object.assign(e.initialRepo, added);
    expect(parseEpisode(e).initialRepo).toMatchObject(added);
  });

  it('省略すると「空」になる', () => {
    const e = json();
    for (const key of Object.keys(added)) delete (e.initialRepo as Record<string, unknown>)[key];
    expect(parseEpisode(e).initialRepo).toMatchObject({
      remoteUrls: {},
      remotes: {},
      remoteTracking: {},
      merge: null,
      reflog: [],
      pullRequests: [],
    });
  });
});
