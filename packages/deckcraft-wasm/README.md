# deckcraft-wasm

The headless DeckCraft presentation engine: open PPTX, run its 331 commands, render slides to PNG, save PPTX or PDF. WebAssembly, for Node, Convex, Cloudflare Workers and browsers; no UI.

Unofficial. Based on DeckCraft by the ArtCraft team ([source](https://github.com/storytold/deckcraft)); not affiliated with them. The DeckCraft release inside is in `package.json` (`upstream`) and exported as `UPSTREAM_VERSION`.

```sh
npm install deckcraft-wasm
```

```ts
import { Deck, initNode } from "deckcraft-wasm/node";
initNode();
const deck = Deck.create({ theme: "Nocturne" });
deck.execute("slide.new", { layout: "titleOnly", title: "Q3 results" });
const png = deck.render(0, 2);
const pptx = deck.save("pptx");
```

`commands()` lists every command with its parameters: the same set DeckCraft's CLI and MCP server use.

- **Convex:** `import { init } from "deckcraft-wasm/convex"`, then import the `.wasm` file and pass it to `init`; use a Node action for real files.
- **Browsers:** `await initAsync(new URL("deckcraft-wasm/deckcraft.wasm", import.meta.url))`.

Full guide, the Convex details and how it is built: [github.com/hpaul/craft-wasm](https://github.com/hpaul/craft-wasm).

MIT OR Apache-2.0, as upstream. `THIRD-PARTY-LICENSES.md` lists every crate compiled into the `.wasm`.
