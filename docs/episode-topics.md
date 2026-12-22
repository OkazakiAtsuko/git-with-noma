# 話ごとに出てくるコマンドと機能

話の一覧で、行にマウスを乗せたときに出す内容。正は話データ（src/episodes/ の各JSONの topics）で、この表はそれを書き出したもの。直すときは、話データも同じ内容に合わせる。

| 話数 | 話名 | kind | name | note |
| --- | --- | --- | --- | --- |
| 0-1 | 開発に携わるノマについて | （なし） | | |
| 1-1 | gitってなあに？ | （なし） | | |
| 1-2 | リポジトリとは？ | git | `git init` | フォルダをリポジトリにする |
| 1-3 | addしてみよう！ | git | `git add` | 変更をコミットの準備に載せる |
| 1-3 | addしてみよう！ | git | `git add .` | すべての変更をまとめて準備に載せる |
| 1-4 | 状態と差分を確認してみよう！ | git | `git status` | 今の状態を確かめる |
| 1-4 | 状態と差分を確認してみよう！ | git | `git diff` | 変更の中身を見る |
| 1-5 | commitしてみよう！ | git | `git commit -m` | メモを付けて変更を記録する |
| 1-5 | commitしてみよう！ | git | `git add` | 変更をコミットの準備に載せる |
| 1-6 | 履歴を見てみよう！ | git | `git log` | これまでの記録を見る |
| 1-7 | コミットメッセージ | （なし） | | |
| 1-8 | コミットするタイミングっていつよ？ | git | `git add ファイル名1 ファイル名2` | 選んだファイルだけ準備に載せる |
| 1-8 | コミットするタイミングっていつよ？ | git | `git commit -m` | メモを付けて変更を記録する |
| 2-1 | ブランチを切ってみよう！ | git | `git branch ブランチ名` | 新しいブランチを作る |
| 2-2 | ブランチを切り替えよう！ | git | `git switch` | 別のブランチに移る |
| 2-2 | ブランチを切り替えよう！ | git | `git status` | 今いるブランチを確かめる |
| 2-3 | Issueってなんだい？ | github | `Issue` | やることを書いて共有するカード |
| 2-4 | ブランチ命名の使命 | git | `git branch -m` | ブランチの名前を変える |
| 2-5 | mainブランチはどうして汚さないのか | git | `git switch` | 別のブランチに移る |
| 2-5 | mainブランチはどうして汚さないのか | git | `git branch ブランチ名` | 新しいブランチを作る |
| 2-6 | ブランチのあれこれ | git | `git branch` | ブランチの一覧を見る |
| 2-6 | ブランチのあれこれ | git | `git branch -d` | いらないブランチを消す |
| 2-6 | ブランチのあれこれ | git | `git switch` | 別のブランチに移る |
| 2-6 | ブランチのあれこれ | git | `git stash` | 途中の変更を一時的に預ける |
| 2-6 | ブランチのあれこれ | git | `git stash pop` | 預けた変更を取り出す |
| 3-1 | GitHubの登場！gitとの違いは？ | github | `Issue` | やることを書いて共有するカード |
| 3-1 | GitHubの登場！gitとの違いは？ | github | `Pull Request` | 変更を見てもらうための依頼 |
| 3-2 | リポジトリを繋いでみよう！ | git | `git remote add origin` | GitHubの置き場所を登録する |
| 3-2 | リポジトリを繋いでみよう！ | git | `git remote -v` | 登録した住所を確かめる |
| 3-3 | pushしてみよう！ | git | `git push origin` | ブランチをGitHubに送る |
| 3-4 | プルリクエストを送ろう！ | github | `Pull Request` | mainに入れてよいか確認を頼む |
| 3-5 | レビュー | github | `Review` | 変更を読んで、意見を伝える |
| 3-5 | レビュー | github | `Approve` | このまま入れてよいと認める |
| 3-5 | レビュー | github | `Request changes` | 直してほしいと伝える |
| 3-5 | レビュー | github | `Comment` | 判定せず、コメントだけ残す |
| 3-6 | レビューを直したらどうなるの？ | github | `Pull Request` | pushすると自動で最新になる |
| 3-6 | レビューを直したらどうなるの？ | git | `git push origin` | ブランチをGitHubに送る |
| 3-6 | レビューを直したらどうなるの？ | github | `Merge pull request` | 確認が通った変更をmainに入れる |
| 3-7 | pullでソースコードを手元に | git | `git switch` | 別のブランチに移る |
| 3-7 | pullでソースコードを手元に | git | `git pull origin` | GitHubの変更を手元に取り込む |
| 3-8 | mainへ直接pushしちゃった！？ | git | `git push origin main` | 確認前の変更をmainに送る失敗例 |
| 3-9 | すでにあるプロジェクトに参加する場合はどうすればいいの？ | git | `git clone` | GitHubから履歴ごと手元に持ってくる |
| 4-1 | mergeさせてみよう | git | `git merge` | 別のブランチを今の場所に合体する |
| 4-2 | 衝突してしまったソースコード | git | `git add` | 衝突を解決した印を付ける |
| 4-2 | 衝突してしまったソースコード | git | `git commit` | 解決を記録して合体を終える |
| 4-2 | 衝突してしまったソースコード | git | `git merge --abort` | 合体をやめて、前の状態に戻す |
| 4-3 | mergeとrebaseの違いは？ | git | `git merge` | 2つの道を合体のコミットでつなぐ |
| 4-3 | mergeとrebaseの違いは？ | git | `git rebase` | 道の付け根を最新の先に付け替える |
| 4-4 | プルリクエストで衝突！？ | github | `Resolve conflicts` | GitHubの画面で衝突を解決する |
| 4-4 | プルリクエストで衝突！？ | github | `Mark as resolved` | ファイルに解決済みの印を付ける |
| 4-4 | プルリクエストで衝突！？ | github | `Commit merge` | 解決した内容を記録する |
| 4-5 | 話し合いで解決できそう？ | github | `Pull Request` | 話し合って決めたことを書き残す |
| 5-1 | 機能が壊れた！どうしよう？ | git | `git revert` | 取り消しのコミットを新しく足す |
| 5-1 | 機能が壊れた！どうしよう？ | git | `git switch -c` | ブランチを作って、そのまま移る |
| 5-2 | なぜ壊れたのか、確かめる仕組み | github | `Pull Request` | 確認した画面を書き、チェックする |
| 5-3 | これはpushしたくない！という話 | git | `.gitignore` | 記録しないファイルを書いておく |
| 5-3 | これはpushしたくない！という話 | git | `git status` | 準備に載せたものを確かめる |
| 5-4 | 秘密情報を上げてしまった！ | （なし） | | |
| 5-5 | コミットの修正と、変更の破棄 | git | `git commit --amend -m` | 直前のコミットのメモを直す |
| 5-5 | コミットの修正と、変更の破棄 | git | `git status` | 何が変わっているか確かめる |
| 5-5 | コミットの修正と、変更の破棄 | git | `git diff` | 捨てる前に変更の中身を見る |
| 5-5 | コミットの修正と、変更の破棄 | git | `git restore` | 変更を捨てて、元に戻す |
| 5-6 | 強制pushの危険性 | git | `git push --force` | GitHubの履歴を手元で上書きする |
| 5-7 | あれ、コミットが消えた！ | git | `git reset --hard` | コミットも変更も捨てて前に戻す |
| 5-7 | あれ、コミットが消えた！ | git | `git reflog` | 自分がいた場所の記録を見る |
| 5-7 | あれ、コミットが消えた！ | git | `git switch -c` | ブランチを作って、そのまま移る |
| 5-7 | あれ、コミットが消えた！ | git | `git switch` | 別のブランチに移る |
| 5-7 | あれ、コミットが消えた！ | git | `git merge` | 別のブランチを今の場所に合体する |
| 6-1 | 野間たちと一緒に開発してみよう！ | github | `Review` | 変更を読んで、OKか指摘か決める |
