import * as glue from "../wasm/pdfcraft.js";
import { engine, Handle } from "./_shared/engine.js";

/** The upstream release this package's engine is built from, such as "v0.19.1". */
export { UPSTREAM_VERSION } from "./_upstream.js";

/** A PdfCraft tool: its id, what it does, and the JSON Schema of its params. */
export type CommandInfo = { id: string; title: string; description: string; input_schema: Record<string, unknown> };
/** A PNG part of a tool's output (base64 `data`). */
export type ImagePart = { type: "image/png"; width: number; height: number; data: string };

const eng = engine("pdfcraft-wasm", glue);
/** Loads the engine from a compiled module (Convex, Workers). Browsers use `initAsync`, Node `initNode`. */
export const init = eng.init;
/** Loads the engine asynchronously: browsers refuse to start a module this size synchronously. */
export const initAsync = eng.initAsync;

export class Pdf extends Handle<glue.Pdf> {
  /** Opens a PDF from bytes. A password opens an encrypted one. */
  static open(bytes: Uint8Array, name = "document.pdf", password?: string): Pdf {
    const gen = eng.ready();
    return eng.guard(() => new Pdf(glue.Pdf.open(name, bytes, password), gen, eng, "pdfcraft-wasm"));
  }

  /** The id PdfCraft's tools take for this document (`doc`). */
  get doc(): number {
    return this.call((raw) => Number(raw.doc));
  }

  /**
   * Runs one PdfCraft tool, such as `text_extract` or `form_fill`. `doc` defaults to this
   * document. A tool that makes a new document (no output path) opens it; save it with `save({ doc })`.
   */
  execute<T = unknown>(tool: string, params: Record<string, unknown> = {}): T {
    return this.call((raw) => JSON.parse(raw.execute(tool, JSON.stringify(params))) as T);
  }

  /** One page as PNG bytes. `page` counts from 0; `scale` is pixels per point (1 = 72 dpi). */
  render(page = 0, scale = 2): Uint8Array {
    return this.call((raw) => raw.render(page, scale));
  }

  /** The PDF's bytes: changes appended to the original, or rewritten in `full`; `doc` saves another open document. */
  save(options: { full?: boolean; doc?: number } = {}): Uint8Array {
    return this.call((raw) => raw.save(options.full, options.doc === undefined ? undefined : BigInt(options.doc)));
  }
}

/** Every tool PdfCraft has. */
export function commands(): CommandInfo[] {
  eng.ready();
  return eng.guard(() => JSON.parse(glue.commands()) as CommandInfo[]);
}
