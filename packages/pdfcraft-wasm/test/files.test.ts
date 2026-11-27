import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type AsyncFs, files, initNode, Pdf } from "../src/node.js";

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const form = () => Pdf.open(fixture("reportlab-form.pdf"), "form.pdf");
const pages = (bytes: Uint8Array | undefined) => {
  const p = Pdf.open(bytes!, "out.pdf");
  const n = p.execute<{ document: { pages: number } }>("doc_info").document.pages;
  p.close();
  return n;
};

beforeAll(() => {
  initNode();
  files.write("/in/a.pdf", fixture("reportlab-form.pdf"));
  files.write("/in/b.pdf", fixture("reportlab-form.pdf"));
});

describe("tools that read and write files", () => {
  it("combines two files from the store into a third", () => {
    const p = form();
    p.execute("doc_combine", { paths: ["/in/a.pdf", "/in/b.pdf"], out: "/out/ab.pdf" });
    expect(pages(files.read("/out/ab.pdf"))).toBe(4);
    p.close();
  });

  it("inserts the pages of a file", () => {
    const p = form();
    p.execute("page_insert_file", { path: "/in/b.pdf", at: 1 });
    expect(p.execute<{ document: { pages: number } }>("doc_info").document.pages).toBe(4);
    expect(pages(p.save({ full: true }))).toBe(4);
    p.close();
  });

  it("extracts pages into a folder, one file each", () => {
    const p = form();
    p.execute("page_extract", { pages: [1, 2], separate: true, out_dir: "/out/pages" });
    const made = files.list("/out/pages");
    expect(made).toHaveLength(2);
    for (const f of made) expect(pages(files.read(f))).toBe(1);
    p.close();
  });

  it("splits a document into a folder", () => {
    const p = form();
    p.execute("doc_split", { out_dir: "/out/split", every: 1 });
    expect(files.list("/out/split")).toHaveLength(2);
    p.close();
  });

  it("runs a batch over a folder and its subfolders", () => {
    files.write("/batch/in/a.pdf", fixture("reportlab-form.pdf"));
    files.write("/batch/in/sub/b.pdf", fixture("reportlab-form.pdf"));
    const p = form();
    p.execute("doc_batch", { paths: ["/batch/in"], recursive: true, out_dir: "/batch/out", steps: ["optimize"] });
    const made = files.list("/batch/out");
    expect(made).toHaveLength(2);
    for (const f of made) expect(pages(files.read(f))).toBe(2);
    p.close();
  });

  it("attaches a file", () => {
    const p = form();
    p.execute("attachment_add", { path: "/in/b.pdf", name: "b.pdf" });
    const again = Pdf.open(p.save({ full: true }), "attached.pdf");
    const { attachments } = again.execute<{ attachments: { name: string; size: number }[] }>("doc_info");
    expect(attachments).toEqual([expect.objectContaining({ name: "b.pdf", size: files.read("/in/b.pdf")!.length })]);
    p.close();
    again.close();
  });

  it("resolves relative paths against cwd", () => {
    files.write("/proj/docs/a.pdf", fixture("reportlab-form.pdf"));
    const p = form();
    p.execute("doc_combine", { paths: ["docs/a.pdf", "../in/b.pdf"], out: "out/ab.pdf" }, { cwd: "/proj" });
    expect(pages(files.read("/proj/out/ab.pdf"))).toBe(4);
    p.close();
  });

  it("says when a file is missing", () => {
    const p = form();
    expect(() => p.execute("doc_combine", { paths: ["/in/a.pdf", "/in/nope.pdf"], out: "/out/x.pdf" })).toThrow(/nope\.pdf/);
    expect(p.execute<{ document: { pages: number } }>("doc_info").document.pages).toBe(2);
    p.close();
  });

  it("sees only the store: the host's files and paths above / are out of reach", () => {
    const p = form();
    expect(() => p.execute("page_insert_file", { path: "/etc/hosts", at: 1 })).toThrow();
    expect(() => p.execute("page_insert_file", { path: "../../etc/hosts", at: 1 })).toThrow();
    expect(() => files.write("../x.pdf", "x")).toThrow(/outside/);
    expect(p.execute<{ document: { pages: number } }>("doc_info").document.pages).toBe(2);
    p.close();
  });
});

describe("the file store", () => {
  it("writes, reads, lists and removes", () => {
    files.write("tmp/note.txt", "hi");
    expect(files.exists("/tmp/note.txt")).toBe(true);
    expect(new TextDecoder().decode(files.read("/tmp/note.txt"))).toBe("hi");
    expect(files.list("/tmp")).toEqual(["/tmp/note.txt"]);
    expect(files.remove("/tmp")).toBe(true);
    expect(files.exists("/tmp/note.txt")).toBe(false);
    expect(files.read("/tmp/note.txt")).toBeUndefined();
  });

  it("survives a crash: the engine restarts with the same files", () => {
    const before = form();
    // A request for more memory than wasm32 can address: Rust panics, the instance traps.
    expect(() => Pdf.open({ length: 0xfffffff0 } as unknown as Uint8Array)).toThrow(/crashed.*capacity overflow/);
    expect(() => before.doc).toThrow(/restarted/);
    expect(files.exists("/in/a.pdf")).toBe(true);
    const p = form();
    p.execute("doc_combine", { paths: ["/in/a.pdf", "/in/b.pdf"], out: "/out/after-crash.pdf" });
    expect(pages(files.read("/out/after-crash.pdf"))).toBe(4);
    p.close();
  });
});

