/// <reference types="node" />
// Plane seq 925: hostile-input cap registry audit. Enumerates the
// entry points and fails on any undeclared one:
//   - exported parse/import functions (incl. const arrows) in all of
//     src/, recursively (sweep 146: lib+flow only missed marketplace,
//     plugins, workflows, clipboard, stats, store, and views parsers)
//   - fetch call-site files in all of src/, recursively, declared by
//     exact "<file>:fetch" id (a parser entry for the same file no
//     longer satisfies the fetch check), minus FETCH_SITE_EXEMPTIONS
//   - Rust fetch modules (reqwest/plugin_fetch) in src-tauri/src,
//     recursively (nested mcp/clients.rs was invisible), tests excluded
//   - MCP dispatch modules in src/store
// Every registry entry must declare cap + timeout and its evidence
// substring must exist in the named source file. Sweep-131 entry
// points (plugin_fetch, pzfx caps, truncate_table_page,
// activity_payload, materialize bounds via MAX_DRAWINGS, host fetch
// deadlines) are pinned by name.
//   node --import tsx tests/plane33/seq925-cap-registry.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { CAP_REGISTRY, FETCH_SITE_EXEMPTIONS, SMALL_INPUT_PARSERS } from "../../src/lib/cap-registry";

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const declared = new Map(CAP_REGISTRY.map((e) => [e.id, e]));

/** Every file under `dir` (repo-relative), recursively. */
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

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
  for (const path of walk("src")) {
    if (!/\.(ts|tsx)$/.test(path)) continue;
    const src = read(path);
    const names = [
      ...src.matchAll(/^export (?:async )?function ((?:parse|import)[A-Za-z0-9_]*)/gm),
      ...src.matchAll(/^export (?:const|let) ((?:parse|import)[A-Za-z0-9_]*)\s*[:=]/gm),
    ];
    for (const m of names) {
      const id = `${path}:${m[1]}`;
      if (!declared.has(id) && !(id in SMALL_INPUT_PARSERS)) missing.push(id);
    }
  }
  strictEqual(missing.length, 0, `undeclared parsers: ${missing.join(", ")}`);
  // A stale small-input declaration (renamed/removed parser) must not
  // linger as cover for a future same-named surface.
  for (const id of Object.keys(SMALL_INPUT_PARSERS)) {
    const [file, fn] = [id.slice(0, id.lastIndexOf(":")), id.slice(id.lastIndexOf(":") + 1)];
    ok(read(file).includes(fn), `${id} still exists`);
  }
});

check("every fetch call-site file is declared by exact id", () => {
  const missing: string[] = [];
  for (const path of walk("src")) {
    if (!/\.(ts|tsx)$/.test(path) || path in FETCH_SITE_EXEMPTIONS) continue;
    if (/\bfetch\s*\(/.test(read(path)) && !declared.has(`${path}:fetch`)) {
      missing.push(`${path}:fetch`);
    }
  }
  strictEqual(missing.length, 0, `undeclared fetch sites: ${missing.join(", ")}`);
});

check("Rust fetch modules and MCP dispatch are declared", () => {
  const missing: string[] = [];
  for (const path of walk("src-tauri/src")) {
    if (!path.endsWith(".rs") || path.includes("/tests/") || path.endsWith("/main.rs")) continue;
    if (/reqwest|plugin_fetch_hop/.test(read(path))) {
      if (![...declared.keys()].some((k) => k.startsWith(`${path}:`))) missing.push(path);
    }
  }
  ok(
    [...declared.keys()].some((k) => k.startsWith("src/store/mcp-dispatch")),
    "MCP dispatch declared",
  );
  strictEqual(missing.length, 0, `undeclared rust fetch modules: ${missing.join(", ")}`);
});

console.log(`seq925: ${passed} checks passed (${CAP_REGISTRY.length} registry entries)`);
