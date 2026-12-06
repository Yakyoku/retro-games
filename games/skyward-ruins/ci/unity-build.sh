#!/bin/bash
# Skyward Ruins：Unity のライセンス認証 → プロジェクト生成 → テスト → WebGL ビルド → ライセンス返却。
# GitHub Actions（GameCI の Unity イメージ）でも、Unity を展開したクラウドの作業環境でも同じ手順で動く。
#
# 必要な環境変数（どれか 1 組。値はリポジトリの Secrets 等に置き、コード・ログには書かない）
#   UNITY_EMAIL + UNITY_PASSWORD           … Unity ID（Personal でも可。2 段階認証が有効だと失敗することがある）
#   UNITY_SERIAL（+ EMAIL/PASSWORD）        … Pro/Plus のシリアル
#   UNITY_LICENSE                          … 既にある Unity_lic.ulf の中身
# 任意: UNITY_PATH（既定: unity-editor コマンド or /opt/unity/Editor/Unity）、OUT（既定: Builds/WebGL）
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
PROJECT=$(cd "$HERE/../unity/SkywardRuins" && pwd)
UNITY=${UNITY_PATH:-$(command -v unity-editor || echo /opt/unity/Editor/Unity)}
# GameCI のイメージは UNITY_PATH=/opt/unity（フォルダ）を設定しているので、フォルダなら中の Editor/Unity を使う
if [ -d "$UNITY" ]; then UNITY="$UNITY/Editor/Unity"; fi
UDIR=$(dirname "$(readlink -f "$UNITY" 2>/dev/null || echo "$UNITY")")
LC=$(ls "$UDIR"/Data/Resources/Licensing/Client/Unity.Licensing.Client 2>/dev/null || find / -name Unity.Licensing.Client -type f 2>/dev/null | head -1)
OUT=${OUT:-$PROJECT/Builds/WebGL}
LOGS=${LOGS:-$PROJECT/Logs/ci}; mkdir -p "$LOGS"
echo "[ci] Unity: $UNITY"; "$UNITY" -version 2>/dev/null || true

