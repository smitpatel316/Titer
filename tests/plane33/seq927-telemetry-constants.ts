/// <reference types="node" />
// Plane seq 927: telemetry bucket/schema constants are single-sourced
// in src/lib/telemetry-constants.ts. Cross-module equality pins (the
// sweep-131 class-C drift: modules pinned to their own reading), exact
// boundary pins incl. 500000 -> gt500k in every module, ingest/audit
// shape agreement, and a source audit failing on any re-declared
// literal bucket list outside the constants module.
//   node --import tsx tests/plane33/seq927-telemetry-constants.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../../src/lib/telemetry-constants";
import * as schema from "../../src/lib/telemetry-schema";
import * as usage from "../../src/lib/telemetry-usage";
import * as reliability from "../../src/lib/telemetry-reliability";
import * as ingest from "../../src/lib/telemetry-ingest";
import * as audit from "../../src/lib/telemetry-audit";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

check("bucket lists are the same objects across schema/usage/constants", () => {
  strictEqual(schema.TABLE_SIZE_BUCKETS, C.TABLE_SIZE_BUCKETS);
  strictEqual(usage.TABLE_SIZE_BUCKETS, C.TABLE_SIZE_BUCKETS);
  strictEqual(schema.TIME_BUCKETS, C.TIME_BUCKETS);
  strictEqual(schema.MCP_TOOL_BUCKETS, C.MCP_TOOL_BUCKETS);
  strictEqual(schema.PLUGIN_BUCKETS, C.PLUGIN_BUCKETS);
  strictEqual(schema.TELEMETRY_SCHEMA_VERSION, C.TELEMETRY_SCHEMA_VERSION);
});

check("schema caps equal ingest/audit caps", () => {
  strictEqual(schema.MAX_COUNT, ingest.MAX_COUNT);
  strictEqual(schema.MAX_COUNT, audit.MAX_TELEMETRY_COUNT);
  strictEqual(schema.MIN_CELL_SIZE, ingest.SMALL_CELL_MIN_INSTALLS);
  strictEqual(schema.MIN_CELL_SIZE, audit.SMALL_CELL_K);
  strictEqual(schema.MAX_FLOWJO_DAYS, ingest.MAX_FLOWJO_DAYS);
  deepStrictEqual([...ingest.ERROR_CLASS_KEYS], [...C.TELEMETRY_ERROR_CLASSES]);
});

check("row boundaries agree in schema, usage, reliability (500000 is gt500k)", () => {
  const cases: [number, string][] = [
    [0, "lt100"], [99, "lt100"], [100, "b100_1k"], [999, "b100_1k"],
    [1000, "b1k_10k"], [10000, "b10k_100k"], [100000, "b100k_500k"],
    [499999, "b100k_500k"], [500000, "gt500k"], [10_000_000, "gt500k"],
  ];
  for (const [rows, want] of cases) {
    strictEqual(schema.tableSizeBucketForRows(rows), want, `schema ${rows}`);
    strictEqual(usage.tableSizeBucket(rows), want, `usage ${rows}`);
    strictEqual(reliability.rowsBucketOf(rows), want, `reliability ${rows}`);
  }
  strictEqual(usage.tableSizeBucket(Number.NaN), "lt100");
  strictEqual(reliability.rowsBucketOf(-1), "lt100");
});

check("time/mcp/plugin boundaries agree across modules", () => {
  for (const ms of [0, 999, 1000, 1999, 2000, 5000, 9999, 10000]) {
    strictEqual(schema.timeBucketForMs(ms), reliability.durationBucketOf(ms), `ms ${ms}`);
  }
  for (const n of [0, 1, 5, 6, 20, 21]) {
    strictEqual(schema.mcpDistinctToolsBucketFor(n), usage.mcpDistinctToolsBucket(n), `mcp ${n}`);
  }
  for (const n of [0, 1, 2, 5, 6]) {
    strictEqual(schema.pluginsEnabledBucketFor(n), usage.pluginsEnabledBucket(n), `plugins ${n}`);
  }
});

check("no module re-declares a literal bucket list", () => {
  for (const f of [
    "src/lib/telemetry-schema.ts",
    "src/lib/telemetry-usage.ts",
    "src/lib/telemetry-reliability.ts",
    "src/lib/telemetry-ingest.ts",
    "src/lib/telemetry-audit.ts",
  ]) {
    const src = read(f);
    ok(!src.includes('"lt100", "b100_1k"'), `${f} re-declares table-size buckets`);
    ok(!src.includes('"lt1s", "1_2s"'), `${f} re-declares time buckets`);
    ok(src.includes('from "./telemetry-constants"'), `${f} imports the constants`);
  }
});

console.log(`seq927: ${passed} checks passed`);
