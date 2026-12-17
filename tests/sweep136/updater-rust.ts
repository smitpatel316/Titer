/// <reference types="node" />
// Sweep-136 updater/Rust-lane pins: duplicated-name variable-type
// refresh (M1), workflow drop-empty-rows linked-paste interior drop
// (M2), release-verify flat arch pair + Intel-lagging present x64 +
// x86-64 token (L1/L5), rollback wording vs a staging update (L2,
// behaviour in the Rust unit test), dirty-confirm relocate/filePath
// comparator (L3).
// Standalone: node --import tsx tests/sweep136/updater-rust.ts
import { deepStrictEqual, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ChannelManifest } from "../../src/lib/channel";
import { confirmDiscardDirty } from "../../src/lib/dirty-confirm";
import { verifyChannelManifest } from "../../src/lib/release-verify";
import { refreshVariableTypes } from "../../src/lib/variable-types";
import type { TableData } from "../../src/store/types";
import { applyCleanOps } from "../../src/workflows/run";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const read = (rel: string): string => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const updater = read("src-tauri/src/updater.rs");
const converter = read("src/components/converter-dialog.tsx");

await pin("M1 duplicated name: last column retyped updates the stored type", () => {
  const dup: TableData = {
    columns: ["Title", "A", "A"],
    rows: [
      ["r1", "1", "x"],
      ["r2", "2", "y"],
    ],
    variableTypes: { A: { type: "continuous", manual: false } },
  } as TableData;
  const refreshed = refreshVariableTypes(dup);
  ok(refreshed !== dup, "refresh returns a new table");
  deepStrictEqual(refreshed.variableTypes?.A, { type: "categorical", manual: false });
  ok(refreshVariableTypes(refreshed) === refreshed, "second refresh is identity");
  // Settled duplicate (stored matches the last column) stays identity.
  const settled: TableData = {
    columns: ["Title", "A", "A"],
    rows: [
      ["r1", "1", "x"],
      ["r2", "2", "y"],
    ],
    variableTypes: { A: { type: "categorical", manual: false } },
  } as TableData;
  ok(refreshVariableTypes(settled) === settled, "settled duplicate is identity");
});

await pin("M2 drop-empty-rows: interior/last linked row dropped tears the link", () => {
  const linked = {
    sourcePath: "/tmp/in.csv",
    sourceName: "in.csv",
    kind: "csv" as const,
    row: 1,
    col: 1,
    rows: 2,
    cols: 1,
    autoUpdate: true,
  };
  const interior: TableData = {
    columns: ["Title", "Y1"],
    rows: [
      ["a", "1"],
      ["b", "2"], // linked row 1
      ["", ""], // linked row 2, dropped
      ["d", "4"], // below the block
    ],
    linkedPaste: { ...linked },
  } as TableData;
  const cleaned = applyCleanOps(interior, [{ op: "drop-empty-rows" }]);
  deepStrictEqual(cleaned.rows.map((r) => r[0]), ["a", "b", "d"]);
  deepStrictEqual(cleaned.linkedPaste, undefined, "interior drop tears the link");
  // Dropped row below the block: link kept, anchor unshifted.
  const below: TableData = {
    columns: ["Title", "Y1"],
    rows: [
      ["a", "1"],
      ["b", "2"],
      ["c", "3"],
      ["", ""],
      ["e", "5"],
    ],
    linkedPaste: { ...linked },
  } as TableData;
  const keptBelow = applyCleanOps(below, [{ op: "drop-empty-rows" }]);
  deepStrictEqual(keptBelow.linkedPaste?.row, 1, "drop below block keeps the link");
  // Dropped row above the block only: anchor shifts, link kept.
  const above: TableData = {
    columns: ["Title", "Y1"],
    rows: [
      ["", ""],
      ["b", "2"],
      ["c", "3"],
    ],
    linkedPaste: { ...linked, row: 1 },
  } as TableData;
  const shifted = applyCleanOps(above, [{ op: "drop-empty-rows" }]);
  deepStrictEqual(shifted.linkedPaste?.row, 0, "drop above block shifts the anchor");
});

const asset = (name: string) => ({
  url: `https://titer.smitpatel.net/downloads/${name}`,
  sha256: "0".repeat(64),
  size: 147674078,
});
const verifyBase = (extra: Record<string, unknown>): ChannelManifest =>
  ({
    version: "2.7.4",
    build: 83,
    update: asset("Titer-2.7.4.zip"),
    full: asset("Titer-2.7.4-aarch64.dmg"),
    ...extra,
  }) as unknown as ChannelManifest;

