/**
 * JSON を Episode 型として読み込む。型に合わないところがあれば、場所つきでまとめて例外にする。
 * （JSON を import すると "dialogue" などが string に広がるため、型だけでは確かめられない）
 */
import { completeRepo } from '../simulator';
import type { InitialRepo } from '../simulator';
import { characterImage } from './characters';
import type { Episode } from './types';
import { SPEAKERS } from './types';

type Errors = string[];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isString = (v: unknown): v is string => typeof v === 'string';

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);

const isStringRecord = (v: unknown): v is Record<string, string> =>
  isObject(v) && Object.values(v).every(isString);

/** 余分なキーがないか（書き間違いを見つけるため） */
function checkKeys(v: Record<string, unknown>, allowed: string[], at: string, errors: Errors) {
  for (const key of Object.keys(v)) {
    if (!allowed.includes(key)) errors.push(`${at}: 知らないキー "${key}"`);
  }
}

function checkRepo(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  checkKeys(
    v,
    [
      'workingTree',
      'staged',
      'commits',
      'branches',
      'head',
      'stash',
      'remotes',
      'remoteTracking',
      'merge',
      'reflog',
      'pullRequests',
    ],
    at,
    errors,
  );
  if (!isStringRecord(v.workingTree)) errors.push(`${at}.workingTree: ファイル名 → 中身 ではありません`);
  if (!isStringRecord(v.staged)) errors.push(`${at}.staged: ファイル名 → 中身 ではありません`);
  if (!isStringRecord(v.branches)) errors.push(`${at}.branches: ブランチ名 → コミットID ではありません`);
  if (!isString(v.head)) errors.push(`${at}.head: 文字列ではありません`);
  if (!Array.isArray(v.stash) || !v.stash.every(isStringRecord)) {
    errors.push(`${at}.stash: ファイル名 → 中身 の配列ではありません`);
  }
  if (!isObject(v.commits)) return void errors.push(`${at}.commits: オブジェクトではありません`);

  for (const [id, c] of Object.entries(v.commits)) {
    const cat = `${at}.commits.${id}`;
    if (!isObject(c)) {
      errors.push(`${cat}: オブジェクトではありません`);
      continue;
    }
    checkKeys(c, ['id', 'message', 'parents', 'files'], cat, errors);
    if (c.id !== id) errors.push(`${cat}.id: キーと id が違います`);
    if (!isString(c.message)) errors.push(`${cat}.message: 文字列ではありません`);
    const { commits } = v;
    if (!isStringArray(c.parents) || !c.parents.every((p) => p in commits)) {
      errors.push(`${cat}.parents: あるコミットのIDの配列ではありません`);
    }
    if (!isStringRecord(c.files)) errors.push(`${cat}.files: ファイル名 → 中身 ではありません`);
  }
  if (isStringRecord(v.branches)) checkCommitRefs(v.branches, v.commits, `${at}.branches`, errors);
  checkAddedState(v, v.commits, at, errors);
}

/** 名前 → コミットID の、指している先のコミットがあるか */
function checkCommitRefs(
  refs: Record<string, string>,
  commits: Record<string, unknown>,
  at: string,
  errors: Errors,
) {
  for (const [name, id] of Object.entries(refs)) {
    if (!(id in commits)) errors.push(`${at}.${name}: コミット ${id} がありません`);
  }
}

/** 省略できる項目（remotes / remoteTracking / merge / reflog / pullRequests）。書いてあるときだけ確かめる */
function checkAddedState(
  v: Record<string, unknown>,
  commits: Record<string, unknown>,
  at: string,
  errors: Errors,
) {
  if (v.remotes !== undefined) {
    if (!isObject(v.remotes)) errors.push(`${at}.remotes: オブジェクトではありません`);
    else {
      for (const [remote, branches] of Object.entries(v.remotes)) {
        const rat = `${at}.remotes.${remote}`;
        if (isStringRecord(branches)) checkCommitRefs(branches, commits, rat, errors);
        else errors.push(`${rat}: ブランチ名 → コミットID ではありません`);
      }
    }
  }
  if (v.remoteTracking !== undefined) {
    const tat = `${at}.remoteTracking`;
    if (isStringRecord(v.remoteTracking)) checkCommitRefs(v.remoteTracking, commits, tat, errors);
    else errors.push(`${tat}: origin/ブランチ名 → コミットID ではありません`);
  }
  if (v.merge !== undefined && v.merge !== null) checkMerge(v.merge, `${at}.merge`, errors);
  if (v.reflog !== undefined) {
    if (!Array.isArray(v.reflog)) errors.push(`${at}.reflog: 配列ではありません`);
    else {
      v.reflog.forEach((entry, i) => {
        const eat = `${at}.reflog[${i}]`;
        if (!isObject(entry)) return void errors.push(`${eat}: オブジェクトではありません`);
        checkKeys(entry, ['commitId', 'message'], eat, errors);
        if (!isString(entry.commitId) || !(entry.commitId in commits)) {
          errors.push(`${eat}.commitId: あるコミットのIDではありません`);
        }
        if (!isString(entry.message)) errors.push(`${eat}.message: 文字列ではありません`);
      });
    }
  }
  if (v.pullRequests !== undefined) {
    if (!Array.isArray(v.pullRequests)) errors.push(`${at}.pullRequests: 配列ではありません`);
    else v.pullRequests.forEach((pr, i) => checkPullRequest(pr, `${at}.pullRequests[${i}]`, errors));
  }
}

