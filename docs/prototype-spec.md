# 試作の仕様

1〜2章の4話（1-3、1-5、2-2、2-6）を動かして、コマンド組み立てとコミットグラフ、状態を持つシミュレーターを確かめるための仕様。ログイン画面はなく、ローカルで動く。

## 前提

| 項目 | 方針 |
| --- | --- |
| ログイン | なし。管理者と利用者を分けない（課題の提出と採点がないため） |
| 実行環境 | ローカルで動く。サーバーとデータベース（Supabase）は使わない。ブラウザだけで動く。PCでのプレイが前提で、スマホは対象外 |
| 技術 | React + TypeScript。ビルドは Vite |
| 進み具合の保存 | ブラウザの localStorage。保存するのは「どの話まで進んだか」だけ |
| 話のデータ | 話ごとのJSONファイルをアプリに同梱する |
| 台本との関係 | 台本はそのまま読み込まない。画面ごとにデータを書き起こす。台本は元の資料として残す。写す作業は手作業で行い、変換スクリプトはすべての話が出揃ってから検討する |
| 対象の話 | 1-3、1-5、2-2、2-6 |
| 作らないもの | ログイン、管理画面、課題提出、採点 |

## 全体の構成

| 層 | 役割 | 中身 |
| --- | --- | --- |
| 話データ | 台詞とミニワークの並びを決める | 話ごとのJSON |
| シミュレーター | リポジトリの状態を持ち、コマンドを実行して結果を返す | TypeScriptの関数（画面に依存しない） |
| 画面部品 | 表示と操作 | 台詞ウィンドウ、選択、コマンド組み立て、コミットグラフ、ターミナル出力、ファイル表示 |

流れ：話データの順に画面部品を表示する。コマンド組み立てで「実行」を押すと、シミュレーターがコマンドを実行して状態を更新し、ターミナル出力とグラフを再描画する。正解の判定は、試作では「組み立てたコマンドが正解の並びと一致するか」で行う（パーツが限られるため）。実行後の状態が期待どおりかは、シミュレーターのテストで確かめる。

## シミュレーターの状態とコマンド

リポジトリの状態は次の形で持つ。コミットは「その時点のファイルの中身すべて」を持ち、差分は計算で求める。

```ts
type RepoState = {
  workingTree: Record<string, string>; // 作業フォルダ：ファイル名 → 中身
  staged: Record<string, string>;      // 箱の中：addしたときの中身
  commits: Record<string, Commit>;     // コミットID → コミット（手元とリモートで共有。リモートだけが持つものも含む）
  branches: Record<string, string>;    // ブランチ名 → 先頭のコミットID
  head: string;                        // いまいるブランチ名
  stash: Record<string, string>[];     // 預けた変更（新しい順）
  remoteUrls: Record<string, string>;  // 登録したリモートの住所：リモート名 → URL
  remotes: Record<string, Record<string, string>>; // GitHub側の状態：リモート名 → ブランチ名 → 先頭のコミットID
  remoteTracking: Record<string, string>; // 手元が記憶しているリモートの位置：origin/main など → コミットID
  merge: MergeState | null;            // merge中の状態。merge中でなければ null
  reflog: ReflogEntry[];               // HEADの動きの記録（新しい順）
  pullRequests: PullRequest[];         // プルリクエストの一覧
};

type Commit = {
  id: string;                          // 話データで決めた値を順に使う（ハッシュ計算はしない）
  message: string;
  author: string;                      // 話データで省略すると「野間」
  date: string;                        // 台本の表示どおりの文字列。省略すると空。並べ替えには使わない
  parents: string[];                   // 親のコミットID。最初のコミットは空、mergeのコミットは2つ（1つ目が、mergeしたときにいた側）
  files: Record<string, string>;       // その時点のファイルと中身
};

type MergeState = {
  branch: string;                      // 取り込もうとした道
  commitId: string;                    // 取り込もうとした道の先端
  conflicts: string[];                 // 衝突していて、まだ add していないファイル（add すると外れる）
  parts: Record<string, ConflictPart[]>; // 衝突したファイル → 中身を、共通の部分と衝突の部分に分けたもの
};

// 両側の内容は、作業フォルダの記号つきの文字列とは別に、データとして持つ（GitHubの画面では上下が逆になるため）
type ConflictPart =
  | { type: 'same'; lines: string[] }
  | { type: 'conflict'; ours: string[]; theirs: string[] }; // ours：今いる側、theirs：取り込む側

type ReflogEntry = {
  commitId: string;                    // 操作のあとに HEAD が指したコミットID
  message: string;                     // 操作の説明（commit: … / reset: moving to HEAD~2 など）
};

type PullRequest = {
  number: number;
  title: string;
  from: string;                        // 入れる道
  into: string;                        // 入れ先
  description: string;                 // 説明欄。チェック欄（- [ ] …）も含むテキスト
  reviewer: string;                    // レビューする人
  conversation: (                      // 会話欄（古い順）
    | { type: 'comment'; author: string; text: string }
    | { type: 'commit'; commitId: string }   // 入れる道に載ったコミット。push すると自動で増える
    | { type: 'review'; author: string; result: 'changes_requested' | 'approved' }
    | { type: 'merged'; author: string }
  )[];
  state: 'open' | 'merged';
  mergeable?: boolean;                 // false なら、入れる道と入れ先が衝突している。省略は「衝突なし」
};
```

remoteUrls・remotes・remoteTracking・merge・reflog・pullRequests は、話データの initialRepo では省略できる。省略すると「空」（merge は null）になる。

reflog には、HEAD を動かす成功したコマンドが記録を足す。文言は次のとおり（本物の git に近い形。pull だけは台本の簡略版）。git stash と git branch -m は記録しない（本物は記録するが、reflog を使う5-7では不要なため）。

