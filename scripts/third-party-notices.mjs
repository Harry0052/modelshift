// Generates THIRD_PARTY_NOTICES.md from the package metadata of every direct dependency.
// Usage: node scripts/third-party-notices.mjs > THIRD_PARTY_NOTICES.md   (run `npm ci` in . and demo/ first)
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const rows = [];
for (const dir of [".", "demo"]) {
  const manifest = JSON.parse(readFileSync(path.join(root, dir, "package.json"), "utf8"));
  for (const kind of ["dependencies", "devDependencies"]) {
    for (const name of Object.keys(manifest[kind] ?? {})) {
      const meta = JSON.parse(
        readFileSync(path.join(root, dir, "node_modules", name, "package.json"), "utf8"),
      );
      const home = typeof meta.homepage === "string" ? meta.homepage : (meta.repository?.url ?? "");
      rows.push([
        name,
        meta.version,
        meta.license ?? "UNKNOWN",
        kind === "dependencies" ? "runtime" : "development",
        dir === "." ? "engine and CLI" : "demo site",
        home.replace(/^git\+/, "").replace(/\.git$/, ""),
      ]);
    }
  }
}
rows.sort((a, b) => a[4].localeCompare(b[4]) || a[0].localeCompare(b[0]));
console.log("# Third-party notices\n");
console.log(
  "Every direct dependency, its exact installed version and license, read from its `package.json` by `scripts/third-party-notices.mjs`. Transitive dependencies are listed in `package-lock.json` and `demo/package-lock.json`.\n",
);
console.log(
  "| Package | Version | License | Kind | Used by | Source |\n| --- | --- | --- | --- | --- | --- |",
);
for (const row of rows) console.log(`| ${row.join(" | ")} |`);
console.log("\nData sources and their licenses are listed in `docs/data-sources.md`.");
