#!/usr/bin/env node
// Expected-values manifest + differ for the side-by-side QA (PLAN.md
// §3, §11). Pure Node, no dependencies.
//
//   node diff-reference.mjs                  # manifest of tests/reference.json
//   node diff-reference.mjs <reference.json> # manifest of another file
//   node diff-reference.mjs <reference.json> <actual.json>
//
// Manifest mode prints the entry count and keys — the expected-values
// list a Linux/Mac run records against. Diff mode compares each
// reference entry with the actual entry of the same key by exact JSON
// equality and lists missing/extra/differing keys; it exits 1 when
// they differ. GUI/display-precision tolerance judgement (PLAN.md §3)
// stays with the human run — this tool only keeps the key accounting
// honest and reproducible.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const [referencePath = join(repoRoot, "tests", "reference.json"), actualPath] = process.argv.slice(2);

const load = (path) => {
  const data = JSON.parse(readFileSync(path, "utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`${path}: expected a JSON object keyed by check name`);
  }
  return data;
};

const reference = load(referencePath);
const keys = Object.keys(reference).sort();

if (!actualPath) {
  console.log(JSON.stringify({ reference: referencePath, entries: keys.length, keys }, null, 2));
  process.exit(0);
}

const actual = load(actualPath);
const missing = keys.filter((k) => !(k in actual));
const extra = Object.keys(actual).filter((k) => !(k in reference)).sort();
const differing = keys.filter(
  (k) => k in actual && JSON.stringify(reference[k]) !== JSON.stringify(actual[k]),
);

console.log(
  `reference=${keys.length} actual=${Object.keys(actual).length} ` +
    `missing=${missing.length} extra=${extra.length} differing=${differing.length}`,
);
for (const label of ["missing", "extra", "differing"]) {
  const list = label === "missing" ? missing : label === "extra" ? extra : differing;
  for (const key of list) console.log(`${label}: ${key}`);
}
process.exit(missing.length + extra.length + differing.length === 0 ? 0 : 1);
