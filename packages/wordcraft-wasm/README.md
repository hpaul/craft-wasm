# wordcraft-wasm

The headless WordCraft word-processing engine: open DOCX, ODT or RTF, run its 674 commands, render pages to PNG, save DOCX, PDF, ODT, HTML or Markdown. WebAssembly, for Node, Convex, Cloudflare Workers and browsers; no UI.

Unofficial. Based on WordCraft by the ArtCraft team ([source](https://github.com/storytold/wordcraft)); not affiliated with them. The WordCraft release inside is in `package.json` (`upstream`) and exported as `UPSTREAM_VERSION`.

```sh
npm install wordcraft-wasm
```

```ts
import { Document, initNode } from "wordcraft-wasm/node";
initNode();
const doc = Document.open(bytes, "letter.docx");
doc.execute("text.insert", { text: "P.S. Bring a water bottle." });
const pdf = doc.save("pdf");
const page1 = doc.render(0, 2);
```

`commands()` lists every command with its parameters: the same set WordCraft's CLI and MCP server use.

- **Convex:** `import { init } from "wordcraft-wasm/convex"`, then import the `.wasm` file and pass it to `init`; use a Node action for real files.
- **Browsers:** `await initAsync(new URL("wordcraft-wasm/wordcraft.wasm", import.meta.url))`.

Full guide, the Convex details and how it is built: [github.com/hpaul/craft-wasm](https://github.com/hpaul/craft-wasm).

MIT OR Apache-2.0, as upstream. `THIRD-PARTY-LICENSES.md` lists every crate compiled into the `.wasm`.
