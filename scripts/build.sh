#!/usr/bin/env bash
# Builds one headless package from its upstream submodule (upstream/<app>, pinned at a release):
# mirrors the source into build/<app>, drops our wrapper crate into that workspace (so upstream's
# Cargo.lock decides every version), compiles to wasm32 and runs wasm-bindgen.
# Usage: scripts/build.sh gridcraft|deckcraft|figcraft
set -euo pipefail

app="${1:?usage: scripts/build.sh <app>}"
root="$(cd "$(dirname "$0")/.." && pwd)"
upstream="$root/upstream/$app"
[ -f "$upstream/Cargo.toml" ] || { echo "upstream/$app is missing: git submodule update --init upstream/$app" >&2; exit 1; }
echo "upstream/$app at $(git -C "$upstream" describe --tags --always)"

# A copy, so the submodule stays clean; target/ is kept between builds.
src="$root/build/$app"
mkdir -p "$src"
rsync -a --delete --exclude .git --exclude /target --exclude /crates/headless-wasm "$upstream/" "$src/"
rm -rf "$src/crates/headless-wasm"
cp -R "$root/crates/$app-wasm" "$src/crates/headless-wasm"

# Our patches to upstream (patches/<app>/*.patch, explained in patches/README.md), on the copy only.
# rsync --delete above restored the pristine source, so each build applies them afresh.
for p in "$root/patches/$app"/*.patch; do
  [ -e "$p" ] || continue
  if ! (cd "$src" && git apply --check "$p" 2>/dev/null); then
    echo "patches/$app/$(basename "$p") no longer applies to upstream/$app at $(git -C "$upstream" describe --tags --always)." >&2
    echo "Update it for this release: see patches/README.md." >&2
    exit 1
  fi
  (cd "$src" && git apply "$p")
  echo "applied patches/$app/$(basename "$p")"
done

# The fonts upstream's release build embeds (CRAFT_FONTS_DIR): the craft-fonts commit its
# release.yml pins, taken from the craft-fonts submodule's history (apps pin different commits).
fonts="$root/upstream/craft-fonts"
fonts_ref="$(grep -ho -E '(craft-fonts-ref|CRAFT_FONTS_REF): [0-9a-f]{40}' "$upstream/.github/workflows/release.yml" 2>/dev/null | head -1 | awk '{print $2}')"
fonts_ref="${fonts_ref:-$(git -C "$fonts" rev-parse HEAD)}"
export CRAFT_FONTS_DIR="$root/build/craft-fonts-$fonts_ref"
if [ ! -d "$CRAFT_FONTS_DIR" ]; then
  mkdir -p "$CRAFT_FONTS_DIR"
  git -C "$fonts" archive "$fonts_ref" | tar -x -C "$CRAFT_FONTS_DIR"
fi
echo "craft-fonts at ${fonts_ref:0:7}"
# The git CLI honours the user's own git config and keys (libgit2 can't follow an ssh insteadOf).
export CARGO_NET_GIT_FETCH_WITH_CLI=true
# Sized for download, not for upstream's native speed profile (opt-level 3, thin LTO, 16 units).
export CARGO_PROFILE_RELEASE_OPT_LEVEL="${OPT_LEVEL:-s}"
export CARGO_PROFILE_RELEASE_LTO=fat
export CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1
export CARGO_PROFILE_RELEASE_PANIC=abort
(cd "$src" && cargo build --release --target wasm32-unknown-unknown -p "$app-headless-wasm")

pkg="$root/packages/$app-wasm"
# Which upstream release is inside, from the submodule's tag: package.json `upstream` and the
# exported UPSTREAM_VERSION. The package has its own version (semver for our wrapper).
tag="$(git -C "$upstream" describe --tags --always)"
node -e 'const fs = require("fs"), [f, app, tag] = process.argv.slice(1), p = JSON.parse(fs.readFileSync(f, "utf8"));
  p.upstream = { [app]: tag }; fs.writeFileSync(f, JSON.stringify(p, null, 2) + "\n");' "$pkg/package.json" "$app" "$tag"
printf '// Written by scripts/build.sh from upstream/%s.\nexport const UPSTREAM_VERSION = "%s";\n' "$app" "$tag" > "$pkg/src/_upstream.ts"
rm -rf "$pkg/wasm"
wasm-bindgen --target web --out-dir "$pkg/wasm" --out-name "$app" \
  "$src/target/wasm32-unknown-unknown/release/${app//-/_}_headless_wasm.wasm"
# This file types the raw exports and hides the `*.wasm` module declaration that Convex and Worker users write.
rm -f "$pkg/wasm/${app}_bg.wasm.d.ts"

# Binaryen's size pass. The features are the ones rustc's wasm32 target emits by default.
# -g keeps the function-name section, so a crash's stack trace names Rust functions.
if [ "${WASM_OPT:-1}" = 1 ]; then
  wasm-opt -Oz -g --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
    --enable-mutable-globals --enable-reference-types --enable-multivalue --enable-simd \
    "$pkg/wasm/${app}_bg.wasm" -o "$pkg/wasm/${app}_bg.wasm"
fi

# The upstream licence files travel with the compiled code, with every crate inside the .wasm
# listed with its licence text (cargo-about fails here on a licence not in licenses/about.toml).
cp "$src/NOTICE" "$src/LICENSE-MIT" "$src/LICENSE-APACHE" "$pkg/"
(cd "$src" && cargo about generate --config "$root/licenses/about.toml" --manifest-path crates/headless-wasm/Cargo.toml \
  --target wasm32-unknown-unknown -o "$pkg/THIRD-PARTY-LICENSES.md" "$root/licenses/about.hbs")
ls -la "$pkg/wasm"
