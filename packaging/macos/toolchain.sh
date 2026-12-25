#!/bin/bash
# Bundle fixed, officially distributed macOS executables; never run remote scripts.
set -euo pipefail
[[ $# -eq 1 ]] || exit 2
dest="$1"
mkdir -p "$dest"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/zipbot-runtime.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
fetch() {
  curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 --max-time 300 --retry 2 --retry-delay 2 "$1" -o "$2"
}
for arch in arm64 x64; do
  case "$arch" in
    arm64)
      node_sha="6de622de10ad1bd66a25d6d5d9cef09aafc9b9985a79e83dfa0d52f0c93be406"
      pnpm_sha="TORKHG9GItCv7/14kQ6zZXSn/bygexOmhQGQnGHNVMjOZnIGO//3tgyXFJGYUhsVCst9F3JllzvWfFikxpE9HA=="
      ;;
    x64)
      node_sha="4cb7bb2d4757f21159359588d340a77df31c6055af4948e0891de910474f7f06"
      pnpm_sha="/zm+wzVr5L3KUXobSRf7o2XKKxwF4wuD+b0XiuvvU2vRvRi8QsBgDr1YBkZekaHzl879Rnmqa1KJOxcriby0eA=="
      ;;
  esac
  node_archive="$tmp/node-$arch.tar.gz"
  pnpm_archive="$tmp/pnpm-$arch.tgz"
  fetch "https://nodejs.org/dist/v26.15.0/node-v26.15.0-darwin-$arch.tar.gz" "$node_archive"
  printf '%s  %s\n' "$node_sha" "$node_archive" | shasum -a 256 -c -
  fetch "https://registry.npmjs.org/@pnpm/exe.darwin-$arch/-/exe.darwin-$arch-12.29.0.tgz" "$pnpm_archive"
  actual="$(openssl dgst -sha512 -binary "$pnpm_archive" | openssl base64 -A)"
  [[ "$actual" == "$pnpm_sha" ]] || { echo "pnpm integrity mismatch" >&2; exit 1; }
  node_dir="node-v26.15.0-darwin-$arch"
  mkdir "$tmp/$arch" "$dest/$arch" "$dest/$arch/bin"
  tar -xzf "$node_archive" -C "$tmp/$arch" "$node_dir/bin/node" "$node_dir/LICENSE"
  tar -xzf "$pnpm_archive" -C "$tmp/$arch" package/pnpm package/LICENSE package/THIRD-PARTY-NOTICES.md
  cp "$tmp/$arch/$node_dir/bin/node" "$dest/$arch/bin/node"
  cp "$tmp/$arch/package/pnpm" "$dest/$arch/bin/pnpm"
  cp "$tmp/$arch/$node_dir/LICENSE" "$dest/$arch/NODE-LICENSE"
  cp "$tmp/$arch/package/LICENSE" "$dest/$arch/PNPM-LICENSE"
  cp "$tmp/$arch/package/THIRD-PARTY-NOTICES.md" "$dest/$arch/PNPM-THIRD-PARTY-NOTICES.md"
  chmod 755 "$dest/$arch/bin/"*
done
