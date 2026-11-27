# photocraft-wasm

The headless PhotoCraft photo editor: open a PSD, JPEG, PNG, WebP or TIFF, run its 1000 commands (layers, masks, adjustment layers, filters, type, crop and resize), save PSD, JPEG, PNG, WebP or TIFF, or render a PNG preview. WebAssembly, for Node, Convex, Cloudflare Workers and browsers; no UI, no GPU (PhotoCraft's CPU compositor).

Unofficial. Based on PhotoCraft by the ArtCraft team ([source](https://github.com/storytold/photocraft)); not affiliated with them. The PhotoCraft release inside is in `package.json` (`upstream`) and exported as `UPSTREAM_VERSION`.

```sh
npm install photocraft-wasm
```

```ts
import { initNode, Photo } from "photocraft-wasm/node";
initNode();
const p = Photo.open(bytes, "IMG_0001.jpg");
p.execute("image.crop", { x: 400, y: 0, width: 3226, height: 4032 });
p.execute("image.imageSize", { width: 1080 });
p.execute("layer.newAdjustmentLayer.curves", { points: [[0, 0], [64, 56], [192, 204], [255, 255]] });
p.execute("type.create", { x: 60, y: 1290, text: "Funchal", size: 56, color: "#ffffff" });
const psd = p.save("psd");                       // the layers kept
p.execute("layer.flattenImage");
p.execute("filter.sharpen.unsharpMask", { amount: 250, radius: 0.3 });
const jpg = p.save("jpg", { quality: 85 });
const preview = p.render(600);                   // PNG, fit in 600 px
```

`commands()` lists every command with its parameters: the same set PhotoCraft's CLI and MCP server use.

- **Memory:** a document needs about 12 bytes per pixel while open (a 16 MP photo: about 200 MB), and filters that look around each pixel need about twice that while they run; Shadows/Highlights about four times. Resize large photos before filtering, and run the engine where a big photo cannot take the whole process (a worker or child process).
- **HEIC:** not included. PhotoCraft makes HEIC/HEIF decoding an opt-in build feature, and this build leaves it out.
- **Convex:** `import { init } from "photocraft-wasm/convex"`, then import the `.wasm` file and pass it to `init`; use a Node action.
- **Browsers:** `await initAsync(new URL("photocraft-wasm/photocraft.wasm", import.meta.url))`.

Full guide, the Convex details and how it is built: [github.com/hpaul/craft-wasm](https://github.com/hpaul/craft-wasm).

MIT OR Apache-2.0, as upstream. `THIRD-PARTY-LICENSES.md` lists every crate compiled into the `.wasm`.
