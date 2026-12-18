/// <reference types="node" />
// Sweep 135 lane pins (UI/dialogs): xlsx markup-declaration phantom
// rows, converter dirty re-confirm keyed on revision + tab, convert-
// to-nested subgroup cap, real selector semantics for the focus
// candidate (the sweep134 mock was vacuous), test:sweep135 wiring.
// Run: node --import tsx tests/sweep135/ui.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

// ── xlsx: markup declarations cannot smuggle phantom rows ──────────
const { parseXlsx } = await import("../../src/lib/tabular-import");

const xlsx = async (sheetXml: string, sharedStrings?: string): Promise<Uint8Array> => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs><xf numFmtId="0"/></cellXfs></styleSheet>`,
  );
  zip.file("xl/worksheets/sheet1.xml", sheetXml);
  if (sharedStrings !== undefined) zip.file("xl/sharedStrings.xml", sharedStrings);
  return zip.generateAsync({ type: "uint8array" });
};
const sheet = (prefix: string, inner: string): string =>
  `<?xml version="1.0"?>${prefix}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${inner}</sheetData></worksheet>`;
const realRow = `<row r="1"><c r="A1"><v>1</v></c></row>`;

await test("xlsx DOCTYPE/ENTITY phantom row refuses by name", async () => {
  const doctype = `<!DOCTYPE worksheet [ <!ENTITY x "<row><c><v>9</v></c></row>"> ]>`;
  await assert.rejects(parseXlsx(await xlsx(sheet(doctype, realRow))), /markup declaration \(<!DOCTYPE/);
});

await test("xlsx INCLUDE conditional section and bare ENTITY refuse by name", async () => {
  await assert.rejects(
    parseXlsx(await xlsx(sheet("", `<![INCLUDE[<row><c><v>9</v></c></row>]]>${realRow}`))),
    /markup declaration \(<!INCLUDE/,
  );
  await assert.rejects(
    parseXlsx(await xlsx(sheet(`<!ENTITY x "<row><c><v>9</v></c></row>">`, realRow))),
    /markup declaration \(<!ENTITY/,
  );
});

await test("xlsx normal part, comment/PI/CDATA declaration-shaped text still import", async () => {
  assert.deepEqual((await parseXlsx(await xlsx(sheet("", realRow)))).sheet.rows, [["1"]]);
  // Declaration-shaped text inside a comment is comment text.
  assert.deepEqual(
    (await parseXlsx(await xlsx(sheet(`<!-- <!DOCTYPE worksheet [ <!ENTITY x "<row>"> ]> -->`, realRow)))).sheet.rows,
    [["1"]],
  );
  // Sweep 134 regression: a PI holding a row is stripped, not read.
  assert.deepEqual(
    (await parseXlsx(await xlsx(sheet("", `<?p <row><c><v>9</v></c></row> ?>${realRow}`)))).sheet.rows,
    [["1"]],
  );
  // CDATA cell text that looks like a declaration stays cell text.
  const shared = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="1" uniqueCount="1"><si><t><![CDATA[<!DOCTYPE x>]]></t></si></sst>`;
  assert.deepEqual(
    (await parseXlsx(await xlsx(sheet("", `<row r="1"><c r="A1" t="s"><v>0</v></c></row>`), shared))).sheet.rows,
    [["<!DOCTYPE x>"]],
  );
});

// ── Converter dirty re-confirm: revision + tab, bounded ────────────
const { confirmDiscardDirty } = await import("../../src/lib/dirty-confirm");

await test("dirty confirm: clean proceeds without confirming", async () => {
  let confirms = 0;
  const ok = await confirmDiscardDirty({
    snapshot: () => ({ revision: 5, isDirty: false, tabId: "a" }),
    confirm: async () => {
      confirms++;
      return true;
    },
  });
  assert.equal(ok, true);
  assert.equal(confirms, 0);
});

await test("dirty confirm: non-mutating state replacement does not re-confirm", async () => {
  // A fresh snapshot object every read (selector/node/save churn)
  // with the same revision: exactly one confirm, load proceeds.
  let confirms = 0;
  const ok = await confirmDiscardDirty({
    snapshot: () => ({ revision: 5, isDirty: true, tabId: "a" }),
    confirm: async () => {
      confirms++;
      return true;
    },
  });
  assert.equal(ok, true);
  assert.equal(confirms, 1, "single confirm when no unsaved content changed");
});

