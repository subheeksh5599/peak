// Copies the built app into the landing's static site at web/app/.
import fs from "node:fs";
import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.resolve(here, "../dist");
const out = path.resolve(here, "../../web/app");
if (!fs.existsSync(path.join(dist, "index.html"))) throw new Error("app/dist is missing: run vite build first");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(dist, out, { recursive: true });
console.log(`published ${dist} -> ${out}`);
