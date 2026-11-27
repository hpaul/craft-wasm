# gridcraft-wasm

The headless GridCraft spreadsheet engine: open XLSX, XLS, ODS or CSV, run its 385 commands (formulas recalculate), save XLSX, CSV, HTML or PDF. WebAssembly, for Node, Convex, Cloudflare Workers and browsers; no UI.

Unofficial. Based on GridCraft by the ArtCraft team ([source](https://github.com/storytold/gridcraft)); not affiliated with them. The GridCraft release inside is in `package.json` (`upstream`) and exported as `UPSTREAM_VERSION`.

```sh
npm install gridcraft-wasm
```

```ts
import { initNode, Workbook } from "gridcraft-wasm/node";
initNode();
const wb = Workbook.open(bytes, "report.xlsx");
wb.execute("cell.set", { cell: "B2", input: "=SUM(B3:B9)" });
const xlsx = wb.save("xlsx");
const pdf = wb.save("pdf", { range: "A1:F20" });
```

`commands()` lists every command with its parameters: the same set GridCraft's CLI and MCP server use.

- **Convex:** `import { init } from "gridcraft-wasm/convex"`, then import the `.wasm` file and pass it to `init`; use a Node action for real files.
- **Browsers:** `await initAsync(new URL("gridcraft-wasm/gridcraft.wasm", import.meta.url))`.

Full guide, the Convex details and how it is built: [github.com/hpaul/craft-wasm](https://github.com/hpaul/craft-wasm).

MIT OR Apache-2.0, as upstream. `THIRD-PARTY-LICENSES.md` lists every crate compiled into the `.wasm`.
