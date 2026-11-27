import { readFileSync } from "node:fs";
import { type Files, init } from "./index.js";

export * from "./index.js";

/** Loads the engine from the package's own .wasm file (Node only). */
export function initNode(options: { files?: Files } = {}): void {
  init(new WebAssembly.Module(readFileSync(new URL("../wasm/pdfcraft_bg.wasm", import.meta.url))), options);
}
