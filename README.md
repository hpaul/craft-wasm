# craft-wasm

Headless WebAssembly builds of the open-source [Crafting Apps](https://getartcraft.com/apps) engines, for Node, Convex, Cloudflare Workers and browsers. No UI: open a file, run the engine's commands, save or render.

Unofficial. Based on GridCraft, DeckCraft, FigCraft, WordCraft, PdfCraft and PhotoCraft by the ArtCraft team; not affiliated with them.

| Package | Engine | Reads | Writes | Size (gzip) |
|---|---|---|---|---|
| `gridcraft-wasm` | [GridCraft](https://github.com/storytold/gridcraft) v0.19.1, spreadsheets | xlsx, xls, xlsb, ods, csv, tsv, json | xlsx, csv, tsv, json, html, pdf | 9.6 MB (3.3 MB) |
| `deckcraft-wasm` | [DeckCraft](https://github.com/storytold/deckcraft) v0.19.1, presentations | pptx, potx, ppsx, ppt | pptx, pdf, outline, rtf; slides as png | 19.6 MB (8.7 MB) |
| `figcraft-wasm` | [FigCraft](https://github.com/storytold/figcraft) v0.18.1, interface design | figcraft, fig, sketch, penpot, Figma REST json, svg, png, jpg | figcraft; png, jpg, webp, svg, pdf; code (html, css, react, vue, tailwind, swiftui …) | 21.6 MB (7.6 MB) |
| `wordcraft-wasm` | [WordCraft](https://github.com/storytold/wordcraft) v0.19.1, word processing | docx, dotx, docm, doc, odt, rtf, html, md, txt | docx, pdf, odt, rtf, html, md, txt; pages as png | 26.9 MB (10.2 MB) |
| `pdfcraft-wasm` | [PdfCraft](https://github.com/storytold/pdfcraft) v0.22.0, PDF tools | pdf (encrypted too) | pdf; pages as png; text, form data | 38.0 MB (15.6 MB) |
| `photocraft-wasm` | [PhotoCraft](https://github.com/storytold/photocraft) v0.23.1, photo editing | psd, psb, jpg, png, webp, tif, gif, bmp, svg, kra, xcf, ora, pdn, Affinity, exr | psd, psb, jpg, png, webp, tif, ora; png preview | 24.8 MB (9.2 MB) |

Every package exposes the engine's whole command list, the same one its CLI and MCP server use: `commands()` returns each command with its parameters (GridCraft 385, DeckCraft 331, FigCraft 643, WordCraft 674, PhotoCraft 1009; PdfCraft's 216 tools with their JSON Schemas).

## Use

```ts
import { initNode, Workbook } from "gridcraft-wasm/node";
initNode();
const wb = Workbook.open(bytes, "report.xlsx");            // a password as the third argument if encrypted
wb.execute("cell.set", { cell: "B2", input: "=SUM(B3:B9)" });
const pdf = wb.save("pdf", { range: "A1:F20" });
```

```ts
import { Deck, initNode } from "deckcraft-wasm/node";
initNode();
const deck = Deck.create({ theme: "Nocturne" });
deck.execute("slide.new", { layout: "titleOnly", title: "Q3 results" });
const png = deck.render(0, 2);                             // slide 0 at 2 px per point
const pptx = deck.save("pptx");
```

```ts
import { Design, initNode } from "figcraft-wasm/node";
initNode();
const d = Design.create();
const { id } = d.execute("frame.create", { x: 0, y: 0, width: 360, height: 200, name: "Card" });
d.execute("layout.add", { ids: [id], direction: "vertical" });
const { code } = d.execute("inspect.code", { id, language: "html" });   // auto layout becomes flexbox
const svg = d.export("svg", { ids: [id] });
```

```ts
import { Document, initNode } from "wordcraft-wasm/node";
initNode();
const doc = Document.open(bytes, "letter.docx");
doc.execute("text.insert", { text: "P.S. Bring a water bottle." });
const pdf = doc.save("pdf");
const page1 = doc.render(0, 2);
```

```ts
import { initNode, Pdf } from "pdfcraft-wasm/node";
initNode();
const pdf = Pdf.open(bytes, "slip.pdf");
pdf.execute("form_fill", { values: { parent: "Ana Pop", consent: true } });
pdf.execute("redact_mark", { find: "4821-7736" });
pdf.execute("redact_apply");                               // removed from the file, not covered
const saved = pdf.save();
```

```ts
import { initNode, Photo } from "photocraft-wasm/node";
initNode();
const p = Photo.open(bytes, "IMG_0001.jpg");
p.execute("image.imageSize", { width: 1080 });
p.execute("layer.newAdjustmentLayer.curves", { points: [[0, 0], [64, 56], [192, 204], [255, 255]] });
const jpg = p.save("jpg", { quality: 85 });
const preview = p.render(600);                             // PNG, fit in 600 px
```

PdfCraft's tools take `doc`, filled in with the open document. A tool that makes a new document when given no output path (`page_extract`, `doc_split` …) opens it; save it with `save({ doc: id })`.

Call `close()` on a document when you are done with it. The builds carry only a few fonts (DeckCraft: Inter and BIZ UDPGothic); `addFont(bytes)` in DeckCraft and FigCraft adds the fonts a file names.

Limits come from upstream: GridCraft opens ODS, XLSB and XLS 97 as data (ODS without formulas) and writes none of them; FigCraft's .fig, .sketch and .penpot import is best effort; PhotoCraft's HEIC decoding is an opt-in upstream feature, left out here. A PhotoCraft document needs about 12 bytes per pixel while open, and some filters two to four times that while they run: resize large photos first.

## Files

PdfCraft's tools that take a path (`doc_combine`, `page_insert_file`, `attachment_add`, `out_dir` …) read and write `files`, a store in memory:

```ts
import { files, initNode, Pdf } from "pdfcraft-wasm/node";
initNode();
files.write("/in/a.pdf", a);
files.write("/in/b.pdf", b);
const pdf = Pdf.open(a, "a.pdf");
pdf.execute("doc_combine", { paths: ["/in/a.pdf", "/in/b.pdf"], out: "/out/ab.pdf" });
const ab = files.read("/out/ab.pdf");
```

`files` has `write`, `read`, `list`, `remove` and `exists`, and keeps its files when the engine restarts after a crash. For files somewhere else, give `executeAsync` an async file system (just-bash's `IFileSystem` fits):

```ts
await pdf.executeAsync("doc_split", { out_dir: "parts", every: 1 }, { fs, cwd: "/project" });
```

Where the runtime has JSPI (Node 24, Chrome 137), the engine fetches the files it opens while it runs; elsewhere the paths the params name (`path`, `paths`, `file`, `files`) are loaded first. The files the tool writes go back to `fs`.

## Convex

Import the package's `/convex` entry first, then its `.wasm` file, and pass it to `init`. Convex compiles the file into the bundle.

```ts
"use node";
import { init, Workbook } from "gridcraft-wasm/convex";
import wasm from "../node_modules/gridcraft-wasm/wasm/gridcraft_bg.wasm";
import { action } from "./_generated/server";
import { v } from "convex/values";

init(wasm);

export const total = action({
  args: { file: v.id("_storage") },
  handler: async (ctx, { file }) => {
    const bytes = new Uint8Array(await (await ctx.storage.get(file))!.arrayBuffer());
    const wb = Workbook.open(bytes, "upload.xlsx");
    wb.execute("cell.set", { cell: "Z1", input: "=SUM(A:A)" });
    return wb.save("csv");
  },
});
```

- Use Node actions (`"use node"`, 512 MiB, 2 GiB with `node.defaultMemoryMb`). The default runtime runs all three packages, but its 64 MiB fits only small files.
- The `.wasm` path must be relative: Convex's loader does not resolve package paths (convex 1.51.0).
- The `/convex` entry must come before the `.wasm` import: it adds `Uint8Array.fromBase64`, which Convex's loader needs and Node 24 lacks.
- Add `convex/wasm.d.ts`: `declare module "*.wasm" { const m: WebAssembly.Module; export default m; }`.

[`examples/convex`](examples/convex) runs each package in a Node action, and the first three in the default runtime too. Mind Convex's 230 MB code limit when a project imports several packages.

## Browser

Browsers refuse to start a module this size synchronously, so use `initAsync`:

```ts
import { initAsync, Workbook } from "gridcraft-wasm";
await initAsync(new URL("gridcraft-wasm/gridcraft.wasm", import.meta.url));
```

[`examples/browser`](examples/browser) opens a GridCraft sample, edits cells and shows the result.

## Crashes

A panic in an engine stops its WebAssembly instance. The call throws, the next `create` or `open` starts a fresh instance, and documents from before the crash throw when used. PdfCraft's error includes the panic message.

## Build

The engines are git submodules under `upstream/`, pinned at their releases, with `upstream/craft-fonts` at the commit their release builds embed.

```sh
git submodule update --init
scripts/build.sh gridcraft      # or deckcraft, figcraft, wordcraft, pdfcraft, photocraft → packages/<app>-wasm/wasm
cd packages/gridcraft-wasm
npm install && npm run build && npm test
```

Needs Rust 1.95+ with the `wasm32-unknown-unknown` and `wasm32-wasip1` targets, `wasm-bindgen-cli` at the version in upstream's `Cargo.lock` (0.2.129), `wasm-opt` and `cargo-about` (`cargo install wasm-opt cargo-about --features cargo-about/cli`). Test files come from other programs: `npm run fixtures` in gridcraft-wasm (exceljs, LibreOffice, msoffcrypto-tool), `uvx --with python-pptx python test/make-fixtures.py` in deckcraft-wasm, the same with `python-docx` in wordcraft-wasm and `reportlab pypdf cryptography` in pdfcraft-wasm.

**PdfCraft is built for WASI** (`wasm32-wasip1`, plain C exports, no wasm-bindgen), so its tools can read and write files by path; the package runs it with a WASI written in JavaScript ([browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim)). The other four use wasm-bindgen.

**Two patches, both for PdfCraft:** its tool layer opens and saves only through file paths, so the build applies [`patches/pdfcraft/automation-open-save-bytes.patch`](patches/pdfcraft) (37 lines: `open_bytes` and `save_bytes`) to its copy of the source; and a library it uses (`craft-pdf`) asks the browser for randomness on every WebAssembly target, which panics on WASI, so [`patches/pdfcraft/deps/craft-pdf`](patches/pdfcraft/deps/craft-pdf) limits that to the browser. When a new release breaks one, the build stops and says so; [`patches/README.md`](patches/README.md) explains why each exists and how to update it.

The wrapper crate (`crates/<app>-wasm`) is built inside a copy of the upstream workspace, so every dependency version comes from upstream's own lock file. The build is tuned for size (`opt-level = "s"`, full LTO, `wasm-opt -Oz`) and keeps the function-name section, so a crash's stack trace names Rust functions. The packages share their crash handling, and all but PdfCraft their loader, from `packages/shared`.

## Licence

MIT OR Apache-2.0, the same as upstream. Each package ships upstream's `NOTICE`, `LICENSE-MIT` and `LICENSE-APACHE`, plus `THIRD-PARTY-LICENSES.md` listing every crate compiled into its `.wasm`; the build fails on any licence not accepted in [`licenses/about.toml`](licenses/about.toml). "ArtCraft" and its logo are trademarks of the ArtCraft team and are not used here.
