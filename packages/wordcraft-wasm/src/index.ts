import * as glue from "../wasm/wordcraft.js";
import { engine, Handle } from "./_shared/engine.js";

/** The upstream release this package's engine is built from, such as "v0.19.1". */
export { UPSTREAM_VERSION } from "./_upstream.js";

export type CommandInfo = { id: string; label: string; location: string; shortcut: string; params: string; mutates: boolean };
export type Format = "docx" | "dotx" | "pdf" | "odt" | "rtf" | "html" | "md" | "txt" | "json";

const eng = engine("wordcraft-wasm", glue);
/** Loads the engine from a compiled module (Convex, Workers). Browsers use `initAsync`, Node `initNode`. */
export const init = eng.init;
/** Loads the engine asynchronously: browsers refuse to start a module this size synchronously. */
export const initAsync = eng.initAsync;

export class Document extends Handle<glue.Document> {
  /** A new, empty document. */
  static create(): Document {
    const gen = eng.ready();
    return eng.guard(() => new Document(new glue.Document(), gen, eng, "wordcraft-wasm"));
  }

  /** Opens a document from bytes: docx, dotx, docm, doc, odt, rtf, html, md, txt. A password opens an encrypted Word or ODT file. */
  static open(bytes: Uint8Array, name = "Document.docx", password?: string): Document {
    const gen = eng.ready();
    return eng.guard(() => new Document(glue.Document.open(name, bytes, password), gen, eng, "wordcraft-wasm"));
  }

  /** Runs one engine command. See `commands()` for the list and each command's params. */
  execute<T = unknown>(command: string, params: Record<string, unknown> = {}): T {
    return this.call((raw) => JSON.parse(raw.execute(command, JSON.stringify(params))) as T);
  }

  /** The document as file bytes. */
  save(format: Format = "docx"): Uint8Array {
    return this.call((raw) => raw.save(format));
  }

  /** The number of pages, as laid out for printing. */
  pageCount(): number {
    return this.call((raw) => raw.pageCount());
  }

  /** One page as PNG bytes. `page` counts from 0; `scale` is pixels per point. */
  render(page = 0, scale = 2): Uint8Array {
    return this.call((raw) => raw.render(page, scale));
  }
}

/** Every command the engine knows. */
export function commands(): CommandInfo[] {
  eng.ready();
  return eng.guard(() => JSON.parse(glue.commands()) as CommandInfo[]);
}

/** Adds a font (TTF, OTF or TTC bytes) for every document in this instance. */
export function addFont(bytes: Uint8Array): void {
  eng.ready();
  eng.guard(() => glue.addFont(bytes));
}
