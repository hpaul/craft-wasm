# Patches to upstream

`scripts/build.sh` applies every `patches/<app>/*.patch` to its copy of the upstream source in `build/<app>`, never to the submodule. A patch to one of upstream's git dependencies goes in `patches/<app>/deps/<crate>/`, with paths relative to that crate: the build copies the dependency's repository, at the commit upstream's `Cargo.lock` pins, from cargo's checkout to `build/<app>-deps/<crate>`, applies the patch there and points cargo at it with a `[patch]` in `build/<app>/.cargo/config.toml`. Keep this list short: each patch is code we maintain on top of someone else's.

| Patch | Why | Lines | Upstream status |
|---|---|---|---|
| `pdfcraft/deps/craft-pdf/wasi-no-browser-salt.patch` | `craft-pdf` (in [craft-libs](https://github.com/storytold/craft-libs)) makes the salt of a new file identifier from the browser's `crypto` on `target_arch = "wasm32"`, which includes WASI. There wasm-bindgen's JavaScript imports are stubs that panic, so redaction and sanitizing (which give the file a new identifier) crashed. The patch limits the browser path to non-WASI targets; on WASI the salt comes from the standard library's random keys, which WASI's `random_get` seeds. | 38 | Not upstream. |
| `pdfcraft/automation-open-save-bytes.patch` | PdfCraft's tool layer (`Automation`) opens and saves only through file paths (`doc_open`, `doc_save`), and a WebAssembly build has no file system. The patch adds `open_bytes` and `save_bytes`, in a new file `crates/automation/src/craft_wasm.rs` plus one `mod` line, so every other tool works on a document opened from bytes. | 37 | Not upstream. [PR #4803](https://github.com/storytold/pdfcraft/pull/4803) calls "an open-from-bytes entry in automation" a natural follow-up. Drop this patch once a release has it. |

## When a patch no longer applies

The build stops with `patches/<app>/<name>.patch no longer applies to upstream/<app> at <tag>`. To update it for the new release:

```sh
cd upstream/pdfcraft && git checkout <new tag> && cd ../..
rsync -a --delete --exclude .git upstream/pdfcraft/ /tmp/pdfcraft-a/
cp -R /tmp/pdfcraft-a /tmp/pdfcraft-b
# make the same change in /tmp/pdfcraft-b by hand: add craft_wasm.rs and the `mod craft_wasm;` line
cd /tmp/pdfcraft-a && diff -ruN --label a/crates/automation/src/lib.rs --label b/crates/automation/src/lib.rs \
  crates/automation/src/lib.rs ../pdfcraft-b/crates/automation/src/lib.rs > patch.diff
# then append the new file's diff (diff -uN /dev/null …) and copy patch.diff over the old patch
```

Check it with `git apply --check` in a clean copy of the new release, rebuild, and run the package's tests. Update the table above when the line count or the upstream status changes.
