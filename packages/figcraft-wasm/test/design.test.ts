import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { addFont, commands, Design, initNode } from "../src/node.js";

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const png = (b: Uint8Array) => ({ ok: b[0] === 0x89 && text(b.slice(1, 4)) === "PNG", width: new DataView(b.buffer, b.byteOffset).getUint32(16) });

/** A card: a vertical auto-layout frame with a text and a button-sized rectangle. */
function card() {
  const d = Design.create();
  const { id } = d.execute<{ id: number }>("frame.create", { x: 0, y: 0, width: 360, height: 200, name: "Card" });
  d.execute("layout.add", { ids: [id], direction: "vertical" });
  d.execute("text.create", { text: "Hello", x: 0, y: 0, parent: id });
  d.execute("shape.rectangle", { x: 0, y: 0, width: 120, height: 40, parent: id, name: "Button" });
  return { d, id };
}

beforeAll(() => initNode());

describe("commands", () => {
  it("lists the engine's commands with their params", () => {
    const list = commands();
    expect(list.length).toBeGreaterThan(500);
    expect(list.find((c) => c.id === "inspect.code")?.params).toContain("language");
  });

  it("throws a plain Error for an unknown command", () => {
    const d = Design.create();
    expect(() => d.execute("no.such.command")).toThrow();
    d.close();
  });
});

describe("designing", () => {
  it("lays children out with auto layout and turns it into HTML and CSS", () => {
    const { d, id } = card();
    const { code } = d.execute<{ code: string }>("inspect.code", { id, language: "html" });
    expect(code).toContain("display: flex");
    expect(code).toContain("flex-direction: column");
    expect(code).toContain(">Hello<");
    d.close();
  });

  it("exports PNG at the asked scale, SVG and PDF", () => {
    const { d, id } = card();
    const one = png(d.export("png", { ids: [id] }));
    const two = png(d.export("png", { ids: [id], scale: 2 }));
    expect(one.ok && two.ok).toBe(true);
    expect(two.width).toBe(one.width * 2);
    expect(text(d.export("svg", { ids: [id] }))).toMatch(/^<svg[^>]+width="360"/);
    expect(text(d.export("pdf", { ids: [id] }).slice(0, 5))).toBe("%PDF-");
    d.close();
  });

  it("saves a .figcraft file and opens it again", () => {
    const { d } = card();
    const file = d.save();
    expect(text(file.slice(0, 2))).toBe("PK");
    const again = Design.open(file, "card.figcraft");
    expect(again.execute<{ total: number }>("node.find", { name: "Button" }).total).toBe(1);
    d.close();
    again.close();
  });
});

describe("files from elsewhere", () => {
  const svg = new URL("./fixtures/card.svg", import.meta.url);
  it("opens an SVG as editable layers and exports it again", () => {
    const d = Design.open(new Uint8Array(readFileSync(svg)), "card.svg");
    const found = d.execute<{ total: number }>("node.find", { type: "ELLIPSE" });
    expect(found.total).toBeGreaterThanOrEqual(1);
    expect(png(d.export("png")).ok).toBe(true);
    d.close();
  });
});

describe("fonts", () => {
  const carlito = new URL("../../../upstream/craft-fonts/fonts/carlito/Carlito-Regular.ttf", import.meta.url);
  it.skipIf(!existsSync(carlito))("takes a font from bytes and names its family", () => {
    expect(addFont(new Uint8Array(readFileSync(carlito)))).toContain("Carlito");
  });
});
