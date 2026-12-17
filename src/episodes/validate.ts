/**
 * JSON を Episode 型として読み込む。型に合わないところがあれば、場所つきでまとめて例外にする。
 * （JSON を import すると "dialogue" などが string に広がるため、型だけでは確かめられない）
 */
import { completeRepo } from '../simulator';
import type { InitialRepo } from '../simulator';
import { characterImage } from './characters';
import type { Episode } from './types';
import { PANELS, SPEAKERS } from './types';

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
      'remoteUrls',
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
    checkKeys(c, ['id', 'message', 'author', 'date', 'parents', 'files'], cat, errors);
    if (c.id !== id) errors.push(`${cat}.id: キーと id が違います`);
    if (!isString(c.message)) errors.push(`${cat}.message: 文字列ではありません`);
    for (const key of ['author', 'date']) {
      if (c[key] !== undefined && !isString(c[key])) errors.push(`${cat}.${key}: 文字列ではありません`);
    }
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
  if (v.remoteUrls !== undefined && !isStringRecord(v.remoteUrls)) {
    errors.push(`${at}.remoteUrls: リモート名 → 住所 ではありません`);
  }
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
    else v.pullRequests.forEach((pr, i) => checkPullRequest(pr, commits, `${at}.pullRequests[${i}]`, errors));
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

function checkPullRequest(v: unknown, commits: Record<string, unknown>, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  checkKeys(v, ['number', 'title', 'from', 'into', 'description', 'reviewer', 'conversation', 'state'], at, errors);
  if (!Number.isInteger(v.number)) errors.push(`${at}.number: 整数ではありません`);
  for (const key of ['title', 'from', 'into', 'description', 'reviewer']) {
    if (!isString(v[key])) errors.push(`${at}.${key}: 文字列ではありません`);
  }
  if (v.state !== 'open' && v.state !== 'merged') errors.push(`${at}.state: open / merged のどちらでもありません`);
  if (!Array.isArray(v.conversation)) return void errors.push(`${at}.conversation: 配列ではありません`);
  v.conversation.forEach((c, i) => {
    const cat = `${at}.conversation[${i}]`;
    if (!isObject(c)) return void errors.push(`${cat}: オブジェクトではありません`);
    if (c.type === 'commit') {
      checkKeys(c, ['type', 'commitId'], cat, errors);
      if (!isString(c.commitId) || !(c.commitId in commits)) errors.push(`${cat}.commitId: あるコミットのIDではありません`);
      return;
    }
    if (c.type === 'comment') {
      checkKeys(c, ['type', 'author', 'text'], cat, errors);
      checkStrings(c, ['author', 'text'], cat, errors);
    } else if (c.type === 'review') {
      checkKeys(c, ['type', 'author', 'result'], cat, errors);
      checkStrings(c, ['author'], cat, errors);
      checkReviewResult(c.result, `${cat}.result`, errors);
    } else if (c.type === 'merged') {
      checkKeys(c, ['type', 'author'], cat, errors);
      checkStrings(c, ['author'], cat, errors);
    } else errors.push(`${cat}.type: "${String(c.type)}" は使えません`);
  });
}

function checkStrings(v: Record<string, unknown>, keys: string[], at: string, errors: Errors) {
  for (const key of keys) {
    if (!isString(v[key]) || v[key] === '') errors.push(`${at}.${key}: 空でない文字列ではありません`);
  }
}

function checkReviewResult(v: unknown, at: string, errors: Errors) {
  if (v !== 'changes_requested' && v !== 'approved') {
    errors.push(`${at}: changes_requested / approved のどちらでもありません`);
  }
}

const DRAFT_KEYS = ['into', 'from', 'reviewer'];

function checkDraft(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  checkKeys(v, DRAFT_KEYS, at, errors);
  checkStrings(v, DRAFT_KEYS, at, errors);
}

