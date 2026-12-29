// Sweep cycle 188 lane A pin (wiring/claims). UNRUN in-lane
// (code-reading only).
//
// L1 (Low, claims/copy): the 2.38.0 What's New entry double-escaped
// its em dashes in src/lib/whats-new.ts (a doubled backslash before
// u2014 on the title line and twice in the first item), so the
// dialog rendered the literal escape text instead of an em dash.
// Every neighbouring entry (2.37.0, 2.36.0, ...) uses the single
// escape. The newest-entry count pins (sweep182/lab-workbench) match
// only the tool counts, so nothing caught the rendering defect.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WHAT_S_NEW } from "../../src/lib/whats-new";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("whats-new source carries no double-escaped unicode", () => {
  const src = readFileSync(
    new URL("../../src/lib/whats-new.ts", import.meta.url),
    "utf8",
  );
  assert.ok(
    !src.includes("\\\\u"),
    "whats-new.ts must not contain a doubled-backslash unicode escape (renders literally)",
  );
});

check("2.38.0 whats-new entry renders em dashes, not escape text", () => {
  const entry = WHAT_S_NEW.find((e) => e.version === "2.38.0");
  assert.ok(entry, "2.38.0 entry present");
  assert.ok(entry.title.includes("\u2014"), "title carries a real em dash");
  assert.ok(
    !entry.title.includes("\\u2014") &&
      entry.items.every((item) => !item.includes("\\u2014")),
    "no literal escape text in title or items",
  );
  assert.ok(
    entry.items[0].includes("\u2014"),
    "first item carries real em dashes",
  );
});

console.log(`${passed}/2 sweep188 whats-new-escape checks passed.`);
