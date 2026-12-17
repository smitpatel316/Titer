// Pack only the reviewed manifest, single JS entry and optional README.
// Never include a signing key, a dependency tree or a user's local settings.
import JSZip from "jszip";
import { lstat, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadPluginFromZip } from "../src/plugins/loader";
import { validatePluginManifest } from "../src/plugins/manifest";
import { sha256Hex } from "../src/marketplace/hash";

const [, , dir, out] = process.argv;
if (!dir || !out) throw new Error("Usage: npm run extension:pack -- <directory> <output.zip>");
const zip = new JSZip();
const read = async (name: string) => {
  const file = join(dir, name);
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size > 5 * 1024 * 1024) throw new Error("Invalid extension file " + name);
  const bytes = await readFile(file);
  zip.file(name, bytes, { date: new Date("2000-01-01T00:00:00Z") });
  return bytes;
};
const validation = validatePluginManifest(JSON.parse((await read("plugin.json")).toString("utf8")));
if ("errors" in validation) throw new Error(validation.errors.join(" "));
const { entry } = validation.manifest;
if (!entry || !/^[a-zA-Z0-9_-]+\.js$/.test(entry)) throw new Error("Provide one JS entry at the package root.");
await read(entry);
try {
  await read("README.md");
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
}
const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
const checked = await loadPluginFromZip(bytes, out);
if ("errors" in checked) throw new Error(checked.errors.join(" "));
await writeFile(out, bytes, { flag: "wx" });
console.log(await sha256Hex(bytes), out);
