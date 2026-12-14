/**
 * 話データのJSONが型に合うこと、ミニワークの中身が矛盾していないこと、
 * 台詞が台本（docs/scenario.md）から省略・言い換えなしに写されていることを確かめる。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { episodes, parseEpisode } from '..';
import type { CommandMiniwork, Episode } from '..';

const scenario = readFileSync(new URL('../../../docs/scenario.md', import.meta.url), 'utf8');

/** 台本の、その話の本文（「## 1-3.」から、ミニワーク詳細の「### 」の手前まで）。Markdown の \ を外す */
function scriptSection(id: string): string[] {
  const start = scenario.indexOf(`\n## ${id}.`);
  const end = scenario.indexOf('\n### ', start);
  expect(start).toBeGreaterThanOrEqual(0);
  return scenario
    .slice(start, end)
    .split('\n')
    .map((line) => line.replace(/\\$/, '').replace(/\\([*_])/g, '$1'));
}

const CHARACTER_LINE = /^(野間|土井|茂木|上司)「(.*)」$/;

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
        expect(m.options).toContain(m.answer);
        continue;
      }
      const cmd: CommandMiniwork = m;
      for (const token of cmd.answer) expect(cmd.parts, `${m.id}: ${token}`).toContain(token);
      for (const hint of cmd.onWrong ?? []) expect(hint.match).not.toEqual(cmd.answer);
    }
  });

  it('キャラクターの台詞は、台本と同じ文で、同じ順に、すべてある', () => {
    const fromScript = scriptSection(id).flatMap((line) => {
      const m = CHARACTER_LINE.exec(line);
      return m ? [{ speaker: m[1], text: m[2] }] : [];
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

  it('コマンドの表示は、台本で `…` の行になっているものと同じ', () => {
    const fromScript = scriptSection(id).flatMap((line) => {
      const m = /^`([^`]+)`$/.exec(line);
      return m ? [m[1]] : [];
    });
    const fromData = episode.scenes.flatMap((s) => (s.type === 'command' ? [s.text] : []));
    expect(fromData).toEqual(fromScript);
  });
});

describe('型に合わないデータは読み込まない', () => {
  const base = () => JSON.parse(JSON.stringify(episodes[0])) as Record<string, unknown> & Episode;

  it.each([
    ['使えない話し手', (e: Episode) => ((e.scenes[0] as { lines: { speaker: string }[] }).lines[0].speaker = 'ノマ')],
    ['知らない場面の種類', (e: Episode) => ((e.scenes[0] as { type: string }).type = 'movie')],
    ['graph の show に text', (e: Episode) => e.scenes.push({ type: 'show', what: 'graph', text: 'x' })],
    ['resetRepo がない', (e: Episode) => delete (e.miniworks[0] as Partial<CommandMiniwork>).resetRepo],
    ['commitIds がない', (e: Episode) => delete (e as Partial<Episode>).commitIds],
    ['ないコミットを指すブランチ', (e: Episode) => (e.initialRepo.branches.main = 'nope')],
    ['書き間違えたキー', (e: Episode) => ((e.miniworks[0] as unknown as Record<string, unknown>).anwser = [])],
  ])('%s', (_, breakIt) => {
    const e = base();
    breakIt(e);
    expect(() => parseEpisode(e)).toThrow(/話データが型に合いません/);
  });
});
