#!/usr/bin/env bash
# Builds one headless package: fetches the upstream source at its pinned tag, drops our wrapper
# crate into the upstream workspace (so upstream's Cargo.lock decides every version), compiles
# to wasm32 and runs wasm-bindgen. Usage: scripts/build.sh gridcraft
set -euo pipefail

app="${1:?usage: scripts/build.sh <app>}"
root="$(cd "$(dirname "$0")/.." && pwd)"
tag="$(sed -n "s/^$app=//p" "$root/upstream.txt")"
[ -n "$tag" ] || { echo "no tag for $app in upstream.txt" >&2; exit 1; }

src="$root/build/$app-$tag"
if [ ! -d "$src" ]; then
  mkdir -p "$src"
  curl -sSfL "https://github.com/storytold/$app/archive/refs/tags/$tag.tar.gz" | tar xz -C "$src" --strip-components 1
fi

rm -rf "$src/crates/headless-wasm"
cp -R "$root/crates/$app-wasm" "$src/crates/headless-wasm"

# The git CLI honours the user's own git config and keys (libgit2 can't follow an ssh insteadOf).
export CARGO_NET_GIT_FETCH_WITH_CLI=true
# Sized for download, not for upstream's native speed profile (opt-level 3, thin LTO, 16 units).
export CARGO_PROFILE_RELEASE_OPT_LEVEL="${OPT_LEVEL:-s}"
export CARGO_PROFILE_RELEASE_LTO=fat
export CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1
export CARGO_PROFILE_RELEASE_PANIC=abort
(cd "$src" && cargo build --release --target wasm32-unknown-unknown -p "$app-headless-wasm")

pkg="$root/packages/$app-wasm"
rm -rf "$pkg/wasm"
wasm-bindgen --target web --out-dir "$pkg/wasm" --out-name "$app" \
  "$src/target/wasm32-unknown-unknown/release/${app//-/_}_headless_wasm.wasm"
# This file types the raw exports and hides the `*.wasm` module declaration that Convex and Worker users write.
rm -f "$pkg/wasm/${app}_bg.wasm.d.ts"

# Binaryen's size pass. The features are the ones rustc's wasm32 target emits by default.
if [ "${WASM_OPT:-1}" = 1 ]; then
  wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
    --enable-mutable-globals --enable-reference-types --enable-multivalue --enable-simd \
    "$pkg/wasm/${app}_bg.wasm" -o "$pkg/wasm/${app}_bg.wasm"
fi

# The upstream licence files travel with the compiled code, with every crate inside the .wasm
# listed with its licence text (cargo-about fails here on a licence not in licenses/about.toml).
cp "$src/NOTICE" "$src/LICENSE-MIT" "$src/LICENSE-APACHE" "$pkg/"
(cd "$src" && cargo about generate --config "$root/licenses/about.toml" --manifest-path crates/headless-wasm/Cargo.toml \
  --target wasm32-unknown-unknown -o "$pkg/THIRD-PARTY-LICENSES.md" "$root/licenses/about.hbs")
ls -la "$pkg/wasm"
