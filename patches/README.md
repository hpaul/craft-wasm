# Patches to upstream

`scripts/build.sh` applies every `patches/<app>/*.patch` to its copy of the upstream source in `build/<app>`, never to the submodule. Keep this list short: each patch is code we maintain on top of someone else's.

| Patch | Why | Lines | Upstream status |
|---|---|---|---|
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