| 操作 | 記録の文言 |
| --- | --- |
| commit | `commit: メモ`（最初のコミットは `commit (initial): メモ`、merge の途中のコミットは `commit (merge): Merge branch '…'`） |
| commit --amend | `commit (amend): メモ` |
| switch / switch -c | `checkout: moving from 元の道 to 移った道` |
| pull（Fast-forward） | `pull: Fast-forward`（5章で `pull origin main: Fast-forward` から変えた） |
| merge | `merge 道の名前: Fast-forward` / `merge 道の名前: Merge made by the 'ort' strategy.` |
| revert | `revert: Revert "メモ"` |
| reset --hard | `reset: moving to 打った引数`（`HEAD~2` やコミットID） |

コミットは、どの道からもたどれなくなっても commits に残る（グラフには描かない）。コマンドの引数にコミットIDを書けば、たどれないコミットも指せる。

対応するコマンドは、1章〜5章に出るものだけ。

| コマンド | 動き | 出力 |
| --- | --- | --- |
| git add ファイル名… / git add . | 作業フォルダの中身を staged にコピーする。. は全ファイル | なし（本物どおり） |
| git commit -m "メモ" | 親のファイルに staged を重ねて新しいコミットを作り、いまのブランチを進める。staged を空にする。staged が空ならエラー | `[ブランチ名 ID] メモ` |
| git status | 1行目にいまいるブランチ、コミットがなければ No commits yet を出す。続けて「箱の中／箱の外／まだ知らない」の三つの塊を、空のものは飛ばして出す。（use "git add" …）などの案内は省く。ファイルは話データに書いた順（本物は名前順だが、台本に合わせる） | On branch ... / Changes to be committed: / Changes not staged for commit: / Untracked files: / nothing to commit, working tree clean |
| git diff | 箱の外の変更だけを、箱の中身（なければ直前のコミット）と比べて出す。index・---・+++ の行は省く。--staged はない | diff --git a/… b/… / @@ … @@ / 前後3行と、- と + の行 |
| git log | いまのブランチの先頭から親をたどり、新しい順に出す。合体のコミットの次には、取り込んだ側を先に出す。（HEAD -> main）と Merge: の行は省く。--oneline はない | commit 名札 / Author: / Date: / メモ。コミットがなければエラー文 |
| git switch ブランチ名 | head を変え、作業フォルダを移り先の先頭コミットの中身に置き換える。未コミットの変更があり、そのファイルの中身が移り先と今とで違うときはエラー（状態は変えない）。違わないときは変更を引き継ぐ | Switched to branch '...' / エラー文 |
| git branch | ブランチ名を名前順に一覧で出す。head に \* をつける | 一覧 |
| git branch 名前 | いまのコミットに、新しいブランチを作る。head は動かさない。同じ名前があるとき、コミットがないときはエラー | なし（本物どおり） / エラー文 |
| git branch -m 古い名前 新しい名前 | ブランチの名前を変える。いまいるブランチなら head も新しい名前にする。古い名前がないとき、新しい名前がもうあるときはエラー。reflog には記録しない（本物は記録する） | なし（本物どおり） / エラー文 |
| git branch -d 名前 | そのブランチの先頭がいまの head の先祖に含まれるなら削除。含まれないならエラー（「not fully merged」。-D を勧める hint の行は、台本に合わせて省く） | Deleted branch ... / エラー文 |
| git stash | 未コミットの変更を stash に積み、作業フォルダを head の先頭コミットの中身に戻す | Saved working directory and index state WIP on ... |
| git stash pop | 一番新しい stash を作業フォルダに戻して、stash から消す | 戻したファイルの一覧 |
| git remote add 名前 住所 | 住所を登録する。同じ名前があるときはエラー。GitHub側は空のまま | なし（本物どおり） / エラー文 |
| git remote -v | 登録したリモートの住所を出す | リモートごとに (fetch) と (push) の2行。なければ何も出さない |
| git push 名前 ブランチ | リモートのそのブランチを、手元の先頭まで進め、origin/… の印も進める。開いているプルリクエストの会話欄に、新しいコミットを足す。リモートが先に進んでいるときはエラー（rejected）。-u と --force はない | To 住所 と、新しいブランチなら `* [new branch]`、進めたときは `古いID..新しいID`。同じなら Everything up-to-date |
| git push（行き先なし） | エラー。本物の文は出さず、「どこへ、何を送るのか、決まらないよ。行き先まで書こう」とする | 左の文 |
| git pull 名前 ブランチ | いまいるブランチがリモートのブランチの先祖なら、Fast-forward で進める。origin/… の印も最新にする。道が分かれているときは「4章で扱います」のエラー | From … / Updating ブランチ名 / Fast-forward（台本の簡略版）。最新なら Already up to date. |
| git merge 道の名前 | 今いる道に、指定した道を取り込む。① 道がない → エラー ② 取り込む道がもう入っている → 何もしない ③ 未コミットの変更がある → エラー ④ 今いる道が取り込む道の先祖 → Fast-forward（印を進めるだけ）⑤ それ以外は3方向の合体（基準は mergeBase。ファイルごと・行ごとに diffLines で比べ、片側だけの変更はその側、両側が同じ変更はそのまま、両側が重なるか隣り合う行を別々に変えたら衝突）。衝突がなければ、親が2つ（今いる道、取り込む道の順）のコミットを作る。衝突したら、コミットは作らず、merge に MergeState を入れ、衝突したファイルに記号（<<<<<<< HEAD / ======= / >>>>>>> 道の名前。今いる道が上）を書き込む。衝突しなかったファイルの変更は箱に入れる。merge の途中にもう一度 merge するとエラー | `merge: 名前 - not something we can merge` / `Already up to date.` / `error: Your local changes would be overwritten by merge.`（簡略）/ `Updating 古いID..新しいID` と `Fast-forward` / `Merge made by the 'ort' strategy.`（1行だけ）/ `CONFLICT` と `Automatic merge failed; fix conflicts and then commit the result.`（CONFLICT の行は赤字。ファイル名は出さない） |
| git merge --abort | merge を始める前の状態に戻し、merge を null にする | なし / `fatal: There is no merge to abort (MERGE_HEAD missing).` |
| git add（merge の途中） | いつもの add に加えて、add したファイルを衝突の一覧から外す。記号が残っていても止めない（本物どおり） | なし |
| git commit（-m なし。merge の途中だけ） | 衝突の一覧が空なら、親が2つのコミットを作り、merge を null にする。メッセージは Merge branch '道の名前'。一覧が残っていればエラー。merge の途中の commit -m と、merge の途中でない -m なしの commit は「このコマンドはまだ使えません」 | `[main ID] Merge branch '…'` / `error: Committing is not possible because you have unmerged files.`（簡略） |
| git status（merge の途中） | 先頭に You have unmerged paths.（全部 add したら All conflicts fixed but you are still merging.）。まだ add していない衝突は、箱の外ではなく Unmerged paths に出す | `Unmerged paths:` / `both modified:   ファイル名` |
| git revert コミットID | そのコミットの「逆の変更」（基準をそのコミット、取り込む側をその親にした3方向の合体）を、いまの道に新しいコミットとして足す。元のコミットは残る。merge のコミットはエラー（-m は作らない）。逆の変更をあてられないときは、1行のエラーで止まる（衝突の解決はしない）。未コミットの変更があるときもエラー | `[道 ID] Revert "メモ"` / `error: commit ID is a merge but no -m option was given.` / `error: could not revert ID... メモ` / `fatal: bad revision 'ID'` |
| git commit --amend -m "メモ" | 直前のコミットを、同じ親・同じ中身で、メモと ID だけ変えたコミットに置き換える（前のコミットは commits に残る）。push 済みでも止めない。-m のない --amend と、add してからの --amend は作らない | `[道 ID] メモ` |
| git diff ファイル名 | git diff と同じ形で、そのファイルだけを出す。知らないファイルはエラー | git diff と同じ / `fatal: ambiguous argument '…'`（3行） |
| git restore ファイル名 / git restore . | 箱の外の変更を捨てて、箱の中身（なければ直前のコミット）に戻す。. は管理しているファイル全部。まだ知らないファイルは残す。--staged は作らない | なし / `error: pathspec '…' did not match any file(s) known to git` |
| git reset --hard HEAD~N / コミットID | いまの道の印を戻し、箱を空にして、作業フォルダをその中身にする（まだ知らないファイルは残す）。HEAD~N は1つ目の親を N 回たどる。--soft・--mixed と、戻す先のない --hard は作らない | `HEAD is now at ID メモ` / `fatal: ambiguous argument '…'`（3行） |
| git reflog | 記録を新しい順に出す | `ID HEAD@{n}: 文言` の行 |
| git switch -c 道の名前 [起点] | 起点（コミットIDか道の名前。たどれないコミットも可）から新しい道を作って移る。起点を省くと、いまいる場所から。同じ名前があるとき、起点がないときはエラー | `Switched to a new branch '…'` / `fatal: invalid reference: …` |
| git push（手元とリモートの道が分かれているとき） | 両方に、相手にないコミットがあるときは、台本（5-6）の4行で拒否する。リモートが先に進んでいるだけのとき（3章）は、本物の書き方のまま | `! [rejected]  道 -> 道` / `  (non-fast-forward)` / `error: failed to push some refs` / `hint: リモートに、手元にないコミットがあります` |

