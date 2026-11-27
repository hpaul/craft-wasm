// Round trip: make a workbook, write a formula, save XLSX, open it again, read the result.
import { commands, initNode, Workbook } from "../../packages/gridcraft-wasm/dist/node.js";

let t = performance.now();
initNode();
console.log(`init ${(performance.now() - t).toFixed(0)} ms, ${commands().length} commands`);

t = performance.now();
const wb = Workbook.create();
wb.execute("cell.set", { cell: "A1", input: "2" });
wb.execute("cell.set", { cell: "A2", input: "3" });
wb.execute("cell.set", { cell: "A3", input: "=SUM(A1:A2)*10" });
const xlsx = wb.save("xlsx");
wb.close();

const again = Workbook.open(xlsx, "test.xlsx");
const csv = new TextDecoder().decode(again.save("csv"));
console.log(`round trip ${(performance.now() - t).toFixed(0)} ms, xlsx ${xlsx.length} bytes`);
console.log(csv.trim());
if (!csv.includes("50")) throw new Error("A3 should be 50");
console.log("ok");
