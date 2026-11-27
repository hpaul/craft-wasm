import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { commands, initNode, Pdf } from "../src/node.js";

const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);
const form = () => Pdf.open(new Uint8Array(readFileSync(fixture("reportlab-form.pdf"))), "form.pdf");
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);
const png = (b: Uint8Array) => ({ ok: b[0] === 0x89 && text(b.slice(1, 4)) === "PNG", width: new DataView(b.buffer, b.byteOffset).getUint32(16) });
type Extract = { pages: { page: number; text: string }[] };
const pageText = (p: Pdf, page = 1) => p.execute<Extract>("text_extract", { pages: [page] }).pages[0].text;

beforeAll(() => initNode());

describe("tools", () => {
  it("lists PdfCraft's tools with their JSON Schemas", () => {
    const list = commands();
    expect(list.length).toBeGreaterThan(200);
    expect(list.find((t) => t.id === "form_fill")?.input_schema).toMatchObject({ required: ["doc", "values"] });
  });

  it("passes this document only to tools that take one, and reports bad params", () => {
    const p = form();
    expect(p.execute<unknown[]>("doc_list")).toBeTruthy();
    expect(() => p.execute("page_delete", { pages: [99] })).toThrow();
    expect(() => p.execute("no_such_tool")).toThrow();
    p.close();
  });
});

describe("a PDF from reportlab", () => {
  it("reads its text on both pages", () => {
    const p = form();
    const { pages } = p.execute<Extract>("text_extract");
    expect(pages.map((x) => x.page)).toEqual([1, 2]);
    expect(pages[0].text).toContain("Consent slip");
    expect(pages[1].text).toContain("what to bring");
    p.close();
  });

  it("fills its form, and the values survive a save", () => {
    const p = form();
    p.execute("form_fill", { values: { parent: "Ana Pop", consent: true } });
    const again = Pdf.open(p.save(), "filled.pdf");
    const { fields } = again.execute<{ fields: { name: string; value: unknown }[] }>("form_fields");
    expect(fields.find((f) => f.name === "parent")?.value).toBe("Ana Pop");
    p.close();
    again.close();
  });

  it("redacts text for good: it is gone from the saved bytes, not just covered", () => {
    const p = form();
    p.execute("redact_mark", { find: "4821-7736" });
    p.execute("redact_apply");
    const saved = p.save();
    const again = Pdf.open(saved, "redacted.pdf");
    expect(pageText(again)).not.toContain("4821-7736");
    expect(pageText(again)).toContain("Science museum trip");
    expect(text(saved)).not.toContain("4821-7736");
    p.close();
    again.close();
  });

  it("rotates and deletes pages", () => {
    const p = form();
    p.execute("page_rotate", { degrees: 90, pages: [1] });
    p.execute("page_delete", { pages: [2] });
    const again = Pdf.open(p.save({ full: true }), "edited.pdf");
    expect(again.execute<{ document: { pages: number } }>("doc_info").document.pages).toBe(1);
    p.close();
    again.close();
  });

  it("opens a tool's result as a new document, which saves on its own", () => {
    const p = form();
    const { document } = p.execute<{ document: { doc: number; pages: number } }>("page_extract", { pages: [2] });
    expect(document.pages).toBe(1);
    const part = Pdf.open(p.save({ doc: document.doc, full: true }), "page2.pdf");
    expect(pageText(part)).toContain("what to bring");
    p.close();
    part.close();
  });

  it("renders a page to PNG at the asked scale", () => {
    const p = form();
    const one = png(p.render(0, 1));
    const two = png(p.render(0, 2));
    expect(one.ok && two.ok).toBe(true);
    // A4 is 595.27 pt wide, so each scale rounds on its own (596 and 1191 px).
    expect(Math.abs(two.width - one.width * 2)).toBeLessThanOrEqual(1);
    p.close();
  });
});

describe("encryption", () => {
  it.skipIf(!existsSync(fixture("password.pdf")))("opens an AES-256 PDF with its password, and refuses a wrong one", () => {
    const bytes = new Uint8Array(readFileSync(fixture("password.pdf")));
    expect(() => Pdf.open(bytes, "password.pdf", "wrong")).toThrow();
    const p = Pdf.open(bytes, "password.pdf", "secret");
    expect(pageText(p)).toContain("Consent slip");
    p.close();
  });

  it("protects a PDF with a password", () => {
    const p = form();
    p.execute("doc_protect", { open_password: "pw-2026" });
    const saved = p.save({ full: true });
    expect(() => Pdf.open(saved, "locked.pdf")).toThrow();
    const back = Pdf.open(saved, "locked.pdf", "pw-2026");
    expect(pageText(back)).toContain("Consent slip");
    p.close();
    back.close();
  });
});
