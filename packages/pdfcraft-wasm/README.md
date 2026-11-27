# pdfcraft-wasm

The headless PdfCraft PDF tools: open a PDF (encrypted too) and run its 216 tools: extract text, fill forms, redact, rotate, delete and extract pages, protect; render pages to PNG. WebAssembly, for Node, Convex, Cloudflare Workers and browsers; no UI.

Unofficial. Based on PdfCraft by the ArtCraft team ([source](https://github.com/storytold/pdfcraft)); not affiliated with them. The PdfCraft release inside is in `package.json` (`upstream`) and exported as `UPSTREAM_VERSION`.

```sh
npm install pdfcraft-wasm
```

```ts
import { initNode, Pdf } from "pdfcraft-wasm/node";
initNode();
const pdf = Pdf.open(bytes, "slip.pdf");
pdf.execute("form_fill", { values: { parent: "Ana Pop", consent: true } });
pdf.execute("redact_mark", { find: "4821-7736" });
pdf.execute("redact_apply");
const saved = pdf.save();
```

`commands()` lists every command with its parameters: the same set PdfCraft's CLI and MCP server use.

- **Files:** tools that take a path (`doc_combine`, `page_insert_file`, `out_dir` …) read and write `files`, a store in memory (`files.write(path, bytes)`, `files.read(path)`). `executeAsync(tool, params, { fs })` works on an async file system instead, such as just-bash's.
- **Convex:** `import { init } from "pdfcraft-wasm/convex"`, then import the `.wasm` file and pass it to `init`; use a Node action for real files.
- **Browsers:** `await initAsync(new URL("pdfcraft-wasm/pdfcraft.wasm", import.meta.url))`.

Full guide, the Convex details and how it is built: [github.com/hpaul/craft-wasm](https://github.com/hpaul/craft-wasm).

MIT OR Apache-2.0, as upstream. `THIRD-PARTY-LICENSES.md` lists every crate compiled into the `.wasm`.
