#!/usr/bin/env bash
# 試し6（作り方 E: AI に文章を書かせず、要点の文を選ばせて訳すだけ）を3本で回し、結果をこのブランチに push する。
#   bash tools/ainote-lab6-run.sh   … ANTHROPIC_API_KEY が要る。採点（Opus）はしない（結果は人が読んで数える）
set -u -o pipefail
cd "$(dirname "$0")/.."
D=docs/ainote-trial-2026-12-11; R=$D/結果
for pair in "ラッソーX:ラッソーX.ja.srt" "Frames:Frames.srt" "CollarAndSleeve:CollarAndSleeve.srt"; do
  name="${pair%%:*}"; srt="$D/字幕/${pair#*:}"; out="$R/$name/E"; mkdir -p "$out"
  echo "== $name E"; node tools/ainote-lab6.mjs "$srt" "$out" --name "$name" 2>&1 | tee "$out/run.log"
done
git add "$D" && git commit -m "解説ノートの試し6: 作り方 E（要点の文を選んで訳すだけ）を3本で（本番は変えていない）" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01EYhFDpZHv6djGYjNrPVkTY" || true
for i in 1 2 3 4; do git push -u origin HEAD:claude/zealous-tesla-ehggmf && break; sleep $((i * 5)); done
