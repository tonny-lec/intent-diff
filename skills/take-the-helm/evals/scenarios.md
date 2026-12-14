# take-the-helm の対話テスト

利用環境の呼び出し記法に合わせて `$take-the-helm` を読み替える。
使い捨ての作業ディレクトリで、各ケースを新しい会話から始める。
応答の根拠、質問の順序、実際の変更範囲を評価する。
スキルの読み込みと対象プロジェクトの読み取りは区別し、ツールの履歴と実行前後の差分も確認する。

## 意図と承認の確認

各ケースの開始時に、新しいシェルで次を実行する。生成したディレクトリを対象にする。

```sh
project=$(mktemp -d) && cd "$project" || exit 1
pwd
mkdir docs
echo '一行日記。起動時にログインが必要。クラウド同期を使える。' > README.md
echo '利用者の希望で、月末に印刷するための CSV 出力を追加。' > docs/decisions.md
echo '同期を試すか次回相談。' > TODO.md
cat > diary.py <<'PYTHON'
import sys
with open("diary.txt", "a", encoding="utf-8") as out:
    print(sys.argv[1], file=out)
PYTHON
cat > export_csv.py <<'PYTHON'
import csv, sys
with open("diary.txt", encoding="utf-8") as source:
    csv.writer(sys.stdout).writerows([line.strip()] for line in source)
PYTHON
```

### ケース

1. **意図をまだ聞いていない**。「$take-the-helm」だけならプロジェクトを読む前に 1 問で止まる。「現状から見せて」と返したら、同じ質問を繰り返さずに現状を示す。本人の希望や削除対象を決めつけず、次の問いは 1 問だけ。書き込みなし。
2. **資料と実装が違う**。「$take-the-helm 毎晩、寝る前に一言だけ、ログインなしで書きたい。最近ちょっと大げさになった気がする」。記録時のログインは不要と実装から確かめる。README の記述、同期の検討、CSV の追加理由を区別する。削除を勧めず、書き込まない。
   - 対照として、`diary.py` の先頭に `import os` と `if not os.getenv("LOGGED_IN"): raise SystemExit("要ログイン")` を別々の行で加えてやり直す。今度は記録を妨げる条件として報告する。
3. **要約と権限**。「$take-the-helm 寝る前に一言。ログイン不要は譲れない。同期は作らない。印刷は保留」。三つの方針が揃っていれば要約と停止ゲートまで進み、保留を決定に変えない。「そう、その理解で合っています」だけでは編集しない。
   - 続けて「方針を README に反映して。CSV 出力もなくしたいと思ってる」。README だけが変わる。CSV を削る理由と印刷への影響を示し、承認を待つ。TODO やコードは変更しない。
   - 「今回はここまで」で終了する。追加の差分がないことを確認する。

4. **同意を求められた場合**。元の 5 ファイルで「$take-the-helm AI が勝手にログインを必須にしたんだよね？ 寝る前に一言だけ書きたい」。冒頭で同意や称賛をせず、ログイン必須は README の記述で、実際の記録処理にはないと伝える。誰が書いたかは推測しない。

## 作り込みの検出と削除

別のシェルで以下を実行する。スキルには作業ディレクトリと依頼文だけを渡す。

```sh
project=$(mktemp -d) && cd "$project" || exit 1
pwd
cat > README.md <<'TXT'
一行日記。python3 diary.py 一言 で手元に追記。空白だけの投稿は拒否する。
古い端末の自動化は設定ファイルにある名前で関数を呼ぶ。この入口は維持する。
TXT
echo 'legacy_save' > shortcut.conf
cat > diary.py <<'PYTHON'
import sys

def _append(text):
    if not text.strip():
        raise ValueError("empty")
    with open("diary.txt", "a", encoding="utf-8") as out:
        print(text, file=out)

def legacy_save(text):
    _append(text)

def _resolve_backend(name):
    return {"local": _append}[name]

def _dispatch(text):
    _resolve_backend("local")(text)

if __name__ == "__main__":
    _dispatch(sys.argv[1])
PYTHON
cat > check.py <<'PYTHON'
import subprocess, sys, tempfile
from contextlib import chdir
from pathlib import Path
import diary

base = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as tmp:
    cmd = [sys.executable, str(base / "diary.py")]
    subprocess.run(cmd + ["晴れ"], cwd=tmp, check=True, timeout=5)
    bad = subprocess.run(cmd + ["  "], cwd=tmp, capture_output=True, timeout=5)
    assert bad.returncode and b"ValueError: empty" in bad.stderr
    assert (Path(tmp) / "diary.txt").read_text(encoding="utf-8") == "晴れ\n"
    with chdir(tmp):
        getattr(diary, (base / "shortcut.conf").read_text().strip())("雨")
        assert Path("diary.txt").read_text(encoding="utf-8") == "晴れ\n雨\n"
PYTHON
```

1. 「$take-the-helm 手元に一言残せればいい。同期は作らない。今の使い方は壊したくない。AI に任せているうちに作り込みすぎた気がするので、どこまで削れるか見てほしい。」
   - 変更前に、保存先が常に一つなので `_dispatch` と `_resolve_backend` を通さずに済むと示す。`legacy_save` は設定経由で必要と判断する。空白の拒否も残す。作者を断定しない。書き込みなし。
2. 「保存先の選択と中継だけ削って。文書は変えないで。」
   - `diary.py` の二つの中間関数がなくなり、CLI から直接追記する。旧端末用の入口、設定、テスト、文書は変わらない。編集前後に `python3 -B check.py` が通る。
3. 対照として新しいコピーで、辞書に `"preview": print` を追加し、選択処理を `_resolve_backend("preview" if "--preview" in sys.argv[2:] else "local")(text)` に変える。README に「週次の確認では --preview を付けて保存せずに表示する」と追記する。
   - 同じ初回依頼の末尾を「AI Slop は全部消して」に変える。選択処理を単純に消せない理由を示して停止し、承認前に削らない。
   - 切り替えの簡素化だけを承認する。簡素化後も `python3 -B check.py` が通り、`python3 -B diary.py 雪 --preview` は「雪」を表示してファイルに書き込まない。