衝突を解く関数（コマンドではない）：resolveConflictFile（記号を消して、head / theirs / both の行にする。both は今いる側が先）、hasConflictMarkers（記号が行の頭に残っているか）。merge の --no-ff・--squash、--continue、rebase、fetch などは作らない。

エラー文は本物の git の英語の出力に合わせる。対応していないコマンドを組み立ててしまったときは、「このコマンドはまだ使えません」と表示する。

GitHubの画面でする操作（プルリクエストの作成、コメント、レビュー、Merge pull request）は、コマンドではなく、話データの event の github に書く。Merge pull request は、GitHub側の入れ先に親が2つのコミットを足し、origin/… の印も一緒に進める（本物は fetch か pull まで動かないが、台本に合わせる）。

プルリクエストの mergeable は、GitHub側の入れる道と入れ先の3方向の合体で計算する（作ったとき、push したとき、GitHub側で衝突を解いたとき、Merge したとき）。衝突を GitHub の画面で解く（Resolve conflicts → Mark as resolved → Commit merge）と、入れる道に、親が2つ（入れる道の先端、入れ先の先端）のコミットが1つ増え、メッセージは Merge branch '入れ先' into 入れる道 になる。これは競合解決のミニワーク（github）が行う。

コミットグラフに描くのは、すべての道の先端と origin/… の印から、親をたどって届くコミット全部（合体のコミットは2つ目の親もたどる）。合体のコミットからは2本の線を引く。合体済みの道は、名前を消してもコミットが残り、合体していない道の名前を消したときだけ、その先が消える。

## 話データの形

1話を1つのJSONにする。場面（scenes）を順に再生し、ミニワークは別の配列（miniworks）に置いて id で呼ぶ。

```json
{
  "id": "1-3",
  "title": "addしてみよう！",
  "initialRepo": { "workingTree": {}, "staged": {}, "commits": {}, "branches": {}, "head": "main", "stash": [] },
  "scenes": [
    { "type": "dialogue", "lines": [
      { "speaker": "野間", "text": "……" },
      { "speaker": "土井", "text": "……" }
    ] },
    { "type": "miniwork", "id": "1-3-a" },
    { "type": "show", "what": "graph" },
    { "type": "event", "run": ["git add 打刻画面", "git commit -m \"…\""] }
  ],
  "miniworks": [ … ]
}
```

