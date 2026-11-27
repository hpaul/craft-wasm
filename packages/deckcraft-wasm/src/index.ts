import * as glue from "../wasm/deckcraft.js";
import { engine, Handle } from "./_shared/engine.js";

/** The upstream release this package's engine is built from, such as "v0.19.1". */
export { UPSTREAM_VERSION } from "./_upstream.js";

export type CommandInfo = { id: string; label: string; params: string; enabled: boolean; [k: string]: unknown };
export type Format = "pptx" | "potx" | "ppsx" | "pdf" | "deckcraft" | "outline" | "rtf";

const eng = engine("deckcraft-wasm", glue);
/** Loads the engine from a compiled module (Convex, Workers). Browsers use `initAsync`, Node `initNode`. */
export const init = eng.init;
/** Loads the engine asynchronously: browsers refuse to start a module this size synchronously. */
export const initAsync = eng.initAsync;

export class Deck extends Handle<glue.Deck> {
  /** A new presentation. `options` go to `file.new`, such as `{ theme: "Nocturne" }`. */
  static create(options?: Record<string, unknown>): Deck {
    const gen = eng.ready();
    return eng.guard(() => new Deck(new glue.Deck(options ? JSON.stringify(options) : undefined), gen, eng, "deckcraft-wasm"));
  }

  /** Opens a presentation from bytes: pptx, potx, ppsx, ppt (import) or deckcraft. */
  static open(bytes: Uint8Array, name = "Presentation.pptx"): Deck {
    const gen = eng.ready();
    return eng.guard(() => new Deck(glue.Deck.open(name, bytes), gen, eng, "deckcraft-wasm"));
  }

  /** Runs one engine command. See `commands()` for the list and each command's params. */
  execute<T = unknown>(command: string, params: Record<string, unknown> = {}): T {
    return this.call((raw) => JSON.parse(raw.execute(command, JSON.stringify(params))) as T);
  }

  /** The presentation as file bytes. */
  save(format: Format = "pptx"): Uint8Array {
    return this.call((raw) => raw.save(format));
  }

  /** One slide as PNG bytes. `slide` counts from 0; `scale` is pixels per point (1 = 72 dpi). */
  render(slide = 0, scale = 1): Uint8Array {
    return this.call((raw) => raw.render(slide, scale));
  }
}

/** Every command the engine knows. */
export function commands(): CommandInfo[] {
  eng.ready();
  return eng.guard(() => JSON.parse(glue.commands()) as CommandInfo[]);
}

/**
 * Adds a font (TTF, OTF or TTC bytes) for every deck in this instance. The build carries only
 * Inter and BIZ UDPGothic; add the fonts a deck names (or metric-compatible ones) to render it faithfully.
 */
export function addFont(bytes: Uint8Array): void {
  eng.ready();
  eng.guard(() => glue.addFont(bytes));
}
