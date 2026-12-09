#!/usr/bin/env bash
# Runs inside the emulator (android-emulator-runner). Env: LANG_CODE (ja|en|vi), FONT_SCALE (optional), CELL.
set -euo pipefail
OUT="e2e-artifacts/maestro"
mkdir -p "$OUT"
adb reverse tcp:8081 tcp:8081
# A slow emulator can show "Pixel Launcher isn't responding" over the app and hide it from Maestro.
adb shell settings put global hide_error_dialogs 1 || true
adb shell settings put secure anr_show_background 0 || true
adb install -r /tmp/apk/app-debug.apk
adb shell wm size || true
adb shell wm density || true
if [ -n "${FONT_SCALE:-}" ]; then adb shell settings put system font_scale "$FONT_SCALE"; fi
mapfile -t KV < <(bash scripts/ci/maestro-env.sh "${LANG_CODE:-en}" switch)
ARGS=()
for kv in "${KV[@]}"; do ARGS+=(-e "$kv"); done
RC=0
maestro test --debug-output e2e-artifacts/maestro-debug --test-output-dir "$OUT" "${ARGS[@]}" .maestro/core.yaml || RC=$?
adb exec-out screencap -p > e2e-artifacts/final-android.png || true
exit "$RC"
