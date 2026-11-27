import { engine, Handle } from "./_shared/engine.js";
import { type Files, MemoryFiles, resolvePath } from "./files.js";
import { type AsyncFs, type Reply, WasiHost } from "./wasi.js";

/** The upstream release this package's engine is built from, such as "v0.19.1". */
export { UPSTREAM_VERSION } from "./_upstream.js";
export { type Files, MemoryFiles } from "./files.js";
export type { AsyncFs } from "./wasi.js";

/** A PdfCraft tool: its id, what it does, and the JSON Schema of its params. */
export type CommandInfo = { id: string; title: string; description: string; input_schema: Record<string, unknown> };
/** A PNG part of a tool's output (base64 `data`). */
export type ImagePart = { type: "image/png"; width: number; height: number; data: string };
/** Options for `executeAsync`. */
export type AsyncOptions = {
  /** The file system the tool's paths are in; without it, `files`. */
  fs?: AsyncFs;
  /** The folder relative paths start from (default `/`). */
  cwd?: string;
  /** `false` loads the paths the params name before the call instead of fetching on demand (JSPI). */
  jspi?: boolean;
};

const NAME = "pdfcraft-wasm";
const host = new WasiHost(NAME, new MemoryFiles());
const eng = engine(NAME, host.glue);

/**
 * The files the tools read and write by path (`doc_combine`, `page_insert_file`, `out_dir` …), in
 * memory. They outlive a crash and restart. `init(module, { files })` gives the engine your own store.
 */
export let files: Files = host.files;

function useFiles(f?: Files): void {
  if (f) host.files = files = f;
}

/** Loads the engine from a compiled module (Convex, Workers). Browsers use `initAsync`, Node `initNode`. */
export function init(wasm: WebAssembly.Module, options: { files?: Files } = {}): void {
  useFiles(options.files);
  eng.init(wasm);
}

/** Loads the engine asynchronously: browsers refuse to start a module this size synchronously. */
export async function initAsync(
  wasm: WebAssembly.Module | Response | BufferSource | URL | string,
  options: { files?: Files } = {},
): Promise<void> {
  useFiles(options.files);
  await eng.initAsync(wasm);
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const json = (v: unknown) => enc.encode(JSON.stringify(v));

/** A JSON call's result, or its error thrown. */
function result<T>(r: Reply): T {
  const v = JSON.parse(dec.decode(r.out)) as { ok: boolean; result?: T; error?: string };
  if (!v.ok) throw new Error(v.error);
  return v.result as T;
}

/** A byte call's bytes, or its error thrown. */
function bytes(r: Reply): Uint8Array {
  if (!r.ok) result(r);
  return r.out;
}

const READ = new Set(["path", "paths", "file", "files"]);
const WRITE = new Set(["out", "out_dir"]);

/** The paths a tool's params name, absolute: what it reads, and where it writes. */
function namedPaths(params: unknown, cwd: string): { read: string[]; write: string[] } {
  const read: string[] = [];
  const write: string[] = [];
  const visit = (v: unknown, key?: string): void => {
    if (typeof v === "string") {
      const list = key && READ.has(key) ? read : key && WRITE.has(key) ? write : undefined;
      const p = list && resolvePath(v, cwd);
      if (list && p) list.push(p);
    } else if (Array.isArray(v)) for (const x of v) visit(x, key);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) visit(x, k);
  };
  visit(params);
  return { read, write };
}

/** A document in the engine: its handle there, and the id PdfCraft's tools take. */
type Raw = { handle: number; doc: number; free(): void };

export class Pdf extends Handle<Raw> {
  /** Opens a PDF from bytes. A password opens an encrypted one. */
  static open(bytes: Uint8Array, name = "document.pdf", password?: string): Pdf {
    const gen = eng.ready();
    return eng.guard(() => {
      const r = host.call("pdf_open", () => [...host.pass(json({ name, password })), ...host.pass(bytes)]);
      const { handle, doc } = result<{ handle: number; doc: number }>(r);
      const free = () => void host.call("pdf_close", () => [handle]);
      return new Pdf({ handle, doc, free }, gen, eng, NAME);
    });
  }

  /** The id PdfCraft's tools take for this document (`doc`). */
  get doc(): number {
    return this.call((raw) => raw.doc);
  }

  /**
   * Runs one PdfCraft tool, such as `text_extract` or `form_fill`. `doc` defaults to this
   * document. A tool that makes a new document (no output path) opens it; save it with `save({ doc })`.
   * Paths are in `files`; relative ones start from `cwd` (default `/`).
   */
  execute<T = unknown>(tool: string, params: Record<string, unknown> = {}, options: { cwd?: string } = {}): T {
    const cwd = options.cwd === undefined ? undefined : (resolvePath(options.cwd) ?? "/");
    return this.call((raw) => result<T>(host.call("pdf_execute", () => [raw.handle, ...host.pass(json({ tool, params, cwd }))])));
  }

  /**
   * `execute` with the paths in an async file system (`fs`, such as just-bash's). Where the runtime
   * has JSPI the engine fetches the files it opens; elsewhere the paths the params name (`path`,
   * `paths`, `file`, `files`, and the folders of `out`, `out_dir`) are loaded first. The files the
   * tool writes are written back to `fs`. One call at a time.
   */
  async executeAsync<T = unknown>(tool: string, params: Record<string, unknown> = {}, options: AsyncOptions = {}): Promise<T> {
    if (!options.fs) return this.execute<T>(tool, params, options);
    const raw = this.call((r) => r);
    const cwd = resolvePath(options.cwd ?? "/") ?? "/";
    const { read, write } = namedPaths(params, cwd);
    let r: Reply;
    try {
      r = await host.callAsync("pdf_execute", () => [raw.handle, ...host.pass(json({ tool, params, cwd }))], options.fs, {
        cwd,
        read,
        write,
        jspi: options.jspi !== false,
      });
    } catch (e) {
      return eng.guard<T>(() => {
        throw e;
      });
    }
    return result<T>(r);
  }

  /** One page as PNG bytes. `page` counts from 0; `scale` is pixels per point (1 = 72 dpi). */
  render(page = 0, scale = 2): Uint8Array {
    return this.call((raw) => bytes(host.call("pdf_render", () => [raw.handle, page, scale])));
  }

  /** The PDF's bytes: changes appended to the original, or rewritten in `full`; `doc` saves another open document. */
  save(options: { full?: boolean; doc?: number } = {}): Uint8Array {
    return this.call((raw) => bytes(host.call("pdf_save", () => [raw.handle, options.full ? 1 : 0, BigInt(options.doc ?? -1)])));
  }
}

/** Every tool PdfCraft has. */
export function commands(): CommandInfo[] {
  eng.ready();
  return eng.guard(() => result<CommandInfo[]>(host.call("commands")));
}
