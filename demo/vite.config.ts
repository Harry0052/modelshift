import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// DEMO_PORT keeps parallel local runs apart; the default suits a normal checkout.
const port = Number(process.env.DEMO_PORT ?? 4173);
const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const { version } = JSON.parse(readFileSync(here("../package.json"), "utf8")) as {
  version: string;
};

export default defineConfig({
  base: "./", // relative asset paths: the same build works at /<repo>/ on GitHub Pages and on localhost
  build: { outDir: "dist", emptyOutDir: true, sourcemap: true },
  define: { __TOOL_VERSION__: JSON.stringify(version) },
  resolve: {
    // The engine reads its version from package.json with node:fs; the browser gets it at build time.
    alias: [{ find: /^\.\/version\.js$/, replacement: here("./src/tool-version.ts") }],
  },
  server: { host: "127.0.0.1", port, strictPort: true },
  preview: { host: "127.0.0.1", port, strictPort: true },
});
