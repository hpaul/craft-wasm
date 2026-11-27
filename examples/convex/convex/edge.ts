// Default Convex runtime (64 MiB, no cold start): the bundler turns the .wasm import into a WebAssembly.Module.
// Convex's .wasm loader takes the path relative to this file and does not look in node_modules
// through package exports (convex 1.51.0), so point at the file itself.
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