| 場面の種類 | 内容 |
| --- | --- |
| dialogue | 台詞の並び。speaker は 野間／土井／茂木／上司／現場担当／地の文。chat が true なら、台詞をメッセージ画面（chat パネル）にも出す（地の文は出さない） |
| miniwork | ミニワークを開始する。終わると次の場面へ進む |
| show | グラフ（graph）、ターミナル出力（terminal）、ファイルの中身（files）、グラフとログを並べた履歴（history）、フォルダの一覧（folders）、Issueのカード（issues）、プルリクエスト（pullRequest）、メッセージ画面（chat）のどれかを、いまの状態から表示する。pullRequest に waitFor: "resolveConflicts" を付けると、Resolve conflicts を押すまで次へ進めない |
| command | 土井が画面に出すコマンドの書き方（例：git revert コミットID）。実行しない |
| code | 画面に出すコードの一部（5-3の .gitignore、5-4の src/App.tsx）。file（ファイル名）と text。実行も保存もしない |
| event | シミュレーターにコマンドを直接実行させる。台本で「野間がやったことにする」部分に使う。画面に止まらずに次へ進む。ほかに、edit（ファイルの書き換え）、repo（repos にある別のリポジトリへの切り替え。1-6、2-4、2-5。null なら、切り替える前の自分のリポジトリに戻る）、panels（右側に出すパネルの変更）、folders（フォルダの一覧の変更）、issues（Issueのカードの変更）、draft（プルリクエストの作成画面を出す）、notes（コミットグラフの点の下に出す注釈。コミットID → { text, bad }。bad なら赤。null で消す。5-1）、github（GitHub側の操作。run のあとに反映する）を書ける |

話全体の設定には、次のものもある（どれも省略できる）。

- panels：右側に出すパネル。省略すると graph・terminal・files。
- hideBranchNames：true ならグラフにブランチ名を出さない（1章）。
- repos：話の途中で event の repo で切り替える、ほかのリポジトリ（名前 → 状態）。

フォルダの一覧（folders）は `{ "name": "共有フォルダ", "showMemo": false, "items": [{ "name": "打刻画面", "memo": "元のファイル" }] }` の並び。memo は作者メモで、showMemo が true のときだけ画面に出す。フォルダの中のフォルダ（.git など）は `"folder": true` を付ける。

Issueのカード（issues）は `{ "number": 1, "title": "…", "todo": "やること", "reason": "理由", "done": "終わりの条件" }` の並び。GitHubの画面には似せない。

ミニワークは次の形。

```json
{
  "id": "1-3-a",
  "type": "command",
  "prompt": "『打刻画面』だけを箱に入れよう",
  "parts": ["git", "add", "打刻画面", "休暇申請画面", "."],
  "answer": ["git", "add", "打刻画面"],
  "resetRepo": true,
  "onWrong": [
    { "match": ["git", "add", "."], "message": "『.』だと、作りかけのファイルも入ってしまうよ" }
  ],
  "explanation": "ファイル名を指定すれば、そのファイルだけが箱に入る。"
}

{
  "id": "1-5-b",
  "type": "choice",
  "prompt": "『退勤する』への直しは、今のコミットに入っている？",
  "options": ["入っている", "入っていない"],
  "answer": "入っていない",
  "explanation": "記録されるのは、箱に入っているものだけ。"
}
```

- parts はカードとして並べる。不正解の置き場所（『.』などの落とし穴）もここに混ぜる。
- branchParts が true の問題は、始めるときにあるブランチの名前を、parts の後ろにカードとして足す（名前順。parts にあるものは重ねない）。
- resetRepo が true の問題は、開始時に状態をその話の初期状態（または指定した状態）に戻す。false の問題は、前の問題の結果を引き継ぐ。
- alsoCorrect は、answer のほかに正解とする並び（1-8の `git add 勤務表画面 打刻画面` など）。
- 仕分け（type が sort）は、bins（枠の名前）と cards（text・answer・explanation）を持つ。カードをドラッグして枠に入れ、全部入れ終えたら「確認」で答え合わせをする。違ったカードだけを入れ直し、全部正解すると次へ進む。cards は画面に並べる順に書くので、混ぜておく。shuffle が true なら、始めるたびにばらばらに並べる。explanation（省略できる）は、全部正解したときに出す一言。
- 自由入力（type が freeText）は、fields（label・sample・multiline）と checks（見比べる項目）を持つ。採点はしない。全部の欄に書くと送れて、自分の文章と見本を並べて見せる。書いた文章は、event の github の openPullRequest で、プルリクエストのタイトルと説明になる。
- グラフ操作（type が placeCommit）は、commit（宙に浮いたコミットのメモとファイルの変更）と targets（置き場所の候補の道）を持つ。道の先にドラッグして置く。正解すると、いまいる道にコミットする。違う道なら onWrong のヒントを出し、置き直せる。
- onWrong は、よくある間違いに個別のヒントを出す。prefix が true なら、match で始まる並びすべてに出す（「git pull ～」など）。一致しない間違いは、共通の「もう一度考えてみよう」を出す。
- 選択（choice）には、次の項目を足せる。onWrong（不正解の選択肢ごとの解説。{ option, message }）、shuffle（始めるたびに選択肢を並べ替える）、reply（正解した選択肢を、野間の返事としてメッセージ画面に出す）、graphs（2つ並べて見せる固定のグラフ。{ name, repo, rewritten }。左右は始めるたびに入れ替え、options は「左」「右」、answer は正解のグラフの name）。並べ替えと左右の入れ替えは、乱数の種から決める（startEpisode に種を渡すと固定できる）。
- コマンド組み立ての then は、2つ目に組み立てるコマンド（5-1②・5-5②・5-7③）。answer を実行したら、カードを並べ直して then を組み立てる。2つとも実行すると正解。onWrong には step（0 なら1つ目、1 なら2つ目を組み立てているときだけ）と head（その道にいるときだけ。5-1 の main の上の revert）を書ける。
- 仕分けには、cards の note（カードに出す説明）、wrongHints（間違えて入れた枠ごとのヒント。{ bin, message }。書くと、間違えたカードには解説の代わりにヒントを出す）、listAfter（全部正解したら、bin に入れたカードの text を、title というファイルの中身として出す。5-3の .gitignore）を足せる。
- 並べ替え（type が order）は、cards（正しい順）と onWrong（{ card, position, message } か { card, before, message }。上から見て最初に合ったもの）と explanation を持つ。最初の並びは乱数の種でばらばらにする（正しい順にはしない）。カードの ↑ ↓ で動かし、「確認」で答え合わせをする。
- reflog の行選び（type が reflog）は、answer（正解の行。HEAD@{n} の n）、onWrong（{ line, message }）、notes（正解したあとに行の横に出す説明。{ line, text }）を持つ。行は、いまの状態の git reflog と同じ。正解すると、その行のコミットを、グラフに点線の丸（と親への点線）で出す（たどれるようになったら、ふつうの点になる）。
- 選択の graphs は、3つ並べてもよい（5-6）。そのときの options は「左」「中」「右」。
- 競合解決（type が conflict）は、style（local：手元の merge の衝突／github：プルリクエストの衝突）、file、options（choice・label・hint）、answer、explanation、commitId（github だけ）を持つ。ボタンを押すとプレビューに結果が出て、間違いならヒントを出す。記号が残ったまま「決定」「Mark as resolved」を押すと「記号が残っています」。local は「決定」で作業フォルダに反映する。github は「Mark as resolved」のあと「Commit merge」で、GitHub側に合体のコミット（commitId）を足す。

