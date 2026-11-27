// The browser path: initAsync. Its own file, so vitest runs it in a fresh process with no engine loaded.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { initAsync, Workbook } from "../src/index.js";

it("refuses to work before the engine is loaded", () => {
  expect(() => Workbook.create()).toThrow(/init/);
});

it("loads asynchronously from bytes, as a browser does from fetch()", async () => {
  await initAsync(readFileSync(new URL("../wasm/gridcraft_bg.wasm", import.meta.url)));
  const wb = Workbook.create();
  wb.execute("cell.set", { cell: "A1", input: "=2^10" });
  expect(wb.execute<{ values: unknown[][] }>("sheet.read", { range: "A1" }).values).toEqual([[1024]]);
  wb.close();
});
