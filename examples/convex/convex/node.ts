"use node";
// Node runtime (512 MiB): the recommended place for real files. Convex uploads only the bundle,
// so the .wasm is imported (the bundler compiles it into the bundle), not read from disk.
// The /convex entry must come before the .wasm import (it patches a Convex loader gap in Node).
import { init, Workbook } from "gridcraft-wasm/convex";
import wasm from "../node_modules/gridcraft-wasm/wasm/gridcraft_bg.wasm";
import { action } from "./_generated/server";

init(wasm);

export const roundTrip = action({
  args: {},
  handler: async () => {
    const t = Date.now();
    const wb = Workbook.create();
    wb.execute("cell.set", { cell: "A1", input: "2" });
    wb.execute("cell.set", { cell: "A2", input: "3" });
    wb.execute("cell.set", { cell: "A3", input: "=SUM(A1:A2)*10" });
    const back = Workbook.open(wb.save("xlsx"), "t.xlsx");
    const pdf = back.save("pdf");
    return { csv: new TextDecoder().decode(back.save("csv")).trim(), pdfBytes: pdf.length, ms: Date.now() - t };
  },
});
