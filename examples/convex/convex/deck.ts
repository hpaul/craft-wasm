"use node";
// DeckCraft in a Node action: make a slide, render it, save PPTX and PDF.
import { Deck, init } from "deckcraft-wasm/convex";
import wasm from "../node_modules/deckcraft-wasm/wasm/deckcraft_bg.wasm";
import { action } from "./_generated/server";

init(wasm);

export const make = action({
  args: {},
  handler: async () => {
    const t = Date.now();
    const d = Deck.create({ theme: "Nocturne" });
    d.execute("slide.new", { layout: "titleOnly", title: "From Convex" });
    const png = d.render(0, 1);
    const pptx = d.save("pptx");
    const pdf = d.save("pdf");
    d.close();
    return { png: png.length, pptx: pptx.length, pdf: pdf.length, ms: Date.now() - t };
  },
});
