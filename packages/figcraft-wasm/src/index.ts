import * as glue from "../wasm/figcraft.js";
import { engine, Handle } from "./_shared/engine.js";

/** The upstream release this package's engine is built from, such as "v0.19.1". */
export { UPSTREAM_VERSION } from "./_upstream.js";

export type CommandInfo = { id: string; label: string; params: string; history: boolean };
export type ExportFormat = "png" | "jpg" | "webp" | "svg" | "pdf";
/** The rest of `file.export`'s params: `ids` (default the selection, else the page), `scale`, `size`, … */
export type ExportOptions = { ids?: (number | string)[]; scale?: number; size?: string | { by: "scale" | "width" | "height"; value: number }; [k: string]: unknown };

const eng = engine("figcraft-wasm", glue);
/** Loads the engine from a compiled module (Convex, Workers). Browsers use `initAsync`, Node `initNode`. */
export const init = eng.init;
/** Loads the engine asynchronously: browsers refuse to start a module this size synchronously. */
export const initAsync = eng.initAsync;

export class Design extends Handle<glue.Design> {
  /** A new design file with one empty page. */
  static create(): Design {
    const gen = eng.ready();
    return eng.guard(() => new Design(new glue.Design(), gen, eng, "figcraft-wasm"));
  }

  /** Opens a file from bytes: .figcraft, .json (FigCraft or Figma REST API), .fig, .penpot, .sketch, .svg, .png, .jpg. */
  static open(bytes: Uint8Array, name: string): Design {
    const gen = eng.ready();
    return eng.guard(() => new Design(glue.Design.open(name, bytes), gen, eng, "figcraft-wasm"));
  }

  /** Runs one engine command. See `commands()` for the list and each command's params. */
  execute<T = unknown>(command: string, params: Record<string, unknown> = {}): T {
    return this.call((raw) => JSON.parse(raw.execute(command, JSON.stringify(params))) as T);
  }

  /** The design file as `.figcraft` bytes. */
  save(): Uint8Array {
    return this.call((raw) => raw.save());
  }

  /** Exports layers (default: the selection, else the page) as image or document bytes. */
  export(format: ExportFormat = "png", options?: ExportOptions): Uint8Array {
    return this.call((raw) => raw.export(format, options ? JSON.stringify(options) : undefined));
  }
}

/** Every command the engine knows. */
export function commands(): CommandInfo[] {
  eng.ready();
  return eng.guard(() => JSON.parse(glue.commands()) as CommandInfo[]);
}

/** Adds a font (TTF, OTF or TTC bytes) for every design in this instance; returns its family names. */
export function addFont(bytes: Uint8Array): string[] {
  eng.ready();
  return eng.guard(() => glue.addFont(bytes));
}