await test("dirty confirm: revision bump re-confirms exactly once", async () => {
  const state = { revision: 5, isDirty: true, tabId: "a" };
  let confirms = 0;
  const ok = await confirmDiscardDirty({
    snapshot: () => ({ ...state }),
    confirm: async () => {
      confirms++;
      if (confirms === 1) state.revision = 6; // edit lands while queued
      return true;
    },
  });
  assert.equal(ok, true);
  assert.equal(confirms, 2, "one re-confirm for the unnamed edit");
});

await test("dirty confirm: revision that keeps moving aborts at the bound", async () => {
  const state = { revision: 5, isDirty: true, tabId: "a" };
  let confirms = 0;
  const ok = await confirmDiscardDirty({
    snapshot: () => ({ ...state }),
    confirm: async () => {
      confirms++;
      state.revision++;
      return true;
    },
  });
  assert.equal(ok, false, "keeps the current project instead of chasing");
  assert.equal(confirms, 3, "bounded at 3 attempts like dataset-manager");
});

await test("dirty confirm: tab switch aborts, decline aborts, save proceeds", async () => {
  const switched = { revision: 5, isDirty: true, tabId: "a" };
  assert.equal(
    await confirmDiscardDirty({
      snapshot: () => ({ ...switched }),
      confirm: async () => {
        switched.tabId = "b";
        return true;
      },
    }),
    false,
    "tab switch mid-confirm must not retarget the discard",
  );
  assert.equal(
    await confirmDiscardDirty({
      snapshot: () => ({ revision: 5, isDirty: true, tabId: "a" }),
      confirm: async () => false,
    }),
    false,
    "declined confirm keeps the project",
  );
  const saved = { revision: 5, isDirty: true, tabId: "a" };
  assert.equal(
    await confirmDiscardDirty({
      snapshot: () => ({ ...saved }),
      confirm: async () => {
        saved.isDirty = false; // save completed while queued
        return true;
      },
    }),
    true,
    "nothing left to discard proceeds",
  );
});

// ── Convert to Nested: subgroup cap, not just allocation ───────────
const { MAX_NESTED_SUBGROUPS, nestedLabelAllocation, nestedSubgroupCountProblem } =
  await import("../../src/lib/convert-to-nested");

await test("nested subgroups: 100k tiling count names the cap, bounded allocation", () => {
  const problem = nestedSubgroupCountProblem(100_000, 100_000);
  assert.match(problem ?? "", /at most 256 subgroups/, "100k subgroups refused by name, no 100k inputs");
  assert.equal(nestedLabelAllocation(100_000, 100_000), MAX_NESTED_SUBGROUPS);
  assert.match(nestedSubgroupCountProblem(257, 257) ?? "", /at most 256/);
  assert.equal(nestedSubgroupCountProblem(256, 256), null, "cap itself still tiles");
  assert.equal(nestedSubgroupCountProblem(12, 3), null, "small tiling counts unchanged");
  assert.equal(nestedLabelAllocation(12, 3), 3);
  assert.match(nestedSubgroupCountProblem(12, 5) ?? "", /don't split into 5 equal subgroups/);
  assert.match(nestedSubgroupCountProblem(12, null) ?? "", /Choose how many/);
  assert.match(nestedSubgroupCountProblem(12, 0) ?? "", /at least 1/);
});

// ── Focus candidate: real selector semantics (sweep134 mock fix) ───
// The fake matches selector lists against a declared ancestor set,
// one case per attribute, so deleting `[inert]` (or `[hidden]`, or
// `[aria-hidden="true"]`) from isLiveFocusCandidate fails here and
// in tests/sweep134/ui.ts — substring mocks passed regardless.
const { isLiveFocusCandidate, shouldRunDialogDefault } = await import("../../src/ui/dialog");

interface FakeNode {
  tag: string;
  attrs?: Record<string, string>;
  open?: boolean;
  disabled?: boolean;
}
const matchesSelector = (node: FakeNode, selector: string): boolean => {
  let sel = selector.trim();
  const not = /:not\(([^)]*)\)$/.exec(sel);
  if (not) {
    if (matchesSelector(node, not[1])) return false;
    sel = sel.slice(0, not.index);
  }
  const m = /^([a-z][a-z0-9-]*)?((?:\[[^\]]*\])*)$/i.exec(sel);
  if (!m) return false;
  if (m[1] && node.tag !== m[1].toLowerCase()) return false;
  for (const cond of m[2].matchAll(/\[([a-z-]+)(?:="([^"]*)")?\]/gi)) {
    const value = node.attrs?.[cond[1]];
    if (value === undefined) return false;
    if (cond[2] !== undefined && value !== cond[2]) return false;
  }
  return true;
};
const splitSelectorList = (list: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "[") depth++;
    else if (!quoted && ch === "]") depth--;
    else if (!quoted && depth === 0 && ch === ",") {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts;
};
const fakeElement = (self: FakeNode, ancestors: FakeNode[] = []): Element =>
  ({
    isConnected: true,
    matches: (sel: string) =>
      sel === ":disabled"
        ? !!self.disabled
        : splitSelectorList(sel).some((one) => matchesSelector(self, one)),
    closest: (sel: string) =>
      [self, ...ancestors].find((node) =>
        splitSelectorList(sel).some((one) => matchesSelector(node, one)),
      ) ?? null,
  }) as unknown as Element;

