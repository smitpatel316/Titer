import { spawnSync } from "node:child_process";
import { mkdirSync, rmdirSync } from "node:fs";
import { resolve } from "node:path";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const node = process.execPath;
const legs = new Map([
  ["types", [npm, "run", "check"]],
  ["checks", [node, "--import", "tsx", "tests/checks.ts"]],
  ["cloud", [node, "--import", "tsx", "tests/cloud.ts"]],
  ["prism", [node, "--import", "tsx", "tests/prism.ts"]],
  ["prism-regen", [node, "--import", "tsx", "tests/prism-regen.ts"]],
  ["prism-write", [node, "--import", "tsx", "tests/prism-write.ts"]],
  ["pzfx-write", [node, "--import", "tsx", "tests/pzfx-write.ts"]],
  ["reference", [node, "--import", "tsx", "tests/reference.ts"]],
  ["parity", [node, "--import", "tsx", "tests/parity.ts"]],
  ["packages", [node, "--import", "tsx", "tests/packages.ts"]],
  ["mcp-coverage", [node, "--import", "tsx", "tests/mcp-coverage-180.ts"]],
  ["sample-size", [node, "--import", "tsx", "tests/sample-size-power.ts"]],
  ["workflows", [npm, "run", "test:workflows"]],
  ["converter", [npm, "run", "test:converter"]],
  ["browser", [npm, "run", "test:ui"]],
  ["cargo-check", ["cargo", "check", "--locked", "--tests", "--manifest-path", "src-tauri/Cargo.toml"]],
  ["cargo-test", ["cargo", "test", "--locked", "--manifest-path", "src-tauri/Cargo.toml"]],
]);
const native = ["cargo-check", "cargo-test"];

function run(command, ...args) {
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" && command === npm });
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`${command} exited on ${result.signal}`);
  if (result.status !== 0) throw new Error(`${command} exited with code ${result.status}`);
}

function gate(requested) {
  if (!requested.length || requested.includes("--list")) {
    console.log("npm run gate:scope -- <leg> [<leg> …]");
    console.log([...legs.keys()].join(", "));
    return;
  }
  for (const name of requested) {
    if (!legs.has(name)) throw new Error(`Unknown gate leg: ${name}`);
  }
  if (requested.includes("checks") && process.env.CHECK) {
    throw new Error("Unset CHECK for a scoped gate. Run tests/checks.ts directly for filtered checks.");
  }

  const selected = [...new Set(requested)];
  const heavy = selected.filter((name) => native.includes(name));
  const order = [...heavy, ...selected.filter((name) => !native.includes(name))];
  const lock = heavy.length && process.env.TITER_HEAVY_GATE_CLAIM
    ? resolve(process.env.TITER_HEAVY_GATE_CLAIM)
    : null;
  if (heavy.length) run("cargo", "--version");
  if (lock) {
    try {
      mkdirSync(lock);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      throw new Error(`A native gate already holds ${lock}`);
    }
  }
  const completed = [];
  try {
    for (const name of order) {
      console.log(`\n[gate] ${name}`);
      run(...legs.get(name));
      completed.push(name);
    }
  } finally {
    if (lock) rmdirSync(lock);
    console.log(`[gate] Passed: ${completed.join(", ") || "none"}`);
    const outstanding = order.filter((name) => !completed.includes(name));
    if (outstanding.length) console.error(`[gate] Did not pass: ${outstanding.join(", ")}`);
  }
}

try {
  gate(process.argv.slice(2));
} catch (error) {
  console.error(`[gate] ${error.message}`);
  process.exitCode = 1;
}
