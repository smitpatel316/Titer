/// <reference types="node" />
// TS↔Rust dialog-gate contract pin (sweep-131 RCA class H / drain a3).
// The contract IS the source, so this reads both sides: every
// dialog_gate_* invoke in src/native.ts must name a Rust command in
// src-tauri/src/dialog_gate.rs whose parameter names cover exactly the
// argument keys TS sends (window/gate are Tauri-injected). The
// #253/#255 exempt mismatch (TS sent `exempt`, Rust had no such
// parameter) is the bug this pin exists to catch.
// Run: node --import tsx tests/plane15/contract.ts
import { readFileSync } from "node:fs";

const native = readFileSync(new URL("../../src/native.ts", import.meta.url), "utf8");
const rust = readFileSync(new URL("../../src-tauri/src/dialog_gate.rs", import.meta.url), "utf8");

let failures = 0;
function check(name: string, cond: boolean, detail = ""): void {
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` — ${detail}`}`);
  if (!cond) failures += 1;
}

for (const cmd of ["dialog_gate_begin", "dialog_gate_end", "dialog_gate_acquire", "dialog_gate_release"]) {
  const invoke = native.match(new RegExp(`invoke<[^>]*>\\("${cmd}", \\{([^}]*)\\}\\)`));
  check(`${cmd}: TS invoke found`, !!invoke);
  if (!invoke) continue;
  const tsKeys = invoke[1]!.split(",").map((part) => part.trim().split(":")[0]!.trim()).filter(Boolean);
  const sig = rust.match(new RegExp(`pub\\(crate\\) (?:async )?fn ${cmd}\\(([^)]*)\\)`));
  check(`${cmd}: Rust command found`, !!sig);
  if (!sig) continue;
  const rustParams = sig[1]!
    .split(",")
    .map((p) => p.trim().split(":")[0]!.trim())
    .filter((p) => /^[a-z_]+$/.test(p) && p !== "window" && p !== "gate" && p !== "app");
  for (const key of tsKeys)
    check(`${cmd}: Rust accepts TS arg "${key}"`, rustParams.includes(key), `rust params: ${rustParams.join(",")}`);
  for (const param of rustParams) {
    const optional = sig[1]!.includes(`${param}: Option<`);
    check(
      `${cmd}: Rust param "${param}" is sent by TS or optional`,
      tsKeys.includes(param) || optional,
      `ts keys: ${tsKeys.join(",")}`,
    );
  }
}
// dialog_gate_begin must accept exempt on both sides (seq750 render-wait).
check("dialog_gate_begin exempt wired TS", native.includes('"dialog_gate_begin", { label, exempt:'));
check("dialog_gate_begin exempt wired Rust", /fn dialog_gate_begin\([^)]*exempt: Option<bool>\)/.test(rust));

console.log(failures ? `contract pin: ${failures} failed` : "contract pin: all pass");
process.exit(failures ? 1 : 0);
