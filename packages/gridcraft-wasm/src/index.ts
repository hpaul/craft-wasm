import * as glue from "../wasm/gridcraft.js";
import { engine, Handle } from "./_shared/engine.js";

/** The upstream release this package's engine is built from, such as "v0.19.1". */
export { UPSTREAM_VERSION } from "./_upstream.js";

export type CommandInfo = { id: string; label: string; params: string; enabled: boolean; [k: string]: unknown };
export type Format = "xlsx" | "csv" | "tsv" | "json" | "html" | "pdf";
/** Print options for `save("pdf", …)`, as `file.exportPdf` takes them. */
export type PdfOptions = { sheets?: "active" | "all"; range?: string; fitToPage?: boolean };

const eng = engine("gridcraft-wasm", glue);
/** Loads the engine from a compiled module (Convex, Workers). Browsers use `initAsync`, Node `initNode`. */
export const init = eng.init;
/** Loads the engine asynchronously: browsers refuse to start a module this size synchronously. */
export const initAsync = eng.initAsync;

export class Workbook extends Handle<glue.Workbook> {
  /** A new, empty workbook. */
  static create(): Workbook {
    const gen = eng.ready();
    return eng.guard(() => new Workbook(new glue.Workbook(), gen, eng, "gridcraft-wasm"));
  }

  /** Opens a file from bytes. The extension in `name` picks the format. */
  static open(bytes: Uint8Array, name = "Book.xlsx", password?: string): Workbook {
    const gen = eng.ready();
    return eng.guard(() => new Workbook(glue.Workbook.open(name, bytes, password), gen, eng, "gridcraft-wasm"));
  }

  /** Runs one engine command. See `commands()` for the list and each command's params. */
  execute<T = unknown>(command: string, params: Record<string, unknown> = {}): T {
    return this.call((raw) => JSON.parse(raw.execute(command, JSON.stringify(params))) as T);
  }

  /** The workbook as file bytes. PDF takes print options. */
  save(format: Format = "xlsx", options?: PdfOptions): Uint8Array {
    return this.call((raw) => raw.save(format, options ? JSON.stringify(options) : undefined));
  }
}

/** Every command the engine knows. */
export function commands(): CommandInfo[] {
  eng.ready();
  return eng.guard(() => JSON.parse(glue.commands()) as CommandInfo[]);
}
