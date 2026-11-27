"use node";
// WordCraft in a Node action: write a letter, render page 1, save DOCX and PDF.
import { Document, init } from "wordcraft-wasm/convex";
import wasm from "../node_modules/wordcraft-wasm/wasm/wordcraft_bg.wasm";
import { action } from "./_generated/server";

init(wasm);

export const letter = action({
  args: {},
  handler: async () => {
    const t = Date.now();
    const d = Document.create();
    d.execute("text.insert", { text: "Dear parents,\nThe trip is on Friday.", paragraphs: true });
    const png = d.render(0, 1);
    const docx = d.save("docx");
    const pdf = d.save("pdf");
    d.close();
    return { png: png.length, docx: docx.length, pdf: pdf.length, ms: Date.now() - t };
  },
});
