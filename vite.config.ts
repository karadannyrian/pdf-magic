import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwind(), {
    name: "pdf-magic-local-policy",
    apply: "build",
    transformIndexHtml: () => [{ tag: "meta", injectTo: "head-prepend", attrs: {
      "http-equiv": "Content-Security-Policy",
      content: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    } }],
  }],
  resolve: {alias: {"@": fileURLToPath(new URL(".", import.meta.url))}},
  server: { host: "localhost", port: 5173, strictPort: true },
  preview: { host: "localhost", port: 4173, strictPort: true },
});