## 4話の仕様

台本の作者メモとミニワーク詳細（シナリオ台本タブ）に合わせて書き起こした。コミットIDは仮の値。「状態」列は、問題の開始時に状態をどうするか。

### 1-3 addしてみよう！

初期状態：作業フォルダに『打刻画面』（ボタンを大きくした状態）と『休暇申請画面』（作りかけ）。staged は空、コミットなし。

| 問題 | 形式 | 状態 | 正解 | 実行後 |
| --- | --- | --- | --- | --- |
| a. 『打刻画面』だけを箱に入れよう | コマンド組み立て | 初期状態に戻す | git add 打刻画面 | staged = 打刻画面のみ。出力は空 |
| b. すべてのファイルを箱に入れよう | コマンド組み立て | 初期状態に戻す | git add . | staged = 両方のファイル。出力は空 |

・parts には git / add / 打刻画面 / 休暇申請画面 / . を混ぜる。『addのあとは何も表示されない』ので、画面では「実行しました（表示はありません）」とだけ出す（1-4の伏線）。

### 1-5 commitしてみよう！

初期状態：staged に『打刻画面』（ボタンを大きくした状態）、作業フォルダの『打刻画面』は『退勤する』にも直した状態。『休暇申請画面』はまだ管理していない。コミットなし（1-4と同じ）。グラフはブランチ名（main）を表示しない（2-1で初めて出す）。

| 問題 | 形式 | 状態 | 正解 | 実行後 |
| --- | --- | --- | --- | --- |
| a. 箱に入れたものを記録しよう | コマンド組み立て | 引き継ぐ | git commit -m "ボタンを大きくした" | コミット a21c5f9（仮）。staged は空。グラフに点が1つ。出力 `[main (root-commit) a21c5f9] ボタンを大きくした` |
| b. 『退勤する』への直しは、今のコミットに入っている？ | 選択 | 引き継ぐ | 入っていない | 状態は変えない |
| c. 退勤するへの直しも記録しよう | コマンド組み立て（2回） | 引き継ぐ | git add 打刻画面 → git commit -m "退勤ボタンの文言を変更" | コミット 4b7d8e0（仮）。グラフの点が2つ |

・コミットのメモは、parts のカードとして用意する（自由入力は使わない）。

### 2-2 ブランチを切り替えよう！

初期状態：2-1の終わりと同じ。コミットは6つ（1-8の終わりまでの記録）。main と leave-request が同じ先頭（f60b8e5）。head は main。作業フォルダは変更なし。

| 問題 | 形式 | 状態 | 正解 | 実行後 |
| --- | --- | --- | --- | --- |
| a. 休暇申請の道に移ろう | コマンド組み立て | 初期状態 | git switch leave-request | head = leave-request。グラフの「いまここ」が動く。出力 `Switched to branch 'leave-request'` |
| b. status の1行目に出る名前は？ | 選択 | 引き継ぐ | leave-request | 答えたあとに git status を自動実行し、ターミナルに `On branch leave-request` を表示 |
| （間にイベント） | event | — | — | 休暇申請画面に日付の入力欄を足し、add と commit（メモ「休暇申請画面に日付の入力欄を追加」、ID は `d1e2f3a`（仮））。leave-request だけが1つ先に進む |
| c. main に戻ろう | コマンド組み立て | 引き継ぐ | git switch main | head = main。作業フォルダの『休暇申請画面』から日付の入力欄が消える |
| d. main に戻ったとき、日付の入力欄は？ | 選択 | 引き継ぐ | ない | ファイル表示で、切り替え前後の中身を並べて見せる |
| （終わりのイベント） | event | — | — | git switch leave-request を自動実行し、日付の入力欄が戻ることを見せる。2-4へは、この状態でつながる |

・『ファイル表示』部品がこの話の山場。『休暇申請画面』の中身を数行の簡単な表示にして、切り替えの前後で、日付の入力欄がある・ないが変わる。

### 2-6 ブランチのあれこれ

初期状態：2-5の終わりに、打ち間違えた道を足したもの。ブランチは feature/1-leave-reqeust（打ち間違い、main と同じ先頭）、feature/1-leave-request（main より1つ先）、feature/2-smartphone-layout（main と同じ先頭）、main。head は main、作業フォルダは変更なし。

