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
  if (v.merge !== undefined && v.merge !== null) checkMerge(v.merge, commits, `${at}.merge`, errors);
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

function checkMerge(v: unknown, commits: Record<string, unknown>, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: null かオブジェクトではありません`);
  checkKeys(v, ['branch', 'commitId', 'conflicts', 'parts'], at, errors);
  if (!isString(v.branch)) errors.push(`${at}.branch: 文字列ではありません`);
  if (!isString(v.commitId) || !(v.commitId in commits)) errors.push(`${at}.commitId: あるコミットのIDではありません`);
  if (!isObject(v.parts)) return void errors.push(`${at}.parts: オブジェクトではありません`);
  const { parts } = v;
  if (!isStringArray(v.conflicts) || !v.conflicts.every((path) => path in parts)) {
    errors.push(`${at}.conflicts: parts にあるファイル名の配列ではありません`);
  }
  for (const [path, list] of Object.entries(parts)) {
    const pat = `${at}.parts.${path}`;
    if (!Array.isArray(list)) {
      errors.push(`${pat}: 配列ではありません`);
      continue;
    }
    list.forEach((part, i) => {
      const iat = `${pat}[${i}]`;
      if (!isObject(part)) return void errors.push(`${iat}: オブジェクトではありません`);
      if (part.type === 'same') {
        checkKeys(part, ['type', 'lines'], iat, errors);
        if (!isStringArray(part.lines)) errors.push(`${iat}.lines: 文字列の配列ではありません`);
      } else if (part.type === 'conflict') {
        checkKeys(part, ['type', 'ours', 'theirs'], iat, errors);
        if (!isStringArray(part.ours)) errors.push(`${iat}.ours: 文字列の配列ではありません`);
        if (!isStringArray(part.theirs)) errors.push(`${iat}.theirs: 文字列の配列ではありません`);
      } else {
        errors.push(`${iat}.type: same / conflict のどちらでもありません`);
      }
    });
  }
}

function checkPullRequest(v: unknown, commits: Record<string, unknown>, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  checkKeys(v, ['number', 'title', 'from', 'into', 'description', 'reviewer', 'conversation', 'state', 'mergeable'], at, errors);
  if (v.mergeable !== undefined && typeof v.mergeable !== 'boolean') errors.push(`${at}.mergeable: true / false ではありません`);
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

function checkTopics(v: unknown, at: string, errors: Errors) {
  if (!Array.isArray(v)) return void errors.push(`${at}: 配列ではありません（ない話は [] と書く）`);
  v.forEach((topic, i) => {
    const tat = `${at}[${i}]`;
    if (!isObject(topic)) return void errors.push(`${tat}: オブジェクトではありません`);
    checkKeys(topic, ['kind', 'name', 'note'], tat, errors);
    if (topic.kind !== 'git' && topic.kind !== 'github') errors.push(`${tat}.kind: git / github のどちらでもありません`);
    checkStrings(topic, ['name', 'note'], tat, errors);
  });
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
      checkKeys(v, ['type', 'cast', 'chat', 'lines'], at, errors);
      if (v.cast !== undefined) checkCast(v.cast, `${at}.cast`, errors);
      checkOptionalBoolean(v.chat, `${at}.chat`, errors);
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
      checkKeys(v, ['type', 'what', 'text', 'compare', 'waitFor'], at, errors);
      if (v.waitFor !== undefined && (v.waitFor !== 'resolveConflicts' || v.what !== 'pullRequest')) {
        errors.push(`${at}.waitFor: what が pullRequest のときの "resolveConflicts" だけ使えます`);
      }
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
      checkKeys(v, ['type', 'repo', 'panels', 'folders', 'issues', 'draft', 'edit', 'notes', 'github', 'run'], at, errors);
      if (v.notes !== undefined && v.notes !== null) {
        if (!isObject(v.notes)) errors.push(`${at}.notes: コミットID → 注釈 ではありません`);
        else {
          for (const [id, note] of Object.entries(v.notes)) {
            const nat = `${at}.notes.${id}`;
            if (!isObject(note)) {
              errors.push(`${nat}: オブジェクトではありません`);
              continue;
            }
            checkKeys(note, ['text', 'bad'], nat, errors);
            checkStrings(note, ['text'], nat, errors);
            checkOptionalBoolean(note.bad, `${nat}.bad`, errors);
          }
        }
      }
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
    case 'note':
      checkKeys(v, ['type', 'title', 'items'], at, errors);
      checkStrings(v, ['title'], at, errors);
      if (!isStringArray(v.items) || v.items.length === 0) errors.push(`${at}.items: 空でない文字列の配列ではありません`);
      return;
    case 'code':
      checkKeys(v, ['type', 'file', 'text'], at, errors);
      checkStrings(v, ['file', 'text'], at, errors);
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

/** 「ヒント」ボタンで出すヒント。省略できる。書くなら1〜3件で、1件は60字以内（チップの印の ` は数えない） */
function checkHints(v: unknown, at: string, errors: Errors) {
  if (v === undefined) return;
  if (!isStringArray(v) || v.length < 1 || v.length > 3) return void errors.push(`${at}: 1〜3件の文字列の配列ではありません`);
  v.forEach((hint, i) => {
    if (hint.trim() === '') errors.push(`${at}[${i}]: 空です`);
    if ([...hint.replaceAll('`', '')].length > 60) errors.push(`${at}[${i}]: 60字を超えています`);
    if (hint.split('`').length % 2 === 0) errors.push(`${at}[${i}]: \` が閉じていません`);
  });
}

function checkMiniwork(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  if (!isString(v.id)) errors.push(`${at}.id: 文字列ではありません`);
  if (!isString(v.prompt) || v.prompt === '') errors.push(`${at}.prompt: 空でない文字列ではありません`);
  checkHints(v.hints, `${at}.hints`, errors);
  // 仕分けの解説は、カードごとに書く（全体の一言は省略できる）。自由入力には解説がない
  const explanationOptional =
    v.type === 'freeText' || ((v.type === 'sort' || v.type === 'reflog') && v.explanation === undefined);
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
        'hints',
        'parts',
        'branchParts',
        'answer',
        'then',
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
    if (v.then !== undefined && (!isStringArray(v.then) || v.then.length === 0)) {
      errors.push(`${at}.then: 空でない文字列の配列ではありません`);
    }
    if (v.then !== undefined && v.expectError) errors.push(`${at}.then: expectError とは一緒に使えません`);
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
        checkKeys(hint, ['match', 'prefix', 'step', 'head', 'message'], hat, errors);
        checkOptionalBoolean(hint.prefix, `${hat}.prefix`, errors);
        if (hint.step !== undefined && !(hint.step === 0 || (hint.step === 1 && v.then !== undefined))) {
          errors.push(`${hat}.step: 0 か（then があるときは）1 ではありません`);
        }
        if (hint.head !== undefined && !isString(hint.head)) errors.push(`${hat}.head: 文字列ではありません`);
        if (!isStringArray(hint.match)) errors.push(`${hat}.match: 文字列の配列ではありません`);
        if (!isString(hint.message)) errors.push(`${hat}.message: 文字列ではありません`);
      });
    }
  } else if (v.type === 'choice') {
    checkKeys(
      v,
      ['id', 'type', 'prompt', 'hints', 'options', 'answer', 'explanation', 'onWrong', 'shuffle', 'reply', 'graphs'],
      at,
      errors,
    );
    const options = isStringArray(v.options) ? v.options : [];
    if (options.length < 2) errors.push(`${at}.options: 2つ以上の文字列の配列ではありません`);
    if (!isString(v.answer)) errors.push(`${at}.answer: 文字列ではありません`);
    checkOptionalBoolean(v.shuffle, `${at}.shuffle`, errors);
    checkOptionalBoolean(v.reply, `${at}.reply`, errors);
    if (v.onWrong !== undefined) {
      checkList(v.onWrong, ['option', 'message'], [], `${at}.onWrong`, errors);
      if (Array.isArray(v.onWrong) && !v.onWrong.every((h) => isObject(h) && options.includes(h.option as string) && h.option !== v.answer)) {
        errors.push(`${at}.onWrong: 正解でない選択肢のヒントではありません`);
      }
    }
    if (v.graphs !== undefined) {
      if (!Array.isArray(v.graphs) || (v.graphs.length !== 2 && v.graphs.length !== 3)) {
        return void errors.push(`${at}.graphs: 長さ2か3の配列ではありません`);
      }
      const labels = graphLabels(v.graphs.length);
      if (options.join() !== labels.join()) errors.push(`${at}.options: graphs があるときは「${labels.join('」「')}」にします`);
      v.graphs.forEach((g, i) => {
        const gat = `${at}.graphs[${i}]`;
        if (!isObject(g)) return void errors.push(`${gat}: オブジェクトではありません`);
        checkKeys(g, ['name', 'repo', 'rewritten'], gat, errors);
        if (!isString(g.name)) errors.push(`${gat}.name: 文字列ではありません`);
        checkRepo(g.repo, `${gat}.repo`, errors);
        const commits = isObject(g.repo) && isObject(g.repo.commits) ? g.repo.commits : {};
        if (g.rewritten !== undefined && !(isStringArray(g.rewritten) && g.rewritten.every((id) => id in commits))) {
          errors.push(`${gat}.rewritten: あるコミットのIDの配列ではありません`);
        }
      });
      if (!v.graphs.some((g) => isObject(g) && g.name === v.answer)) errors.push(`${at}.answer: graphs の name のどれでもありません`);
    } else if (!options.includes(v.answer as string)) {
      errors.push(`${at}.answer: options のどれでもありません`);
    }
  } else if (v.type === 'conflict') {
    checkKeys(v, ['id', 'type', 'prompt', 'hints', 'style', 'file', 'options', 'answer', 'explanation', 'commitId'], at, errors);
    if (v.style !== 'local' && v.style !== 'github') errors.push(`${at}.style: local / github のどちらでもありません`);
    if (!isString(v.file) || v.file === '') errors.push(`${at}.file: 空でない文字列ではありません`);
    const choices = ['head', 'theirs', 'both'];
    if (!Array.isArray(v.options) || v.options.length === 0) errors.push(`${at}.options: 空でない配列ではありません`);
    else {
      v.options.forEach((o, i) => {
        const oat = `${at}.options[${i}]`;
        if (!isObject(o)) return void errors.push(`${oat}: オブジェクトではありません`);
        checkKeys(o, ['choice', 'label', 'hint'], oat, errors);
        checkStrings(o, ['label'], oat, errors);
        if (!choices.includes(o.choice as string)) errors.push(`${oat}.choice: head / theirs / both のどれでもありません`);
        if (o.choice !== v.answer && !isString(o.hint)) errors.push(`${oat}.hint: 不正解のボタンにヒントがありません`);
      });
      if (!v.options.some((o) => isObject(o) && o.choice === v.answer)) errors.push(`${at}.answer: options のどれでもありません`);
    }
    if (!choices.includes(v.answer as string)) errors.push(`${at}.answer: head / theirs / both のどれでもありません`);
    if ((v.style === 'github') !== isString(v.commitId)) errors.push(`${at}.commitId: github のときだけ書きます`);
  } else if (v.type === 'sort') {
    checkKeys(v, ['id', 'type', 'prompt', 'hints', 'bins', 'cards', 'shuffle', 'explanation', 'wrongHints', 'listAfter', 'ungraded'], at, errors);
    checkOptionalBoolean(v.shuffle, `${at}.shuffle`, errors);
    checkOptionalBoolean(v.ungraded, `${at}.ungraded`, errors);
    const bins = isStringArray(v.bins) ? v.bins : [];
    if (bins.length < 2) errors.push(`${at}.bins: 2つ以上の文字列の配列ではありません`);
    if (v.wrongHints !== undefined) {
      checkList(v.wrongHints, ['bin', 'message'], ['withRelated'], `${at}.wrongHints`, errors);
      if (Array.isArray(v.wrongHints) && !v.wrongHints.every((h) => isObject(h) && bins.includes(h.bin as string))) {
        errors.push(`${at}.wrongHints: bins にない枠があります`);
      }
    }
    if (v.listAfter !== undefined) {
      if (!isObject(v.listAfter)) errors.push(`${at}.listAfter: オブジェクトではありません`);
      else {
        checkKeys(v.listAfter, ['title', 'bin'], `${at}.listAfter`, errors);
        checkStrings(v.listAfter, ['title', 'bin'], `${at}.listAfter`, errors);
        if (!bins.includes(v.listAfter.bin as string)) errors.push(`${at}.listAfter.bin: bins のどれでもありません`);
      }
    }
    if (!Array.isArray(v.cards) || v.cards.length === 0) {
      return void errors.push(`${at}.cards: 空でない配列ではありません`);
    }
    v.cards.forEach((card, i) => {
      const cat = `${at}.cards[${i}]`;
      if (!isObject(card)) return void errors.push(`${cat}: オブジェクトではありません`);
      checkKeys(card, ['text', 'note', 'answer', 'explanation', 'target', 'related', 'comment'], cat, errors);
      for (const key of ['note', 'target', 'related']) {
        if (card[key] !== undefined && !isString(card[key])) errors.push(`${cat}.${key}: 文字列ではありません`);
      }
      if (card.comment !== undefined) {
        if (!isObject(card.comment)) errors.push(`${cat}.comment: オブジェクトではありません`);
        else {
          checkKeys(card.comment, ['author', 'text', 'todo'], `${cat}.comment`, errors);
          checkStrings(card.comment, ['author', 'text'], `${cat}.comment`, errors);
          if (card.comment.todo !== undefined && !isString(card.comment.todo)) errors.push(`${cat}.comment.todo: 文字列ではありません`);
        }
      }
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
    checkKeys(v, ['id', 'type', 'prompt', 'hints', 'commit', 'targets', 'answer', 'onWrong', 'explanation'], at, errors);
    if (!isObject(v.commit) || !isString(v.commit.message) || !isStringRecord(v.commit.edit)) {
      errors.push(`${at}.commit: message と edit がありません`);
    } else checkKeys(v.commit, ['message', 'edit'], `${at}.commit`, errors);
    const targets = isStringArray(v.targets) ? v.targets : [];
    if (targets.length < 2) errors.push(`${at}.targets: 2つ以上の文字列の配列ではありません`);
    if (!targets.includes(v.answer as string)) errors.push(`${at}.answer: targets のどれでもありません`);
    checkList(v.onWrong, ['target', 'message'], [], `${at}.onWrong`, errors);
  } else if (v.type === 'order') {
    checkKeys(v, ['id', 'type', 'prompt', 'hints', 'cards', 'onWrong', 'explanation'], at, errors);
    const cards = isStringArray(v.cards) ? v.cards : [];
    if (cards.length < 2 || new Set(cards).size !== cards.length) errors.push(`${at}.cards: 重ならない2つ以上の文字列の配列ではありません`);
    if (!Array.isArray(v.onWrong)) errors.push(`${at}.onWrong: 配列ではありません`);
    else {
      v.onWrong.forEach((h, i) => {
        const hat = `${at}.onWrong[${i}]`;
        if (!isObject(h)) return void errors.push(`${hat}: オブジェクトではありません`);
        checkKeys(h, ['card', 'position', 'before', 'message'], hat, errors);
        checkStrings(h, ['card', 'message'], hat, errors);
        if (!cards.includes(h.card as string)) errors.push(`${hat}.card: cards のどれでもありません`);
        const hasPosition = typeof h.position === 'number' && Number.isInteger(h.position) && h.position >= 0 && h.position < cards.length;
        const hasBefore = isString(h.before) && cards.includes(h.before);
        if (hasPosition === hasBefore) errors.push(`${hat}: position（カードの位置）か before（cards のどれか）の、どちらか1つを書きます`);
      });
    }
  } else if (v.type === 'reflog') {
    checkKeys(v, ['id', 'type', 'prompt', 'hints', 'answer', 'onWrong', 'notes', 'explanation'], at, errors);
    const isLine = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0;
    if (!isLine(v.answer)) errors.push(`${at}.answer: 0以上の整数ではありません`);
    for (const key of ['onWrong', 'notes'] as const) {
      const list = v[key];
      if (!Array.isArray(list)) {
        errors.push(`${at}.${key}: 配列ではありません`);
        continue;
      }
      list.forEach((item, i) => {
        const iat = `${at}.${key}[${i}]`;
        if (!isObject(item)) return void errors.push(`${iat}: オブジェクトではありません`);
        const text = key === 'onWrong' ? 'message' : 'text';
        checkKeys(item, ['line', text], iat, errors);
        checkStrings(item, [text], iat, errors);
        if (!isLine(item.line)) errors.push(`${iat}.line: 0以上の整数ではありません`);
        if (key === 'onWrong' && item.line === v.answer) errors.push(`${iat}.line: 正解の行にヒントは書きません`);
      });
    }
  } else {
    errors.push(`${at}.type: ミニワークの形式 "${String(v.type)}" は使えません`);
  }
}

/** レビューするプルリクエストの項目の id（仕分けのカードの target で指せるもの） */
export function reviewTargets(review: unknown): string[] {
  if (!isObject(review)) return [];
  const commits = Array.isArray(review.commits) ? review.commits.map((_, i) => `commit-${i}`) : [];
  const files = Array.isArray(review.files) ? review.files.flatMap((f) => (isObject(f) && isString(f.path) ? [`file-${f.path}`] : [])) : [];
  return ['branch', ...commits, ...files, 'description', 'checks', 'into'];
}

function checkReview(v: unknown, at: string, errors: Errors) {
  if (!isObject(v)) return void errors.push(`${at}: オブジェクトではありません`);
  checkKeys(v, ['number', 'title', 'author', 'from', 'into', 'commits', 'description', 'checks', 'files'], at, errors);
  if (typeof v.number !== 'number') errors.push(`${at}.number: 数ではありません`);
  checkStrings(v, ['title', 'author', 'from', 'into', 'description'], at, errors);
  checkList(v.commits, ['id', 'message'], [], `${at}.commits`, errors);
  if (!Array.isArray(v.checks)) errors.push(`${at}.checks: 配列ではありません`);
  else {
    v.checks.forEach((c, i) => {
      if (!isObject(c) || !isString(c.label) || typeof c.checked !== 'boolean') errors.push(`${at}.checks[${i}]: label と checked がありません`);
      else checkKeys(c, ['label', 'checked'], `${at}.checks[${i}]`, errors);
    });
  }
  if (!Array.isArray(v.files) || v.files.length === 0) return void errors.push(`${at}.files: 空でない配列ではありません`);
  v.files.forEach((f, i) => {
    const fat = `${at}.files[${i}]`;
    if (!isObject(f)) return void errors.push(`${fat}: オブジェクトではありません`);
    checkKeys(f, ['path', 'lines'], fat, errors);
    checkStrings(f, ['path'], fat, errors);
    const ok =
      Array.isArray(f.lines) &&
      f.lines.every((l) => isObject(l) && ['same', 'added', 'removed'].includes(l.type as string) && isString(l.text) && Object.keys(l).length === 2);
    if (!ok) errors.push(`${fat}.lines: { type: same / added / removed, text } の配列ではありません`);
  });
}

/** 並べて見せるグラフの、選択肢の名前（左から） */
export const graphLabels = (count: number) => (count === 3 ? ['左', '中', '右'] : ['左', '右']);

export function parseEpisode(json: unknown, name = 'episode'): Episode {
  const errors: Errors = [];
  if (!isObject(json)) throw new Error(`${name}: オブジェクトではありません`);

  checkKeys(
    json,
    ['id', 'title', 'topics', 'initialRepo', 'repos', 'commitIds', 'panels', 'hideBranchNames', 'showCommitIds', 'review', 'scenes', 'miniworks'],
    name,
    errors,
  );
  if (!isString(json.id)) errors.push(`${name}.id: 文字列ではありません`);
  if (!isString(json.title)) errors.push(`${name}.title: 文字列ではありません`);
  checkTopics(json.topics, `${name}.topics`, errors);
  checkRepo(json.initialRepo, `${name}.initialRepo`, errors);
  if (json.repos !== undefined && !isObject(json.repos)) errors.push(`${name}.repos: オブジェクトではありません`);
  const repos = isObject(json.repos) ? json.repos : {};
  for (const [key, repo] of Object.entries(repos)) checkRepo(repo, `${name}.repos.${key}`, errors);
  if (!isStringArray(json.commitIds)) errors.push(`${name}.commitIds: 文字列の配列ではありません`);
  if (json.panels !== undefined) checkPanels(json.panels, `${name}.panels`, errors);
  checkOptionalBoolean(json.hideBranchNames, `${name}.hideBranchNames`, errors);
  checkOptionalBoolean(json.showCommitIds, `${name}.showCommitIds`, errors);
  if (json.review !== undefined) checkReview(json.review, `${name}.review`, errors);
  // 仕分けのカードの target は、review の項目を指す
  const targets = reviewTargets(json.review);
  if (Array.isArray(json.miniworks)) {
    json.miniworks.forEach((m, i) => {
      if (!isObject(m) || m.type !== 'sort' || !Array.isArray(m.cards)) return;
      m.cards.forEach((c, j) => {
        if (isObject(c) && c.target !== undefined && !targets.includes(c.target as string)) {
          errors.push(`${name}.miniworks[${i}].cards[${j}].target: review に "${String(c.target)}" の項目がありません`);
        }
      });
    });
  }
  if (!Array.isArray(json.scenes)) errors.push(`${name}.scenes: 配列ではありません`);
  else json.scenes.forEach((s, i) => checkScene(s, `${name}.scenes[${i}]`, Object.keys(repos), errors));
  if (!Array.isArray(json.miniworks)) errors.push(`${name}.miniworks: 配列ではありません`);
  else json.miniworks.forEach((m, i) => checkMiniwork(m, `${name}.miniworks[${i}]`, errors));

  if (errors.length > 0) throw new Error(`話データが型に合いません:\n${errors.join('\n')}`);
  // 4-3の、並べて見せる固定のグラフも、省略した項目を補う
  const miniworks = (json.miniworks as Record<string, unknown>[]).map((m) =>
    Array.isArray(m.graphs)
      ? { ...m, graphs: m.graphs.map((g: Record<string, unknown>) => ({ ...g, repo: completeRepo(g.repo as InitialRepo) })) }
      : m,
  );
  return {
    ...json,
    miniworks,
    initialRepo: completeRepo(json.initialRepo as InitialRepo),
    repos: Object.fromEntries(Object.entries(repos).map(([key, repo]) => [key, completeRepo(repo as InitialRepo)])),
  } as Episode;
}
