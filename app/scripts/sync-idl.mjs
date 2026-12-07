// The app reads the program interface the keeper ships (keeper/idl/peak.json).
import fs from "node:fs";
const src = new URL("../../keeper/idl/peak.json", import.meta.url);
const dst = new URL("../src/lib/peak-idl.json", import.meta.url);
fs.copyFileSync(src, dst);
