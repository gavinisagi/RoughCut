import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

const vadDir = dirname(createRequire(import.meta.url).resolve("@ozymandiasthegreat/vad/package.json"));
const notices = ["LICENSE", "PATENTS"].map(name => readFileSync(join(vadDir, name), "utf8")).join("\n");

export default defineConfig({
  main: {
    // Bundle WASM in the main executable so even packaged apps work offline.
    resolve: { alias: { "@ozymandiasthegreat/vad": join(vadDir, "lib/embedded.js") } },
    plugins: [externalizeDepsPlugin(), {
      name: "libfvad-notices",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "libfvad-NOTICES.txt", source: notices });
      }
    }],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react()],
  },
});
