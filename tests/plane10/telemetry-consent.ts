// Round 10 Lane D pins (standalone: node --import tsx tests/plane10/telemetry-consent.ts).
// Privacy contract under test: consent defaults ON per category for
// never-asked installs and a prior decline stays off; turning a
// category off discards its queued payloads + rollup immediately; poisoned
// rollups (extra keys, paths, file names, free text, bad counts) can never
// reach a payload; assertAllowlisted refuses any unknown key/value shape;
// the preview is the real builder's output. On the unmodified base this
// file fails (no telemetry modules exist); on the head every check passes.
import { readFileSync } from "node:fs";
import * as schema from "../../src/lib/telemetry-schema";
import * as consent from "../../src/lib/telemetry-consent";
import type { TelemetryRollupsInput } from "../../src/lib/telemetry-schema";
import { recordAnalysisRun, readUsageAccumulator } from "../../src/lib/telemetry-usage";
import { beginTelemetrySession, getReliabilityRollup } from "../../src/lib/telemetry-reliability";

const out = (s: string) => process.stdout.write(s + "\n");
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

let pass = 0;
const failures: string[] = [];
async function check(name: string, fn: () => void): Promise<void> {
  try {
    await fn();
    pass++;
    out(`PASS ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    out(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
function eq(actual: unknown, expected: unknown, what = "value"): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${what}: got ${a}, want ${e}`);
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}
function throwsInvalid(fn: () => unknown, what: string): void {
  try {
    fn();
  } catch (err) {
    if (/invalid|rejected/i.test(err instanceof Error ? err.message : String(err))) return;
    throw new Error(`${what}: threw without "invalid": ${String(err)}`);
  }
  throw new Error(`${what}: did not throw`);
}

const CTX = {
  day: "2026-12-13",
  platform: "macos" as const,
  arch: "arm64" as const,
  appVersion: "2.4.0",
  osMajor: 15,
};
const BOTH_ON = { consent: { usage: true, reliability: true } };

await check("telemetry consent defaults ON for both categories on fresh storage, notice pending", () => {
  store.clear();
  eq(consent.loadTelemetryUsage(), true, "usage default on");
  eq(consent.loadTelemetryReliability(), true, "reliability default on");
  eq(consent.loadTelemetryConsent(), { usage: true, reliability: true }, "consent object default");
  eq(consent.shouldAskTelemetry(), true, "first-run notice pending on fresh storage");
});

await check("builder returns null when both categories are off, day already sent, or day malformed", () => {
  store.clear();
  const rollups = { usage: { flowJoUsedDays: 2 }, reliability: { sessionsStarted: 1 } };
  eq(schema.buildTelemetryPayload(rollups, CTX, { consent: { usage: false, reliability: false } }), null, "both off");
  eq(schema.buildTelemetryPayload(rollups, CTX, { ...BOTH_ON, lastSentDay: CTX.day }), null, "already sent today");
  eq(schema.buildTelemetryPayload(rollups, { ...CTX, day: "2026-12-13T09:30:00" }, BOTH_ON), null, "timestamp with time of day");
  eq(schema.buildTelemetryPayload({}, CTX, BOTH_ON), null, "no rollups");
  eq(schema.buildTelemetryPayload(rollups, CTX, { consent: { usage: true, reliability: false } })?.reliability, undefined, "unconsented reliability excluded");
});

await check("poisoned rollups cannot leak: paths, names, free text and extra keys never reach the payload", () => {
  store.clear();
  const poison = "/Users/mansi/Lab/secret-project.pzf";
  const rollups = {
    usage: {
      analysesRunByType: { anova: 3, [poison]: 9, "free text prompt about my data": 1 },
      importsByFormat: { csv: 2, evilFormat: 5 },
      flowJoUsedDays: 1,
      deviceId: "install-12345",
      note: "my column called SecretColumn holds sk-ant-abcdef",
    },
    reliability: {
      sessionsStarted: 4,
      errorClasses: { "uncaught-exception": 1, [poison]: 7 },
      crasherNote: poison,
    },
    userEmail: "mansi@example.com",
  } as unknown as TelemetryRollupsInput;
  const payload = schema.buildTelemetryPayload(rollups, CTX, BOTH_ON);
  ok(payload !== null, "payload built");
  const json = JSON.stringify(payload);
  for (const leak of ["/Users/mansi", "secret-project", "SecretColumn", "sk-ant", "install-12345", "mansi@example.com", "free text prompt", "evilFormat", "deviceId"]) {
    ok(!json.includes(leak), `payload leaks ${JSON.stringify(leak)}: ${json}`);
  }
  schema.assertAllowlisted(payload);
  eq(payload?.usage?.analysesRunByType, { anova: 3 }, "only allowlisted analysis keys kept");
  eq(payload?.usage?.importsByFormat?.csv, 2, "allowlisted count kept");
  eq(payload?.reliability?.errorClasses, { "uncaught-exception": 1 }, "only allowlisted error classes kept");
});

await check("builder clamps counts: negative, fractional, NaN, infinite and string counts never survive", () => {
  store.clear();
  const rollups = {
    usage: {
      analysesRunByType: { anova: -4, correlation: 2.9 },
      flowJoUsedDays: Number.NaN,
      mcpDistinctToolsBucket: "huge" as never,
    },
    reliability: { sessionsStarted: "3" as never, cleanExits: Number.POSITIVE_INFINITY, crashes: 2 },
  } as unknown as TelemetryRollupsInput;
  const payload = schema.buildTelemetryPayload(rollups, CTX, BOTH_ON);
  ok(payload !== null, "payload built");
  schema.assertAllowlisted(payload);
  eq(payload?.usage?.analysesRunByType?.["anova"], undefined, "negative dropped (sparse)");
  eq(payload?.usage?.analysesRunByType?.["correlation"], 2, "fraction floored");
  eq(payload?.usage?.flowJoUsedDays, undefined, "NaN dropped (sparse)");
  eq(payload?.usage?.mcpDistinctToolsBucket, undefined, "unknown bucket enum dropped");
  eq(payload?.reliability?.sessionsStarted, undefined, "string count dropped (sparse)");
  eq(payload?.reliability?.cleanExits, undefined, "infinite count dropped (sparse)");
  eq(payload?.reliability?.crashes, 2, "valid count kept");
});

await check("assertAllowlisted throws on every unknown key and value shape", () => {
  store.clear();
  const good = schema.buildTelemetryPayload({ usage: { flowJoUsedDays: 1 } }, CTX, { consent: { usage: true, reliability: false } })!;
  ok(good !== null, "good payload built");
  schema.assertAllowlisted(good);
  const tampered: Array<[string, unknown]> = [
    ["deviceId top key", { ...good, deviceId: "abc" }],
    ["unknown usage field", { ...good, usage: { ...good.usage, userName: "x" } }],
    ["unknown analysis key", { ...good, usage: { analysesRunByType: { "made-up-analysis": 1 } } }],
    ["negative count", { ...good, usage: { flowJoUsedDays: -1 } }],
    ["fractional count", { ...good, usage: { flowJoUsedDays: 1.5 } }],
    ["string count", { ...good, usage: { flowJoUsedDays: "1" } }],
    ["bad platform", { ...good, platform: "amiga" }],
    ["bad arch", { ...good, arch: "sparc" }],
    ["version not x.y.z", { ...good, appVersion: "2.4" }],
    ["day with time", { ...good, day: "2026-12-13T09:00" }],
    ["string osMajor", { ...good, osMajor: "15" }],
    ["bad bucket enum", { ...good, usage: { mcpDistinctToolsBucket: "huge" } }],
    ["schema version 2", { ...good, v: 2 }],
    ["error class free text", { ...good, reliability: { errorClasses: { "/Users/mansi/x": 1 } } }],
  ];
  for (const [name, bad] of tampered) throwsInvalid(() => schema.assertAllowlisted(bad), name);
});

await check("allowlist key sets match the 64 AnalysisTypes and the GraphType union in source", () => {
  const unionBlock = (file: string, typeName: string): string[] => {
    const src = readFileSync(file, "utf8");
    const start = src.indexOf(`export type ${typeName}`);
    ok(start >= 0, `${typeName} not found in ${file}`);
    const end = src.indexOf(";", start);
    return [...src.slice(start, end).matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]!);
  };
  const analyses = unionBlock("src/stats/types.ts", "AnalysisType");
  eq(analyses.length, 64, "AnalysisType count in source");
  eq([...schema.ANALYSIS_TYPE_VALUES].sort(), [...analyses].sort(), "ANALYSIS_TYPE_VALUES equals source union");
  const graphs = unionBlock("src/store/types.ts", "GraphType");
  eq([...schema.GRAPH_TYPE_VALUES].sort(), [...graphs].sort(), "GRAPH_TYPE_VALUES equals source union");
});

