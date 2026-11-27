# craft-wasm

Headless WebAssembly builds of the open-source [Crafting Apps](https://getartcraft.com/apps) engines, for Node, Convex, Cloudflare Workers and browsers. No UI: open a file, run commands, save.

Unofficial. Based on GridCraft by the ArtCraft team; not affiliated with them.

| Package | Engine | Upstream tag | Size |
|---|---|---|---|
| `gridcraft-wasm` | [GridCraft](https://github.com/storytold/gridcraft): spreadsheets | v0.19.1 | 8.2 MB (3.2 MB gzip) |

## Use

```ts
import { initNode, Workbook } from "gridcraft-wasm/node";

initNode();
const wb = Workbook.open(bytes, "report.xlsx");   // xlsx, xls, xlsb, ods, csv, tsv, json; add a password if encrypted
wb.execute("cell.set", { cell: "B2", input: "=SUM(B3:B9)" });
const xlsx = wb.save();                           // Uint8Array; also "csv", "tsv", "json", "html", "pdf"
wb.close();
```

`commands()` lists all 385 commands with their parameters: the same set the GridCraft CLI and MCP server use. `sheet.read` returns cell values, `cell.get` one cell's formula and style.

Limits come from upstream: ODS, XLSB and XLS 97 open as data (ODS without formulas), and nothing is written back to those formats.

## Convex

Import `gridcraft-wasm/convex` first, then the `.wasm` file, and pass it to `init`. Convex compiles the file into the bundle, in both runtimes.

```ts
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

- The `.wasm` path must be relative: Convex's loader does not resolve package paths (convex 1.51.0).
- `gridcraft-wasm/convex` must come before the `.wasm` import in `"use node"` files: it adds `Uint8Array.fromBase64`, which Convex's loader needs and Node 24 lacks.
- Add `convex/wasm.d.ts`: `declare module "*.wasm" { const m: WebAssembly.Module; export default m; }`.
- The default runtime has 64 MiB of memory; for large files use a Node action (512 MiB, 2 GiB with `node.defaultMemoryMb`).

[`examples/convex`](examples/convex) runs both runtimes.

## Browser

Browsers refuse to start a module this size synchronously, so use `initAsync`:

```ts
import { initAsync, Workbook } from "gridcraft-wasm";
await initAsync(new URL("gridcraft-wasm/gridcraft.wasm", import.meta.url));
```

[`examples/browser`](examples/browser) opens a sample, edits cells and shows the result.

## Crashes

A panic in the engine stops the WebAssembly instance. The call throws, the next `create` or `open` starts a fresh instance, and workbooks from before the crash throw when used.

## Build

Needs Rust 1.95+ with the `wasm32-unknown-unknown` target, `wasm-bindgen-cli` at the version in upstream's `Cargo.lock` (0.2.129), `wasm-opt` and `cargo-about` (`cargo install wasm-opt cargo-about --features cargo-about/cli`).

```sh
scripts/build.sh gridcraft      # upstream at the tag in upstream.txt → packages/gridcraft-wasm/wasm
cd packages/gridcraft-wasm
npm install && npm run build
npm run fixtures                # test files from exceljs and LibreOffice (needs soffice, uvx)
npm test
```

The wrapper crate is built inside the upstream workspace, so every dependency version comes from upstream's own lock file. The build is tuned for size (`opt-level = "s"`, full LTO, `wasm-opt -Oz`).

## Licence

MIT OR Apache-2.0, the same as upstream. Each package ships upstream's `NOTICE`, `LICENSE-MIT` and `LICENSE-APACHE`, plus `THIRD-PARTY-LICENSES.md` listing every crate compiled into the `.wasm`. "ArtCraft" and its logo are trademarks of the ArtCraft team and are not used here.
