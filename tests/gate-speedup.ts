/// <reference types="node" />
// Gate-speedup pins (Dec 22): scripts/gate.mjs pure helpers.
// Run: node --import tsx tests/gate-speedup.ts
//
// Pins: npm-test chain expansion reaches every leaf exactly once and
// matches the scoped-gate leg count floor; pin-on-base classification
// (docs/pin-only diffs skip, behavior diffs need it); lockfile hash
// stability; the gate script keeps the combined ui+coverage leg and
// receipt cache wired (source-text pins, same style as gate-surface).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error plain .mjs helper, no types
import { expandScript, leafArgv, lockHash, pinNeeded } from "../scripts/gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond || !detail ? "" : ` — ${detail}`}`);
  if (!cond) failures += 1;
}

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const leaves = expandScript(pkg.scripts, "test") as string[];
check("npm test expands to >300 leaves", leaves.length > 300, `${leaves.length}`);
check("every leaf is a plain argv command", leaves.every((l) => leafArgv(l).length >= 2 && !/["'|&;<>$]/.test(l)));
check("checks.ts leaf present", leaves.includes("node --import tsx tests/checks.ts"));
check("converter leaf present", leaves.some((l) => l.includes("converter")));
check("no npm-run leaves remain", leaves.every((l) => !l.startsWith("npm run ")));
check("gate script wired", pkg.scripts.gate === "node scripts/gate.mjs");
check("this suite wired into npm test", leaves.includes("node --import tsx tests/gate-speedup.ts"));

check("docs-only diff skips pin-on-base", !pinNeeded(["docs/gate.md", "README.md"]).needed);
check("pin/test-only diff skips pin-on-base", !pinNeeded(["tests/gate-speedup.ts", "tests/plane37/a.ts"]).needed);
check("src diff needs pin-on-base", pinNeeded(["src/lib/prism.ts"]).needed);
check("rust diff needs pin-on-base", pinNeeded(["src-tauri/src/lib.rs"]).needed);
check("gate script diff needs pin-on-base", pinNeeded(["scripts/gate.mjs"]).needed);
check("lockfile diff needs pin-on-base", pinNeeded(["package-lock.json"]).needed);
check("empty diff skips pin-on-base", !pinNeeded([]).needed);

check("lockHash stable", lockHash("abc") === lockHash("abc") && lockHash("abc") !== lockHash("abd"));

const gate = readFileSync(join(ROOT, "scripts/gate.mjs"), "utf8");
check("ui leg is the combined suite+coverage run", gate.includes('"--all", "--coverage"'));
check("ui leg fully-parallel", gate.includes('"--fully-parallel"'));
check("receipts bound to clean tree", gate.includes('"--untracked-files=no"'));
check("npm ci gated on lockfile stamp", gate.includes(".gate-lock-hash"));

if (failures) { console.log(`${failures} gate-speedup checks FAILED`); process.exit(1); }
console.log("gate-speedup checks passed");
