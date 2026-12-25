#!/bin/bash
# Native stores compiled from fixed, redistributable upstream releases.
set -euo pipefail
[[ "$(uname -s)" == Darwin && $# == 1 ]] || exit 2
dest="$1"
[[ ! -e "$dest" ]] || { echo "Native runtime output already exists" >&2; exit 1; }
mkdir -p "$dest"
dest="$(cd "$dest" && pwd -P)"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/zipbot-native.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
fetch() {
  curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 --max-time 300 --retry 2 "$1" -o "$2"
  printf '%s  %s\n' "$3" "$2" | shasum -a 256 -c -
}
case "$(uname -m)" in
 arm64) pyarch=aarch64; pysha=d48c41b0e03bb060c3a87e18b00e4b1947671fb0286fa6c9066e1637f40c82c8 ;;
 x86_64) pyarch=x86_64; pysha=f42a1c210e73a27dcbecb5bafc0ef6733b5d9f2606c73fc714ecef3e3428cfc0 ;;
 *) exit 2 ;;
esac
fetch "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.13.18%2B20261215-$pyarch-apple-darwin-install_only_stripped.tar.gz" "$tmp/python.tgz" "$pysha"
tar -xzf "$tmp/python.tgz" -C "$dest"
test -x "$dest/python/bin/python3"
test -f "$dest/python/lib/python3.13/site-packages/pip/_vendor/certifi/cacert.pem"
fetch https://codeload.github.com/astral-sh/python-build-standalone/tar.gz/refs/tags/20261215 "$tmp/python-source.tgz" 05b0f102c23732e11ebeab2a65e5e16c378cd786eaf59c4337772ec15f023fb0
tar -xzf "$tmp/python-source.tgz" -C "$tmp"
mkdir "$dest/python/BUILD-LICENSES"
cp "$tmp/python-build-standalone-20261215"/LICENSE* "$dest/python/BUILD-LICENSES/"
printf '%s\n' 'Build source: https://github.com/astral-sh/python-build-standalone/tree/20261215' > "$dest/python/BUILD-LICENSES/SOURCE.txt"
fetch https://ftp.postgresql.org/pub/source/v17.12/postgresql-17.12.tar.bz2 "$tmp/pg.tar.bz2" 9cf136a703d8ee2f83465c43be4e9e8e7930c82b0bfba13be7e2537be769ac55
fetch https://codeload.github.com/pgvector/pgvector/tar.gz/refs/tags/v0.8.7 "$tmp/vector.tgz" cac0b10c360f05b2d521200105ba3697e773d4cd3731f5a915a7e37ebe0bea85
fetch https://github.com/valkey-io/valkey/archive/refs/tags/8.1.13.tar.gz "$tmp/valkey.tgz" a7209703940c745f2b687c41d6f0b902e07037da2ba32093e9c5f29fa1fb9ccc
tar -xjf "$tmp/pg.tar.bz2" -C "$tmp"
tar -xzf "$tmp/vector.tgz" -C "$tmp"
tar -xzf "$tmp/valkey.tgz" -C "$tmp"
jobs="$(sysctl -n hw.ncpu)"
[[ "$jobs" -le 4 ]] || jobs=4
export MACOSX_DEPLOYMENT_TARGET=14.0
# Build without Homebrew or optional third-party dynamic libraries. No network
# service is started on the build host by the source builds.
prefix="$tmp/pg-install"
(cd "$tmp/postgresql-17.12" && ./configure --prefix="$prefix" --without-icu --without-readline --without-zlib --without-ldap --without-pam --without-libxml --without-libxslt --disable-nls --disable-rpath && make -s -j"$jobs" && make -s install)
(cd "$tmp/pgvector-0.8.7" && make -s -j"$jobs" PG_CONFIG="$prefix/bin/pg_config" OPTFLAGS="" && make -s install PG_CONFIG="$prefix/bin/pg_config")
cp "$tmp/postgresql-17.12/COPYRIGHT" "$prefix/POSTGRESQL-LICENSE"
cp "$tmp/pgvector-0.8.7/LICENSE" "$prefix/PGVECTOR-LICENSE"
# Rebase install names while the original prefix is known, then relocate.
python3 "$(dirname "$0")/relocate-native.py" "$prefix"
# Headers and static build archives are not used by the installed runtime.
rm -rf "$prefix/include"
find "$prefix/lib" -type f -name '*.a' -delete
mv "$prefix" "$dest/postgres"
(cd "$tmp/valkey-8.1.13" && make -s -j"$jobs" MALLOC=libc BUILD_TLS=no)
mkdir "$dest/valkey"
cp "$tmp/valkey-8.1.13/src/valkey-server" "$dest/valkey/"
cp "$tmp/valkey-8.1.13/COPYING" "$dest/valkey/VALKEY-LICENSE"
# Preserve bundled dependency notices, not source or build executables.
mkdir "$dest/valkey/notices"
(cd "$tmp/valkey-8.1.13" && find deps -type f \( -iname 'license*' -o -iname 'copying*' -o -iname 'copyright*' \) -print | while IFS= read -r f; do mkdir -p "$dest/valkey/notices/$(dirname "$f")"; cp "$f" "$dest/valkey/notices/$f"; done)
"$dest/python/bin/python3" --version
"$dest/postgres/bin/postgres" --version
"$dest/valkey/valkey-server" --version
