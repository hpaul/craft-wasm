"use node";
// FigCraft in a Node action: an auto-layout card, as HTML and CSS, PNG and SVG.
import { Design, init } from "figcraft-wasm/convex";
import wasm from "../node_modules/figcraft-wasm/wasm/figcraft_bg.wasm";
import { action } from "./_generated/server";

init(wasm);

export const card = action({
  args: {},
  handler: async () => {
    const t = Date.now();
    const d = Design.create();
    const { id } = d.execute<{ id: number }>("frame.create", { x: 0, y: 0, width: 360, height: 200, name: "Card" });
    d.execute("layout.add", { ids: [id], direction: "vertical" });
    d.execute("text.create", { text: "Hello from Convex", x: 0, y: 0, parent: id });
    const { code } = d.execute<{ code: string }>("inspect.code", { id, language: "html" });
    const png = d.export("png", { ids: [id], scale: 2 });
    const svg = d.export("svg", { ids: [id] });
    d.close();
    return { htmlStart: code.slice(0, 40), png: png.length, svg: svg.length, ms: Date.now() - t };
  },
});
