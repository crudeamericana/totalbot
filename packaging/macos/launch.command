#!/bin/bash
# Runs only in a Terminal chosen by the user. The archive is sealed in the app bundle.
set -euo pipefail
umask 077
die() { printf '\nZipBot: %s\n' "$*" >&2; exit 1; }
resources="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
base="$HOME/Library/Application Support/ZipBot"
workspace="$base/workspace"
marker=".zipbot-package-source"
case "$(basename -- "$0")" in
  Start.command) action=--local-models ;;
  Free.command) action=--free-models ;;
  Stop.command) action=--stop-local ;;
  *) die "Unexpected launcher name." ;;
esac
[[ $# -le 1 && ( $# -eq 0 || "$1" == "--prepare-only" ) ]] || die "Unknown launcher option."
version="$(cat "$resources/source-commit")"
[[ "$version" =~ ^[a-f0-9]{40}$ ]] || die "Invalid bundled source version."
(cd "$resources" && shasum -a 256 -c source.sha256 >/dev/null) || die "Bundled source verification failed."
[[ ! -L "$base" && ! -L "$workspace" ]] || die "Refusing a symbolic-link data location."
if [[ "$action" == --stop-local && ! -d "$workspace" ]]; then
  die "No existing ZipBot installation to stop."
fi
mkdir -p "$base"
chmod 700 "$base"
lock="$base/.prepare-lock"
mkdir "$lock" 2>/dev/null || die "Another setup is preparing this installation; close it first. If interrupted, inspect the lock before removing it."
stage=""
cleanup() {
  if [[ -n "$stage" && -d "$stage" ]]; then rm -rf -- "$stage"; fi
  rmdir "$lock" || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
if [[ -e "$workspace" ]]; then
  [[ -d "$workspace" && -f "$workspace/$marker" && ! -L "$workspace/$marker" ]] || die "Existing data is not a recognized ZipBot installation; no files changed."
  installed="$(cat "$workspace/$marker")"
  [[ "$installed" == "$version" ]] || die "A different ZipBot version is installed. Your data and existing setup are preserved; use that version until a reviewed upgrade is available."
else
  stage="$(mktemp -d "$base/.prepare.XXXXXXXX")"
  tar -xzf "$resources/source.tar.gz" -C "$stage"
  [[ -f "$stage/setup.py" && -f "$stage/pnpm-lock.yaml" ]] || die "Bundled source is incomplete."
  printf '%s\n' "$version" > "$stage/$marker"
  mv -- "$stage" "$workspace"
  stage=""
fi
cleanup
trap - EXIT INT TERM
[[ $# -eq 0 ]] || { printf '%s\n' "ZipBot workspace prepared."; exit 0; }
command -v python3 >/dev/null || die "Install Python 3 from https://www.python.org/downloads/macos/ and reopen ZipBot."
printf '\nZipBot will guide you through setup. Keep this Terminal open.\n'
printf 'Your private data remains in %s.\n\n' "$workspace"
cd -- "$workspace"
exec python3 setup.py "$action"
