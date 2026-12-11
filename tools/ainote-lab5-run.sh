#!/usr/bin/env bash
# 試し5を6本（3本の動画 × A/B）作り、採点し、HTML にして、結果をこのブランチにコミットして push する。
#   bash tools/ainote-lab5-run.sh            … 本物の AI（ANTHROPIC_API_KEY が要る）
#   LAB5_MOCK=1 bash tools/ainote-lab5-run.sh --no-push … 偽の返事で流れだけ
#   TIERS=C bash tools/ainote-lab5-run.sh … C（全部 Haiku・出典つき）だけを足して回す
# 結果: docs/ainote-trial-2026-12-11/結果/<動画>/{A,B}/{note,judge}.json と docs/ainote-trial-2026-12-11/<動画>.html
set -u -o pipefail
cd "$(dirname "$0")/.."
D=docs/ainote-trial-2026-12-11
R=$D/結果
PUSH=1; for a in "$@"; do [ "$a" = "--no-push" ] && PUSH=0; done
TIERS="${TIERS:-A B}"   # 回す作り方。TIERS=C なら C だけ（A・B の結果はそのまま残り、HTML に3列で並ぶ）
mkdir -p "$R"
run_one() { # 名前 字幕 採点表 [上下]
  local name="$1" srt="$2" rub="$3" posf="${4:-}"
  for tier in $TIERS; do
    local out="$R/$name/$tier"; mkdir -p "$out"
    local extra=(); [ -n "$posf" ] && extra=(--positions "$posf")
    echo "== $name $tier"
    if node tools/ainote-lab5.mjs "$srt" "$out" --tier "$tier" --name "$name" ${extra[@]+"${extra[@]}"} 2>&1 | tee "$out/run.log"; then
      rm -f "$out/error.txt"
    else
      tail -5 "$out/run.log" > "$out/error.txt"; echo "作れなかった: $name $tier"; continue
    fi
    if [ -f "$out/note.json" ]; then
      if [ -n "$rub" ]; then node tools/ainote-lab5-judge.mjs "$out/note.json" "$srt" "$rub" 2>&1 | tee "$out/judge.log"
      else node tools/ainote-lab5-judge.mjs "$out/note.json" "$srt" 2>&1 | tee "$out/judge.log"; fi
    fi
  done
  node tools/ainote-lab5-report.mjs "$R/$name" "$D/$name.html" --title "$name"
}
# 3本を順に（6本を同時に走らせると API の混みで待ちが増えるため、1本ずつ A→B）
run_one "ラッソーX" "$D/字幕/ラッソーX.ja.srt" "" "$D/字幕/ラッソーX.positions.json"
run_one "Frames" "$D/字幕/Frames.srt" "$D/字幕/Frames.rubric.txt"
run_one "CollarAndSleeve" "$D/字幕/CollarAndSleeve.srt" "$D/字幕/CollarAndSleeve.rubric.txt"
echo "== まとめ"
for f in "$R"/*/*/judge.log; do echo "$f: $(tail -1 "$f")"; done
if [ "$PUSH" = "1" ]; then
  git add "$D"
  git commit -m "解説ノートの試し5: 3本×$TIERS の結果と採点（本番は変えていない）" -m "Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01EYhFDpZHv6djGYjNrPVkTY" || true
  for i in 1 2 3 4; do git push -u origin HEAD && break; sleep $((i * 5)); done
fi
