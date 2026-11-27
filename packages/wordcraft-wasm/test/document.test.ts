import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { commands, Document, initNode } from "../src/node.js";

const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const png = (b: Uint8Array) => ({ ok: b[0] === 0x89 && text(b.slice(1, 4)) === "PNG", width: new DataView(b.buffer, b.byteOffset).getUint32(16) });

beforeAll(() => initNode());

describe("commands", () => {
  it("lists the engine's commands with their params", () => {
    const list = commands();
    expect(list.length).toBeGreaterThan(500);
    expect(list.find((c) => c.id === "text.insert")?.params).toContain("text");
  });

  it("throws a plain Error for an unknown command, and the document keeps working", () => {
    const d = Document.create();
    expect(() => d.execute("no.such.command")).toThrow();
    d.execute("text.insert", { text: "Still here" });
    expect(text(d.save("txt"))).toContain("Still here");
    d.close();
  });
});

describe("writing", () => {
  it("types text, saves DOCX and opens it again", () => {
    const d = Document.create();
    d.execute("text.insert", { text: "Hello from WordCraft\nSecond paragraph", paragraphs: true });
    const docx = d.save("docx");
    expect(text(docx.slice(0, 2))).toBe("PK");
    const again = Document.open(docx, "hello.docx");
    expect(text(again.save("txt"))).toContain("Second paragraph");
    d.close();
    again.close();
  });

  it("writes PDF, ODT, RTF, HTML and Markdown", () => {
    const d = Document.create();
    d.execute("text.insert", { text: "Formats" });
    expect(text(d.save("pdf").slice(0, 5))).toBe("%PDF-");
    expect(text(d.save("odt").slice(0, 2))).toBe("PK");
    expect(text(d.save("rtf"))).toMatch(/^\{\\rtf/);
    expect(text(d.save("html"))).toContain("Formats");
    expect(text(d.save("md"))).toContain("Formats");
    d.close();
  });

  it("renders a page to PNG at the asked scale", () => {
    const d = Document.create();
    d.execute("text.insert", { text: "A page" });
    const one = png(d.render(0, 1));
    const two = png(d.render(0, 2));
    expect(one.ok && two.ok).toBe(true);
    expect(two.width).toBe(one.width * 2);
    expect(() => d.render(5)).toThrow(/no page 6/);
    d.close();
  });
});

describe("a document from python-docx", () => {
  it.skipIf(!existsSync(fixture("python-docx.docx")))("opens with its text, list, table and two pages", () => {
    const d = Document.open(new Uint8Array(readFileSync(fixture("python-docx.docx"))), "letter.docx");
    const txt = text(d.save("txt"));
    for (const s of ["Field trip letter", "A packed lunch", "25 euro for the ticket", "09:15", "consent slip"]) expect(txt).toContain(s);
    expect(d.pageCount()).toBe(2);
    expect(png(d.render(1, 1)).ok).toBe(true);
    const again = Document.open(d.save("docx"), "again.docx");
    expect(again.pageCount()).toBe(2);
    d.close();
    again.close();
  });

  it.skipIf(!existsSync(fixture("password.docx")))("opens an encrypted copy with its password, and refuses a wrong one", () => {
    const bytes = new Uint8Array(readFileSync(fixture("password.docx")));
    expect(() => Document.open(bytes, "password.docx", "wrong")).toThrow();
    const d = Document.open(bytes, "password.docx", "secret");
    expect(text(d.save("txt"))).toContain("Field trip letter");
    d.close();
  });
});
