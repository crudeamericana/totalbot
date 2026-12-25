#!/bin/bash
# Build from a reviewed clean Git checkout. No signing/notary service unless opted in.
set -euo pipefail
die() { echo "ZipBot package: $*" >&2; exit 1; }
[[ "$(uname -s)" == Darwin ]] || die "A macOS build machine with Xcode command line tools is required."
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)"
cd "$root"
[[ -z "$(git status --porcelain --untracked-files=normal)" ]] || die "Build only from a clean committed checkout."
[[ $# -eq 1 ]] || die "Usage: packaging/macos/build.sh /absolute/path/ZipBot.dmg"
out="$1"
[[ "$out" == /* && "$out" == *.dmg && ! -e "$out" && ! -L "$out" ]] || die "Choose a new absolute .dmg filename."
[[ -d "$(dirname "$out")" ]] || die "Create the requested output directory first."
python3 -B packaging/macos/release_policy.py settings
version="$(git rev-parse HEAD)"
# Only normal tracked files enter the archive; refuse symlinks/submodules and private env files.
if git ls-tree -r "$version" | grep -E '^(120000|160000) ' >/dev/null; then die "Review non-regular source entries first."; fi
if git ls-tree -r --name-only "$version" | grep -E '(^|/)\.env[^/]*$' | grep -vE '(^|/)\.env\.example$' >/dev/null; then die "Private environment files are tracked; refusing to package."; fi
tmp="$(mktemp -d "${TMPDIR:-/tmp}/zipbot-build.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
app="$tmp/stage/ZipBot.app"
res="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$res"
cp packaging/macos/Info.plist "$app/Contents/Info.plist"
git archive --format=tar "$version" | gzip -n > "$res/source.tar.gz"
printf '%s\n' "$version" > "$res/source-commit"
(cd "$res" && shasum -a 256 source.tar.gz > source.sha256)
for name in Start Free Stop Update; do
  cp packaging/macos/launch.command "$res/$name.command"
  chmod 755 "$res/$name.command"
done
sdk="$(xcrun --sdk macosx --show-sdk-path)"
for arch in arm64 x86_64; do
  xcrun swiftc -sdk "$sdk" -parse-as-library -O -target "$arch-apple-macos14.0" -framework AppKit -framework SwiftUI packaging/macos/ZipBot.swift -o "$tmp/ZipBot-$arch"
done
xcrun lipo -create "$tmp/ZipBot-arm64" "$tmp/ZipBot-x86_64" -output "$app/Contents/MacOS/ZipBot"
identity="${ZIPBOT_SIGN_IDENTITY:--}"
# The bundled toolchain is fixed to the reviewed lockfile versions.
if [[ "${ZIPBOT_BUNDLE_TOOLCHAIN:-1}" == 1 ]]; then
  /bin/bash packaging/macos/toolchain.sh "$res/runtime"
  for arch in arm64 x64; do
    for binary in node pnpm; do
      if [[ "$identity" == "-" ]]; then
        codesign --force --sign - "$res/runtime/$arch/bin/$binary"
      else
        codesign --force --timestamp --options runtime --entitlements packaging/macos/runtime-entitlements.plist --sign "$identity" "$res/runtime/$arch/bin/$binary"
      fi
      codesign --verify --strict "$res/runtime/$arch/bin/$binary"
    done
  done
fi
case "$(uname -m)" in arm64) native_arch=arm64 ;; x86_64) native_arch=x64 ;; *) die "Unsupported native architecture";; esac
/bin/bash packaging/macos/native-toolchain.sh "$res/runtime/$native_arch/native"
while IFS= read -r -d '' binary; do
  if [[ -x "$binary" || "$binary" == *.dylib || "$binary" == *.so ]] && /usr/bin/file -b "$binary" | grep -q 'Mach-O'; then
    if [[ "$identity" == "-" ]]; then
      codesign --force --sign - "$binary"
    else
      codesign --force --timestamp --options runtime --sign "$identity" "$binary"
    fi
    codesign --verify --strict "$binary"
  fi
done < <(find "$res/runtime/$native_arch/native" -type f -print0)
if [[ "$identity" == "-" ]]; then
  [[ -z "${ZIPBOT_NOTARY_PROFILE:-}" ]] || die "Notarization requires Developer ID signing."
  codesign --force --sign - "$app"
else
  codesign --force --options runtime --timestamp --sign "$identity" "$app"
fi
codesign --verify --strict "$app"
if [[ "$identity" != "-" ]]; then codesign --verify --deep --strict "$app"; fi
ln -s /Applications "$tmp/stage/Applications"
candidate="$tmp/ZipBot.dmg"
hdiutil create -volname ZipBot -srcfolder "$tmp/stage" -format UDZO "$candidate"
if [[ "$identity" != "-" ]]; then
  codesign --force --timestamp --sign "$identity" "$candidate"
  codesign --verify --strict "$candidate"
fi
if [[ -n "${ZIPBOT_NOTARY_PROFILE:-}" ]]; then
  # Do not promote an invalid or incomplete submission. Keep the raw result
  # inside the private build directory, never print credential/profile material.
  xcrun notarytool submit "$candidate" --keychain-profile "$ZIPBOT_NOTARY_PROFILE" --wait --output-format json > "$tmp/notary-result.json"
  python3 -B packaging/macos/release_policy.py notary "$tmp/notary-result.json"
  xcrun stapler staple "$candidate"
  xcrun stapler validate "$candidate"
  codesign --verify --strict "$candidate"
  /usr/sbin/spctl --assess --type open --context context:primary-signature "$candidate"
else
  echo "Not notarized; this is a development artifact, not for public distribution."
fi
hdiutil verify "$candidate"
# noclobber avoids replacing an existing disk image.
(set -C; cat "$candidate" > "$out")
shasum -a 256 "$out"
