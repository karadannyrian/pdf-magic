import { cp, mkdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const output = new URL("public/pdfjs/", root);
await mkdir(output, { recursive: true });
for (const asset of ["cmaps", "standard_fonts", "wasm", "iccs", "LICENSE"]) {
  await cp(new URL(`node_modules/pdfjs-dist/${asset}`, root), new URL(asset, output), { recursive: true });
}
