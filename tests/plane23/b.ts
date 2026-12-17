/// <reference types="node" />
// Round 23 Lane B pins — Low#16 parse5 promotion (keyed by #319 Low#16 /
// drain-prep-272 §3.1 — Plane unreachable from this Mac, no seq mapping
// claimed).
// Standalone: node --import tsx tests/plane23/b.ts (wired as test:plane23)
// FIX checks fail on base e5b6824b, PASS on head: package.json carries the
// parse5 devDependency and tests/checks.ts counts scripts by original
// parse (scriptElements16) with no fixed-point strip site left.
// CONTROLs pass on both (parse5 8.1.1 is in the base lockfile transitively
// via hast-util-from-parse5): on the real plugin-isolation artifacts the
// old strip+regex counting and the parse5 counting agree byte-for-byte;
// on synthetic documents they diverge — the old counting invents a phantom
// script at a comment-removal boundary, misses an attributed <script>,
// and misses the external element after a "</script>" inside a JS string
// (all three asserted against the verbatim base replicas below).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inlinePluginIsolation } from "../../scripts/inline-plugin-isolation";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

// The head helper, mirrored from tests/checks.ts (Low#16).
const scriptElements16 = async (html: string): Promise<{ src: string | null; text: string }[]> => {
  const { parse } = await import("parse5");
  const out: { src: string | null; text: string }[] = [];
  const walk = (n: unknown): void => {
    const node = n as { tagName?: string; attrs?: { name: string; value: string }[]; childNodes?: { value?: string }[] };
    if (node.tagName === "script")
      out.push({ src: node.attrs?.find((a) => a.name === "src")?.value ?? null, text: (node.childNodes ?? []).map((c) => c.value ?? "").join("") });
    for (const c of node.childNodes ?? []) walk(c);
  };
  walk(parse(html));
  return out;
};

// Verbatim base replicas (e5b6824b tests/checks.ts, three sites share the
// strip; site 1 counts inline openings, sites 2/3 extract <script> bodies).
const stripToFixedPoint = (html: string): string => {
  let noComments = html;
  while (noComments.includes("<!--")) {
    const stripped = noComments.replace(/<!--[\s\S]*?-->/g, "");
    if (stripped === noComments) break;
    noComments = stripped;
  }
  return noComments;
};
const oldInlineOpenings = (html: string): number =>
  [...stripToFixedPoint(html).matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gi)].length;
const oldInlineBodies = (html: string): string[] =>
  [...stripToFixedPoint(html).matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);

await check("Low16 FIX: parse5 is a devDependency at the lockfile version", () => {
  const pkg = JSON.parse(src("package.json")) as { devDependencies?: Record<string, string> };
  strictEqual(pkg.devDependencies?.parse5, "^8.1.1");
});

await check("Low16 FIX: checks.ts counts by original parse; no strip site remains", () => {
  const checks = src("tests/checks.ts");
  ok(checks.includes("scriptElements16"), "checks.ts must define/use scriptElements16");
  ok(checks.includes('await import("parse5")'), "checks.ts must import parse5");
  ok(!checks.includes("Strip comments to a fixed point"), "the fixed-point strip sites must be gone");
  ok(!checks.includes("noComments"), "no strip variable may remain in checks.ts");
});

await check("Low16 CONTROL synth1: template string inside a script — old misses the external element", async () => {
  const doc = `<html><body><script>var s = "<script>fake</script>";</script><script src="./x.js"></script></body></html>`;
  // The parser ends the first raw-text element at the "</script>" inside
  // the JS string (HTML spec), then sees the external element: 2 total.
  deepStrictEqual(await scriptElements16(doc), [
    { src: null, text: 'var s = "<script>fake' },
    { src: "./x.js", text: "" },
  ]);
  deepStrictEqual(oldInlineBodies(doc), ['var s = "<script>fake'], "old site-2 counting sees only the first body and misses the external element");
});

await check("Low16 CONTROL synth2: comment-boundary phantom — old counting invents a script", async () => {
  const doc = `<html><body><scr<!-- -->ipt>alert(1)</script></body></html>`;
  deepStrictEqual(await scriptElements16(doc), []);
  deepStrictEqual(oldInlineBodies(doc), ["alert(1)"], "after stripping, <scr+ipt> reassembles into a phantom <script> only the regex can see");
});

await check("Low16 CONTROL synth3: attributed script — old literal <script> regex misses it", async () => {
  const doc = `<html><body><script type="text/javascript">CODE</script></body></html>`;
  deepStrictEqual(await scriptElements16(doc), [{ src: null, text: "CODE" }]);
  deepStrictEqual(oldInlineBodies(doc), [], "old site-2 regex requires a literal <script> with no attributes");
});

await check("Low16 CONTROL real template: both countings agree (1 external, no inline)", async () => {
  const html = src("public/plugin-isolation.html");
  deepStrictEqual(await scriptElements16(html), [{ src: "./plugin-isolation.js", text: "" }]);
  strictEqual(oldInlineOpenings(html), 0, "old site-1 inline count on the real template (agreement control)");
  ok(/<script[^>]*\bsrc=["']\.\/plugin-isolation\.js["']/.test(html), "old site-1 external regex on the real template (agreement control)");
});

await check("Low16 CONTROL real inlined: parsed text is the JS byte-for-byte; both agree", async () => {
  const html = src("public/plugin-isolation.html");
  const js = src("public/plugin-isolation.js");
  const inlined = inlinePluginIsolation(html, js);
  deepStrictEqual(await scriptElements16(inlined), [{ src: null, text: js }]);
  deepStrictEqual(oldInlineBodies(inlined), [js], "old site-2 extraction on the real inlined doc (agreement control)");
});

await check("Low16 CONTROL real CRLF: parser LF-normalizes; parsed text equals the LF JS", async () => {
  const html = src("public/plugin-isolation.html");
  const js = src("public/plugin-isolation.js");
  ok(!/\r/.test(js), "fixture JS must start LF-only");
  const inlined = inlinePluginIsolation(html, js.replace(/\n/g, "\r\n"));
  deepStrictEqual(await scriptElements16(inlined), [{ src: null, text: js }]);
  deepStrictEqual(oldInlineBodies(inlined), [js], "old site-3 extraction on the real CRLF-inlined doc (agreement control)");
});

console.log(`plane23/b: ${passed} passed / ${failed} failed`);
process.exitCode = failed > 0 ? 1 : 0;
