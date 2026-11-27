import { readFileSync } from "node:fs";
import { init } from "./index.js";

export * from "./index.js";

/** Loads the engine from the package's own .wasm file (Node only). */
export function initNode(): void {
  init(new WebAssembly.Module(readFileSync(new URL("../wasm/photocraft_bg.wasm", import.meta.url))));
}
