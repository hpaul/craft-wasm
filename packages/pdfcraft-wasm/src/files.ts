// The engine's file system: a tree in memory that the WebAssembly side sees as `/` through WASI.
// It belongs to the package, not to one engine instance, so it outlives a crash and restart.
import { Directory, File, type Inode } from "@bjorn3/browser_wasi_shim";

/**
 * An absolute, normalized path: `cwd` for relative paths, `.` and `..` resolved. `null` when it
 * climbs above `/`.
 */
export function resolvePath(path: string, cwd = "/"): string | null {
  const out: string[] = [];
  for (const name of (path.startsWith("/") ? path : `${cwd}/${path}`).split("/")) {
    if (name === "" || name === ".") continue;
    if (name === "..") {
      if (out.pop() === undefined) return null;
    } else out.push(name);
  }
  return "/" + out.join("/");
}

function names(path: string): string[] {
  const p = resolvePath(path);
  if (p === null) throw new Error(`${path}: outside the file system`);
  return p.split("/").filter(Boolean);
}

/** The entry at `path` under `root`, if any. */
export function lookup(root: Directory, path: string): Inode | undefined {
  let node: Inode = root;
  for (const n of names(path)) {
    if (!(node instanceof Directory)) return undefined;
    const child: Inode | undefined = node.contents.get(n);
    if (!child) return undefined;
    node = child;
  }
  return node;
}

/** The folder at `path` under `root`, made with its parents when missing. */
export function mkdirs(root: Directory, path: string): Directory {
  let dir = root;
  for (const n of names(path)) {
    let child = dir.contents.get(n);
    if (!child) {
      child = new Directory(new Map());
      dir.contents.set(n, child);
    }
    if (!(child instanceof Directory)) throw new Error(`${path}: a file is in the way`);
    dir = child;
  }
  return dir;
}

/** Puts a file at `path` under `root`, making its folders. The bytes are copied. */
export function putFile(root: Directory, path: string, data: Uint8Array): File {
  const ns = names(path);
  const name = ns.pop();
  if (!name) throw new Error(`${path}: not a file path`);
  const file = new File(data);
  mkdirs(root, "/" + ns.join("/")).contents.set(name, file);
  return file;
}

/** Every file under `dir`, as absolute paths. */
export function* walk(dir: Directory, prefix = ""): Generator<[string, File]> {
  for (const [n, c] of dir.contents) {
    if (c instanceof Directory) yield* walk(c, `${prefix}/${n}`);
    else if (c instanceof File) yield [`${prefix}/${n}`, c];
  }
}

/**
 * Files the engine's tools read and write by path (`doc_combine`, `page_insert_file`, `out_dir` …),
 * kept in memory. Paths are absolute or relative to `/`.
 */
export class MemoryFiles {
  /** The tree the engine sees as `/`. */
  readonly root = new Directory(new Map());

  /** Writes a file, making its folders. A string is written as UTF-8. */
  write(path: string, data: Uint8Array | string): void {
    putFile(this.root, path, typeof data === "string" ? new TextEncoder().encode(data) : data);
  }

  /** A copy of a file's bytes, or `undefined` when there is no such file. */
  read(path: string): Uint8Array | undefined {
    const f = lookup(this.root, path);
    return f instanceof File ? f.data.slice() : undefined;
  }

  /** Whether a file or folder is at `path`. */
  exists(path: string): boolean {
    return lookup(this.root, path) !== undefined;
  }

  /** Every file under a folder (all by default), as absolute paths. */
  list(dir = "/"): string[] {
    const d = lookup(this.root, dir);
    const base = resolvePath(dir) === "/" ? "" : resolvePath(dir)!;
    return d instanceof Directory ? [...walk(d, base)].map(([p]) => p) : [];
  }

  /** Removes a file, or a folder with everything in it. Returns whether something was there. */
  remove(path: string): boolean {
    const ns = names(path);
    const name = ns.pop();
    if (!name) return false;
    const parent = lookup(this.root, "/" + ns.join("/"));
    return parent instanceof Directory && parent.contents.delete(name);
  }
}

/** The file store an engine uses; `init(module, { files })` takes your own. */
export type Files = MemoryFiles;