/** An async file system in memory, shaped like just-bash's; each call waits a tick. */
class SlowFs implements AsyncFs {
  readonly data = new Map<string, Uint8Array>();
  readonly dirs = new Set(["/"]);
  readonly reads: string[] = [];
  private tick = () => new Promise((r) => setTimeout(r, 1));
  private parent = (p: string) => p.slice(0, p.lastIndexOf("/")) || "/";
  put(path: string, bytes: Uint8Array) {
    this.data.set(path, bytes);
    for (let d = this.parent(path); !this.dirs.has(d); d = this.parent(d)) this.dirs.add(d);
  }
  async readFileBuffer(path: string) {
    await this.tick();
    this.reads.push(path);
    const b = this.data.get(path);
    if (!b) throw new Error(`ENOENT: ${path}`);
    return b;
  }
  async writeFile(path: string, content: Uint8Array) {
    await this.tick();
    this.put(path, content.slice());
  }
  async exists(path: string) {
    await this.tick();
    return this.data.has(path) || this.dirs.has(path);
  }
  async stat(path: string) {
    if (!(await this.exists(path))) throw new Error(`ENOENT: ${path}`);
    return { isFile: this.data.has(path), isDirectory: this.dirs.has(path) };
  }
  async readdir(path: string) {
    await this.tick();
    const prefix = path === "/" ? "/" : `${path}/`;
    const names = [...this.data.keys(), ...this.dirs].filter((p) => p.startsWith(prefix) && p !== path).map((p) => p.slice(prefix.length).split("/")[0]);
    return [...new Set(names)];
  }
  async mkdir(path: string) {
    await this.tick();
    for (let d = path; !this.dirs.has(d); d = this.parent(d)) this.dirs.add(d);
  }
}

describe("executeAsync with an async file system", () => {
  const project = () => {
    const fs = new SlowFs();
    fs.put("/project/docs/a.pdf", fixture("reportlab-form.pdf"));
    fs.put("/project/docs/b.pdf", fixture("reportlab-form.pdf"));
    fs.put("/project/docs/sub/c.pdf", fixture("reportlab-form.pdf"));
    return fs;
  };

  it("loads the named paths first when JSPI is off, and writes the results back", async () => {
    const fs = project();
    const p = form();
    await p.executeAsync("doc_combine", { paths: ["/project/docs/a.pdf", "/project/docs/b.pdf"], out: "/project/out/ab.pdf" }, { fs, jspi: false });
    expect(pages(fs.data.get("/project/out/ab.pdf"))).toBe(4);
    await p.executeAsync("doc_batch", { paths: ["docs"], recursive: true, out_dir: "batch", steps: ["optimize"] }, { fs, cwd: "/project", jspi: false });
    expect([...fs.data.keys()].filter((k) => k.startsWith("/project/batch/"))).toHaveLength(3);
    expect(files.exists("/project")).toBe(false);
    p.close();
  });

  it.skipIf(typeof (WebAssembly as { Suspending?: unknown }).Suspending !== "function")(
    "fetches what the engine opens while it runs (JSPI)",
    async () => {
      const promising = vi.spyOn(WebAssembly as unknown as { promising: (f: unknown) => unknown }, "promising");
      const fs = project();
      const p = form();
      await p.executeAsync("page_insert_file", { path: "docs/b.pdf", at: 1 }, { fs, cwd: "/project" });
      expect(promising).toHaveBeenCalled();
      expect(fs.reads).toEqual(["/project/docs/b.pdf"]);
      expect(p.execute<{ document: { pages: number } }>("doc_info").document.pages).toBe(4);
      await p.executeAsync("doc_batch", { paths: ["/project/docs"], recursive: true, out_dir: "/project/batch", steps: ["optimize"] }, { fs });
      expect([...fs.data.keys()].filter((k) => k.startsWith("/project/batch/"))).toHaveLength(3);
      await expect(p.executeAsync("doc_combine", { paths: ["/project/docs/a.pdf", "/project/nope.pdf"], out: "/project/x.pdf" }, { fs })).rejects.toThrow(/nope\.pdf/);
      // Sync calls still work on the same instance between async ones.
      expect(p.execute<{ document: { pages: number } }>("doc_info").document.pages).toBe(4);
      promising.mockRestore();
      p.close();
    },
  );

  it("runs one call at a time", async () => {
    const fs = project();
    const p = form();
    const running = p.executeAsync("doc_combine", { paths: ["/project/docs/a.pdf", "/project/docs/b.pdf"], out: "/project/out/two.pdf" }, { fs });
    expect(() => p.execute("doc_info")).toThrow(/still running/);
    await running;
    expect(pages(fs.data.get("/project/out/two.pdf"))).toBe(4);
    p.close();
  });
});
