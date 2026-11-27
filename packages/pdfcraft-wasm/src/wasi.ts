// Loads an engine built for wasm32-wasip1 with a WASI written in JavaScript (browser_wasi_shim),
// so it runs the same in Node, Convex, Workers and browsers: files come from a `Files` tree, the
// clock from JavaScript, and what the engine prints on stderr (a panic's message) is kept for the
// crash error. Nothing here is PdfCraft-specific.
//
// executeAsync with an async file system: the engine reads files synchronously, so either the
// WASI calls that touch a path suspend while the file is fetched (JSPI, where the runtime has
// WebAssembly.Suspending), or the caller names the paths to load before the call. Either way,
// the call works on a scratch tree, and the files the engine made or changed are written back after it.
import { ConsoleStdout, Directory, File, OpenFile, PreopenDirectory, WASI, wasi as defs } from "@bjorn3/browser_wasi_shim";
import type { Glue } from "./_shared/engine.js";
import { type Files, lookup, mkdirs, putFile, resolvePath, walk } from "./files.js";

/** An async file system, such as just-bash's `IFileSystem`. Paths are absolute. */
export interface AsyncFs {
  readFileBuffer(path: string): Promise<Uint8Array>;
  writeFile(path: string, content: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  stat(path: string): Promise<{ isFile: boolean; isDirectory: boolean }>;
  readdir(path: string): Promise<string[]>;
  mkdir(path: string, options?: { recursive?: boolean }): Promise<void>;
}

type Exports = {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  out_ptr(): number;
  out_len(): number;
} & Record<string, unknown>;
type Fn = (...args: never[]) => unknown;
type Import = (...args: any[]) => number;

/** JSPI, in the runtimes that have it (Node 24, Chrome 137). */
const WA = WebAssembly as unknown as {
  Suspending?: new (f: (...args: any[]) => Promise<number>) => Import;
  promising?: (f: Fn) => (...args: unknown[]) => Promise<unknown>;
};
const hasJspi = typeof WA.Suspending === "function" && typeof WA.promising === "function";

const dec = new TextDecoder();
const dirname = (p: string) => p.slice(0, p.lastIndexOf("/")) || "/";

// --- A tiny module between the engine and the WASI calls that may suspend. A JSPI import traps
// when called outside WebAssembly.promising, even if it would not suspend, so the engine's sync
// calls must reach the plain function: this module picks one by a global that executeAsync sets.
const I32 = 0x7f;
const I64 = 0x7e;
const SIGNATURES: Record<string, number[]> = {
  path_open: [I32, I32, I32, I32, I32, I64, I64, I32, I32],
  path_filestat_get: [I32, I32, I32, I32, I32],
};
const leb = (n: number): number[] => {
  const out: number[] = [];
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
const str = (s: string) => {
  const b = [...new TextEncoder().encode(s)];
  return [...leb(b.length), ...b];
};
const vec = (items: number[][]) => [...leb(items.length), ...items.flat()];
const section = (id: number, body: number[]) => [id, ...leb(body.length), ...body];

/** Imports `s.<name>` (sync) and `a.<name>` (suspending) and the global `m.mode`; exports `<name>`. */
function switchModule(names: string[]): WebAssembly.Module {
  const n = names.length;
  const types = names.map((name) => [0x60, ...vec(SIGNATURES[name].map((t) => [t])), 1, I32]);
  const imports = names.flatMap((name, i) => [
    [...str("s"), ...str(name), 0, ...leb(i)],
    [...str("a"), ...str(name), 0, ...leb(i)],
  ]);
  imports.push([...str("m"), ...str("mode"), 3, I32, 1]);
  const code = names.map((name, i) => {
    const args = SIGNATURES[name].flatMap((_, j) => [0x20, ...leb(j)]);
    // global.get 0; if (result i32) args; call async; else args; call sync; end
    const body = [0, 0x23, 0, 0x04, I32, ...args, 0x10, ...leb(2 * i + 1), 0x05, ...args, 0x10, ...leb(2 * i), 0x0b, 0x0b];
    return [...leb(body.length), ...body];
  });
  return new WebAssembly.Module(
    new Uint8Array([
      ...[0, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
      ...section(1, vec(types)),
      ...section(2, vec(imports)),
      ...section(3, vec(names.map((_, i) => leb(i)))),
      ...section(7, vec(names.map((name, i) => [...str(name), 0, ...leb(2 * n + i)]))),
      ...section(10, vec(code)),
    ]),
  );
}

/** A panic's message from what the engine printed on stderr, without Rust's backtrace hint. */
function panicText(stderr: string): string {
  return stderr
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("note: "))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(-1000);
}

/** One executeAsync call with an async file system: the scratch tree the engine sees, and what it wrote. */
class Session {
  readonly tree = new Directory(new Map());
  /** Files opened for writing (a rewrite of the same length keeps its buffer). */
  readonly written = new Set<string>();
  /** Each file copied from `fs`: where, and the buffer it came with. */
  private readonly loaded = new Map<File, { path: string; data: Uint8Array }>();
  private readonly seen = new Set<string>();
  constructor(private readonly fs: AsyncFs) {}

  private async load(path: string): Promise<void> {
    const file = putFile(this.tree, path, await this.fs.readFileBuffer(path));
    this.loaded.set(file, { path, data: file.data });
  }

  private async stat(path: string) {
    try {
      return (await this.fs.exists(path)) ? await this.fs.stat(path) : undefined;
    } catch {
      return undefined;
    }
  }

  /** Copies a folder's files into the tree; `deep` takes its subfolders too, otherwise only makes them. */
  private async fill(path: string, deep: boolean): Promise<void> {
    const dir = mkdirs(this.tree, path);
    for (const name of await this.fs.readdir(path)) {
      const child = path === "/" ? `/${name}` : `${path}/${name}`;
      if (dir.contents.has(name) && !(deep && dir.contents.get(name) instanceof Directory)) continue;
      const st = await this.stat(child);
      if (st?.isFile) await this.load(child);
      else if (st?.isDirectory) {
        mkdirs(this.tree, child);
        if (deep) await this.fill(child, true);
      }
    }
  }

  /** JSPI: called before the engine stats or opens `path`. Opening a folder copies its files. */
  async fault(path: string, how: "stat" | "open" | "create"): Promise<void> {
    const key = `${how === "open" ? "o" : "s"}${path}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    const node = lookup(this.tree, path);
    if (node instanceof File || (node instanceof Directory && how !== "open")) return;
    if (how === "create") {
      // Truncated anyway: no need to fetch it, only its folder.
      if (path !== "/") await this.fault(dirname(path), "stat");
      return;
    }
    const st = await this.stat(path);
    if (st?.isFile) {
      if (!node) await this.load(path);
    } else if (st?.isDirectory) {
      mkdirs(this.tree, path);
      if (how === "open") await this.fill(path, false);
    }
  }

  /** Without JSPI: loads the files and folders a call names, and the folders it writes into. */
  async preload(read: string[], write: string[]): Promise<void> {
    for (const p of read) {
      const st = await this.stat(p);
      if (st?.isFile) await this.load(p);
      else if (st?.isDirectory) await this.fill(p, true);
    }
    for (const p of write) {
      for (const d of [p, dirname(p)]) {
        if ((await this.stat(d))?.isDirectory) {
          mkdirs(this.tree, d);
          break;
        }
      }
    }
  }

  /** The folder `cwd`, when the file system has it, so the engine can change into it. */
  async cwd(path: string): Promise<void> {
    if ((await this.stat(path))?.isDirectory) mkdirs(this.tree, path);
  }

  /** Writes back the files the engine made, changed or moved. */
  async flush(): Promise<void> {
    for (const [p, f] of walk(this.tree)) {
      const was = this.loaded.get(f);
      if (was && was.path === p && was.data === f.data && !this.written.has(p)) continue;
      if (dirname(p) !== "/") await this.fs.mkdir(dirname(p), { recursive: true });
      await this.fs.writeFile(p, f.data);
    }
  }
}

export type Reply = { ok: boolean; out: Uint8Array };

/** One engine's WebAssembly instance with its WASI: what `engine()` in _shared drives through `glue`. */
export class WasiHost {
  private ex?: Exports;
  private pre?: PreopenDirectory;
  /** The switch module's global: 1 while a JSPI call runs. Unset without JSPI. */
  private mode?: WebAssembly.Global;
  private promised = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  private stderr = "";
  /** Each open directory's path, so a path relative to it can be resolved. */
  private fdPaths = new Map<number, string>();
  private session?: Session;
  private busy = false;

  constructor(
    private readonly name: string,
    private store: Files,
  ) {}

  /** The file store; a new one takes effect at once, in the running instance too. */
  get files(): Files {
    return this.store;
  }
  set files(f: Files) {
    this.store = f;
    if (this.pre && !this.busy) this.pre.dir = f.root;
  }

  readonly glue: Glue = {
    initSync: ({ module }) => {
      const { imports, start } = this.prepare();
      start(new WebAssembly.Instance(module, imports));
    },
    default: async ({ module_or_path: src }) => {
      let module: WebAssembly.Module;
      if (src instanceof WebAssembly.Module) module = src;
      else if (src instanceof Response || src instanceof URL || typeof src === "string") {
        const res = src instanceof Response ? src : await fetch(src);
        module = await WebAssembly.compile(await res.arrayBuffer());
      } else module = await WebAssembly.compile(src);
      const { imports, start } = this.prepare();
      start(await WebAssembly.instantiate(module, imports));
    },
  };

  private memory(): ArrayBuffer {
    return this.ex!.memory.buffer;
  }

  /** The absolute path a WASI call names, relative to the directory `fd`. */
  private pathAt(fd: number, ptr: number, len: number): string | null {
    const base = this.fdPaths.get(fd);
    return base === undefined ? null : resolvePath(dec.decode(new Uint8Array(this.memory(), ptr, len)), base);
  }

  private prepare() {
    const stdout = new ConsoleStdout(() => {});
    const stderr = new ConsoleStdout((b) => {
      this.stderr = (this.stderr + dec.decode(b)).slice(-8192);
    });
    const pre = new PreopenDirectory("/", new Map());
    pre.dir = this.store.root;
    const wasi = new WASI([], [], [new OpenFile(new File([])), stdout, stderr, pre], { debug: false });
    const base = wasi.wasiImport as Record<string, Import>;
    const imp: Record<string, Import> = { ...base };
    const CREATE = defs.OFLAGS_CREAT | defs.OFLAGS_TRUNC;

    // Without performance.now (some embedders), the monotonic clock would stand still at 0.
    imp.clock_time_get = (id: number, precision: bigint, ptr: number) => {
      if (id !== defs.CLOCKID_MONOTONIC) return base.clock_time_get(id, precision, ptr);
      const ms = typeof performance !== "undefined" ? performance.now() : Date.now();
      new DataView(this.memory()).setBigUint64(ptr, BigInt(Math.round(ms * 1e6)), true);
      return defs.ERRNO_SUCCESS;
    };
    // There are no symlinks; for a path that is not one, POSIX says EINVAL. The shim says
    // ENOTSUP, which makes Rust's directory walk (doc_batch on a folder) fail.
    imp.path_readlink = (fd: number, ptr: number, len: number) => {
      const f = wasi.fds[fd];
      if (!f) return defs.ERRNO_BADF;
      const { ret, inode_obj } = f.path_lookup(dec.decode(new Uint8Array(this.memory(), ptr, len)), 0);
      return inode_obj || ret === defs.ERRNO_NOTSUP ? defs.ERRNO_INVAL : ret;
    };
    // path_open, keeping track of open directories and of what a session writes.
    const pathOpen: Import = (fd, dirflags, ptr, len, oflags: number, rights: bigint, inherit, fdflags, out: number) => {
      const ret = base.path_open(fd, dirflags, ptr, len, oflags, rights, inherit, fdflags, out);
      if (ret !== defs.ERRNO_SUCCESS) return ret;
      const path = this.pathAt(fd, ptr, len);
      if (path === null) return ret;
      this.fdPaths.set(new DataView(this.memory()).getUint32(out, true), path);
      const writes = (oflags & CREATE) !== 0 || (BigInt(rights) & BigInt(defs.RIGHTS_FD_WRITE)) !== 0n;
      if (this.session && writes && !(oflags & defs.OFLAGS_DIRECTORY)) this.session.written.add(path);
      return ret;
    };
    imp.fd_close = (fd: number) => {
      this.fdPaths.delete(fd);
      return base.fd_close(fd);
    };
    imp.path_open = pathOpen;

    let mode: WebAssembly.Global | undefined;
    if (hasJspi) {
      try {
        mode = new WebAssembly.Global({ value: "i32", mutable: true }, 0);
        const openAsync = async (fd: number, dirflags: number, ptr: number, len: number, oflags: number, ...rest: unknown[]) => {
          const path = this.pathAt(fd, ptr, len);
          if (path !== null && this.session) {
            await this.session.fault(path, oflags & defs.OFLAGS_TRUNC ? "create" : "open");
          }
          return pathOpen(fd, dirflags, ptr, len, oflags, ...rest);
        };
        const statAsync = async (fd: number, flags: number, ptr: number, len: number, out: number) => {
          const path = this.pathAt(fd, ptr, len);
          if (path !== null && this.session) await this.session.fault(path, "stat");
          return base.path_filestat_get(fd, flags, ptr, len, out);
        };
        const sw = new WebAssembly.Instance(switchModule(["path_open", "path_filestat_get"]), {
          s: { path_open: pathOpen, path_filestat_get: base.path_filestat_get },
          a: { path_open: new WA.Suspending!(openAsync), path_filestat_get: new WA.Suspending!(statAsync) },
          m: { mode },
        });
        imp.path_open = sw.exports.path_open as Import;
        imp.path_filestat_get = sw.exports.path_filestat_get as Import;
      } catch {
        // A runtime that refuses to compile WebAssembly at run time (Cloudflare Workers does): preload instead.
        mode = undefined;
        imp.path_open = pathOpen;
      }
    }

    const imports = {
      wasi_snapshot_preview1: imp,
      craft: { utc_offset: () => BigInt(-new Date().getTimezoneOffset() * 60) },
    };
    const start = (inst: WebAssembly.Instance) => {
      this.ex = inst.exports as Exports;
      this.pre = pre;
      this.mode = mode;
      this.promised.clear();
      this.fdPaths = new Map([[3, "/"]]);
      this.session = undefined;
      this.busy = false;
      this.stderr = "";
      wasi.initialize(inst as never);
    };
    return { imports, start };
  }

  /** Whether executeAsync can suspend on file reads (JSPI) in this instance. */
  get jspi(): boolean {
    return this.mode !== undefined;
  }

  /** Throws while an executeAsync call is suspended: the engine runs one call at a time. */
  checkIdle(): void {
    if (this.busy) throw new Error(`${this.name}: an executeAsync call is still running; await it first`);
  }

  /** Copies bytes into the engine's memory, for a call that takes them over. */
  pass(bytes: Uint8Array): [number, number] {
    const p = this.ex!.alloc(bytes.length) >>> 0;
    new Uint8Array(this.memory(), p, bytes.length).set(bytes);
    return [p, bytes.length];
  }

  private reply(status: unknown): Reply {
    const p = this.ex!.out_ptr() >>> 0;
    const n = this.ex!.out_len() >>> 0;
    return { ok: status === 0, out: new Uint8Array(this.memory(), p, n).slice() };
  }

  /** A trap with the panic message the engine printed, for engine().guard to report. */
  private crash(e: unknown): unknown {
    if (!(e instanceof WebAssembly.RuntimeError)) return e;
    const why = panicText(this.stderr);
    if (!why) return e;
    const Trap = WebAssembly.RuntimeError as new (message: string, options: { cause: unknown }) => WebAssembly.RuntimeError;
    return new Trap(`${e.message}: ${why}`, { cause: e });
  }

  /** Calls an export synchronously; `args` makes its arguments (and may `pass` bytes). */
  call(fn: string, args: () => (number | bigint)[] = () => []): Reply {
    this.checkIdle();
    this.stderr = "";
    try {
      return this.reply((this.ex![fn] as Fn)(...(args() as never[])));
    } catch (e) {
      throw this.crash(e);
    }
  }

  /**
   * Calls an export with `fs` as the engine's file system. With JSPI the engine fetches what it
   * touches; otherwise `read` (files or folders) and the folders of `write` are loaded first.
   * Then the files the engine wrote go back to `fs`.
   */
  async callAsync(
    fn: string,
    args: () => (number | bigint)[],
    fs: AsyncFs,
    opts: { cwd: string; read: string[]; write: string[]; jspi: boolean },
  ): Promise<Reply> {
    this.checkIdle();
    this.busy = true;
    const session = new Session(fs);
    const pre = this.pre!;
    try {
      const jspi = opts.jspi && this.mode !== undefined;
      if (opts.cwd !== "/") await session.cwd(opts.cwd);
      if (!jspi) await session.preload(opts.read, opts.write);
      pre.dir = session.tree;
      this.session = session;
      this.stderr = "";
      let status: unknown;
      try {
        if (jspi) {
          let f = this.promised.get(fn);
          if (!f) this.promised.set(fn, (f = WA.promising!(this.ex![fn] as Fn)));
          this.mode!.value = 1;
          status = await f(...args());
        } else status = (this.ex![fn] as Fn)(...(args() as never[]));
      } catch (e) {
        throw this.crash(e);
      } finally {
        if (this.mode) this.mode.value = 0;
        this.session = undefined;
        pre.dir = this.store.root;
      }
      const reply = this.reply(status);
      await session.flush();
      return reply;
    } finally {
      pre.dir = this.store.root;
      this.busy = false;
    }
  }
}