await test("isLiveFocusCandidate rejects hidden/inert/aria-hidden separately", () => {
  const button: FakeNode = { tag: "button" };
  assert.equal(isLiveFocusCandidate(fakeElement(button)), true);
  for (const attrs of [{ hidden: "" }, { inert: "" }, { "aria-hidden": "true" }] as Record<string, string>[])
    assert.equal(
      isLiveFocusCandidate(fakeElement(button, [{ tag: "div", attrs }])),
      false,
      `${Object.keys(attrs)[0]} subtree takes no focus`,
    );
  assert.equal(
    isLiveFocusCandidate(fakeElement(button, [{ tag: "div", attrs: { "aria-hidden": "false" } }])),
    true,
  );
  const ev = (t: Element) => ({ key: "Enter", defaultPrevented: false, isComposing: false, target: t });
  assert.equal(shouldRunDialogDefault(ev(fakeElement({ tag: "div" }))), true);
  assert.equal(shouldRunDialogDefault(ev(fakeElement({ tag: "div", attrs: { role: "button" } }))), false);
  assert.equal(
    shouldRunDialogDefault(ev(fakeElement({ tag: "input", attrs: { type: "checkbox" } }))),
    false,
  );
  assert.equal(
    shouldRunDialogDefault(ev(fakeElement({ tag: "div", attrs: { contenteditable: "false" } }))),
    true,
    "contenteditable=false runs the dialog default",
  );
});

// ── Wiring: test:sweep135 ───────────────────────────────────────────
// Complete only when all five sweep135 lane PRs merge; this pin
// asserts the wiring surfaces, the gate at drain runs the files.
await test("test:sweep135 wiring: package, scoped gate, dirScripts", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  const script = pkg.scripts["test:sweep135"] ?? "";
  for (const lane of ["plugins", "updater-rust", "graphs-stats", "ui", "flow"])
    assert.ok(script.includes(`tests/sweep135/${lane}.ts`), `test:sweep135 must run ${lane}`);
  assert.ok(pkg.scripts.test.includes("npm run test:sweep135"), "npm test chains sweep135");
  assert.ok(
    read("scripts/scoped-gate.mjs").includes('["sweep135", [npm, "run", "test:sweep135"]]'),
    "scoped gate offers sweep135 leg",
  );
  assert.ok(read("tests/checks.ts").includes('sweep135: "test:sweep135"'), "seq-551 dirScripts knows sweep135");
});

// ── Source wiring pins (labelled: hookup only, behaviour above) ────
await test("converter/nested dialogs wired to the pinned helpers", () => {
  const converter = read("src/components/converter-dialog.tsx");
  assert.ok(converter.includes("confirmDiscardDirty({"), "converter uses confirmDiscardDirty");
  assert.ok(converter.includes("activeTabIdRef.current"), "converter reads the live tab after await");
  const nested = read("src/components/convert-to-nested-dialog.tsx");
  assert.ok(nested.includes("nestedSubgroupCountProblem(rows, subgroups)"), "nested sheet uses count rules");
  assert.ok(nested.includes("subgroups <= MAX_NESTED_SUBGROUPS"), "label fields render only within the cap");
});

console.log(`\nsweep135 ui: ${passed} passed`);
