/// <reference types="node" />
// M7-2 regression tests: 4 deterministic synthetic domain starter projects in samples/.
// Run: node --import tsx tests/domain-samples.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseProjectFile, serializeProjectFile } from "../src/lib/project-file";
import { buildDomainSamples } from "../scripts/generate-domain-samples";

const SAMPLES_DIR = fileURLToPath(new URL("../samples/", import.meta.url));
const expected = buildDomainSamples();
const names = Object.keys(expected);

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const stripSavedAt = (json: string) => json.replace(/"savedAt":\s*"[^"]*"/, '"savedAt": "<normalized>"');

check("all 4 domain sample .hlx files exist and match deterministic generator", () => {
  strictEqual(names.length, 4);
  for (const filename of names) {
    const disk = readFileSync(`${SAMPLES_DIR}${filename}`, "utf8");
    const regen = serializeProjectFile(expected[filename]!);
    strictEqual(
      stripSavedAt(disk),
      stripSavedAt(regen),
      `samples/${filename} is out of date with scripts/generate-domain-samples.ts`,
    );
  }
});

check("every sample parses cleanly with intact parent-child links and non-empty tables", () => {
  for (const filename of names) {
    const raw = readFileSync(`${SAMPLES_DIR}${filename}`, "utf8");
    const parsed = parseProjectFile(JSON.parse(raw));
    ok(!("error" in parsed), `${filename} parse failed: ${"error" in parsed ? parsed.error : ""}`);
    if ("error" in parsed) continue;
    // Sweep 175 C8: valid params only — a sample that parses with
    // repair warnings (unknown model, unknown param keys) is broken
    // even when it opens.
    deepStrictEqual(parsed.issues, [], `${filename} parse warnings: ${JSON.stringify(parsed.issues)}`);
    // updated may be true from the graph-palette backfill alone;
    // repair warnings (issues, above) are the broken-sample signal.
    const project = parsed.project;
    const nodes = Object.values(project.nodes);
    const tables = nodes.filter((n) => n.type === "table");
    const analyses = nodes.filter((n) => n.type === "analysis");
    const graphs = nodes.filter((n) => n.type === "graph");
    ok(tables.length >= 1, `${filename} missing tables`);
    ok(analyses.length >= 1, `${filename} missing analyses`);
    ok(graphs.length >= 1, `${filename} missing graphs`);
    for (const t of tables) {
      ok(t.data && t.data.columns.length >= 2 && t.data.rows.length >= 3, `${filename} table ${t.name} empty`);
    }
    for (const child of [...analyses, ...graphs]) {
      ok(child.parentId && project.nodes[child.parentId], `${filename} orphan node ${child.name}`);
      deepStrictEqual((project.childOrder[child.parentId] ?? []).includes(child.id), true);
    }
  }
});

console.log(`\n${passed}/${passed} checks passed.`);
