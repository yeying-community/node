#!/usr/bin/env bash
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PROJECT_DIR=$(dirname "$SCRIPT_DIR")
REF=""
SOURCE_COMMIT=""
VERSION=""
OUTPUT_DIR=""

usage() {
  cat <<'USAGE'
Usage: scripts/package.sh --ref <commit> --source-commit <commit> --version <major.minor.patch> --output-dir <dir>
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --ref) REF="${2:-}"; shift 2 ;;
    --source-commit) SOURCE_COMMIT="${2:-}"; shift 2 ;;
    --version) VERSION="${2:-}"; shift 2 ;;
    --output-dir) OUTPUT_DIR="${2:-}"; shift 2 ;;
    --help) usage; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

[ -n "$REF" ] && [ -n "$SOURCE_COMMIT" ] && [ -n "$VERSION" ] && [ -n "$OUTPUT_DIR" ] || { usage >&2; exit 2; }
case "$VERSION" in *[!0-9.]*|.*|*.|*..*) echo "invalid version" >&2; exit 2 ;; esac
case "$SOURCE_COMMIT" in *[!0-9a-f]*|'') echo "source-commit must be 40 lowercase hex" >&2; exit 2 ;; esac
[ "${#SOURCE_COMMIT}" -eq 40 ] || { echo "source-commit must be 40 hex chars" >&2; exit 2; }

command -v cargo >/dev/null 2>&1 || { echo "cargo is required" >&2; exit 3; }
command -v tar >/dev/null 2>&1 || { echo "tar is required" >&2; exit 3; }
if command -v sha256sum >/dev/null 2>&1; then SHA_CMD="sha256sum"; else SHA_CMD="shasum -a 256"; fi

CURRENT_HEAD=$(git -C "$PROJECT_DIR" rev-parse HEAD 2>/dev/null || true)
if [ -n "$CURRENT_HEAD" ] && [ "$CURRENT_HEAD" != "$REF" ]; then
  echo "current checkout HEAD $CURRENT_HEAD does not match --ref $REF" >&2
  exit 2
fi

mkdir -p "$OUTPUT_DIR"
if [ -n "$(ls -A "$OUTPUT_DIR" 2>/dev/null || true)" ]; then
  echo "output-dir must be empty" >&2
  exit 2
fi

SHORT=${SOURCE_COMMIT:0:7}
PKG_ROOT="vault-service-v${VERSION}-${SHORT}"
TMP_ROOT=$(mktemp -d)
trap 'rm -rf "$TMP_ROOT"' EXIT
PKG_DIR="$TMP_ROOT/$PKG_ROOT"
mkdir -p "$PKG_DIR/bin" "$PKG_DIR/scripts" "$PKG_DIR/migrations"

cd "$PROJECT_DIR"
cargo build --release -p yeying-vault-server

cp "$PROJECT_DIR/target/release/yeying-vault" "$PKG_DIR/bin/yeying-vault"
cp "$PROJECT_DIR/scripts/starter.sh" "$PKG_DIR/scripts/starter.sh"
cp "$PROJECT_DIR/scripts/health-check.sh" "$PKG_DIR/scripts/health-check.sh"
cp "$PROJECT_DIR/scripts/test.sh" "$PKG_DIR/scripts/test.sh"
cp "$PROJECT_DIR/scripts/smoke.sh" "$PKG_DIR/scripts/smoke.sh"
cp "$PROJECT_DIR/scripts/upgrade.sh" "$PKG_DIR/scripts/upgrade.sh"
cp "$PROJECT_DIR/scripts/init-keyring.sh" "$PKG_DIR/scripts/init-keyring.sh"
cp "$PROJECT_DIR/.env.example" "$PKG_DIR/.env.example"
cp "$PROJECT_DIR/.env.production.example" "$PKG_DIR/.env.production.example"
cp "$PROJECT_DIR/README.md" "$PKG_DIR/README.md"
cp "$PROJECT_DIR/openapi.yaml" "$PKG_DIR/openapi.yaml"
cp -R "$PROJECT_DIR/deploy" "$PKG_DIR/deploy"
cp "$PROJECT_DIR"/migrations/*.sql "$PKG_DIR/migrations/"
printf '%s\n' "$VERSION" >"$PKG_DIR/.version"
chmod +x "$PKG_DIR/bin/yeying-vault" "$PKG_DIR/scripts/"*.sh

ARCHIVE="$OUTPUT_DIR/$PKG_ROOT.tar.gz"
tar -czf "$ARCHIVE" -C "$TMP_ROOT" "$PKG_ROOT"
SHA=$($SHA_CMD "$ARCHIVE" | awk '{print $1}')

cat >"$OUTPUT_DIR/release-manifest.json" <<MANIFEST
{
  "schema_version": 1,
  "repository": "vault",
  "source_commit": "$SOURCE_COMMIT",
  "artifacts": [
    {
      "unit_id": "vault-service",
      "type": "service",
      "version": "$VERSION",
      "package": "$(basename "$ARCHIVE")",
      "sha256": "$SHA",
      "package_root": "$PKG_ROOT",
      "service_target": { "module": "vault" }
    }
  ]
}
MANIFEST

echo "created $ARCHIVE"
echo "created $OUTPUT_DIR/release-manifest.json"