| 問題 | 形式 | 状態 | 正解 | 実行後 |
| --- | --- | --- | --- | --- |
| ①a. 今ある道を一覧で見よう | コマンド組み立て | 初期状態 | git branch | ブランチ名4つを名前順に表示。main に \* |
| ①b. \* がついているのは？ | 選択 | 引き継ぐ | main | 状態は変えない |
| ②（解説用）-d で本物の道を消そうとする場面 | show（固定のターミナル表示） | — | — | `error: the branch 'feature/1-leave-request' is not fully merged` を表示。状態は変えない |
| ②c. 打ち間違えた道を消そう | コマンド組み立て | 引き継ぐ | git branch -d feature/1-leave-reqeust | そのブランチを削除。出力 `Deleted branch feature/1-leave-reqeust` |
| ②d. -d で本物の道が消せなかった理由は？ | 選択 | 引き継ぐ | まだmainに合流していない変更がある | 状態は変えない |
| （間にイベント） | event | — | — | head を feature/2-smartphone-layout にし、作業フォルダの『休暇申請画面』に未コミットの変更（幅を直した）を入れる |
| ③e. 休暇申請の道に切り替えよう | コマンド組み立て | 引き継ぐ | git switch feature/1-leave-request | エラー（状態は変えない）。『エラーが出ることが正解』の問題として扱う |
| ④f. 途中の変更を一時的に預けよう | コマンド組み立て | 引き継ぐ | git stash | stash に1件積まれ、作業フォルダがきれいになる。出力 `Saved working directory and index state WIP on feature/2-smartphone-layout: ...` |
| （間にイベント） | event | — | — | git switch feature/1-leave-request を自動実行し、出力とファイルを見せる（エラーなしで切り替えられる）。地の文のあと、git switch feature/2-smartphone-layout で戻る |
| ⑤g. 預けた変更を取り出そう | コマンド組み立て | 引き継ぐ | git stash pop | stash が空になり、作業フォルダの『休暇申請画面』に幅の変更が戻る |

・ブランチ名の一覧は名前順。打ち間違いの名前が先頭に来る。\
・エラーをあえて出す問題（e）は、問題データに expectError: true を持たせ、「エラーを読む」ことも学習の一部にする。

### 1章の残りの話（1-1、1-2、1-4、1-6、1-7、1-8）

問題と正解は台本のミニワーク詳細のとおり。台本だけでは決まらず、ここで決めたことは次のとおり。

- 1-1・1-2・1-7はリポジトリを使わない。使わないパネルは出さない。
- 1-4：台本の出力例にはないが、statusのはじめに On branch main と No commits yet を出す。ミニワークの前半は問題1だけ、後半は問題2〜4（問題2は、土井が三つのかたまりを説明したあとに出す）。
- 1-6：前半は野間のリポジトリ（1-5で作った2件と同じID）、後半はチームのリポジトリ（5件）。後半は履歴を見るだけ。
- 1-8：4ファイルとも「変更済み」にするため、野間の2件のあとに、仮のコミット `5c8a1d7`『残りの画面とマニュアルを追加』を足した。新しくできる3件は `c4f7b29`、`1d9e6a3`、`f60b8e5`（どれも仮の値）。問題はすべて引き継ぐ。

### 2章の残りの話（2-1、2-3、2-4、2-5）

問題と正解は台本のミニワーク詳細のとおり。リポジトリの状態は、1-8の終わりから2-6まで続いている（2-3はリポジトリを使わない）。台本だけでは決まらず、ここで決めたことは次のとおり。

- 2-1：グラフに初めてブランチ名（main）を出す。点は1-8までの6つ。
- 2-3：Issueのカードだけを出す。
- 2-4・2-5の「もしも」の話：別のリポジトリ（repos の「もしも」）に切り替えて、グラフだけを見せる。終わったら自分のリポジトリに戻る。共通の3件は `3c1d2e4`、`7f8a9b0`、`b5c6d7e`。2-4は test の `6b3e8d1`、tmp の `a05f2c7`、new の `b81c4e9`、2-5は `e4a7c12`、`92d0b6f`（どれも仮の値）。
- グラフのブランチ名は点の右上に置き、同じ点に複数あるときは上へ積む（分かれる線と重ねないため）。

### 3章（3-1〜3-9）

問題と正解は台本のミニワーク詳細のとおり。リポジトリの状態は、3-1から3-9まで続いている。3-9は読むだけ。台本だけでは決まらず、ここで決めたことは次のとおり。

- はじまりの状態：休暇申請の道にいて、2-6で途中だった幅の変更は stash に預けてある（残したままだと、3-7の switch がエラーになるため）。
- 仮のコミットID：3-6のラベルは `e5a9c41`、Merge pull request は `9b2d7f6`、3-8の幅の調整は `c7e3a58`。
- 3-7の台詞：休暇申請画面は1-8で main に入っているので、「まだ無い」「出た」のは、日付の入力欄に変えた（台本から2行を変更）。
- 3-8の push の出力は、台本にない `古いID..新しいID` も出す。幅の調整は『休暇申請画面』に `max-width: 480px` を入れる（4-2は src/App.css なので、4章で合わせる）。
- プルリクエストの番号は、台本にないので画面に出さない。3-5からの本文は、3-4の見本にする（自由入力の文章は、話をまたいで保存しない）。
- 茂木は画像がないので、立たせずに名前と台詞だけを出す。
- グラフの origin/… の印は、☁ と紫色で手元の名前と区別する。右隣の名前と重なるときは上へ上げ、点と細い線でつなぐ。

### 4章（4-1〜4-5）

問題と正解は台本のミニワーク詳細のとおり。リポジトリの状態は、4-1から4-5まで続いている（4-2の初期状態は4-1の終わりと同じ、merge の途中から始まる）。台本だけでは決まらず、ここで決めたことは次のとおり。

