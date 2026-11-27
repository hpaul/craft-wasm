#!/usr/bin/env bash
# Builds one headless package from its upstream submodule (upstream/<app>, pinned at a release):
# mirrors the source into build/<app>, drops our wrapper crate into that workspace (so upstream's
# Cargo.lock decides every version), compiles to wasm32 and runs wasm-bindgen. PdfCraft builds for
# wasm32-wasip1 instead, with plain C exports and no wasm-bindgen: its tools read and write files
# by path, and the package gives them a WASI file tree (packages/pdfcraft-wasm/src/wasi.ts).
# Usage: scripts/build.sh gridcraft|deckcraft|figcraft
set -euo pipefail

app="${1:?usage: scripts/build.sh <app>}"
root="$(cd "$(dirname "$0")/.." && pwd)"
upstream="$root/upstream/$app"
[ -f "$upstream/Cargo.toml" ] || { echo "upstream/$app is missing: git submodule update --init upstream/$app" >&2; exit 1; }
echo "upstream/$app at $(git -C "$upstream" describe --tags --always)"
case "$app" in
  pdfcraft) target=wasm32-wasip1 ;;
  *) target=wasm32-unknown-unknown ;;
esac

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

if [ "$target" = wasm32-wasip1 ]; then
  # Upstream's .cargo/config.toml turns on SIMD for wasm32-unknown-unknown (its OCR and other
  # vectorised code use it when compiled in); the same for this target, in the copy's config.
  printf '\n[target.wasm32-wasip1]\nrustflags = ["-C", "target-feature=+simd128"]\n' >> "$src/.cargo/config.toml"
fi

# Our patches to upstream's git dependencies (patches/<app>/deps/<crate>/*.patch, paths relative to
# that crate). The dependency's repository, at the commit upstream's Cargo.lock pins, is copied from
# cargo's checkout to build/<app>-deps/<crate>, patched there, and swapped in with a [patch] in the
# copy's .cargo/config.toml.
for dir in "$root/patches/$app/deps"/*/; do
  [ -d "$dir" ] || continue
  crate="$(basename "$dir")"
  read -r url manifest < <(cd "$src" && cargo metadata --format-version 1 --filter-platform "$target" | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const p = JSON.parse(s).packages.find((p) => p.name === process.argv[1] && p.source?.startsWith("git+"));
      if (p) console.log(p.source.replace(/^git\+/, "").replace(/[?#].*$/, ""), p.manifest_path);
    });' "$crate")
  [ -n "${manifest:-}" ] || { echo "patches/$app/deps/$crate: upstream/$app no longer has $crate from git" >&2; exit 1; }
  repo="$(git -C "$(dirname "$manifest")" rev-parse --show-toplevel)"
  rel="${manifest#"$repo"/}"; rel="$(dirname "$rel")"
  copy="$root/build/$app-deps/$crate"
  mkdir -p "$copy"
  rsync -a --delete --exclude .git --exclude /target "$repo/" "$copy/"
  for p in "$dir"*.patch; do
    if ! (cd "$copy/$rel" && git apply --check "$p" 2>/dev/null); then
      echo "patches/$app/deps/$crate/$(basename "$p") no longer applies to $crate at $(git -C "$repo" rev-parse --short HEAD)." >&2
      echo "Update it for this release: see patches/README.md." >&2
      exit 1
    fi
    (cd "$copy/$rel" && git apply "$p")
    echo "applied patches/$app/deps/$crate/$(basename "$p")"
  done
  printf '\n[patch."%s".%s]\npath = "%s"\n' "$url" "$crate" "$copy/$rel" >> "$src/.cargo/config.toml"
done

(cd "$src" && cargo build --release --target "$target" -p "$app-headless-wasm")

pkg="$root/packages/$app-wasm"
# Which upstream release is inside, from the submodule's tag: package.json `upstream` and the
# exported UPSTREAM_VERSION. The package has its own version (semver for our wrapper).
tag="$(git -C "$upstream" describe --tags --always)"
node -e 'const fs = require("fs"), [f, app, tag] = process.argv.slice(1), p = JSON.parse(fs.readFileSync(f, "utf8"));
  p.upstream = { [app]: tag }; fs.writeFileSync(f, JSON.stringify(p, null, 2) + "\n");' "$pkg/package.json" "$app" "$tag"
printf '// Written by scripts/build.sh from upstream/%s.\nexport const UPSTREAM_VERSION = "%s";\n' "$app" "$tag" > "$pkg/src/_upstream.ts"
rm -rf "$pkg/wasm"
built="$src/target/$target/release/${app//-/_}_headless_wasm.wasm"
if [ "$target" = wasm32-wasip1 ]; then
  # No glue: the package loads it itself. The same file name as the others, so imports stay the same.
  mkdir -p "$pkg/wasm"
  cp "$built" "$pkg/wasm/${app}_bg.wasm"
else
  wasm-bindgen --target web --out-dir "$pkg/wasm" --out-name "$app" "$built"
  # This file types the raw exports and hides the `*.wasm` module declaration that Convex and Worker users write.
  rm -f "$pkg/wasm/${app}_bg.wasm.d.ts"
fi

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
  --target "$target" -o "$pkg/THIRD-PARTY-LICENSES.md" "$root/licenses/about.hbs")
ls -la "$pkg/wasm"
