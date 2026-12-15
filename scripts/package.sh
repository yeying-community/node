#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=package-common.sh
source "$SCRIPT_DIR/package-common.sh"
package_common_init node "$@"
command -v npm >/dev/null 2>&1 || package_fail 'npm is required'
command -v cargo >/dev/null 2>&1 || package_fail 'cargo is required to build vault-service'
(cd "$PACKAGE_ROOT_DIR" && npm install --no-audit --no-fund && npm run build)
(cd "$PACKAGE_ROOT_DIR/web" && npm install --no-audit --no-fund && npm run build)
# Install runtime modules after TypeScript compilation.
(cd "$PACKAGE_ROOT_DIR" && npm install --omit=dev --no-audit --no-fund)
package_make_root node-service
cp -R "$PACKAGE_ROOT_DIR/dist" "$PACKAGE_DIR/dist"
cp -R "$PACKAGE_ROOT_DIR/node_modules" "$PACKAGE_DIR/node_modules"
cp "$PACKAGE_ROOT_DIR/package.json" "$PACKAGE_DIR/"
cp "$PACKAGE_ROOT_DIR/config.js.template" "$PACKAGE_DIR/"
[[ ! -f "$PACKAGE_ROOT_DIR/README.md" ]] || cp "$PACKAGE_ROOT_DIR/README.md" "$PACKAGE_DIR/"
[[ ! -f "$PACKAGE_ROOT_DIR/cmd" ]] || install -m 0755 "$PACKAGE_ROOT_DIR/cmd" "$PACKAGE_DIR/cmd"
package_copy_scripts "$PACKAGE_DIR/scripts"
package_strip_build_files "$PACKAGE_DIR"
package_finish_artifact service node

package_make_root node-web
PACKAGE_HEALTH_PATH=/index.html
cp -R "$PACKAGE_ROOT_DIR/web/dist/." "$PACKAGE_DIR/"
package_finish_artifact static

# Vault is an independent Rust service unit in the same repository.
package_make_root vault-service
(cd "$PACKAGE_ROOT_DIR/vault" && cargo build --release -p yeying-vault-server)
mkdir -p "$PACKAGE_DIR/bin" "$PACKAGE_DIR/scripts" "$PACKAGE_DIR/migrations"
cp "$PACKAGE_ROOT_DIR/vault/target/release/yeying-vault" "$PACKAGE_DIR/bin/yeying-vault"
cp "$PACKAGE_ROOT_DIR/vault/scripts/starter.sh" "$PACKAGE_DIR/scripts/starter.sh"
cp "$PACKAGE_ROOT_DIR/vault/scripts/health-check.sh" "$PACKAGE_DIR/scripts/health-check.sh"
cp "$PACKAGE_ROOT_DIR/vault/scripts/test.sh" "$PACKAGE_DIR/scripts/test.sh"
cp "$PACKAGE_ROOT_DIR/vault/scripts/smoke.sh" "$PACKAGE_DIR/scripts/smoke.sh"
cp "$PACKAGE_ROOT_DIR/vault/scripts/upgrade.sh" "$PACKAGE_DIR/scripts/upgrade.sh"
cp "$PACKAGE_ROOT_DIR/vault/scripts/init-keyring.sh" "$PACKAGE_DIR/scripts/init-keyring.sh"
cp "$PACKAGE_ROOT_DIR/vault/.env.example" "$PACKAGE_DIR/.env.example"
cp "$PACKAGE_ROOT_DIR/vault/.env.production.example" "$PACKAGE_DIR/.env.production.example"
cp "$PACKAGE_ROOT_DIR/vault/README.md" "$PACKAGE_DIR/README.md"
cp "$PACKAGE_ROOT_DIR/vault/openapi.yaml" "$PACKAGE_DIR/openapi.yaml"
cp -R "$PACKAGE_ROOT_DIR/vault/deploy" "$PACKAGE_DIR/deploy"
cp "$PACKAGE_ROOT_DIR"/vault/migrations/*.sql "$PACKAGE_DIR/migrations/"
printf '%s\n' "$PACKAGE_UNIT_VERSION" >"$PACKAGE_DIR/.version"
chmod 0755 "$PACKAGE_DIR/bin/yeying-vault" "$PACKAGE_DIR/scripts/"*.sh
package_finish_artifact service vault
package_finish