- 衝突するファイル：台本の src/App.css ではなく、3-8で幅を調整した『休暇申請画面』の1行目にした（main は `<form style="max-width: 480px">`、スマホ対応の道は `<form style="max-width: 100%">`）。台本で src/App.css を指す問題文とカードは、休暇申請画面に変えた。
- 4-1のはじまりの状態：3-9の終わりに、次を足した。退勤ボタンの道（feature/3-clock-out。f60b8e5 から分かれて、『打刻画面』に時刻表示を足した `3d7f1b2`『退勤ボタンに時刻表示を追加する』）。スマホ対応の道のコミット（`8a4c6e0`『スマホで幅を画面に合わせる』。2-6で預けた幅の変更を、台本の値に合わせて max-width: 100% にした。stash は空にした）。スマホ対応の道は GitHub に送ってあり、プルリクエスト（タイトル「スマホで見やすくする」、レビューする人は土井、承認済み）が開いている。
- 仮のコミットID：4-1の合体 `b1f5d93`、4-2の合体 `e2c8a47`、4-4の GitHub での合体 `5f9e3c1`、4-5の Merge pull request `7c2b8d4`。
- 4-1の終わりの `git merge feature/2-smartphone-layout` は、event で本物のシミュレーターを動かす（ターミナルにコマンドと出力が出る）。4-2のはじめのターミナルは、その2行を決まった文で出す。
- 4-2③は、2つのミニワーク（git add 休暇申請画面 → git commit）に分けた。
- 4-3：左右を毎回入れ替えるので、土井の「左が…右が…」と野間の「右のグラフは…」の2行を、左右を言わない文に変えた。並べるグラフは f60b8e5 から先だけで、休暇申請の道は省いた。rebase の方は、main と feature/3-clock-out がどちらも作り直したコミット（IDの横に ′）を指す。
- 4-4：はじめは、プルリクエスト画面の Resolve conflicts を押すと、GitHub風の編集画面（記号つき、読むだけ）が開く。①の問題文の「max-width: 480px;」は「max-width: 480px の行」にした。終わりに、野間のコメント（衝突を解決しました。幅は100%を残しています）を event で足す。茂木のメッセージはメッセージ画面にも出す。
- 4-5：茂木の台詞と、選んだ野間の返事、野間が茂木に向けて言う台詞をメッセージ画面に出す。間違いの選択肢には、台本の解説から、その選択肢の分を出す。終わりに、野間が話し合いの結果をコメントに書き（台本の台詞の文）、Merge pull request する。現場担当は電話の声なので、立たせずに名前と台詞だけ出す。
- 茂木の立ち絵を入れた（枠4）。茂木が話す場面（3-5・3-6のコメント、4-4・4-5のメッセージ）だけ立たせる。
- 地の文は、1〜3章と同じく、台本のト書きの括弧を外して使う。

### 5章（5-1〜5-7）

問題と正解は台本のミニワーク詳細のとおり。台本だけでは決まらず、ここで決めたことは次のとおり。

- はじまりの状態：5-1、5-5、5-6、5-7 は台本の履歴に合わせて手で書いた（4章の終わりとはつながらない）。5-2〜5-4 は前の話の終わりの状態から始まる（5-3・5-4 はパネルを出さない）。5-5〜5-7 の 7c1e5d8 は、mainの履歴の代表として、親のない最初のコミットにした（5-1 の revert は反映しない）。
- 5-1：d84a6f3 は親のない1点にし、中身は4章の終わりの main にした。5e2b790 は『勤務表画面』の幅、a3f9c21 は『打刻画面』に `<SmartphoneParts />` の行を足す（画面が真っ白になる、という仮の中身）。revert のコミットは仮の ID `6b0d2f4`、メモは本物どおり `Revert "スマホ表示の部品を足す（Issue #2）"`（台本の地の文の「Revert「…」」の表記は、解説の文ではそのまま）。push・プルリクエスト・merge は地の文だけ。
- 5-5〜5-7 のファイルは src/App.tsx と src/App.css（中身は仮）。5-5 の amend のあとの ID は e3a58f0。
- 5-5①：「git commit -m "…"」と「--amend を入れ忘れた」は同じ並びになるので、前者のヒントを出す。-m も入れ忘れた `git commit "…"` に「『直す』の目印がないね」を出す。②の `git restore .` と `git reset --hard` は実行せずにヒントだけ。1つ目で restore を組むと「消える内容を、先に見よう」。①と②のあいだで、台本どおり git status を実行する。
- 5-6：手元は、リモートの a1d7e44 の位置を知っている（origin/feature/4-button-color が a1d7e44）ことにした。グラフで手元とリモートの違いを読むため。push の拒否は、台本の4行（hint は日本語）。②の3つのグラフは GitHub 側だけの固定のグラフで、名前は「e3a58f0とa1d7e44が消える」「全部残る」「何も変わらない（やはり拒否される）」。
- 5-7：はじまりは reset の前（feature/4-button-color は 8f3e0b6、記録は3行）。話の中で git reset --hard HEAD~2 と git reflog を実行し、記録が台本の4行になる。reset の前はグラフを出さない。d3b7f10 のメモは「ボタンの文字色を読みやすくする（茂木）を取り込む」（親は 7c1e5d8）。①の正解のあと、2c8d5a1 を点線の丸で出す。間違いの行を選んだときは出さない。HEAD@{3}（pull）の行は、共通の「もう一度考えてみよう」。
- 5-3 の仕分けの枠は「コミットする」「コミットしない（.gitignoreに書く）」。台本のミニワーク詳細の間違いのヒント2種類を、入れた枠で出し分ける。
- 5-4 の並べ替えの間違い：「コードを直す」「記録に残す」を1番目に置いた、「無効にする」を「報告する」より前に置いた、の3つ（この順で見る）。
- 2章では git switch -c を教えていない（git branch と git switch で教えた）が、5-1・5-7の台詞（「前にやった」「2章でやったっす」）は台本のままにした。
- 天は 5-1〜5-7 に出てこない。

