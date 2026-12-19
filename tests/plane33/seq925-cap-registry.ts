/// <reference types="node" />
// Plane seq 925: hostile-input cap registry audit. Enumerates the
// entry points and fails on any undeclared one:
//   - exported parse/import functions in src/lib + src/flow
//   - fetch( call-site files in src/lib, src/flow, src/store
//   - Rust fetch modules (reqwest/plugin_fetch) in src-tauri/src
//   - MCP dispatch modules in src/store
// Every registry entry must declare cap + timeout and its evidence
// substring must exist in the named source file. Sweep-131 entry
// points (plugin_fetch, pzfx caps, truncate_table_page,
// activity_payload, materialize bounds via MAX_DRAWINGS, host fetch
// deadlines) are pinned by name.
//   node --import tsx tests/plane33/seq925-cap-registry.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CAP_REGISTRY, SMALL_INPUT_PARSERS } from "../../src/lib/cap-registry";

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const declared = new Map(CAP_REGISTRY.map((e) => [e.id, e]));

check("every entry declares cap + timeout and evidence exists in source", () => {
  for (const e of CAP_REGISTRY) {
    ok(e.cap.length > 3 && e.timeout.length > 3, `${e.id} declares cap+timeout`);
    const file = e.id.split(":")[0];
    ok(read(file).includes(e.evidence), `${e.id} evidence ${JSON.stringify(e.evidence)} in ${file}`);
  }
  strictEqual(new Set(CAP_REGISTRY.map((e) => e.id)).size, CAP_REGISTRY.length, "ids unique");
});

check("sweep-131 entry points are registered", () => {
  for (const id of [
    "src-tauri/src/plugin_fetch.rs:plugin_fetch_hop",
    "src/lib/pzfx.ts:parsePzfx",
    "src-tauri/src/ai_chat_tools.rs:truncate_table_page",
    "src-tauri/src/mcp/readers.rs:activity_payload",
    "src/lib/layout-objects.ts:parseDrawingTransfer",
    "src/lib/version.ts:fetch",
  ]) {
    ok(declared.has(id), `${id} registered`);
  }
});

check("every exported parse/import function is declared", () => {
  const missing: string[] = [];
  for (const dir of ["src/lib", "src/flow"]) {
    for (const name of readdirSync(new URL(dir, root))) {
      if (!name.endsWith(".ts")) continue;
      const src = read(`${dir}/${name}`);
      for (const m of src.matchAll(/^export (?:async )?function ((?:parse|import)[A-Za-z0-9]*)/gm)) {
        const id = `${dir}/${name}:${m[1]}`;
        if (!declared.has(id) && !(id in SMALL_INPUT_PARSERS)) missing.push(id);
      }
    }
  }
  strictEqual(missing.length, 0, `undeclared parsers: ${missing.join(", ")}`);
});

check("every fetch( call-site file is declared", () => {
  const missing: string[] = [];
  for (const dir of ["src/lib", "src/flow", "src/store"]) {
    for (const name of readdirSync(new URL(dir, root))) {
      if (!/\.(ts|tsx)$/.test(name) || name === "cap-registry.ts") continue; // the registry names fetch sites, it is not one
      if (read(`${dir}/${name}`).includes("fetch(")) {
        const id = `${dir}/${name}:fetch`;
        if (![...declared.keys()].some((k) => k.startsWith(`${dir}/${name}:`))) missing.push(id);
      }
    }
  }
  strictEqual(missing.length, 0, `undeclared fetch sites: ${missing.join(", ")}`);
});

check("Rust fetch modules and MCP dispatch are declared", () => {
  const missing: string[] = [];
  for (const name of readdirSync(new URL("src-tauri/src", root))) {
    if (!name.endsWith(".rs")) continue;
    const src = read(`src-tauri/src/${name}`);
    if (/reqwest|plugin_fetch_hop/.test(src) && name !== "main.rs") {
      if (![...declared.keys()].some((k) => k.startsWith(`src-tauri/src/${name}:`))) {
        missing.push(`src-tauri/src/${name}`);
      }
    }
  }
  ok(
    [...declared.keys()].some((k) => k.startsWith("src/store/mcp-dispatch")),
    "MCP dispatch declared",
  );
  strictEqual(missing.length, 0, `undeclared rust fetch modules: ${missing.join(", ")}`);
});

console.log(`seq925: ${passed} checks passed (${CAP_REGISTRY.length} registry entries)`);
