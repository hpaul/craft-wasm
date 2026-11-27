// DeckCraft in the default runtime (64 MiB): fine for a small deck; use a Node action for real ones.
import { Deck, init } from "deckcraft-wasm/convex";
import wasm from "../node_modules/deckcraft-wasm/wasm/deckcraft_bg.wasm";
import { action } from "./_generated/server";

init(wasm);

export const make = action({
  args: {},
  handler: async () => {
    const t = Date.now();
    const d = Deck.create();
    d.execute("slide.new", { layout: "titleOnly", title: "From Convex" });
    const png = d.render(0, 1);
    const pptx = d.save("pptx");
    d.close();
    return { png: png.length, pptx: pptx.length, ms: Date.now() - t };
  },
});