function checkMerge(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: null かオブジェクトではありません`);
  checkKeys(v, ['branch', 'conflicts'], at, errors);
  if (!isString(v.branch)) errors.push(`${at}.branch: 文字列ではありません`);
  if (!isObject(v.conflicts)) return void errors.push(`${at}.conflicts: オブジェクトではありません`);
  for (const [path, c] of Object.entries(v.conflicts)) {
    const cat = `${at}.conflicts.${path}`;
    if (!isObject(c)) {
      errors.push(`${cat}: オブジェクトではありません`);
      continue;
    }
    checkKeys(c, ['ours', 'theirs'], cat, errors);
    if (!isString(c.ours)) errors.push(`${cat}.ours: 文字列ではありません`);
    if (!isString(c.theirs)) errors.push(`${cat}.theirs: 文字列ではありません`);
  }
}

function checkPullRequest(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  checkKeys(v, ['number', 'title', 'from', 'into', 'description', 'reviewComments', 'state'], at, errors);
  if (!Number.isInteger(v.number)) errors.push(`${at}.number: 整数ではありません`);
  for (const key of ['title', 'from', 'into', 'description']) {
    if (!isString(v[key])) errors.push(`${at}.${key}: 文字列ではありません`);
  }
  if (v.state !== 'open' && v.state !== 'merged') errors.push(`${at}.state: open / merged のどちらでもありません`);
  if (!Array.isArray(v.reviewComments)) return void errors.push(`${at}.reviewComments: 配列ではありません`);
  v.reviewComments.forEach((c, i) => {
    const cat = `${at}.reviewComments[${i}]`;
    if (!isObject(c)) return void errors.push(`${cat}: オブジェクトではありません`);
    checkKeys(c, ['author', 'text'], cat, errors);
    if (!isString(c.author)) errors.push(`${cat}.author: 文字列ではありません`);
    if (!isString(c.text)) errors.push(`${cat}.text: 文字列ではありません`);
  });
}

function checkCast(v: unknown, at: string, errors: Errors) {
  if (!Array.isArray(v) || v.length !== 4) return void errors.push(`${at}: 長さ4の配列ではありません`);
  const seen = new Set<unknown>();
  v.forEach((name, i) => {
    if (name === null) return;
    if (name === '地の文' || !(SPEAKERS as readonly unknown[]).includes(name)) {
      errors.push(`${at}[${i}]: "${String(name)}" は立たせられません`);
    } else if (!characterImage(name as string)) {
      errors.push(`${at}[${i}]: "${String(name)}" の立ち絵がありません`);
    }
    if (seen.has(name)) errors.push(`${at}[${i}]: "${String(name)}" が2つの枠にいます`);
    seen.add(name);
  });
}

function checkScene(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  switch (v.type) {
    case 'dialogue':
      checkKeys(v, ['type', 'cast', 'lines'], at, errors);
      if (v.cast !== undefined) checkCast(v.cast, `${at}.cast`, errors);
      if (!Array.isArray(v.lines) || v.lines.length === 0) {
        return void errors.push(`${at}.lines: 空でない配列ではありません`);
      }
      v.lines.forEach((line, i) => {
        const lat = `${at}.lines[${i}]`;
        if (!isObject(line)) return void errors.push(`${lat}: オブジェクトではありません`);
        checkKeys(line, ['speaker', 'text'], lat, errors);
        if (!(SPEAKERS as readonly unknown[]).includes(line.speaker)) {
          errors.push(`${lat}.speaker: 話し手 "${String(line.speaker)}" は使えません`);
        }
        if (!isString(line.text) || line.text === '') errors.push(`${lat}.text: 空でない文字列ではありません`);
      });
      return;
    case 'miniwork':
      checkKeys(v, ['type', 'id'], at, errors);
      if (!isString(v.id)) errors.push(`${at}.id: 文字列ではありません`);
      return;
    case 'show':
      checkKeys(v, ['type', 'what', 'text', 'compare'], at, errors);
      if (!['graph', 'terminal', 'files'].includes(v.what as string)) {
        errors.push(`${at}.what: graph / terminal / files のどれでもありません`);
      }
      if (v.text !== undefined && (!isString(v.text) || v.what !== 'terminal')) {
        errors.push(`${at}.text: what が terminal のときの文字列だけ使えます`);
      }
      if (v.compare !== undefined && (typeof v.compare !== 'boolean' || v.what !== 'files')) {
        errors.push(`${at}.compare: what が files のときの true / false だけ使えます`);
      }
      return;
    case 'event':
      checkKeys(v, ['type', 'edit', 'run'], at, errors);
      if (v.edit !== undefined && !isStringRecord(v.edit)) {
        errors.push(`${at}.edit: ファイル名 → 中身 ではありません`);
      }
      if (!isStringArray(v.run)) errors.push(`${at}.run: 文字列の配列ではありません`);
      return;
    case 'command':
      checkKeys(v, ['type', 'text'], at, errors);
      if (!isString(v.text) || v.text === '') errors.push(`${at}.text: 空でない文字列ではありません`);
      return;
    default:
      errors.push(`${at}.type: 場面の種類 "${String(v.type)}" は使えません`);
  }
}

function checkMiniwork(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  if (!isString(v.id)) errors.push(`${at}.id: 文字列ではありません`);
  if (!isString(v.prompt) || v.prompt === '') errors.push(`${at}.prompt: 空でない文字列ではありません`);
  if (!isString(v.explanation) || v.explanation === '') {
    errors.push(`${at}.explanation: 空でない文字列ではありません`);
  }

  if (v.type === 'command') {
    checkKeys(
      v,
      ['id', 'type', 'prompt', 'parts', 'answer', 'resetRepo', 'onWrong', 'explanation', 'expectError'],
      at,
      errors,
    );
    if (!isStringArray(v.parts)) errors.push(`${at}.parts: 文字列の配列ではありません`);
    if (!isStringArray(v.answer) || v.answer.length === 0) {
      errors.push(`${at}.answer: 空でない文字列の配列ではありません`);
    }
    if (typeof v.resetRepo !== 'boolean') errors.push(`${at}.resetRepo: true / false ではありません`);
    if (v.expectError !== undefined && typeof v.expectError !== 'boolean') {
      errors.push(`${at}.expectError: true / false ではありません`);
    }
    if (v.onWrong !== undefined) {
      if (!Array.isArray(v.onWrong)) return void errors.push(`${at}.onWrong: 配列ではありません`);
      v.onWrong.forEach((hint, i) => {
        const hat = `${at}.onWrong[${i}]`;
        if (!isObject(hint)) return void errors.push(`${hat}: オブジェクトではありません`);
        checkKeys(hint, ['match', 'message'], hat, errors);
        if (!isStringArray(hint.match)) errors.push(`${hat}.match: 文字列の配列ではありません`);
        if (!isString(hint.message)) errors.push(`${hat}.message: 文字列ではありません`);
      });
    }
  } else if (v.type === 'choice') {
    checkKeys(v, ['id', 'type', 'prompt', 'options', 'answer', 'explanation'], at, errors);
    if (!isStringArray(v.options) || v.options.length < 2) {
      errors.push(`${at}.options: 2つ以上の文字列の配列ではありません`);
    }
    if (!isString(v.answer)) errors.push(`${at}.answer: 文字列ではありません`);
  } else {
    errors.push(`${at}.type: ミニワークの形式 "${String(v.type)}" は使えません`);
  }
}

export function parseEpisode(json: unknown, name = 'episode'): Episode {
  const errors: Errors = [];
  if (!isObject(json)) throw new Error(`${name}: オブジェクトではありません`);

  checkKeys(json, ['id', 'title', 'initialRepo', 'commitIds', 'hideBranchNames', 'scenes', 'miniworks'], name, errors);
  if (!isString(json.id)) errors.push(`${name}.id: 文字列ではありません`);
  if (!isString(json.title)) errors.push(`${name}.title: 文字列ではありません`);
  checkRepo(json.initialRepo, `${name}.initialRepo`, errors);
  if (!isStringArray(json.commitIds)) errors.push(`${name}.commitIds: 文字列の配列ではありません`);
  if (json.hideBranchNames !== undefined && typeof json.hideBranchNames !== 'boolean') {
    errors.push(`${name}.hideBranchNames: true / false ではありません`);
  }
  if (!Array.isArray(json.scenes)) errors.push(`${name}.scenes: 配列ではありません`);
  else json.scenes.forEach((s, i) => checkScene(s, `${name}.scenes[${i}]`, errors));
  if (!Array.isArray(json.miniworks)) errors.push(`${name}.miniworks: 配列ではありません`);
  else json.miniworks.forEach((m, i) => checkMiniwork(m, `${name}.miniworks[${i}]`, errors));

  if (errors.length > 0) throw new Error(`話データが型に合いません:\n${errors.join('\n')}`);
  return { ...json, initialRepo: completeRepo(json.initialRepo as InitialRepo) } as Episode;
}
