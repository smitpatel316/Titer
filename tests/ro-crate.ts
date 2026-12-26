/// <reference types="node" />
// D4-5 / D4-4b regression tests: deterministic provenance + FAIR RO-Crate 1.1 archive.
// Run: node --import tsx tests/ro-crate.ts
import { ok, strictEqual } from "node:assert/strict";
import JSZip from "jszip";
import {
  buildProjectProvenance,
  canonicalJson,
  PROVENANCE_SCHEMA_VERSION,
  tableDataToCanonicalCsv,
  type ProvenanceProjectInput,
} from "../src/lib/provenance";
import { summarizeRoCrateProject } from "../src/lib/ro-crate-summary";
import {
  buildRoCrateArchive,
  inspectRoCrateArchive,
  RO_CRATE_CONTEXT,
  RO_CRATE_METADATA_FILE,
  safeArchiveSegment,
} from "../src/lib/ro-crate";
import type { ProjectNode } from "../src/store/types";

const SAMPLE_PROJECT: ProvenanceProjectInput = {
  filePath: "/lab/assay-2026.hlx",
  rootOrder: ["t1", "t2"],
  childOrder: { t1: ["a1", "g1"], t2: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Dose Response",
      parentId: null,
      tableType: "xy",
      data: {
        columns: ["Title", "Dose", "Response"],
        rows: [
          ["1", "0.1", "10.2"],
          ["2", "1", "45.8"],
          ["3", "10", "88.4"],
        ],
      },
    } as unknown as ProjectNode,
    t2: {
      id: "t2",
      type: "table",
      name: "../../etc/passwd",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "Control", "Treated"],
        rows: [
          ["1", "5", "9"],
          ["2", "6", "10"],
        ],
      },
    } as unknown as ProjectNode,
    a1: {
      id: "a1",
      type: "analysis",
      name: "Unpaired t test",
      parentId: "t1",
      analysisType: "compare-two-groups",
      analysisParams: { paired: false, gaussian: true },
      cachedResult: { testType: "compare-two-groups", stats: [], groups: [], notes: "" },
    } as unknown as ProjectNode,
    g1: {
      id: "g1",
      type: "graph",
      name: "Summary Plot",
      parentId: "t1",
      graphType: "bar",
    } as unknown as ProjectNode,
  },
};

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
};

await check("tableDataToCanonicalCsv handles RFC 4180 quoting", () => {
  const csv = tableDataToCanonicalCsv({
    columns: ["Title", 'Note "A"'],
    rows: [["row,1", "line1\nline2"]],
  });
  strictEqual(csv, 'Title,"Note ""A"""\n"row,1","line1\nline2"\n');
});