await pin("L1 release-verify flat pair: swapped / half-present reported, correct passes", () => {
  const swapped = verifyBase({
    updateArm64: asset("Titer-2.7.4-x64.zip"),
    updateX64: asset("Titer-2.7.4.zip"),
  });
  const swappedIssues = verifyChannelManifest(swapped, { version: "2.7.4" });
  ok(
    swappedIssues.some((i) => i.includes("updateArm64") && i.includes("Intel")),
    "flat arm64 naming the x64 asset is reported",
  );
  ok(
    swappedIssues.some((i) => i.includes("updateX64") && i.includes("does not name an x64")),
    "flat x64 not naming an x64 asset is reported",
  );
  const armOnly = verifyBase({ updateArm64: asset("Titer-2.7.4.zip") });
  ok(
    verifyChannelManifest(armOnly, { version: "2.7.4" }).some((i) => i.includes("updateX64")),
    "arm-only flat pair + legacy is reported",
  );
  deepStrictEqual(
    verifyChannelManifest(armOnly, { version: "2.7.4", intelMacVersion: "2.7.3" }),
    [],
    "arm-only flat excused when Intel lags",
  );
  const x64Only = verifyBase({ updateX64: asset("Titer-2.7.3-x64.zip") });
  ok(
    verifyChannelManifest(x64Only, { version: "2.7.4", intelMacVersion: "2.7.3" }).some((i) =>
      i.includes("updateArm64"),
    ),
    "x64-only flat pair is reported even when Intel lags",
  );
  const correct = verifyBase({
    updateArm64: asset("Titer-2.7.4.zip"),
    updateX64: asset("Titer-2.7.4-x64.zip"),
  });
  deepStrictEqual(verifyChannelManifest(correct, { version: "2.7.4" }), [], "correct flat pair passes");
});

await pin("L5 Intel-lagging present x64 checked vs intelMacVersion; x86-64 token", () => {
  const laggingPresent = verifyBase({
    updateByArch: {
      arm64: asset("Titer-2.7.4.zip"),
      x64: asset("Titer-2.7.3-x64.zip"),
    },
  });
  deepStrictEqual(
    verifyChannelManifest(laggingPresent, { version: "2.7.4", intelMacVersion: "2.7.3" }),
    [],
    "present lagging x64 passes against intelMacVersion",
  );
  const laggingFlat = verifyBase({
    updateArm64: asset("Titer-2.7.4.zip"),
    updateX64: asset("Titer-2.7.3-x64.zip"),
  });
  deepStrictEqual(
    verifyChannelManifest(laggingFlat, { version: "2.7.4", intelMacVersion: "2.7.3" }),
    [],
    "present lagging flat x64 passes",
  );
  // Mac lags, Intel current: missing x64 is NOT excused.
  const macLag = verifyBase({ updateByArch: { arm64: asset("Titer-2.7.4.zip") } });
  ok(
    verifyChannelManifest(macLag, {
      version: "2.7.4",
      macVersion: "2.7.3",
      intelMacVersion: "2.7.4",
    }).some((i) => i.includes("updateByArch.x64")),
    "mac-lag + intel-current does not excuse a missing x64",
  );
  // x86-64 spelling: valid for x64, flagged on the arm64 entry.
  const x8664 = verifyBase({
    updateByArch: {
      arm64: asset("Titer-2.7.4.zip"),
      x64: asset("Titer-2.7.4-x86-64.zip"),
    },
  });
  deepStrictEqual(verifyChannelManifest(x8664, { version: "2.7.4" }), [], "x86-64 x64 entry passes");
  const x8664Swapped = verifyBase({
    updateArm64: asset("Titer-2.7.4-x86-64.zip"),
    updateX64: asset("Titer-2.7.4.zip"),
  });
  ok(
    verifyChannelManifest(x8664Swapped, { version: "2.7.4" }).some(
      (i) => i.includes("updateArm64") && i.includes("Intel"),
    ),
    "x86-64 on the arm64 entry is reported",
  );
});

await pin("L2 rollback vs staging update wording (Rust pin present)", () => {
  ok(
    updater.includes("rollback_refusal_words_staging_update_as_staging"),
    "cargo pin exists",
  );
  ok(
    updater.includes(
      "an update is already staging in another window and its installer has not started yet; keep Titer open until staging finishes, then quit to install it, before rolling back",
    ),
    "staging wording for the rollback refusal",
  );
});

await pin("L3 dirty-confirm: filePath change mid-confirm re-confirms", async () => {
  ok(converter.includes("filePath: s.filePath"), "converter snapshot carries filePath");
  const state = { revision: 5, isDirty: true, tabId: "a", filePath: "/tmp/old.hlx" as string | null };
  let confirms = 0;
  const okResult = await confirmDiscardDirty({
    snapshot: () => ({ ...state }),
    confirm: async () => {
      confirms++;
      if (confirms === 1) state.filePath = "/tmp/moved.hlx"; // relocate while queued
      return true;
    },
  });
  deepStrictEqual(okResult, true, "proceeds after re-confirming the relocated project");
  deepStrictEqual(confirms, 2, "relocate re-confirms exactly once");
  // filePath that keeps moving aborts at the bound, never proceeds silently.
  const moving = { revision: 5, isDirty: true, tabId: "a", filePath: "/tmp/0.hlx" as string | null };
  let n = 0;
  const aborted = await confirmDiscardDirty({
    snapshot: () => ({ ...moving }),
    confirm: async () => {
      moving.filePath = `/tmp/${++n}.hlx`;
      return true;
    },
  });
  deepStrictEqual(aborted, false, "relocate churn aborts at the bound");
});

console.log(`sweep136 updater-rust: ${passed} pins passed`);
