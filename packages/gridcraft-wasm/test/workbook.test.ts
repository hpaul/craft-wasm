import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { commands, initNode, Workbook } from "../src/node.js";

const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);
const read = (wb: Workbook, range: string, formatted = false) => (wb.execute<{ values: unknown[][] }>("sheet.read", { range, formatted })).values;
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

beforeAll(() => initNode());

describe("commands", () => {
  it("lists the engine's commands with their params", () => {
    const list = commands();
    expect(list.length).toBeGreaterThan(300);
    expect(list.find((c) => c.id === "cell.set")?.params).toContain("input");
  });

  it("throws a plain Error for an unknown command or bad params, and the workbook keeps working", () => {
    const wb = Workbook.create();
    expect(() => wb.execute("no.such.command")).toThrow(/unknown command/);
    expect(() => wb.execute("cell.set", { cell: "not a cell", input: "1" })).toThrow();
    wb.execute("cell.set", { cell: "A1", input: "=6*7" });
    expect(read(wb, "A1")).toEqual([[42]]);
    wb.close();
  });

  it("refuses a closed workbook", () => {
    const wb = Workbook.create();
    wb.close();
    expect(() => wb.save()).toThrow(/closed/);
  });
});

describe("formulas", () => {
  it("recalculates dependents, dynamic arrays and LAMBDA", () => {
    const wb = Workbook.create();
    wb.execute("cell.set", { cell: "A1", input: "2" });
    wb.execute("cell.set", { cell: "A2", input: "=A1*10" });
    wb.execute("cell.set", { cell: "A3", input: "=A2+1" });
    wb.execute("cell.set", { cell: "A1", input: "5" });
    expect(read(wb, "A2:A3")).toEqual([[50], [51]]);
    wb.execute("cell.set", { cell: "C1", input: "=SEQUENCE(3)" });
    expect(read(wb, "C1:C3")).toEqual([[1], [2], [3]]);
    wb.execute("cell.set", { cell: "D1", input: "=LAMBDA(x,x*x)(9)" });
    expect(read(wb, "D1")).toEqual([[81]]);
    wb.close();
  });
});

describe("saving", () => {
  const wb = () => {
    const w = Workbook.create();
    w.execute("cell.set", { cell: "A1", input: "Name" });
    w.execute("cell.set", { cell: "B1", input: "=1+1" });
    return w;
  };

  it("writes every format with the right signature", () => {
    const w = wb();
    expect(text(w.save("xlsx").slice(0, 2))).toBe("PK");
    expect(text(w.save("csv"))).toContain("Name,2");
    expect(text(w.save("tsv"))).toContain("Name\t2");
    expect(JSON.parse(text(w.save("json")))).toBeTruthy();
    expect(text(w.save("html"))).toContain("<table");
    expect(text(w.save("pdf").slice(0, 5))).toBe("%PDF-");
    w.close();
  });

  it("passes print options to PDF", () => {
    const w = wb();
    for (let r = 1; r <= 300; r++) w.execute("cell.set", { cell: `A${r}`, input: String(r) });
    const all = w.save("pdf");
    const part = w.save("pdf", { range: "A1:A5" });
    expect(part.length).toBeLessThan(all.length);
    w.close();
  });
});

describe("GridCraft's own samples survive a round trip", () => {
  for (const sample of ["budget", "sales", "grades"]) {
    it(sample, () => {
      const a = Workbook.create();
      a.execute("file.new", { sample });
      const before = a.execute<{ values: unknown[][]; range: string }>("sheet.read", { formatted: true });
      const b = Workbook.open(a.save("xlsx"), `${sample}.xlsx`);
      const after = b.execute<{ values: unknown[][]; range: string }>("sheet.read", { formatted: true });
      expect(after.range).toBe(before.range);
      expect(after.values).toEqual(before.values);
      a.close();
      b.close();
    });
  }
});

