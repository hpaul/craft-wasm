// FigCraft in the default runtime (64 MiB): fine for a small design; use a Node action for real ones.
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
    const png = d.export("png", { ids: [id], scale: 2 });
    d.close();
    return { png: png.length, ms: Date.now() - t };
  },
});
