// For Convex: imported by each package's /convex entry, before the user's .wasm import.
// Convex's .wasm loader decodes the module with Uint8Array.fromBase64, which the Node runtime
// (Node 24, convex 1.51.0) lacks; imports run in order, so this defines it first.
const U8 = Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array };
if (typeof U8.fromBase64 !== "function") {
  U8.fromBase64 = (s: string) => {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
}
export {};