await check("buildProjectProvenance is deterministic with injectable timestamp", async () => {
  const p1 = await buildProjectProvenance(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  const p2 = await buildProjectProvenance(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  strictEqual(JSON.stringify(p1), JSON.stringify(p2));
  strictEqual(p1.tables.length, 2);
  strictEqual(p1.analyses.length, 1);
  strictEqual(p1.graphs.length, 1);
  ok(/^[a-f0-9]{64}$/.test(p1.tables[0]!.sha256));
  ok(p1.engine.packages.length >= 10);
});

await check("buildRoCrateArchive produces valid RO-Crate 1.1 ZIP passing SHA-256 verification", async () => {
  const res = await buildRoCrateArchive(SAMPLE_PROJECT, {
    title: "Assay Archive",
    generatedAt: "2026-12-25T00:00:00Z",
    extraFiles: [
      { path: "scripts/run.R", content: "#!/usr/bin/env Rscript\nprint(1)\n", encodingFormat: "text/x-r" },
    ],
  });
  strictEqual(res.manifest["@context"], RO_CRATE_CONTEXT);
  ok(res.files.includes(RO_CRATE_METADATA_FILE));
  ok(res.files.includes("project.hlx"));
  ok(res.files.includes("provenance.json"));
  ok(res.files.includes("report.md"));
  ok(res.files.includes("scripts/run.R"));
  const inspection = await inspectRoCrateArchive(res.bytes);
  strictEqual(inspection.valid, true, inspection.errors.join("; "));
  strictEqual(inspection.contextOk, true);
  strictEqual(inspection.missingFiles.length, 0);
  strictEqual(inspection.mismatchedFiles.length, 0);
  ok(inspection.checkedFiles.length >= 6);
});

await check("hostile table names cannot path-traverse inside archive", async () => {
  strictEqual(safeArchiveSegment("../../etc/passwd").includes(".."), false);
  strictEqual(safeArchiveSegment("../../etc/passwd").includes("/"), false);
  const res = await buildRoCrateArchive(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  for (const f of res.files) {
    strictEqual(f.includes(".."), false, `unexpected traversal in ${f}`);
    strictEqual(f.startsWith("/"), false, `unexpected leading slash in ${f}`);
  }
});

await check("inspectRoCrateArchive detects tampered table bytes", async () => {
  const res = await buildRoCrateArchive(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  const zip = await JSZip.loadAsync(res.bytes);
  const csvPath = res.files.find((f) => f.startsWith("tables/"))!;
  const orig = await zip.file(csvPath)!.async("string");
  zip.file(csvPath, orig + "tampered,1,2\n");
  const tamperedBytes = await zip.generateAsync({ type: "uint8array" });
  const inspection = await inspectRoCrateArchive(tamperedBytes);
  strictEqual(inspection.valid, false);
  strictEqual(inspection.mismatchedFiles.length, 1);
  strictEqual(inspection.mismatchedFiles[0]!.path, csvPath);
});

// --- sweep 176 pins -------------------------------------------------
const crc32Of = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
};
interface CraftedEntry { name: string; data: Uint8Array; unixMode?: number }
/** Stored (uncompressed) ZIP writer for crafted inspect fixtures. */
function craftZip(entries: CraftedEntry[], zip64 = false): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => new Uint8Array([v & 0xff, (v >> 8) & 0xff]);
  const u32 = (v: number) =>
    new Uint8Array([v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]);
  const u64 = (v: number) => {
    const out = new Uint8Array(8);
    new DataView(out.buffer).setBigUint64(0, BigInt(v), true);
    return out;
  };
  const join = (chunks: Uint8Array[]) => {
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  };
  for (const entry of entries) {
    const name = enc.encode(entry.name);
    const crc = crc32Of(entry.data);
    const local = join([
      u32(0x04034b50), u16(20), u16(0x800), u16(0), u16(0), u16(0),
      u32(crc), u32(entry.data.length), u32(entry.data.length),
      u16(name.length), u16(0), name, entry.data,
    ]);
    const externalAttrs = entry.unixMode !== undefined ? (entry.unixMode << 16) >>> 0 : 0;
    central.push(join([
      u32(0x02014b50), u16((3 << 8) | 20), u16(20), u16(0x800), u16(0), u16(0), u16(0),
      u32(crc), u32(entry.data.length), u32(entry.data.length),
      u16(name.length), u16(0), u16(0), u16(0), u16(0),
      u32(externalAttrs), u32(offset), name,
    ]));
    parts.push(local);
    offset += local.length;
  }
  const cdStart = offset;
  const cd = join(central);
  parts.push(cd);
  offset += cd.length;
  if (zip64) {
    const zip64Eocd = join([
      u32(0x06064b50), u64(44), u16((3 << 8) | 45), u16(45),
      u32(0), u32(0), u64(entries.length), u64(entries.length),
      u64(cd.length), u64(cdStart),
    ]);
    const locator = join([u32(0x07064b50), u32(0), u64(offset), u32(1)]);
    parts.push(zip64Eocd, locator);
    parts.push(join([
      u32(0x06054b50), u16(0), u16(0), u16(0xffff), u16(0xffff),
      u32(0xffffffff), u32(0xffffffff), u16(0),
    ]));
  } else {
    parts.push(join([
      u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
      u32(cd.length), u32(cdStart), u16(0),
    ]));
  }
  return join(parts);
}

/** Rebuild a built crate with a mutated manifest + extra raw entries. */
async function recraftCrate(
  mutate: (manifest: any, addFile: (id: string, data: Uint8Array) => Promise<void>) => Promise<void>,
  extra: CraftedEntry[] = [],
  zip64 = false,
): Promise<Uint8Array> {
  const built = await buildRoCrateArchive(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  const zip = await JSZip.loadAsync(built.bytes);
  const manifest = JSON.parse(await zip.file(RO_CRATE_METADATA_FILE)!.async("string"));
  const { createHash } = await import("node:crypto");
  const addFile = async (id: string, data: Uint8Array) => {
    manifest["@graph"].push({
      "@id": id, "@type": "File", name: id.split("/").pop(),
      encodingFormat: "text/plain", contentSize: String(data.length),
      sha256: createHash("sha256").update(data).digest("hex"),
    });
    manifest["@graph"].find((e: any) => e["@id"] === "./").hasPart.push({ "@id": id });
  };
  await mutate(manifest, addFile);
  const entries: CraftedEntry[] = [];
  for (const name of Object.keys(zip.files)) {
    if (zip.files[name]!.dir) continue;
    entries.push({
      name,
      data:
        name === RO_CRATE_METADATA_FILE
          ? new TextEncoder().encode(JSON.stringify(manifest, null, 2))
          : await zip.file(name)!.async("uint8array"),
    });
  }
  return craftZip([...entries, ...extra], zip64);
}

await check("sweep176 E3: absolute/drive/symlink/file-dir entries are invalid", async () => {
  const enc = new TextEncoder();
  // Absolute raw entry declared under its normalized name.
  const absolute = await recraftCrate(
    async (_m, add) => add("tmp/evil", enc.encode("evil")),
    [{ name: "/tmp/evil", data: enc.encode("evil") }],
  );
  strictEqual((await inspectRoCrateArchive(absolute)).valid, false);
  // Drive-letter declared @id + entry.
  const drive = await recraftCrate(
    async (_m, add) => add("C:/evil", enc.encode("evil")),
    [{ name: "C:/evil", data: enc.encode("evil") }],
  );
  strictEqual((await inspectRoCrateArchive(drive)).valid, false);
  // Symlink entry (Unix mode 0o120777).
  const symlink = await recraftCrate(
    async (_m, add) => add("link", enc.encode("/etc/passwd")),
    [{ name: "link", data: enc.encode("/etc/passwd"), unixMode: 0o120777 }],
  );
  const symlinkResult = await inspectRoCrateArchive(symlink);
  strictEqual(symlinkResult.valid, false, symlinkResult.errors.join("; "));
  // File-vs-directory conflict, both declared.
  const conflict = await recraftCrate(
    async (_m, add) => { await add("a", enc.encode("x")); await add("a/b", enc.encode("y")); },
    [
      { name: "a", data: enc.encode("x") },
      { name: "a/b", data: enc.encode("y") },
    ],
  );
  strictEqual((await inspectRoCrateArchive(conflict)).valid, false);
});

await check("sweep176 E14: ZIP64 duplicate entries are detected", async () => {
  // Duplicate the report entry in a ZIP64 archive.
  const built = await buildRoCrateArchive(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  const zip = await JSZip.loadAsync(built.bytes);
  const entries: CraftedEntry[] = [];
  for (const name of Object.keys(zip.files)) {
    if (zip.files[name]!.dir) continue;
    entries.push({ name, data: await zip.file(name)!.async("uint8array") });
  }
  const report = entries.find((e) => e.name === "report.md")!;
  const withDup = craftZip([...entries, { name: "report.md", data: report.data }], true);
  const result = await inspectRoCrateArchive(withDup);
  strictEqual(result.valid, false, result.errors.join("; "));
  ok(result.errors.some((e) => e.includes("Duplicate")), result.errors.join("; "));
});

await check("sweep176 E17: preview sanitizes/rejects extras like the builder", () => {
  const preview = summarizeRoCrateProject(SAMPLE_PROJECT, ["Figures/My Plot.SVG", "figures/my_plot.svg"]);
  ok(preview.expectedFiles.includes("Figures/My_Plot.SVG"), preview.expectedFiles.join(","));
  strictEqual(
    preview.expectedFiles.filter((p) => p.toLowerCase() === "figures/my_plot.svg").length,
    1,
  );
  let threw = false;
  try {
    summarizeRoCrateProject(SAMPLE_PROJECT, ["../../etc/passwd"]);
  } catch {
    threw = true;
  }
  ok(threw, "traversal extra must throw in preview");
  threw = false;
  try {
    summarizeRoCrateProject(SAMPLE_PROJECT, ["a", "a/b"]);
  } catch {
    threw = true;
  }
  ok(threw, "file/dir conflict must throw in preview");
});

await check("sweep176 E20: sparse arrays hash distinctly, schema v2", async () => {
  strictEqual(PROVENANCE_SCHEMA_VERSION, 2);
  const sparse: unknown[] = [];
  sparse.length = 1;
  const sparseMid: unknown[] = [1, undefined, 3];
  delete sparseMid[1];
  ok(canonicalJson(sparse) !== canonicalJson([]));
  ok(canonicalJson(sparse) !== canonicalJson([undefined]));
  ok(canonicalJson(sparseMid) !== canonicalJson([1, undefined, 3]));
  const provenance = await buildProjectProvenance(SAMPLE_PROJECT, { generatedAt: "2026-12-25T00:00:00Z" });
  strictEqual(provenance.schemaVersion, 2);
});

await check("crate project.hlx carries scripts/layouts/folders/name/unknowns (sweep 176 D6)", async () => {
  const res = await buildRoCrateArchive(
    {
      ...SAMPLE_PROJECT,
      activeNodeId: "t1",
      projectName: "Assay 2026",
      scripts: [{ id: "s1", name: "Saved", text: "GoTo D 1", runOnOpen: false, runOnClose: false }],
      savedLayouts: [{ id: "l1", name: "Layout", style: { xLabel: "X", yLabel: "Y" } as never }],
      tableFolders: [{ id: "f1", name: "Folder", color: "blue" }],
      fileUnknowns: { futureFileField: 1 },
      projectUnknowns: { futureField: 42 },
    },
    { generatedAt: "2026-12-25T00:00:00Z" },
  );
  const zip = await JSZip.loadAsync(res.bytes);
  const hlx = JSON.parse(await zip.file("project.hlx")!.async("string")) as {
    futureFileField?: number;
    project: {
      activeNodeId: string | null;
      projectName?: string;
      scripts?: { name: string }[];
      savedLayouts?: { name: string }[];
      tableFolders?: { name: string }[];
      futureField?: number;
    };
  };
  strictEqual(hlx.futureFileField, 1, "file unknowns dropped from crate project.hlx");
  strictEqual(hlx.project.futureField, 42, "project unknowns dropped from crate project.hlx");
  strictEqual(hlx.project.projectName, "Assay 2026");
  strictEqual(hlx.project.scripts?.[0]?.name, "Saved", "saved scripts dropped from crate project.hlx");
  strictEqual(hlx.project.savedLayouts?.[0]?.name, "Layout", "saved layouts dropped from crate project.hlx");
  strictEqual(hlx.project.tableFolders?.[0]?.name, "Folder", "table folders dropped from crate project.hlx");
  strictEqual(hlx.project.activeNodeId, "t1");
  ok(!JSON.stringify(hlx).includes("/lab/assay-2026.hlx"), "source filePath must not leak into the archive");
});

console.log(`\n${passed}/${passed} checks passed.`);