await check("turning usage off discards queued usage payloads and the usage rollup at once, reliability untouched", () => {
  store.clear();
  const usageOnly = schema.buildTelemetryPayload({ usage: { flowJoUsedDays: 1 } }, CTX, { consent: { usage: true, reliability: false } })!;
  const relOnly = schema.buildTelemetryPayload({ reliability: { sessionsStarted: 2 } }, CTX, { consent: { usage: false, reliability: true } })!;
  const both = schema.buildTelemetryPayload({ usage: { flowJoUsedDays: 3 }, reliability: { crashes: 1 } }, CTX, BOTH_ON)!;
  eq(schema.enqueueTelemetryPayload({ ...usageOnly, day: "2026-12-11" }), true, "enqueue usage-only");
  eq(schema.enqueueTelemetryPayload({ ...relOnly, day: "2026-12-12" }), true, "enqueue reliability-only");
  eq(schema.enqueueTelemetryPayload(both), true, "enqueue both");
  consent.setTelemetryConsent("usage", true);
  consent.setTelemetryConsent("reliability", true);
  recordAnalysisRun("anova");
  beginTelemetrySession();
  consent.setTelemetryConsent("usage", false);
  eq(consent.loadTelemetryUsage(), false, "usage now off");
  eq(consent.loadTelemetryReliability(), true, "reliability still on");
  const queue = schema.loadTelemetryQueue();
  eq(queue.length, 2, "usage-only payload removed, both-category stripped to reliability");
  ok(queue.every((p) => p.usage === undefined), "no queued payload still carries usage");
  eq(queue[0]?.reliability?.sessionsStarted, 2, "reliability-only payload intact");
  eq(queue[1]?.reliability?.crashes, 1, "both-category payload kept its reliability half");
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "usage counters discarded");
  eq(getReliabilityRollup().sessionsStarted, 1, "reliability rollup kept");
});

