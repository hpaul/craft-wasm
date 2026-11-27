// Entry point for Convex. Import it before the .wasm file: Convex's .wasm loader decodes the
// module with Uint8Array.fromBase64, which the Node runtime (Node 24, convex 1.51.0) lacks, and
// imports run in order, so this one defines it first. The default runtime already has it.
const U8 = Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array };
if (typeof U8.fromBase64 !== "function") {
  U8.fromBase64 = (s: string) => {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
}

export * from "./index.js";