activated=0
# ログから認証の結果だけを抜き出す（メールアドレスは伏せる。ライセンスの中身は出さない）
licmsg() { grep -iE "licen[cs].*(error|fail|success|invalid|expire|machine|not )|No valid Unity" "$1" 2>/dev/null | grep -viE "password|<|serial" | sed -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/<email>/g' | tail -12 || true; }
# 方式 1: ULF（Unity Hub が作った Unity_lic.ulf の中身）。Windows の改行を除き、-manualLicenseFile で読み込ませる（GameCI と同じ）
if [ -n "${UNITY_LICENSE:-}" ]; then
  ULF="$LOGS/../ci-license.ulf"; printf '%s' "$UNITY_LICENSE" | tr -d '\r' > "$ULF"
  mkdir -p "$HOME/.local/share/unity3d/Unity"; cp "$ULF" "$HOME/.local/share/unity3d/Unity/Unity_lic.ulf"
  echo "::notice title=license::ULF（UNITY_LICENSE）で認証を試みます"
  set +e; "$UNITY" -batchmode -nographics -quit -manualLicenseFile "$ULF" -logFile "$LOGS/activate-ulf.log"; c=$?; set -e
  rm -f "$ULF"; licmsg "$LOGS/activate-ulf.log"
  if [ $c -eq 0 ] && ! grep -q "No valid Unity Editor license" "$LOGS/activate-ulf.log"; then activated=1; echo "::notice title=license::ULF の読み込み成功"
  else echo "::warning title=license::ULF の読み込みに失敗（終了コード $c）。別の PC で作った ULF や期限切れの可能性。メールとパスワードの方式を試します"; rm -f "$HOME/.local/share/unity3d/Unity/Unity_lic.ulf"; fi
fi
# 方式 2: Pro/Plus のシリアル
if [ $activated = 0 ] && [ -n "${UNITY_SERIAL:-}" ]; then
  "$UNITY" -batchmode -nographics -quit -serial "$UNITY_SERIAL" -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD" -logFile "$LOGS/activate.log" && activated=2 || licmsg "$LOGS/activate.log"
fi
# 方式 3: Unity ID のメールとパスワード（Personal）。Licensing Client で認証
if [ $activated = 0 ] && [ -n "${UNITY_EMAIL:-}" ] && [ -n "${UNITY_PASSWORD:-}" ]; then
  echo "::notice title=license::メールとパスワード（Licensing Client）で認証を試みます"
  if [ -n "$LC" ] && "$LC" --activate-all --include-personal --username "$UNITY_EMAIL" --password "$UNITY_PASSWORD" > "$LOGS/activate.log" 2>&1; then activated=3; echo "::notice title=license::メールとパスワードでの認証成功"
  else echo "::error title=license::メールとパスワードでの認証に失敗（2 段階認証・パスワード違いの可能性）"; licmsg "$LOGS/activate.log"; fi
fi
if [ $activated = 0 ]; then echo "::error title=license::どの方式でもライセンス認証できませんでした"; exit 10; fi
echo "[ci] ライセンス: 方式 $activated"
cleanup() {
  # 成果物として上げるログからメールアドレスを伏せる
  sed -i -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]+/<email>/g' "$LOGS"/*.log 2>/dev/null || true
  if [ "$activated" = 3 ]; then "$LC" --deactivate-all --username "$UNITY_EMAIL" --password "$UNITY_PASSWORD" > "$LOGS/deactivate.log" 2>&1 || true; fi
  if [ "$activated" = 2 ]; then "$UNITY" -batchmode -nographics -quit -returnlicense -username "$UNITY_EMAIL" -password "$UNITY_PASSWORD" -logFile "$LOGS/return.log" || true; fi
}
trap cleanup EXIT

run() { # name, args...
  local name=$1; shift
  echo "[ci] === $name"
  set +e; "$UNITY" -batchmode -nographics -projectPath "$PROJECT" -logFile "$LOGS/$name.log" "$@"; local code=$?; set -e
  grep -E "\[ProjectBuilder\]|\[Validate\]|\[Build\]|error CS|Exception|Compilation failed" "$LOGS/$name.log" | tail -60 || true
  echo "[ci] $name の終了コード: $code"
  if grep -q "No valid Unity Editor license" "$LOGS/$name.log"; then echo "::error title=license::$name: Unity がライセンスを認識しませんでした（No valid Unity Editor license found）"; fi
  if [ $code -eq 0 ]; then echo "::notice title=$name::$name 成功"; else echo "::error title=$name::$name 失敗（終了コード $code）"; fi
  return $code
}
# 1) 生成（初回はパッケージの取得と Input System 設定の反映のため 2 回に分ける）
run builder -quit -buildTarget WebGL -executeMethod SkywardRuins.EditorTools.ProjectBuilder.BuildAllBatch || run builder2 -quit -buildTarget WebGL -executeMethod SkywardRuins.EditorTools.ProjectBuilder.BuildAllBatch
# 2) EditMode テスト
run tests -runTests -testPlatform EditMode -testResults "$LOGS/editmode-results.xml" -buildTarget WebGL || { echo "[ci] テスト失敗"; exit 20; }
grep -o 'result="[A-Za-z]*" total="[0-9]*" passed="[0-9]*" failed="[0-9]*"' "$LOGS/editmode-results.xml" | head -1 || true
# 3) WebGL ビルド
SKYWARD_BUILD_OUT="$OUT" run build -quit -buildTarget WebGL -executeMethod SkywardRuins.EditorTools.BuildScript.BuildWebGL || { echo "[ci] ビルド失敗"; exit 30; }
test -f "$OUT/index.html" && ls -la "$OUT" "$OUT/Build"
echo "[ci] 完了: $OUT"
