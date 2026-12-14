/**
 * コマンド文字列をトークン列に分ける。
 * 空白で区切り、ダブルクォートで囲んだ部分は1つのトークンにする（クォートは外す）。
 * 話データの event（例：'git commit -m "休暇申請画面に日付の入力欄を追加"'）に使う。
 */
export function tokenize(command: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let inToken = false;
  let inQuote = false;

  for (const ch of command) {
    if (inQuote) {
      if (ch === '"') {
        inQuote = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuote = true;
      inToken = true;
    } else if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push(current);
        current = '';
        inToken = false;
      }
    } else {
      current += ch;
      inToken = true;
    }
  }
  if (inQuote) {
    throw new Error(`閉じていないダブルクォートがあります: ${command}`);
  }
  if (inToken) tokens.push(current);
  return tokens;
}