function checkGithub(v: unknown, at: string, errors: Errors) {
  if (!Array.isArray(v)) return void errors.push(`${at}: 配列ではありません`);
  v.forEach((action, i) => {
    const gat = `${at}[${i}]`;
    if (!isObject(action)) return void errors.push(`${gat}: オブジェクトではありません`);
    const keys: Record<string, string[]> = {
      openPullRequest: ['written', ...DRAFT_KEYS],
      comment: ['author', 'text'],
      review: ['author', 'result'],
      merge: ['commitId'],
    };
    const known = keys[String(action.do)];
    if (!known) return void errors.push(`${gat}.do: "${String(action.do)}" は使えません`);
    checkKeys(action, ['do', ...known], gat, errors);
    checkStrings(action, known, gat, errors);
    if (action.do === 'review') checkReviewResult(action.result, `${gat}.result`, errors);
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

function checkPanels(v: unknown, at: string, errors: Errors) {
  if (!Array.isArray(v) || !v.every((p) => (PANELS as readonly unknown[]).includes(p))) {
    errors.push(`${at}: ${PANELS.join(' / ')} の配列ではありません`);
  }
}

function checkFolders(v: unknown, at: string, errors: Errors) {
  if (!Array.isArray(v)) return void errors.push(`${at}: 配列ではありません`);
  v.forEach((folder, i) => {
    const fat = `${at}[${i}]`;
    if (!isObject(folder)) return void errors.push(`${fat}: オブジェクトではありません`);
    checkKeys(folder, ['name', 'showMemo', 'items'], fat, errors);
    if (!isString(folder.name)) errors.push(`${fat}.name: 文字列ではありません`);
    checkOptionalBoolean(folder.showMemo, `${fat}.showMemo`, errors);
    if (!Array.isArray(folder.items)) return void errors.push(`${fat}.items: 配列ではありません`);
    folder.items.forEach((item, j) => {
      const iat = `${fat}.items[${j}]`;
      if (!isObject(item)) return void errors.push(`${iat}: オブジェクトではありません`);
      checkKeys(item, ['name', 'folder', 'memo'], iat, errors);
      if (!isString(item.name)) errors.push(`${iat}.name: 文字列ではありません`);
      if (item.memo !== undefined && !isString(item.memo)) errors.push(`${iat}.memo: 文字列ではありません`);
      checkOptionalBoolean(item.folder, `${iat}.folder`, errors);
    });
  });
}

function checkIssues(v: unknown, at: string, errors: Errors) {
  if (!Array.isArray(v)) return void errors.push(`${at}: 配列ではありません`);
  v.forEach((issue, i) => {
    const iat = `${at}[${i}]`;
    if (!isObject(issue)) return void errors.push(`${iat}: オブジェクトではありません`);
    checkKeys(issue, ['number', 'title', 'todo', 'reason', 'done'], iat, errors);
    if (!Number.isInteger(issue.number)) errors.push(`${iat}.number: 整数ではありません`);
    for (const key of ['title', 'todo', 'reason', 'done']) {
      if (!isString(issue[key]) || issue[key] === '') errors.push(`${iat}.${key}: 空でない文字列ではありません`);
    }
  });
}

function checkOptionalBoolean(v: unknown, at: string, errors: Errors) {
  if (v !== undefined && typeof v !== 'boolean') errors.push(`${at}: true / false ではありません`);
}

function checkScene(v: unknown, at: string, repoNames: string[], errors: Errors) {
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
      if (!(PANELS as readonly unknown[]).includes(v.what)) {
        errors.push(`${at}.what: ${PANELS.join(' / ')} のどれでもありません`);
      }
      if (v.text !== undefined && (!isString(v.text) || v.what !== 'terminal')) {
        errors.push(`${at}.text: what が terminal のときの文字列だけ使えます`);
      }
      if (v.compare !== undefined && (typeof v.compare !== 'boolean' || v.what !== 'files')) {
        errors.push(`${at}.compare: what が files のときの true / false だけ使えます`);
      }
      return;
    case 'event':
      checkKeys(v, ['type', 'repo', 'panels', 'folders', 'issues', 'draft', 'edit', 'github', 'run'], at, errors);
      if (v.repo !== undefined && v.repo !== null && !repoNames.includes(v.repo as string)) {
        errors.push(`${at}.repo: repos に "${String(v.repo)}" がありません`);
      }
      if (v.panels !== undefined) checkPanels(v.panels, `${at}.panels`, errors);
      if (v.folders !== undefined) checkFolders(v.folders, `${at}.folders`, errors);
      if (v.issues !== undefined) checkIssues(v.issues, `${at}.issues`, errors);
      if (v.draft !== undefined) checkDraft(v.draft, `${at}.draft`, errors);
      if (v.github !== undefined) checkGithub(v.github, `${at}.github`, errors);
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

/** 空でない文字列の項目（strings）と、省略できる true / false の項目（booleans）だけを持つものの配列 */
function checkList(v: unknown, strings: string[], booleans: string[], at: string, errors: Errors) {
  if (!Array.isArray(v) || v.length === 0) return void errors.push(`${at}: 空でない配列ではありません`);
  v.forEach((item, i) => {
    const iat = `${at}[${i}]`;
    if (!isObject(item)) return void errors.push(`${iat}: オブジェクトではありません`);
    checkKeys(item, [...strings, ...booleans], iat, errors);
    checkStrings(item, strings, iat, errors);
    for (const key of booleans) checkOptionalBoolean(item[key], `${iat}.${key}`, errors);
  });
}

function checkMiniwork(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  if (!isString(v.id)) errors.push(`${at}.id: 文字列ではありません`);
  if (!isString(v.prompt) || v.prompt === '') errors.push(`${at}.prompt: 空でない文字列ではありません`);
  // 仕分けの解説は、カードごとに書く（全体の一言は省略できる）。自由入力には解説がない
  const explanationOptional = v.type === 'freeText' || (v.type === 'sort' && v.explanation === undefined);
  if (!explanationOptional && (!isString(v.explanation) || v.explanation === '')) {
    errors.push(`${at}.explanation: 空でない文字列ではありません`);
  }

  if (v.type === 'command') {
    checkKeys(
      v,
      [
        'id',
        'type',
        'prompt',
        'parts',
        'branchParts',
        'answer',
        'alsoCorrect',
        'resetRepo',
        'onWrong',
        'explanation',
        'expectError',
      ],
      at,
      errors,
    );
    if (!isStringArray(v.parts)) errors.push(`${at}.parts: 文字列の配列ではありません`);
    if (!isStringArray(v.answer) || v.answer.length === 0) {
      errors.push(`${at}.answer: 空でない文字列の配列ではありません`);
    }
    if (v.alsoCorrect !== undefined && !(Array.isArray(v.alsoCorrect) && v.alsoCorrect.every(isStringArray))) {
      errors.push(`${at}.alsoCorrect: 文字列の配列の配列ではありません`);
    }
    if (typeof v.resetRepo !== 'boolean') errors.push(`${at}.resetRepo: true / false ではありません`);
    checkOptionalBoolean(v.branchParts, `${at}.branchParts`, errors);
    checkOptionalBoolean(v.expectError, `${at}.expectError`, errors);
    if (v.onWrong !== undefined) {
      if (!Array.isArray(v.onWrong)) return void errors.push(`${at}.onWrong: 配列ではありません`);
      v.onWrong.forEach((hint, i) => {
        const hat = `${at}.onWrong[${i}]`;
        if (!isObject(hint)) return void errors.push(`${hat}: オブジェクトではありません`);
        checkKeys(hint, ['match', 'prefix', 'message'], hat, errors);
        checkOptionalBoolean(hint.prefix, `${hat}.prefix`, errors);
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
  } else if (v.type === 'sort') {
    checkKeys(v, ['id', 'type', 'prompt', 'bins', 'cards', 'shuffle', 'explanation'], at, errors);
    checkOptionalBoolean(v.shuffle, `${at}.shuffle`, errors);
    const bins = isStringArray(v.bins) ? v.bins : [];
    if (bins.length < 2) errors.push(`${at}.bins: 2つ以上の文字列の配列ではありません`);
    if (!Array.isArray(v.cards) || v.cards.length === 0) {
      return void errors.push(`${at}.cards: 空でない配列ではありません`);
    }
    v.cards.forEach((card, i) => {
      const cat = `${at}.cards[${i}]`;
      if (!isObject(card)) return void errors.push(`${cat}: オブジェクトではありません`);
      checkKeys(card, ['text', 'answer', 'explanation'], cat, errors);
      if (!isString(card.text) || card.text === '') errors.push(`${cat}.text: 空でない文字列ではありません`);
      if (!bins.includes(card.answer as string)) errors.push(`${cat}.answer: bins のどれでもありません`);
      if (!isString(card.explanation) || card.explanation === '') {
        errors.push(`${cat}.explanation: 空でない文字列ではありません`);
      }
    });
  } else if (v.type === 'freeText') {
    checkKeys(v, ['id', 'type', 'prompt', 'pullRequest', 'fields', 'checks'], at, errors);
    checkDraft(v.pullRequest, `${at}.pullRequest`, errors);
    checkList(v.fields, ['label', 'sample'], ['multiline'], `${at}.fields`, errors);
    checkList(v.checks, ['label', 'text'], [], `${at}.checks`, errors);
  } else if (v.type === 'placeCommit') {
    checkKeys(v, ['id', 'type', 'prompt', 'commit', 'targets', 'answer', 'onWrong', 'explanation'], at, errors);
    if (!isObject(v.commit) || !isString(v.commit.message) || !isStringRecord(v.commit.edit)) {
      errors.push(`${at}.commit: message と edit がありません`);
    } else checkKeys(v.commit, ['message', 'edit'], `${at}.commit`, errors);
    const targets = isStringArray(v.targets) ? v.targets : [];
    if (targets.length < 2) errors.push(`${at}.targets: 2つ以上の文字列の配列ではありません`);
    if (!targets.includes(v.answer as string)) errors.push(`${at}.answer: targets のどれでもありません`);
    checkList(v.onWrong, ['target', 'message'], [], `${at}.onWrong`, errors);
  } else {
    errors.push(`${at}.type: ミニワークの形式 "${String(v.type)}" は使えません`);
  }
}

export function parseEpisode(json: unknown, name = 'episode'): Episode {
  const errors: Errors = [];
  if (!isObject(json)) throw new Error(`${name}: オブジェクトではありません`);

  checkKeys(
    json,
    ['id', 'title', 'initialRepo', 'repos', 'commitIds', 'panels', 'hideBranchNames', 'scenes', 'miniworks'],
    name,
    errors,
  );
  if (!isString(json.id)) errors.push(`${name}.id: 文字列ではありません`);
  if (!isString(json.title)) errors.push(`${name}.title: 文字列ではありません`);
  checkRepo(json.initialRepo, `${name}.initialRepo`, errors);
  if (json.repos !== undefined && !isObject(json.repos)) errors.push(`${name}.repos: オブジェクトではありません`);
  const repos = isObject(json.repos) ? json.repos : {};
  for (const [key, repo] of Object.entries(repos)) checkRepo(repo, `${name}.repos.${key}`, errors);
  if (!isStringArray(json.commitIds)) errors.push(`${name}.commitIds: 文字列の配列ではありません`);
  if (json.panels !== undefined) checkPanels(json.panels, `${name}.panels`, errors);
  checkOptionalBoolean(json.hideBranchNames, `${name}.hideBranchNames`, errors);
  if (!Array.isArray(json.scenes)) errors.push(`${name}.scenes: 配列ではありません`);
  else json.scenes.forEach((s, i) => checkScene(s, `${name}.scenes[${i}]`, Object.keys(repos), errors));
  if (!Array.isArray(json.miniworks)) errors.push(`${name}.miniworks: 配列ではありません`);
  else json.miniworks.forEach((m, i) => checkMiniwork(m, `${name}.miniworks[${i}]`, errors));

  if (errors.length > 0) throw new Error(`話データが型に合いません:\n${errors.join('\n')}`);
  return {
    ...json,
    initialRepo: completeRepo(json.initialRepo as InitialRepo),
    repos: Object.fromEntries(Object.entries(repos).map(([key, repo]) => [key, completeRepo(repo as InitialRepo)])),
  } as Episode;
}
