#!/bin/sh
# Ixio installer: curl -fsSL https://tokenrelay.sh/ixio/install.sh | sh
#
# Downloads the Ixio command-line build for this computer from the GitHub
# release, checks it against the release's SHA256SUMS, and puts it at
# $IXIO_BIN_DIR/ixio (default ~/.local/bin). It never touches a `magpie`
# install or its settings: Ixio keeps its files in ~/.config/ixio.
#
#   IXIO_VERSION   the release tag (default: the one this script was made for)
#   IXIO_BIN_DIR   where to put the command
set -eu

REPO="opencolin/magpie"
TAG="${IXIO_VERSION:-v0.1.0-ixio.3}"
BIN_DIR="${IXIO_BIN_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*"; }
die() { printf 'ixio install: %s\n' "$*" >&2; exit 1; }

os=$(uname -s | tr '[:upper:]' '[:lower:]')
case "$os" in
  darwin|linux) ;;
  *) die "this installer supports macOS and Linux, not $os" ;;
esac
case "$(uname -m)" in
  arm64|aarch64) arch=arm64 ;;
  x86_64|amd64) arch=amd64 ;;
  *) die "unsupported CPU: $(uname -m)" ;;
esac

command -v curl >/dev/null 2>&1 || die "curl is required"
command -v tar >/dev/null 2>&1 || die "tar is required"
if command -v sha256sum >/dev/null 2>&1; then
  sha() { sha256sum "$1" | cut -d' ' -f1; }
elif command -v shasum >/dev/null 2>&1; then
  sha() { shasum -a 256 "$1" | cut -d' ' -f1; }
else
  die "sha256sum or shasum is required to check the download"
fi

name="ixio-$os-$arch.tar.gz"
base="https://github.com/$REPO/releases/download/$TAG"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

say "Downloading Ixio $TAG for $os/$arch"
curl -fsSL "$base/$name" -o "$tmp/$name" || die "could not download $base/$name"
curl -fsSL "$base/SHA256SUMS" -o "$tmp/SHA256SUMS" || die "could not download the checksums"

want=$(grep " $name\$" "$tmp/SHA256SUMS" | cut -d' ' -f1)
[ -n "$want" ] || die "$name is not in SHA256SUMS"
got=$(sha "$tmp/$name")
[ "$want" = "$got" ] || die "checksum mismatch for $name (expected $want, got $got)"

tar -xzf "$tmp/$name" -C "$tmp" ixio || die "could not unpack $name"
mkdir -p "$BIN_DIR"
mv -f "$tmp/ixio" "$BIN_DIR/ixio.new" && chmod 755 "$BIN_DIR/ixio.new" && mv -f "$BIN_DIR/ixio.new" "$BIN_DIR/ixio"

say "Installed $BIN_DIR/ixio ($("$BIN_DIR/ixio" --version 2>/dev/null || echo "$TAG"))"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) say "Add it to your PATH:  export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac
say "Next: ixio provider add aisa <key>   (or trustedrouter), then ixio claude run"
