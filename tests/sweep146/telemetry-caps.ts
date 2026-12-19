/// <reference types="node" />
// Sweep 146 pins (telemetry + cap registry): window fd4c2e1f..ce7d2c66,
// code-reading only.
// 1. seq927 single-sourced bucket/schema constants but left three
//    validators disagreeing: telemetry-audit accepted osMajor up to 99
//    (schema/ingest: 40), flowJoUsedDays up to the generic count cap
//    (wire: 31), and largeOpen time buckets lt100ms/100ms_1s that
//    reliability never emits and ingest rejects. MAX_OS_MAJOR and the
//    schema version were also still literal copies in ingest/audit.
// 2. seq925's cap audit only enumerated src/lib + src/flow parsers and
//    src/lib/flow/store fetch sites (top-level Rust only), so the
//    marketplace/plugin/workflow/clipboard/WebR surfaces were
//    undeclared — and the marketplace default fetchers had neither a
//    deadline nor a byte cap. The audit now walks all of src/
//    recursively, requires exact "<file>:fetch" declarations, and the
//    marketplace fetchers are bounded; compensation parsers gained
//    the 512-parameter cap gating/wsp already enforced, and the
//    version fallback body read is byte-capped.
//   node --import tsx tests/sweep146/telemetry-caps.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../../src/lib/telemetry-constants";
import * as schema from "../../src/lib/telemetry-schema";
import { assertAllowlistedTelemetry } from "../../src/lib/telemetry-audit";
import { CAP_REGISTRY, FETCH_SITE_EXEMPTIONS } from "../../src/lib/cap-registry";
import { parseSpilloverCsv, parseSpilloverKeyword } from "../../src/flow/compensation";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

const ctx = {
  analysisTypes: new Set<string>(),
  graphTypes: new Set<string>(),
  errorClasses: new Set<string>(C.TELEMETRY_ERROR_CLASSES),
};
const payload = (over: Record<string, unknown>) => ({
  v: C.TELEMETRY_SCHEMA_VERSION,
  day: "2026-12-19",
  platform: "macos",
  arch: "arm64",
  appVersion: "2.13.2",
  osMajor: 15,
  usage: { flowJoUsedDays: 1 },
  ...over,
});

check("osMajor bound is single-sourced and audit matches the wire", () => {
  strictEqual(C.TELEMETRY_MAX_OS_MAJOR, 40);
  strictEqual(schema.MAX_OS_MAJOR, C.TELEMETRY_MAX_OS_MAJOR);
  assertAllowlistedTelemetry(payload({ osMajor: 40 }), ctx);
  throws(() => assertAllowlistedTelemetry(payload({ osMajor: 41 }), ctx), /osMajor/);
  for (const f of ["src/lib/telemetry-ingest.ts", "src/lib/telemetry-audit.ts"]) {
    const src = read(f);
    ok(src.includes("TELEMETRY_MAX_OS_MAJOR"), `${f} uses the shared osMajor bound`);
    ok(src.includes("TELEMETRY_SCHEMA_VERSION"), `${f} uses the shared schema version`);
    ok(!src.includes("v !== 1"), `${f} has no literal schema-version copy`);
  }
  ok(!read("src/lib/telemetry-schema.ts").includes('ctx.platform !== "macos"'),
    "schema platform check reads the shared list");
});

check("audit flowJo and largeOpen buckets match ingest/reliability", () => {
  assertAllowlistedTelemetry(payload({ usage: { flowJoUsedDays: 31 } }), ctx);
  throws(() => assertAllowlistedTelemetry(payload({ usage: { flowJoUsedDays: 32 } }), ctx));
  assertAllowlistedTelemetry(
    payload({ usage: undefined, reliability: { largeOpenBuckets: { lt100: { lt1s: 1 } } } }),
    ctx,
  );
  throws(() =>
    assertAllowlistedTelemetry(
      payload({ usage: undefined, reliability: { largeOpenBuckets: { lt100: { lt100ms: 1 } } } }),
      ctx,
    ),
  );
  ok(!read("src/lib/telemetry-audit.ts").includes("lt100ms"), "no dead time buckets in audit");
});

check("cap audit enumerates all of src/ and requires exact fetch ids", () => {
  const audit = read("tests/plane33/seq925-cap-registry.ts");
  ok(audit.includes('walk("src")'), "recursive src walk");
  ok(audit.includes('walk("src-tauri/src")'), "recursive Rust walk");
  ok(audit.includes("declared.has(`${path}:fetch`)"), "exact fetch declaration, not file prefix");
  const ids = new Set(CAP_REGISTRY.map((e) => e.id));
  for (const id of [
    "src/marketplace/store.ts:fetch",
    "src/marketplace/index.ts:parseMarketplaceIndex",
    "src/plugins/loader.ts:parsePluginPackage",
    "src/workflows/serialize.ts:parseWorkflowFile",
    "src/views/tables/table-data.ts:parseClipboardHTML",
    "src/stats/webr.ts:fetch",
    "src-tauri/src/mcp/clients.rs:post_feedback_entry",
  ]) {
    ok(ids.has(id), `${id} declared`);
  }
  ok(Object.keys(FETCH_SITE_EXEMPTIONS).length >= 4, "fetch exemptions recorded with reasons");
});

check("marketplace and version fetch bodies are byte-capped with deadlines", () => {
  const store = read("src/marketplace/store.ts");
  ok(store.includes("MAX_MARKETPLACE_INDEX_BYTES"), "index byte cap");
  ok(store.includes("MAX_PLUGIN_DOWNLOAD_BYTES"), "download byte cap");
  ok(store.includes("readResponseBytesCapped"), "streaming capped read");
  ok(store.includes("AbortSignal.timeout(MARKETPLACE_INDEX_TIMEOUT_MS)"), "index deadline");
  ok(store.includes("AbortSignal.timeout(PLUGIN_DOWNLOAD_TIMEOUT_MS)"), "download deadline");
  ok(!store.includes("return res.text()"), "no unbounded index text read");
  ok(!store.includes("return new Uint8Array(await res.arrayBuffer())"), "no unbounded download read");
  ok(read("src/lib/version.ts").includes("MAX_VERSION_BODY_BYTES"), "version body byte cap");
});

check("spillover parsers enforce the 512-parameter cap", () => {
  throws(() => parseSpilloverKeyword("513"), /512/);
  const header = Array.from({ length: 514 }, (_, i) => `F${i}`).join(",");
  throws(() => parseSpilloverCsv(`${header}\n1`), /512/);
  const okMatrix = parseSpilloverKeyword("2,A,B,1,0,0,1");
  strictEqual(okMatrix.fluorochromes.length, 2);
});

console.log(`sweep146 telemetry-caps: ${passed} checks passed`);
