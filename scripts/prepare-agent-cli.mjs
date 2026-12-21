// Build the standalone bin when npm prepares a Git checkout for installation.
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { build } from "esbuild";
import { chmod, copyFile, mkdir } from "node:fs/promises";

const vadDir = dirname(createRequire(import.meta.url).resolve("@ozymandiasthegreat/vad/package.json"));
await build({
  alias: { "@ozymandiasthegreat/vad": join(vadDir, "lib/embedded.js") },
  entryPoints: ["packages/cli/bin/roughcut.js"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: "dist/roughcut.mjs",
  plugins: [{
    name: "workspace-sources",
    setup(builder) {
      builder.onResolve({filter: /^\.\.\/dist\/index\.js$/}, args =>
        args.importer.endsWith("roughcut.js") ? {path: resolve("packages/cli/src/index.ts")} : undefined);
      builder.onResolve({filter: /^@roughcut\/core$/}, () => ({
        path: resolve("packages/core/src/index.ts"),
      }));
    },
  }],
});
await chmod("dist/roughcut.mjs", 0o755);
await copyFile("docs/policies/semantic-edit-v1.md", "dist/semantic-edit-v1.md");
await mkdir("tools", {recursive:true});
await copyFile("packages/core/tools/paraformer_review.py", "tools/paraformer_review.py");
for (const name of ["LICENSE", "PATENTS"]) {
  await copyFile(join(vadDir, name), "dist/libfvad-" + name + ".txt");
}
