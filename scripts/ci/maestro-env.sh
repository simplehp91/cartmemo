#!/usr/bin/env bash
# Prints KEY=VALUE lines (one per line) for `maestro test -e KEY=VALUE`, for a language.
# usage: maestro-env.sh <ja|en|vi> <device|switch>
#   device: the device/simulator language is already <lang>; the app must pick it up by itself.
#   switch: the device is English; the flow taps the language chip.
set -euo pipefail
lang="${1:?lang}"
mode="${2:-switch}"
case "$lang" in
  ja)
    echo "STORE_AEON=イオン渋谷店"; echo "STORE_SEIYU=西友三軒茶屋店"
    echo "DATE_OLD=2026/12/1"; echo "DATE_NEW=2026/12/6"
    chip="日本語"; expect="設定" ;;
  vi)
    echo "STORE_AEON=AEON Shibuya"; echo "STORE_SEIYU=Seiyu Sangenjaya"
    echo "DATE_OLD=1/12/2026"; echo "DATE_NEW=6/12/2026"
    chip="Tiếng Việt"; expect="Cài đặt" ;;
  *)
    echo "STORE_AEON=AEON Shibuya"; echo "STORE_SEIYU=Seiyu Sangenjaya"
    echo "DATE_OLD=Dec 1, 2026"; echo "DATE_NEW=Dec 6, 2026"
    chip=""; expect="" ;;
esac
if [ "$lang" = en ]; then
  echo "LANG_TAP="; echo "DEVICE_EXPECT="
elif [ "$mode" = device ]; then
  echo "LANG_TAP="; echo "DEVICE_EXPECT=$expect"
else
  echo "LANG_TAP=$chip"; echo "DEVICE_EXPECT="
fi
