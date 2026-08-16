#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
source_dir="$repo_root/wp-plugin/geo-saas-injector"
target_file="$repo_root/public/downloads/geo-saas-injector.zip"
stage_dir="$(mktemp -d)"

cleanup() {
  rm -rf "$stage_dir"
}
trap cleanup EXIT

mkdir -p "$stage_dir/geo-saas-injector" "$(dirname "$target_file")"
cp -R "$source_dir"/. "$stage_dir/geo-saas-injector/"
(
  cd "$stage_dir"
  zip -q -X -r "$target_file.tmp" geo-saas-injector -x '*/.DS_Store'
)
mv "$target_file.tmp" "$target_file"
echo "WordPress paketi üretildi: $target_file"
