import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { addFont, commands, Deck, initNode } from "../src/node.js";

type Inspect = { slides: { title?: string | null; [k: string]: unknown }[]; [k: string]: unknown };
const fixture = new URL("./fixtures/python-pptx.pptx", import.meta.url);
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const png = (b: Uint8Array) => ({ ok: b[0] === 0x89 && text(b.slice(1, 4)) === "PNG", width: new DataView(b.buffer, b.byteOffset).getUint32(16), height: new DataView(b.buffer, b.byteOffset).getUint32(20) });
const titles = (d: Deck) => d.execute<Inspect>("document.inspect").slides.map((s) => s.title);

beforeAll(() => initNode());

describe("commands", () => {
  it("lists the engine's commands with their params", () => {
    const list = commands();
    expect(list.length).toBeGreaterThan(200);
    expect(list.find((c) => c.id === "slide.new")?.params).toContain("layout");
  });

  it("throws a plain Error for an unknown command, and the deck keeps working", () => {
    const d = Deck.create();
    expect(() => d.execute("no.such.command")).toThrow();
    d.execute("slide.new", { layout: "titleOnly", title: "Still here" });
    expect(titles(d)).toContain("Still here");
    d.close();
  });
});

describe("making a deck", () => {
  it("adds slides, saves PPTX and opens it again", () => {
    const d = Deck.create({ theme: "Nocturne" });
    d.execute("slide.new", { layout: "titleOnly", title: "Q3 results" });
    d.execute("shape.insert", { preset: "roundRect", rect: [100, 100, 240, 120], text: "Hello" });
    const pptx = d.save("pptx");
    expect(text(pptx.slice(0, 2))).toBe("PK");
    const again = Deck.open(pptx, "q3.pptx");
    expect(titles(again)).toContain("Q3 results");
    d.close();
    again.close();
  });

  it("renders a slide to PNG at the asked scale", () => {
    const d = Deck.create();
    d.execute("slide.new", { layout: "titleOnly", title: "Picture" });
    const one = png(d.render(0, 1));
    const two = png(d.render(0, 2));
    expect(one.ok && two.ok).toBe(true);
    expect(two.width).toBe(one.width * 2);
    d.close();
  });

  it("writes PDF and the text outline", () => {
    const d = Deck.create();
    d.execute("slide.new", { layout: "titleOnly", title: "Outline me" });
    expect(text(d.save("pdf").slice(0, 5))).toBe("%PDF-");
    expect(text(d.save("outline"))).toContain("Outline me");
    d.close();
  });
});

describe("a deck from python-pptx", () => {
  it.skipIf(!existsSync(fixture))("opens, keeps its slides and text, renders and saves", () => {
    const d = Deck.open(new Uint8Array(readFileSync(fixture)), "python-pptx.pptx");
    expect(titles(d)).toEqual(["Quarterly review", "Highlights", "Numbers"]);
    const outline = text(d.save("outline"));
    for (const s of ["Revenue up 12%", "Churn down to 3%"]) expect(outline).toContain(s);
    for (let i = 0; i < 3; i++) expect(png(d.render(i, 1)).ok).toBe(true);
    const again = Deck.open(d.save("pptx"), "again.pptx");
    expect(titles(again)).toEqual(["Quarterly review", "Highlights", "Numbers"]);
    d.close();
    again.close();
  });
});

describe("fonts", () => {
  const carlito = new URL("../../../upstream/craft-fonts/fonts/carlito/Carlito-Regular.ttf", import.meta.url);
  it.skipIf(!existsSync(carlito))("takes a font from bytes", () => {
    expect(() => addFont(new Uint8Array(readFileSync(carlito)))).not.toThrow();
  });
});
