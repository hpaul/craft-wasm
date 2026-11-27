import * as glue from "../wasm/photocraft.js";
import { engine, Handle } from "./_shared/engine.js";

/** The upstream release this package's engine is built from, such as "v0.23.1". */
export { UPSTREAM_VERSION } from "./_upstream.js";

export type CommandInfo = { id: string; label: string; menu: string[]; params: string; enabled: boolean; [k: string]: unknown };
/** What `save` writes. Flat formats (png, jpg, webp, gif, bmp) flatten the layers. */
export type Format = "png" | "jpg" | "jpeg" | "webp" | "tif" | "tiff" | "psd" | "psb" | "ora" | "pcraft" | "gif" | "bmp" | "tga" | "qoi";
/** `file.new`'s parameters. */
export type CreateOptions = { width?: number; height?: number; resolution?: number; colorMode?: string; bitDepth?: number; background?: string; name?: string; [k: string]: unknown };
export type OpenOptions = {
  /** Open a PSD or PSB that would need a lot of memory. */
  approveHighMemory?: boolean;
  /** Resolution a PDF page is rasterised at (default 300). */
  pdfDpi?: number;
};
export type SaveOptions = {
  /** JPEG and lossy WebP quality, 1 to 100. */
  quality?: number;
  /** WebP: lossless instead of lossy. */
  lossless?: boolean;
  /** TIFF: keep the layers (off: a flat TIFF). */
  tiffLayers?: boolean;
};
/** `info()`: the document, with its layers. */
export type PhotoInfo = { name: string; width: number; height: number; [k: string]: unknown };

const eng = engine("photocraft-wasm", glue);
/** Loads the engine from a compiled module (Convex, Workers). Browsers use `initAsync`, Node `initNode`. */
export const init = eng.init;
/** Loads the engine asynchronously: browsers refuse to start a module this size synchronously. */
export const initAsync = eng.initAsync;

export class Photo extends Handle<glue.Photo> {
  /** A new document (`file.new`): `{ width, height, resolution, background: "white" | "transparent", … }`. */
  static create(options: CreateOptions = {}): Photo {
    const gen = eng.ready();
    return eng.guard(() => new Photo(glue.Photo.create(JSON.stringify(options)), gen, eng, "photocraft-wasm"));
  }

  /** Opens a file from bytes. The extension in `name` picks the format. */
  static open(bytes: Uint8Array, name = "image.png", options: OpenOptions = {}): Photo {
    const gen = eng.ready();
    return eng.guard(() => new Photo(glue.Photo.open(name, bytes, JSON.stringify(options)), gen, eng, "photocraft-wasm"));
  }

  /** Runs one engine command. See `commands()` for the list and each command's params. */
  execute<T = unknown>(command: string, params: Record<string, unknown> = {}): T {
    return this.call((raw) => JSON.parse(raw.execute(command, JSON.stringify(params))) as T);
  }

  /** The document as file bytes. */
  save(format: Format = "png", options: SaveOptions = {}): Uint8Array {
    return this.call((raw) => raw.save(format, JSON.stringify(options)));
  }

  /** The flattened image as PNG, scaled to fit `maxSide` pixels (0: full size). */
  render(maxSide = 0): Uint8Array {
    return this.call((raw) => raw.render(maxSide));
  }

  /** Size, colour mode, depth, resolution and layers. */
  info(): PhotoInfo {
    return this.call((raw) => JSON.parse(raw.info()) as PhotoInfo);
  }

  /** Notes from opening and saving since the last call (approximations, missing fonts). */
  warnings(): string[] {
    return this.call((raw) => JSON.parse(raw.warnings()) as string[]);
  }
}

/** Every command the engine knows. */
export function commands(): CommandInfo[] {
  eng.ready();
  return eng.guard(() => JSON.parse(glue.commands()) as CommandInfo[]);
}
