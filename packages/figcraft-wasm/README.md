# figcraft-wasm

The headless FigCraft interface design engine: frames, auto layout, components; open .figcraft, .fig, .sketch, .penpot or SVG, run its 643 commands, export PNG, SVG, PDF or code (HTML, CSS, React …). WebAssembly, for Node, Convex, Cloudflare Workers and browsers; no UI.

Unofficial. Based on FigCraft by the ArtCraft team ([source](https://github.com/storytold/figcraft)); not affiliated with them. The FigCraft release inside is in `package.json` (`upstream`) and exported as `UPSTREAM_VERSION`.

```sh
npm install figcraft-wasm
```

```ts
import { Design, initNode } from "figcraft-wasm/node";
initNode();
const d = Design.create();
const { id } = d.execute("frame.create", { x: 0, y: 0, width: 360, height: 200, name: "Card" });
d.execute("layout.add", { ids: [id], direction: "vertical" });
const { code } = d.execute("inspect.code", { id, language: "html" });
const svg = d.export("svg", { ids: [id] });
```

`commands()` lists every command with its parameters: the same set FigCraft's CLI and MCP server use.

- **Convex:** `import { init } from "figcraft-wasm/convex"`, then import the `.wasm` file and pass it to `init`; use a Node action for real files.
- **Browsers:** `await initAsync(new URL("figcraft-wasm/figcraft.wasm", import.meta.url))`.

Full guide, the Convex details and how it is built: [github.com/hpaul/craft-wasm](https://github.com/hpaul/craft-wasm).

MIT OR Apache-2.0, as upstream. `THIRD-PARTY-LICENSES.md` lists every crate compiled into the `.wasm`.
