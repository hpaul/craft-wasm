// What every package shares: loading the WebAssembly engine, and what happens when it crashes.
// One source: each package's build copies this folder to src/_shared.

/** The two loaders wasm-bindgen's `--target web` glue exports. */
export type Glue = {
  initSync(options: { module: WebAssembly.Module }): unknown;
  default(options: { module_or_path: WebAssembly.Module | Response | BufferSource | URL | string }): Promise<unknown>;
};

export type Engine = ReturnType<typeof engine>;

export function engine(name: string, glue: Glue) {
  let module: WebAssembly.Module | undefined;
  /** Set once the engine trapped: a WebAssembly panic ends the whole instance. */
  let crashed = false;
  let loaded = false;
  /** Counts instances, so a document knows when the one it lived in is gone. */
  let generation = 0;

  const self = {
    /**
     * Loads the engine synchronously from a compiled module: in Convex or Cloudflare Workers the
     * default import of the package's `.wasm` file; in Node use `initNode` from `<package>/node`.
     */
    init(wasm: WebAssembly.Module): void {
      module = wasm;
      glue.initSync({ module: wasm });
      generation++;
      crashed = false;
      loaded = true;
    },

    /** Loads the engine asynchronously. Browsers need this for a module over 8 MB. */
    async initAsync(wasm: WebAssembly.Module | Response | BufferSource | URL | string): Promise<void> {
      await glue.default({ module_or_path: wasm });
      module = wasm instanceof WebAssembly.Module ? wasm : undefined;
      generation++;
      crashed = false;
      loaded = true;
    },

    /** Starts a fresh instance after a crash, when it can; returns the current generation. */
    ready(): number {
      if (loaded && !crashed) return generation;
      if (!module) throw new Error(crashed ? `${name}: the engine crashed; call initAsync() again` : `${name}: call init(module) or initAsync() first`);
      self.init(module);
      return generation;
    },

    /** Runs `f`; if the engine traps, marks it for a fresh start and says the document is gone. */
    guard<T>(f: () => T): T {
      try {
        return f();
      } catch (e) {
        if (e instanceof WebAssembly.RuntimeError) {
          crashed = true;
          throw new Error(`${name}: the engine crashed (${e.message}); open the document again`);
        }
        throw e;
      }
    },

    /** Whether a document made in generation `gen` still lives in the current instance. */
    current(gen: number): boolean {
      return !crashed && gen === generation;
    },
  };
  return self;
}

/** A document living in the engine: one Rust object behind wasm-bindgen. */
export class Handle<Raw extends { free(): void }> {
  private freed = false;
  protected constructor(
    protected readonly raw: Raw,
    private readonly gen: number,
    private readonly eng: Engine,
    private readonly name: string,
  ) {}

  /** Runs `f` on the raw object, after checking the document is still usable. */
  protected call<T>(f: (raw: Raw) => T): T {
    if (this.freed) throw new Error(`${this.name}: this document is closed`);
    if (!this.eng.current(this.gen)) throw new Error(`${this.name}: the engine restarted after a crash; open the document again`);
    return this.eng.guard(() => f(this.raw));
  }

  /** Frees the document's memory. */
  close(): void {
    if (this.freed) return;
    this.freed = true;
    // A document from before a crash lived in the old instance; there is nothing to free.
    if (this.eng.current(this.gen)) this.raw.free();
  }
}
