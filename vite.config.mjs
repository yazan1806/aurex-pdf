import fs from "node:fs";
for (const dir of ["standard_fonts", "cmaps", "wasm"])
  fs.cpSync("node_modules/pdfjs-dist/" + dir, "public/pdf/" + dir, {
    recursive: true,
  });
import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: { target: "esnext", chunkSizeWarningLimit: 1700 },
});
