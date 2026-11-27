# Changelog

Each package has its own version ([semver](https://semver.org) for this wrapper). The upstream release inside is in its `package.json` (`upstream`) and exported as `UPSTREAM_VERSION`. A new upstream release is a minor version (0.2.0); a fix in the wrapper alone is a patch (0.1.1).

## photocraft-wasm 0.1.0 (2026-11-27)

First release: the PhotoCraft photo editor, v0.23.1.

- `Photo.create(options)` and `Photo.open(bytes, name, options)`; `execute(command, params)` over the engine's 1009 commands; `save(format, { quality, lossless, tiffLayers })` for psd, psb, jpg, png, webp, tif, ora, pcraft, gif, bmp; `render(maxSide)` for a PNG preview; `info()`, `warnings()`, `commands()`, `close()`.
- Built on PhotoCraft's engine, file formats and CPU compositor only (no UI, no GPU, no MCP server), from its byte-level open and export, so no patch to upstream.
- HEIC/HEIF decoding is not included (an opt-in upstream feature).
- 24.8 MB (9.2 MB gzip).

## pdfcraft-wasm 0.2.0 (2026-11-27)

PdfCraft's tools that read and write files now work.

- Built for WASI (`wasm32-wasip1`) with plain C exports instead of wasm-bindgen, and run with a WASI written in JavaScript ([browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim) 0.4.2, a new dependency).
- `files`: a store in memory that the tools see as `/`, with `write`, `read`, `list`, `remove` and `exists`; it survives a crash and restart. `init(module, { files })` takes your own.
- `doc_combine`, `page_insert_file`, `attachment_add`, `doc_batch` and `out_dir` in `page_extract` and `doc_split` work on it; `execute(tool, params, { cwd })` resolves relative paths.
- `executeAsync(tool, params, { fs, cwd })` works on an async file system (just-bash's `IFileSystem` shape): with JSPI the engine fetches what it opens; without, the paths the params name are loaded first. What the tool writes goes back to `fs`.
- A crash's error includes the panic message.
- A second build patch, to `craft-pdf`: it asked the browser for randomness on every WebAssembly target, which panics on WASI (redaction and sanitizing hit it).
- Same API otherwise; the `.wasm` file keeps its name, so Convex imports stay the same.
- 38.0 MB (15.6 MB gzip), from 37.9 MB (15.6 MB).

## 0.1.0 (2026-11-27)

First release of all five packages.

| Package | Upstream inside | Size (gzip) |
|---|---|---|
| `gridcraft-wasm` | GridCraft v0.19.1 | 9.6 MB (3.3 MB) |
| `deckcraft-wasm` | DeckCraft v0.19.1 | 19.6 MB (8.7 MB) |
| `figcraft-wasm` | FigCraft v0.18.1 | 21.6 MB (7.6 MB) |
| `wordcraft-wasm` | WordCraft v0.19.1 | 26.9 MB (10.2 MB) |
| `pdfcraft-wasm` | PdfCraft v0.22.0 | 37.9 MB (15.6 MB) |

- One API shape in every package: `open` or `create`, `execute(command, params)` over the engine's own command list, `save`, `render` or `export`, `commands()`, `close()`.
- Runs in Node (`/node`), Convex in both runtimes (`/convex`), Cloudflare Workers and browsers (`initAsync`).
- Each engine is built from its upstream git submodule at the release tag, with the craft-fonts commit that release embeds, and upstream's own `Cargo.lock`.
- PdfCraft needs a 37-line build-time patch so its tools open and save from bytes ([patches/README.md](patches/README.md)). Tools that read a second file from a path (`doc_combine`, `page_insert_file`) don't work.
- Built for size (`opt-level = "s"`, full LTO, `wasm-opt -Oz`), keeping function names for readable crash traces.
- Each package ships upstream's `NOTICE` and licences, and `THIRD-PARTY-LICENSES.md` for every crate in its `.wasm`.
