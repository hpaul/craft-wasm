// Writes test workbooks with programs other than GridCraft: exceljs writes the source XLSX,
// LibreOffice converts it to its own XLSX, ODS and XLS, and a password-protected XLSX.
// Run: node test/make-fixtures.mjs (needs `soffice` on PATH). Output: test/fixtures/.
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync, existsSync, rmSync } from "node:fs";
import ExcelJS from "exceljs";

const dir = new URL("./fixtures/", import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const wb = new ExcelJS.Workbook();
wb.creator = "craft-wasm tests";
const s = wb.addWorksheet("Orders");
s.columns = [
  { header: "Item", key: "item", width: 18 },
  { header: "Qty", key: "qty", width: 8 },
  { header: "Price", key: "price", width: 10, style: { numFmt: "#,##0.00" } },
  { header: "Due", key: "due", width: 12, style: { numFmt: "yyyy-mm-dd" } },
];
s.addRow({ item: "Notebook", qty: 3, price: 4.5, due: new Date(Date.UTC(2026, 11, 1)) });
s.addRow({ item: "Pen", qty: 10, price: 1.2, due: new Date(Date.UTC(2026, 11, 2)) });
s.addRow({ item: "Desk lamp", qty: 1, price: 39.99, due: new Date(Date.UTC(2026, 11, 3)) });
// Formulas with no cached results: the engine has to calculate them itself.
s.getCell("E1").value = "Line total";
for (const r of [2, 3, 4]) s.getCell(`E${r}`).value = { formula: `B${r}*C${r}` };
s.getCell("D6").value = "Total";
s.getCell("E6").value = { formula: "SUM(E2:E4)" };
s.getRow(1).font = { bold: true };
s.mergeCells("A8:C8");
s.getCell("A8").value = "Merged note";
const t = wb.addWorksheet("Lookup");
t.getCell("A1").value = "Pen";
t.getCell("B1").value = { formula: 'VLOOKUP(A1,Orders!A2:C4,3,FALSE)' };
t.getCell("A2").value = { formula: 'TEXTJOIN(", ",TRUE,Orders!A2:A4)' };
await wb.xlsx.writeFile(`${dir}exceljs.xlsx`);

const soffice = (args) => execFileSync("soffice", ["--headless", "--norestore", ...args], { stdio: "pipe" });
const convert = (filter, ext, out) => {
  const tmp = `${dir}lo-tmp/`;
  rmSync(tmp, { recursive: true, force: true });
  soffice(["--convert-to", filter, "--outdir", tmp, `${dir}exceljs.xlsx`]);
  renameSync(`${tmp}exceljs.${ext}`, `${dir}${out}`);
  rmSync(tmp, { recursive: true, force: true });
};
convert("xlsx:Calc Office Open XML", "xlsx", "libreoffice.xlsx");
convert("ods", "ods", "libreoffice.ods");
convert("xls:MS Excel 97", "xls", "libreoffice.xls");
// LibreOffice's command-line conversion does not encrypt, so msoffcrypto-tool does (through uvx).
try {
  rmSync(`${dir}password.xlsx`, { force: true });
  execFileSync("uvx", ["--from", "msoffcrypto-tool", "msoffcrypto-tool", "-e", "-p", "secret", `${dir}exceljs.xlsx`, `${dir}password.xlsx`], { stdio: "pipe" });
} catch (e) {
  console.warn("password fixture not made (needs uvx):", e.message);
}
console.log("fixtures:", ["exceljs.xlsx", "libreoffice.xlsx", "libreoffice.ods", "libreoffice.xls", "password.xlsx"].filter((f) => existsSync(dir + f)).join(", "));
