import { beforeAll, describe, expect, it } from "vitest";
import { commands, initNode, Photo, UPSTREAM_VERSION } from "../src/node.js";

const head = (bytes: Uint8Array, n: number) => [...bytes.slice(0, n)];
const ascii = (bytes: Uint8Array, from: number, to: number) => new TextDecoder().decode(bytes.slice(from, to));

/** A photo-like test image made by the engine itself: a two-colour gradient with a disc and noise. */
function scene(width = 1200, height = 900): Photo {
  const p = Photo.create({ width, height, background: "white" });
  p.execute("image.adjustments.gradientMap", { stops: [[0, "#1d3557"], [1, "#e9c46a"]] });
  p.execute("select.rect", { x: width / 4, y: height / 4, width: width / 3, height: height / 3, ellipse: true });
  p.execute("edit.fill", { contents: "color", color: "#c0392b" });
  p.execute("filter.noise.addNoise", { amount: 4 });
  return p;
}

beforeAll(() => initNode());

describe("commands", () => {
  it("lists the engine's 1000 commands with their params, and names the upstream release", () => {
    const list = commands();
    expect(list.length).toBeGreaterThan(900);
    expect(list.find((c) => c.id === "image.imageSize")?.params).toContain("width");
    expect(UPSTREAM_VERSION).toMatch(/^v\d+\.\d+\.\d+/);
  });

  it("throws a plain Error for an unknown command, and the document keeps working", () => {
    const p = Photo.create({ width: 64, height: 64 });
    expect(() => p.execute("no.such.command")).toThrow(/unknown command/);
    expect(p.info().width).toBe(64);
    p.close();
  });

  it("refuses a closed document", () => {
    const p = Photo.create({ width: 8, height: 8 });
    p.close();
    expect(() => p.save("png")).toThrow(/closed/);
  });
});

describe("open and save", () => {
  it("writes every flat and layered format with the right signature", () => {
    const p = scene(320, 240);
    expect(head(p.save("png"), 4)).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(head(p.save("jpg", { quality: 80 }), 3)).toEqual([0xff, 0xd8, 0xff]);
    expect(ascii(p.save("webp", { quality: 80 }), 8, 12)).toBe("WEBP");
    expect(ascii(p.save("psd"), 0, 4)).toBe("8BPS");
    expect(head(p.save("tif"), 2)).toEqual([0x49, 0x49]);
    expect(p.warnings()).toContain("lossy compression");
    p.close();
  });

  it("opens what it saved: a JPEG keeps its size, a PSD keeps its layers", () => {
    const p = scene(400, 300);
    p.execute("layer.newAdjustmentLayer.curves", { points: [[0, 0], [64, 52], [192, 210], [255, 255]] });
    p.execute("type.create", { x: 20, y: 280, text: "Caption", size: 24, color: "#ffffff" });
    const jpg = Photo.open(p.save("jpg", { quality: 90 }), "photo.jpg");
    expect([jpg.info().width, jpg.info().height]).toEqual([400, 300]);
    const layers = (q: Photo) => (q.info() as { layers?: unknown[] }).layers?.length ?? 0;
    const psd = Photo.open(p.save("psd"), "edit.psd");
    expect(layers(psd)).toBe(layers(p));
    expect(layers(psd)).toBeGreaterThanOrEqual(3);
    for (const d of [p, jpg, psd]) d.close();
  });

  it("refuses bytes that are not an image", () => {
    expect(() => Photo.open(new TextEncoder().encode("not an image"), "x.png")).toThrow();
  });
});

describe("editing", () => {
  it("crops, resizes and sharpens for the web, and renders a preview", () => {
    const p = scene(1600, 1200);
    p.execute("image.crop", { x: 320, y: 0, width: 960, height: 1200 });
    p.execute("image.imageSize", { width: 1080 });
    expect([p.info().width, p.info().height]).toEqual([1080, 1350]);
    p.execute("filter.sharpen.unsharpMask", { amount: 250, radius: 0.3 });
    const png = p.render(270);
    const view = new DataView(png.buffer, png.byteOffset);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([216, 270]);
    p.close();
  });

  it("applies adjustments in place and as layers", () => {
    const p = scene(200, 150);
    const before = p.render(0);
    p.execute("image.adjustments.blackWhite", {});
    p.execute("layer.newAdjustmentLayer.vibrance", { vibrance: 20 });
    expect(p.render(0)).not.toEqual(before);
    p.close();
  });
});