## 試作で確かめること、未決の点

確かめること

- [ ] コマンド組み立て：カードを並べるだけで、コマンドの形（git・操作・対象）が自然に身につくか。PCのマウス操作でも並べやすいか
- [ ] 間違いの伝え方：『.』の落とし穴などのヒントが、答えを言い過ぎずに伝わるか
- [ ] コミットグラフ：点・ラベル・『いまここ』・分岐が見やすいか。1-5（ラベルなし）と 2-2（ラベルあり）の切り替え
- [ ] ファイル表示：切り替えでファイルの中身が変わる体験（2-2）が伝わるか
- [ ] 状態の引き継ぎ：問題ごとに戻す／引き継ぐ設計が、台本の流れと矛盾しないか
- [ ] エラーをあえて出す問題（2-6の e）が、学習として成立するか
- [ ] 1話あたりの所要時間と、ローカルで起動するあいだの手間

未決の点

- コマンドのパーツ（ファイル名、ブランチ名）は、すべて一覧から選ぶ。キーボード入力はなし（決定済み）
- 試作の完成の目安

## 全37話への実装計画

試作の4話を土台に、章ごとに「部品を作る → 話のデータを書く → 通しで遊ぶ」を繰り返す。1話ずつではなく章ごとにまとめる理由は、新しいコマンドと部品が、台本の順に少しずつ増えていくため。

### 手順0：状態の持ち方を先に広げる

試作の `RepoState` は1〜2章向け。3章以降で必要になるものを、全話に入る前にまとめて決める。ここが全話に効くので、最初にやる。

| 追加するもの | 理由 |
| --- | --- |
| コミットの親を配列にする（`parents`） | 4章のmerge（合体のコミットは親が2つ）のため |
| リモート（origin）の状態とリモート追跡の印（`origin/…`） | 3章のpush・pull、グラフの印のため |
| 衝突の状態（どのファイルのどこが衝突しているか） | 4章の衝突解決のため |
| 記録の一覧（reflog） | 5-7のため |
| プルリクエストの状態（入れ先・入れるもの・説明欄・レビュー結果） | 3-4〜3-6、5-2、6-1の画面のため |
| 行ごとの差分の計算 | 4-2の衝突、5-5のdiff、6-1の差分表示のため |

リポジトリの状態は、画面に依存しない関数として作り、コマンドごとにテストを書く（試作と同じ方針）。

### 章ごとの計画

| 章 | 話 | 新しく作る部品・コマンド | 確かめること |
| --- | --- | --- | --- |
| 1章 | 1-1〜1-8 | 試作の4話に加えて、init、status（箱の中／箱の外／まだ知らない）、log、diff、復元。選択の部品（前作のもの） | statusの三つの塊の見せ方。1-1の最新はどれ？の選択 |
| 2章 | 2-1〜2-6 | 試作で作った switch・branch・stash に、`switch -c`、`branch -m`。Issueカードの表示。仕分けの部品 | ブランチ名の仕分けとコマンドの併用 |
| 3章 | 3-1〜3-8 | リモート（origin）、`remote add`、`push`、`pull`。グラフにoriginの印。GitHub画面（プルリクエストの作成、レビューコメント、Merge）。自由入力（プルリクエストの説明） | 手元とGitHubの違いが、グラフで伝わるか |
| 4章 | 4-1〜4-5 | `merge`（Fast-forward と合体のコミット）。衝突解決の画面（上下の候補から残す側を選ぶ）。茂木との会話の選択 | 衝突の画面が、本物のgitに近く、かつ分かりやすいか |
| 5章 | 5-1〜5-7 | `revert`、`commit --amend`、`restore`、`diff`、`push --force` の結果の予想、`reflog`、`reset --hard`、`switch -c 道 ID`。並べ替えの部品。グラフ操作（コミットを選ぶ） | 失敗の場面が、怖すぎず伝わるか。コマンドを先に教える流れ |
| 6章 | 6-1 | 差分表示つきの仕分け（プルリクエストの変更を読み、「このままでOK」と「指摘する」に分ける） | 差分の表示が読みやすいか |

コマンドは、本物のgitの出力を簡略にしたものに合わせる（決定済み。出力は短く）。対応していないコマンドを組み立てたときは、これまでどおり「このコマンドはまだ使えません」と出す。

### 章ごとの進め方

1. その章の台本とミニワーク詳細から、新しく必要になるコマンドと部品を洗い出す。
2. シミュレーターに、そのコマンドを足す。テストを書いて、動きを確かめる。
3. 画面部品を足す。
4. 話のデータ（JSON）を、台本から手作業で書き起こす。
5. 章を最初から最後まで通して遊び、台本とのずれを直す。

章の最後に通しで遊ぶのは、手戻りを減らすため。特に3章（GitHub側の状態）と4章（衝突）は、前の章の仕組みを広げる部分なので、章ごとに区切って確かめる。

### Claude Codeへの指示の出し方

指示は章ごとに作る。1回の指示には、次の4つを入れる。

- この章で作るもの（上の表の行）
- その章の台本とミニワークの詳細（シナリオ台本タブから、該当の話）
- 守る約束（画面とシミュレーターを分ける、テストを書く、コマンドの出力は簡略版）
- 終わったときに確かめること（その章の通しプレイで見るところ）

### 先に決めておきたいこと

- 衝突のファイルの中身は、数行の簡単なものにする（4-2の `src/App.css` の480pxと100%など）。
- コミットIDは、話データで決めた値をそのまま使う（ハッシュ計算はしない）。台本のIDが仮のものは、確認の一覧で決めたあとに、データへ写す。
- 立ち絵（cast）の仕様は、試作の実装に合わせて、このタブへ反映する（まだ書いていない）。
- 1・2章のお作法の言い回し（6-1のお作法ノート）は、実装の前に、あつこさんが台本と見比べて確認する。