describe("files written by other programs", () => {
  // Expected values come from the inputs in make-fixtures.mjs: 3*4.5, 10*1.2, 1*39.99.
  const cases: [string, string][] = [
    ["exceljs.xlsx", "exceljs"],
    ["libreoffice.xlsx", "LibreOffice"],
    ["libreoffice.xls", "LibreOffice (XLS 97)"],
  ];
  for (const [file, by] of cases) {
    it.skipIf(!existsSync(fixture(file)))(`opens ${file} from ${by} and calculates its formulas`, () => {
      const wb = Workbook.open(new Uint8Array(readFileSync(fixture(file))), file);
      const v = read(wb, "A1:E6");
      expect(v[0]).toEqual(["Item", "Qty", "Price", "Due", "Line total"]);
      expect(v[2][0]).toBe("Pen");
      expect(Number(v[5][4])).toBeCloseTo(13.5 + 12 + 39.99, 6);
      // Change an input: the total follows.
      wb.execute("cell.set", { cell: "B3", input: "20" });
      expect(Number(read(wb, "E6")[0][0])).toBeCloseTo(13.5 + 24 + 39.99, 6);
      // And it saves back to XLSX and opens again with the new value.
      const again = Workbook.open(wb.save("xlsx"), "again.xlsx");
      expect(Number(read(again, "E6")[0][0])).toBeCloseTo(13.5 + 24 + 39.99, 6);
      wb.close();
      again.close();
    });
  }

  it.skipIf(!existsSync(fixture("exceljs.xlsx")))("reads the second sheet's lookups", () => {
    const wb = Workbook.open(new Uint8Array(readFileSync(fixture("exceljs.xlsx"))), "exceljs.xlsx");
    wb.execute("sheet.activate", { sheet: "Lookup" });
    expect(read(wb, "B1")).toEqual([[1.2]]);
    expect(read(wb, "A2")).toEqual([["Notebook, Pen, Desk lamp"]]);
    wb.close();
  });

  it.skipIf(!existsSync(fixture("password.xlsx")))("opens an encrypted file with its password, and refuses a wrong one", () => {
    const bytes = new Uint8Array(readFileSync(fixture("password.xlsx")));
    expect(() => Workbook.open(bytes, "password.xlsx", "wrong")).toThrow();
    const wb = Workbook.open(bytes, "password.xlsx", "secret");
    expect(read(wb, "A3")).toEqual([["Pen"]]);
    wb.close();
  });

  // Upstream imports ODS as data: saved values, no formulas (docs/ods-import.md).
  it.skipIf(!existsSync(fixture("libreoffice.ods")))("imports ODS values, without formulas", () => {
    const wb = Workbook.open(new Uint8Array(readFileSync(fixture("libreoffice.ods"))), "libreoffice.ods");
    expect(read(wb, "A3")).toEqual([["Pen"]]);
    expect(Number(read(wb, "E6")[0][0])).toBeCloseTo(13.5 + 12 + 39.99, 6);
    expect(wb.execute<{ formula: string | null }>("cell.get", { cell: "E6" }).formula).toBeNull();
    wb.close();
  });

  it("rejects a broken XLSX with a clear message, and reads plain text as text", () => {
    expect(() => Workbook.open(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4]), "x.xlsx")).toThrow(/not a valid zip/);
    const wb = Workbook.open(new TextEncoder().encode("just text"), "x.xlsx");
    expect(read(wb, "A1")).toEqual([["just text"]]);
    wb.close();
  });
});

describe("speed", () => {
  it("fills and recalculates 10,000 formula rows", () => {
    const wb = Workbook.create();
    let t = performance.now();
    // Column A counts 1..10000; column B multiplies by the rate in D1, so one edit touches 10,000 formulas.
    wb.execute("cell.set", { cell: "D1", input: "1" });
    wb.execute("cell.set", { cell: "A1", input: "1" });
    wb.execute("edit.fillSeries", { range: "A1:A10000", type: "linear", step: 1 });
    wb.execute("cell.set", { cell: "B1", input: "=A1*$D$1" });
    wb.execute("edit.fillDown", { range: "B1:B10000" });
    const fill = performance.now() - t;
    t = performance.now();
    wb.execute("cell.set", { cell: "D1", input: "3" });
    const recalc = performance.now() - t;
    t = performance.now();
    const xlsx = wb.save("xlsx");
    const save = performance.now() - t;
    console.log(`10k rows: fill ${fill.toFixed(0)} ms, edit+recalc ${recalc.toFixed(1)} ms, save ${save.toFixed(0)} ms, ${xlsx.length} bytes`);
    expect(read(wb, "B10000")).toEqual([[30000]]);
    wb.close();
  });
});
