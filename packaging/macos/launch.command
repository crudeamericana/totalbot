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
  Update.command) action=--upgrade ;;
  *) die "Unexpected launcher name." ;;
esac
[[ $# -le 1 && ( $# -eq 0 || "$1" == "--prepare-only" || "$1" == "--desktop" ) ]] || die "Unknown launcher option."
version="$(cat "$resources/source-commit")"
[[ "$version" =~ ^[a-f0-9]{40}$ ]] || die "Invalid bundled source version."
(cd "$resources" && shasum -a 256 -c source.sha256 >/dev/null) || die "Bundled source verification failed."
[[ ! -L "$base" && ! -L "$workspace" ]] || die "Refusing a symbolic-link data location."
runtime_arch="$(uname -m)"
case "$runtime_arch" in arm64) runtime_arch=arm64 ;; x86_64) runtime_arch=x64 ;; *) runtime_arch="" ;; esac
unset ZIPBOT_NATIVE_RUNTIME PYTHONHOME PYTHONPATH
export PYTHONNOUSERSITE=1
if [[ -n "$runtime_arch" && -d "$resources/runtime/$runtime_arch/native" ]]; then
  export ZIPBOT_NATIVE_RUNTIME="$resources/runtime/$runtime_arch/native"
  export PATH="$ZIPBOT_NATIVE_RUNTIME/python/bin:$resources/runtime/$runtime_arch/bin:$PATH"
  ca="$ZIPBOT_NATIVE_RUNTIME/python/lib/python3.13/site-packages/pip/_vendor/certifi/cacert.pem"
  if [[ -f "$ca" && ! -L "$ca" ]]; then
    # The pinned standalone distribution includes its Mozilla trust bundle.
    # Do not depend on a developer's environment or disable TLS verification.
    export SSL_CERT_FILE="$ca"
    unset SSL_CERT_DIR
  fi
elif [[ "$(uname -s)" == Darwin && "${1:-}" == "--desktop" ]]; then
  die "This ZipBot package does not contain the native runtime for your Mac. Download the matching build."
fi
journal="$base/.native-migration-in-progress"
if [[ -e "$journal" || -L "$journal" ]]; then
  [[ "$action" == --upgrade && "${1:-}" == "--desktop" ]] || die "A native update was interrupted. Open the newer ZipBot and choose Install compatible update to recover your original data."
fi
if [[ ( "$action" == --stop-local || "$action" == --upgrade ) && ! -d "$workspace" && ! -e "$journal" ]]; then
  die "No existing ZipBot installation to stop."
fi
mkdir -p "$base"
chmod 700 "$base"
# Interrupted directory swaps have a durable record. Recovery's Python
# session lock prevents racing an active updater; only a successful recovery
# may remove an empty stale preparation lock left by a hard crash.
if [[ -e "$journal" || -L "$journal" ]]; then
  [[ ! -L "$journal" && -f "$journal" ]] || die "Unsafe recovery record; preserve your installation."
  recovery_stage="$(mktemp -d "$base/.recover.XXXXXXXX")"
  trap 'rm -rf -- "$recovery_stage"' EXIT
  tar -xzf "$resources/source.tar.gz" -C "$recovery_stage"
  python3 -B "$recovery_stage/packaging/macos/upgrade.py" --recover "$base"
  if [[ -d "$base/.prepare-lock" && ! -L "$base/.prepare-lock" ]]; then rmdir "$base/.prepare-lock" || true; fi
  exit 0
fi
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
  if [[ "$action" == --upgrade && "$installed" != "$version" ]]; then
    [[ "${1:-}" == "--desktop" ]] || die "Open ZipBot and choose Install compatible update."
    stage="$(mktemp -d "$base/.prepare.XXXXXXXX")"
    tar -xzf "$resources/source.tar.gz" -C "$stage"
    [[ -f "$stage/packaging/macos/upgrade.py" ]] || die "Incomplete update package."
    printf '%s\n' "$version" > "$stage/$marker"
    if [[ -z "${ZIPBOT_NATIVE_RUNTIME:-}" ]]; then export PATH="/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/Current/bin:$PATH"; fi
    command -v python3 >/dev/null || die "Install Python 3 then retry."
    python3 -B "$stage/packaging/macos/upgrade.py" "$workspace" "$stage"
    exit 0
  elif [[ "$action" == --upgrade ]]; then
    printf '%s\n' '{"kind":"status","text":"Already up to date."}'
    exit 0
  fi
  [[ "$installed" == "$version" ]] || die "A different ZipBot version is installed. Your data and existing setup are preserved; use that version until a reviewed upgrade is available."
else
  if compgen -G "$base/previous-*" >/dev/null; then
    die "A previous workspace backup exists; restore it before creating a new installation."
  fi
  stage="$(mktemp -d "$base/.prepare.XXXXXXXX")"
  tar -xzf "$resources/source.tar.gz" -C "$stage"
  [[ -f "$stage/setup.py" && -f "$stage/pnpm-lock.yaml" ]] || die "Bundled source is incomplete."
  printf '%s\n' "$version" > "$stage/$marker"
  mv -- "$stage" "$workspace"
  stage=""
fi
cleanup
trap - EXIT INT TERM
[[ "${1:-}" != "--prepare-only" ]] || { printf '%s\n' "ZipBot workspace prepared."; exit 0; }
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/Current/bin:/Applications/Docker.app/Contents/Resources/bin:/Applications/Ollama.app/Contents/Resources"
if [[ -n "$runtime_arch" && -d "$resources/runtime/$runtime_arch/bin" ]]; then
  export PATH="$resources/runtime/$runtime_arch/bin:$PATH"
fi
if [[ -n "${ZIPBOT_NATIVE_RUNTIME:-}" ]]; then export PATH="$ZIPBOT_NATIVE_RUNTIME/python/bin:$PATH"; fi
command -v python3 >/dev/null || die "Install Python 3 from https://www.python.org/downloads/macos/ and reopen ZipBot."
if [[ "${1:-}" == "--desktop" ]]; then
  case "$action" in
    --local-models) mode=local ;;
    --free-models) mode=free ;;
    --stop-local) mode=stop ;;
  esac
  cd -- "$workspace"
  exec python3 packaging/macos/desktop.py "$mode"
fi
printf '\nZipBot will guide you through setup. Keep this Terminal open.\n'
printf 'Your private data remains in %s.\n\n' "$workspace"
cd -- "$workspace"
exec python3 setup.py "$action"
