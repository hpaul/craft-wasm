import initWasm, { initSync, Workbook as Raw, commands as rawCommands } from "../wasm/gridcraft.js";

export type CommandInfo = { id: string; label: string; params: string; enabled: boolean; [k: string]: unknown };
export type Format = "xlsx" | "csv" | "tsv" | "json" | "html" | "pdf";
/** Print options for `save("pdf", …)`, as `file.exportPdf` takes them. */
export type PdfOptions = { sheets?: "active" | "all"; range?: string; fitToPage?: boolean };

let module: WebAssembly.Module | undefined;
/** Set once the engine trapped: a WebAssembly panic ends the whole instance. */
let crashed = false;
let loaded = false;
/** Counts engine instances, so a workbook knows when the one it lived in is gone. */
let generation = 0;

/**
 * Loads the engine synchronously from a compiled module: in Convex or Cloudflare Workers that is
 * the default import of the package's `.wasm` file; in Node use `initNode` from `<package>/node`.
 */
export function init(wasm: WebAssembly.Module): void {
  module = wasm;
  initSync({ module: wasm });
  generation++;
  crashed = false;
  loaded = true;
}

/**
 * Loads the engine asynchronously. Browsers need this: they refuse to start a WebAssembly
 * module over 8 MB synchronously on the main thread.
 */
export async function initAsync(wasm: WebAssembly.Module | Response | BufferSource | URL | string): Promise<void> {
  await initWasm({ module_or_path: wasm });
  module = wasm instanceof WebAssembly.Module ? wasm : undefined;
  generation++;
  crashed = false;
  loaded = true;
}

function ready(): void {
  if (loaded && !crashed) return;
  if (!module) throw new Error(crashed ? "gridcraft-wasm: the engine crashed; call initAsync() again" : "gridcraft-wasm: call init(module) or initAsync() first");
  init(module);
}

/** Runs `f`; if the engine traps, marks it for a fresh start and says the workbook is gone. */
function guard<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof WebAssembly.RuntimeError) {
      crashed = true;
      throw new Error(`gridcraft-wasm: the engine crashed (${e.message}); open the workbook again`);
    }
    throw e;
  }
}

export class Workbook {
  private freed = false;
  private constructor(
    private raw: Raw,
    private generation: number,
  ) {}

  /** A new, empty workbook. */
  static create(): Workbook {
    ready();
    return guard(() => new Workbook(new Raw(), generation));
  }

  /** Opens a file from bytes. The extension in `name` picks the format. */
  static open(bytes: Uint8Array, name = "Book.xlsx", password?: string): Workbook {
    ready();
    return guard(() => new Workbook(Raw.open(name, bytes, password), generation));
  }

  /** Runs one engine command. See `commands()` for the list and each command's params. */
  execute<T = unknown>(command: string, params: Record<string, unknown> = {}): T {
    this.alive();
    return guard(() => JSON.parse(this.raw.execute(command, JSON.stringify(params))) as T);
  }

  /** The workbook as file bytes. PDF takes print options. */
  save(format: Format = "xlsx", options?: PdfOptions): Uint8Array {
    this.alive();
    return guard(() => this.raw.save(format, options ? JSON.stringify(options) : undefined));
  }

  /** Frees the workbook's memory. */
  close(): void {
    if (this.freed) return;
    this.freed = true;
    // A workbook from before a crash lived in the old instance; there is nothing to free.
    if (this.generation === generation && !crashed) this.raw.free();
  }

  private alive(): void {
    if (this.freed) throw new Error("gridcraft-wasm: this workbook is closed");
    if (crashed || this.generation !== generation) throw new Error("gridcraft-wasm: the engine restarted after a crash; open the workbook again");
  }
}

/** Every command the engine knows. */
export function commands(): CommandInfo[] {
  ready();
  return guard(() => JSON.parse(rawCommands()) as CommandInfo[]);
}
