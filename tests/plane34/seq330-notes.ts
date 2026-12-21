/// <reference types="node" />
// Plane seq 330: floating notes minimize/collapse + hyperlinks
// (Prism: minimize button / double-click top border; Note > Create
// Link). Collapse is a persisted flag; a link is http/https only and
// opens in the system browser. Notes stay screen-only.
//   node --import tsx tests/plane34/seq330-notes.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noteSummary, validNoteLink } from "../../src/lib/floating-note";
import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import type { ProjectNode } from "../../src/store/types";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

check("validNoteLink keeps http/https, adds https to a bare host", () => {
  strictEqual(validNoteLink("https://example.com/paper"), "https://example.com/paper");
  strictEqual(validNoteLink("http://example.com/a?b=1"), "http://example.com/a?b=1");
  strictEqual(validNoteLink("example.com/paper"), "https://example.com/paper");
  strictEqual(validNoteLink("  https://example.com  "), "https://example.com/");
});

check("validNoteLink refuses non-web schemes and junk", () => {
  for (const bad of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "data:text/html,hi",
    "mailto:a@example.com",
    "",
    "   ",
    "not a url",
    "https://",
    42,
    null,
    undefined,
  ]) {
    strictEqual(validNoteLink(bad), null, JSON.stringify(bad));
  }
});

check("noteSummary is the first non-empty line, ellipsised", () => {
  strictEqual(noteSummary("\n\n  Dose response  \nsecond line"), "Dose response");
  strictEqual(noteSummary(""), "");
  const long = noteSummary("x".repeat(80));
  ok(long.length <= 42 && long.endsWith("…"), long);
});

check("collapsed + link round-trip through .hlx; a bad link is dropped on read", () => {
  const node = {
    id: "t1",
    type: "table",
    name: "Data",
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"]] },
    floatingNotes: [
      { id: "n1", text: "check\nthis", color: "pink", x: 10, y: 20, collapsed: true, link: "https://example.com/x" },
      { id: "n2", text: "evil", color: "yellow", x: 0, y: 0, collapsed: "yes", link: "javascript:alert(1)" },
    ],
  } as unknown as ProjectNode;
  const text = serializeProjectFile({ nodes: { t1: node }, rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1" });
  const read = parseProjectFile(JSON.parse(text));
  if ("error" in read) throw new Error(read.error);
  const notes = read.project.nodes["t1"].floatingNotes!;
  strictEqual(notes.length, 2);
  deepStrictEqual(
    { collapsed: notes[0].collapsed, link: notes[0].link },
    { collapsed: true, link: "https://example.com/x" },
  );
  strictEqual(notes[1].collapsed, undefined, "non-boolean collapse dropped");
  strictEqual(notes[1].link, undefined, "javascript: link dropped, never stored");
});

check("component offers minimize/expand and opens the link externally", () => {
  const ui = read("src/components/floating-notes.tsx");
  ok(ui.includes("Minimize note") && ui.includes("Expand note"), "collapse toggle");
  ok(ui.includes("noteSummary(stripNoteFormat(note.text))"), "collapsed shows the summary line");
  ok(ui.includes("openUrl(note.link!)"), "link opens in the system browser");
  ok(ui.includes("validNoteLink(draftLink)"), "link field validated on commit");
});

console.log(`plane34 seq330: ${passed} checks passed`);
