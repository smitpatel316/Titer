/// <reference types="node" />
// Sweep 147 (window ce7d2c66..0b10733c): note-link host:port and
// credentials, collapsed-note summary surrogate safety.
import { ok, strictEqual } from "node:assert/strict";
import { noteSummary, validNoteLink } from "../../src/lib/floating-note";

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok ${passed} - ${name}`); };

check("bare host with port gains https, not a scheme rejection", () => {
  strictEqual(validNoteLink("example.com:8080/paper"), "https://example.com:8080/paper");
  strictEqual(validNoteLink("localhost:3000/x"), "https://localhost:3000/x");
  strictEqual(validNoteLink("javascript:alert(1)"), null);
});

check("credentials never ride in a note link", () => {
  strictEqual(validNoteLink("https://user:pass@example.com/"), null);
  strictEqual(validNoteLink("https://user@example.com/"), null);
});

check("summary truncation never splits a surrogate pair", () => {
  const s = noteSummary("🧪".repeat(50));
  ok(s.endsWith("…"));
  ok(!/[\uD800-\uDBFF]$/.test(s.slice(0, -1)), "no lone high surrogate before ellipsis");
  strictEqual(Array.from(s).length, 42);
});
console.log(`${passed} checks passed`);
