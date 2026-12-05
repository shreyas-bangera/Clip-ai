#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
directory=node_modules/@nikhil-cephei/ffmpeg-kit-react-native/android/libs
url=https://raw.githubusercontent.com/Nikhil-Cephei/ffmpeg-kit-rn-full-gpl/81bbdb07bb2d238a88f5daff5677a015758528b4/android/ffmpeg-kit-full-gpl.aar
digest=87e37384ef5f8755d816212890775ba94d493a70d2eff4615a8d59780ac1fc5e
if [[ ! -d "${directory%/libs}" ]]; then
  printf 'Install npm dependencies with npm ci --ignore-scripts first.\n' >&2
  exit 1
fi
mkdir -p "$directory"
target="$directory/ffmpeg-kit-full-gpl.aar"
check() { printf '%s  %s\n' "$digest" "$1" | sha256sum -c --status; }
if [[ -f "$target" ]] && check "$target"; then exit 0; fi
staging=$(mktemp "$directory/ffmpeg-kit.XXXXXX")
trap 'rm -f "$staging"' EXIT
curl --fail --silent --show-error --location --retry 2 "$url" --output "$staging"
check "$staging" || { printf 'FFmpeg Kit checksum did not match.\n' >&2; exit 1; }
mv "$staging" "$target"
