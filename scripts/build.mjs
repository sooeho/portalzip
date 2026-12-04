import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createZip } = require("../extension/lib/zip.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const extDir = path.join(root, "extension");
const distDir = path.join(root, "dist");

function collectFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, base));
    } else {
      const rel = path.relative(base, full).split(path.sep).join("/");
      out.push({ name: rel, data: fs.readFileSync(full) });
    }
  }
  return out;
}

const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"));
if (manifest.manifest_version !== 3) {
  throw new Error("Expected Manifest V3");
}

const entries = collectFiles(extDir);
const zipBytes = createZip(entries);
fs.mkdirSync(distDir, { recursive: true });
const outFile = path.join(distDir, `portalzip-v${manifest.version}-cws.zip`);
fs.writeFileSync(outFile, zipBytes);
console.log(`Packaged ${entries.length} files (${(zipBytes.length / 1024).toFixed(1)} KB) -> ${outFile}`);