await check("queue refuses non-allowlisted payloads and supports per-item and all delete", () => {
  store.clear();
  const good = schema.buildTelemetryPayload({ usage: { flowJoUsedDays: 1 } }, CTX, { consent: { usage: true, reliability: false } })!;
  eq(schema.enqueueTelemetryPayload({ ...good, deviceId: "x" } as never), false, "poisoned payload refused");
  eq(schema.loadTelemetryQueue().length, 0, "queue unchanged after refusal");
  eq(schema.enqueueTelemetryPayload(good), true, "good payload queued");
  eq(schema.enqueueTelemetryPayload(good), false, "same day twice refused (one payload per day)");
  eq(schema.enqueueTelemetryPayload({ ...good, day: "2026-12-12" }), true, "second day queued");
  schema.deleteTelemetryQueueItem(good.day);
  eq(schema.loadTelemetryQueue().length, 1, "one item deleted by day");
  eq(schema.loadTelemetryQueue()[0]!.day, "2026-12-12", "the other day survives");
  schema.deleteTelemetryQueueItem("2026-01-01");
  eq(schema.loadTelemetryQueue().length, 1, "unknown-day delete is a no-op");
  schema.clearTelemetryQueue();
  eq(schema.loadTelemetryQueue(), [], "queue cleared");
});

await check("preview on empty storage is a labeled example built by the same builder; seeded rollups preview as from-this-machine", () => {
  store.clear();
  const empty = consent.buildTelemetryPreview();
  eq(empty.source, "example", "empty storage previews as example");
  schema.assertAllowlisted(empty.payload);
  ok(empty.payload.usage !== undefined && empty.payload.reliability !== undefined, "example carries both categories");
  consent.setTelemetryConsent("usage", true);
  consent.setTelemetryConsent("reliability", false);
  for (let i = 0; i < 7; i++) recordAnalysisRun("anova");
  const real = consent.buildTelemetryPreview();
  eq(real.source, "this-machine", "seeded rollups preview as this-machine");
  eq(real.payload?.usage?.analysesRunByType?.["anova"], 7, "real count shown");
  eq(real.payload.reliability, undefined, "reliability turned off not in preview");
  consent.setTelemetryConsent("reliability", true);
  beginTelemetrySession(); beginTelemetrySession(); beginTelemetrySession();
  const bothOn = consent.buildTelemetryPreview();
  eq(bothOn.payload?.reliability?.sessionsStarted, 3, "preview updates when reliability toggled on");
  consent.setTelemetryConsent("reliability", false);
  eq(consent.buildTelemetryPreview().payload.reliability, undefined, "turning reliability off removes it from preview at once");
});

await check("first-run notice settlement persists forever and toggles never reset it", () => {
  store.clear();
  eq(consent.shouldAskTelemetry(), true, "notice pending initially");
  consent.markTelemetryAsked();
  eq(consent.shouldAskTelemetry(), false, "notice settled");
  consent.setTelemetryConsent("usage", true);
  consent.setTelemetryConsent("usage", false);
  eq(consent.shouldAskTelemetry(), false, "toggling does not re-ask");
  eq(consent.loadTelemetryAsked(), true, "dismissal persisted");
});

await check("privacy doc states retention, never-collected list, and turn-off/delete paths", () => {
  const doc = readFileSync("docs/privacy.md", "utf8");
  for (const needle of ["30 days", "file names", "values", "turn off", "Delete all", "anonymous"]) {
    ok(doc.toLowerCase().includes(needle.toLowerCase()), `docs/privacy.md missing ${JSON.stringify(needle)}`);
  }
});

await check("Preferences dialog wires a Privacy section to the consent panel", () => {
  const dialog = readFileSync("src/components/preferences-dialog.tsx", "utf8");
  ok(dialog.includes("TelemetryConsentPanel"), "preferences dialog does not mount the telemetry panel");
  ok(dialog.includes('"privacy"'), "preferences dialog has no privacy section id");
  const storeSrc = readFileSync("src/store/use-project-store.tsx", "utf8");
  ok(storeSrc.includes('"privacy"'), "PreferenceSection has no privacy section");
});

out(`\n${pass} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
