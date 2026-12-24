/// <reference types="node" />
// Sweep-138 lane pins (prism-converter): CITATION release date,
// package-lock @msgpack version, converter loss-report read issues +
// extensionless skipped format, .pzfx break-title counting under a
// declared summary format, .prism grouped summary width checked on
// every group, release-verify exact-link underscore suffix, CurveBook
// MIT permission text, and TIFF DPI bounds.
// Standalone:
//   node --import tsx tests/sweep138/prism-converter.ts
// (test:sweep138 wiring, owned by the test-infra lane, runs all five
// sweep138 pin files: prism-converter plus the other four lanes'.)
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { writeLossReport } from "../../converter/src/loss-report";
import { writePrism } from "../../src/lib/prism-write";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import { writePzfx } from "../../src/lib/pzfx-write";
import { tiffEncode } from "../../src/lib/raster-export";
import { verifySiteCards } from "../../src/lib/release-verify";
import { encodeTiff } from "../../src/lib/tiff";
import type { TableData } from "../../src/store/types";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

function payload(tableType: string, data: TableData): ProjectFilePayload {
  return {
    nodes: { t1: { id: "t1", type: "table", name: "T", parentId: null, tableType, data } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  } as unknown as ProjectFilePayload;
}

await pin("CITATION.cff names the package version with a rolled release date", () => {
  const cff = readFileSync("CITATION.cff", "utf8");
  const version = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
  ok(cff.includes(`version: ${version}`), "CITATION version must match package.json");
  const cffDate = cff.match(/^date-released: (\d{4}-\d{2}-\d{2})$/m)?.[1];
  ok(cffDate !== undefined, "CITATION.cff must carry a date-released");
  // A real calendar date (2026-02-30 must not pass a string compare),
  // rolled for the current release: 2.18.0's roll is 2026-12-24,
  // past 2.17.0's 2026-12-23 (sweep 170 — bump this floor with
  // every release roll, or the pin goes stale-weak again).
  const parsed = cffDate === undefined ? Number.NaN : Date.parse(`${cffDate}T00:00:00Z`);
  ok(
    !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === cffDate,
    "date-released must be a valid calendar date",
  );
  ok(
    cffDate !== undefined && cffDate >= "2026-12-24" && cffDate !== "2026-12-23",
    "date-released rolled for the current (2.18.0) release, not the prior one",
  );
});

await pin("package-lock @msgpack/msgpack version matches its resolved tarball", () => {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as {
    packages: Record<string, { version: string; resolved?: string }>;
  };
  const msgpack = lock.packages["node_modules/@msgpack/msgpack"];
  ok(msgpack, "msgpack lock entry exists");
  strictEqual(msgpack.version, "2.8.0");
  ok(msgpack.resolved?.endsWith("msgpack-2.8.0.tgz"), "resolved tarball is the 2.8.0 one");
  strictEqual(lock.packages[""]?.version, (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version, "CONTROL root lock version is the app version");
});

await pin("converter batch labels an extensionless skipped file as a file, not a directory", () => {
  const cli = readFileSync("converter/src/cli.ts", "utf8");
  ok(
    cli.includes('skippedLossReport(name, extension || "file", "not a .prism or .pzfx file")'),
    "extensionless regular files must not be reported with format \"directory\"",
  );
});

await pin("writeLossReport carries .hlx read issues ahead of writer issues", () => {
  const loss = writeLossReport(
    {
      tables: ["T"],
      analyses: [],
      analysesNotWritten: [],
      infoSheets: [],
      issues: [{ severity: "warning", message: "writer note" }],
    },
    "in.hlx",
    "out.prism",
    [{ severity: "warning", message: "read note" }],
  );
  deepStrictEqual(
    loss.warnings.map((w) => w.message),
    ["read note", "writer note"],
  );
});

await pin(".pzfx break titles count a renamed summary dataset once, as written", () => {
  const issues = writePzfx(
    payload("column", {
      columns: ["Title", "A\nB:Average", "A\nB:SD", "A\nB:N"],
      rows: [["r1", "1", "2", "3"]],
      summaryFormat: "mean-sd-n",
    }),
    "2.9.0",
  ).report.issues.map((i) => i.message);
  const joined = issues.join("\n");
  ok(joined.includes("1 title with a line break"), joined);
  ok(!joined.includes("3 titles with a line break"), joined);
});

await pin(".prism grouped summary format requires every group at the declared width", async () => {
  const { report } = await writePrism(
    payload("grouped", {
      columns: ["Title", "A:Average", "A:SD", "A:N", "B:Average", "B:SD"],
      rows: [["r1", "1", "2", "3", "4", "5"]],
      summaryFormat: "mean-sd-n",
    }),
    "2.9.0",
  );
  const joined = report.issues.map((i) => i.message).join("\n");
  ok(joined.includes("written as replicates"), joined);
});

await pin("release-verify exact download link rejects an underscore suffix", () => {
  const html =
    '<a href="https://github.com/smitpatel316/Titer/releases/download/v2.9.0/Titer-2.9.0-x64.dmg_evil">Intel</a>';
  const issues = verifySiteCards(html, { version: "2.9.0", intelMacVersion: "2.9.0" });
  ok(
    issues.some((i) => i.includes("does not link the Intel build")),
    `underscore-suffixed DMG must not count as the Intel build: ${issues.join("; ")}`,
  );
});

await pin("THIRD-PARTY-NOTICES carries the CurveBook MIT permission notice", () => {
  const notices = readFileSync("THIRD-PARTY-NOTICES.md", "utf8");
  ok(notices.includes("> Copyright (c) 2026 CurveBook contributors"), "CurveBook copyright in notice text");
  const at = notices.indexOf("CurveBook adaptations above are under the MIT License");
  ok(at >= 0 && notices.slice(at).includes("Permission is hereby granted"), "CurveBook MIT permission text");
});

await pin("TIFF encoders refuse DPI that rounds to a zero or wrapped resolution", () => {
  const image = { width: 1, height: 1, rgba: new Uint8Array([255, 0, 0, 255]) };
  throws(() => tiffEncode(image, 0.4), /DPI/);
  throws(() => encodeTiff(image.rgba, 1, 1, { dpi: 1e20 }), /DPI/);
  ok(tiffEncode(image, 300).length > 0, "CONTROL ordinary DPI encodes");
  ok(encodeTiff(image.rgba, 1, 1, { dpi: 300 }).length > 0, "CONTROL ordinary DPI encodes");
});

console.log(`\nsweep138/prism-converter: ${passed} passed`);
