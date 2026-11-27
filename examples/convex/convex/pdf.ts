"use node";
// PdfCraft in a Node action: a PDF made by WordCraft is opened, read, redacted and saved.
import { init as initWord, Document } from "wordcraft-wasm/convex";
import wordWasm from "../node_modules/wordcraft-wasm/wasm/wordcraft_bg.wasm";
import { files, init, Pdf } from "pdfcraft-wasm/convex";
import wasm from "../node_modules/pdfcraft-wasm/wasm/pdfcraft_bg.wasm";
import { action } from "./_generated/server";

initWord(wordWasm);
init(wasm);

export const redact = action({
  args: {},
  handler: async () => {
    const d = Document.create();
    d.execute("text.insert", { text: "Account 4821-7736 belongs to Ana." });
    const input = d.save("pdf");
    d.close();

    const t = Date.now();
    const p = Pdf.open(input, "letter.pdf");
    p.execute("redact_mark", { find: "4821-7736" });
    p.execute("redact_apply");
    const saved = p.save();
    const after = Pdf.open(saved, "redacted.pdf");
    const { pages } = after.execute<{ pages: { text: string }[] }>("text_extract");
    // A tool that reads files by path: two copies combined through the in-memory file store.
    files.write("/in/a.pdf", saved);
    files.write("/in/b.pdf", input);
    p.execute("doc_combine", { paths: ["/in/a.pdf", "/in/b.pdf"], out: "/out/ab.pdf" });
    const combined = Pdf.open(files.read("/out/ab.pdf")!, "ab.pdf");
    const combinedPages = combined.execute<{ document: { pages: number } }>("doc_info").document.pages;
    p.close();
    after.close();
    combined.close();
    return { text: pages[0].text.trim(), bytes: saved.length, combinedPages, ms: Date.now() - t };
  },
});
