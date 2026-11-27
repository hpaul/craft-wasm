// The browser path: initAsync. Its own file, so vitest runs it in a fresh process with no engine loaded.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { initAsync, Photo } from "../src/index.js";

it("refuses to work before the engine is loaded", () => {
  expect(() => Photo.create()).toThrow(/init/);
});

it("loads asynchronously from bytes, as a browser does from fetch()", async () => {
  await initAsync(readFileSync(new URL("../wasm/photocraft_bg.wasm", import.meta.url)));
  const p = Photo.create({ width: 10, height: 10 });
  expect(p.info().width).toBe(10);
  p.close();
});
