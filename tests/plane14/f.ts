/// <reference types="node" />
// Round 14 Lane F pins (Rust/MCP/bridge cluster): CodeRabbit Lows
// #26/#27 (HLX-OPEN-DESIGN IPC claims), #56 (timer overflow), #57
// (surrogate-pair sizing), #58 (backing-buffer sizing), #59
// (Map/Set sizing), #60 (object separators), #69 (guard denial
// diagnosability), #104 (cross-process chat-tools lock, source
// contract — behavioural pin is the cargo unit test), #277 (scoped
// merge assertions). Low #335 is pinned as an already-fixed control.
// Standalone: `node --import tsx tests/plane14/f.ts`.
// Wired into `npm test` via test:plane14 at drain (1e159fa4).
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as isolation from "../../src/plugins/isolation";
import { checkPluginCommand } from "../../src/plugins/ipc-guard";

let passed = 0;
const failures: string[] = [];
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const size = (value: unknown, cap: number): number | null => {
  const fn = isolation.payloadCharsWithinCap;
  if (typeof fn !== "function") throw new Error("payloadCharsWithinCap is not exported");
  return fn(value, cap);
};

// ── Low #56: explicit timeouts beyond the timer range are rejected ──────
check("Low56: 2^31 ms timeout override is rejected, in-range values pass through", () => {
  strictEqual(isolation.resolvePluginCallTimeoutMs("titer.readTable", 1234), 1234);
  strictEqual(isolation.resolvePluginCallTimeoutMs("titer.readTable", 2 ** 31 - 1), 2 ** 31 - 1);
  let rejected = false;
  try {
    isolation.resolvePluginCallTimeoutMs("titer.readTable", 2 ** 31);
  } catch (err) {
    rejected = err instanceof RangeError;
  }
  ok(rejected, "2^31 ms must throw RangeError instead of reaching setTimeout");
});

// ── Low #57: valid surrogate pairs are not escape-charged ───────────────
check("Low57: valid surrogate pairs count as their two code units, lone surrogates still escape", () => {
  const emoji = "\u{1F600}".repeat(100); // 200 UTF-16 code units, JSON length 202 quoted
  strictEqual(size(emoji, 1000), 202);
  strictEqual(size("\ud800", 1000), 8); // quoted lone surrogate: "\ud800" = 8 chars
});

// ── Low #58: a view is charged its whole backing buffer ─────────────────
check("Low58: a subview is charged its backing buffer, not its visible range", () => {
  const backing = new ArrayBuffer(1024 * 1024);
  const subview = new Uint8Array(backing, 100, 16);
  strictEqual(size(subview, 2000), null, "1 MiB backing buffer exceeds a 2000-char cap");
  strictEqual(size(new Uint8Array(8), 2000), 10);
});

// ── Low #59: Map/Set contents are sized (and cycles/BigInt caught) ──────
check("Low59: Map/Set entries are sized; cycles, BigInt and weak collections fail closed", () => {
  strictEqual(size(new Map([["k", "x".repeat(5000)]]), 100), null);
  strictEqual(size(new Map([["a", 1]]), 1000), 8); // 4 collection + 3 quoted key + 1 digit
  const cyclic = new Map<string, unknown>();
  cyclic.set("self", cyclic);
  let cyclicRejected = false;
  try {
    size(cyclic, 1000);
  } catch {
    cyclicRejected = true;
  }
  ok(cyclicRejected, "a Map cycle must fail closed, not charge 2 chars");
  let bigIntRejected = false;
  try {
    size(new Set([10n]), 1000);
  } catch {
    bigIntRejected = true;
  }
  ok(bigIntRejected, "BigInt inside a Set must fail closed");
  let weakRejected = false;
  try {
    size(new WeakMap(), 1000);
  } catch {
    weakRejected = true;
  }
  ok(weakRejected, "a WeakMap cannot be sized and must fail closed");
});

// ── Low #60: separators between object properties are charged ───────────
check("Low60: object separators are charged; empty/single-property counts unchanged", () => {
  strictEqual(size({ a: 1, b: 2 }, 12), null, "13-char JSON exceeds a 12-char cap");
  strictEqual(size({ a: 1, b: 2 }, 1000), 13);
  strictEqual(size({}, 1000), 2);
  strictEqual(size({ a: 1 }, 1000), 7);
});

// ── Low #69: raw grants reach the guard; enforcement unchanged ──────────
check("Low69: guard gives the manifest-specific denial for granted-but-undeclared", () => {
  const raw = checkPluginCommand(
    { pluginId: "p", grantedPermissions: ["network"], declaredPermissions: [] },
    "titer.fetch",
  );
  strictEqual(raw.allowed, false);
  ok(raw.reason.includes("does not declare"), `manifest-specific reason expected, got: ${raw.reason}`);
  const intersected = checkPluginCommand(
    { pluginId: "p", grantedPermissions: [], declaredPermissions: [] },
    "titer.fetch",
  );
  strictEqual(intersected.allowed, false, "enforcement identical for the intersected set");
  const source = readFileSync("src/plugins/isolation.ts", "utf8");
  ok(
    source.includes("grantedPermissions: resolveLiveGrantedPermissions(session)"),
    "broker passes RAW live grants to the guard",
  );
  ok(
    !source.includes("grantedPermissions: resolveLivePermissions(session)"),
    "broker no longer pre-intersects grants before the guard",
  );
});

// ── Low #277: merge assertions scoped to the merge implementations ──────
check("Low277: format-remainders scopes .pzf assertions to mergeProjectFile / choose_merge_file", () => {
  const pin = readFileSync("tests/plane2/format-remainders.ts", "utf8");
  ok(pin.includes('indexOf("const mergeProjectFile")'), "GUI assertion slices mergeProjectFile");
  ok(pin.includes('indexOf("fn choose_merge_file")'), "Rust assertion slices choose_merge_file");
  ok(!pin.includes("gui.includes('.endsWith"), "no whole-file GUI search remains");
  ok(!/\.test\(rust\)/.test(pin), "no whole-file Rust search remains");
});

// ── Low #26/#27: HLX-OPEN-DESIGN states the Tauri IPC facts ─────────────
check("Low26/27: HLX design doc distinguishes Tauri JSON IPC from the clone proxy", () => {
  const doc = readFileSync("HLX-OPEN-DESIGN.md", "utf8");
  ok(
    doc.includes("serializes\n  ordinary command returns to JSON, not structured clone"),
    "Option A states Tauri JSON serialization",
  );
  ok(!doc.includes("freeze gone"), "no unqualified freeze-disappears claim remains");
  ok(doc.includes("unverified in the target webview"), "Option C responsiveness is qualified");
});

// ── Low #104: cross-process lock held on both record paths (source) ─────
check("Low104: chat-tools record paths acquire the cross-process file lock", () => {
  const rust = readFileSync("src-tauri/src/ai_chat_tools.rs", "utf8");
  const calls = rust.split("acquire_chat_tools_file_lock(dir").length - 1;
  ok(calls >= 2, `expected lock acquisition in read + set paths, found ${calls}`);
  ok(rust.includes("create_new(true)"), "lockfile created atomically via create_new");
});

// ── Low #335 (control, already fixed on main): MCP validation minimum ───
check("Low335 control: MCP drawing validation rejects below-minimum width/height", () => {
  const mcp = readFileSync("src/store/mcp-graphs.ts", "utf8");
  ok(mcp.includes('num("width", MIN_OBJECT_SIZE)'), "width validated to the store minimum");
  ok(mcp.includes('num("height", MIN_OBJECT_SIZE)'), "height validated to the store minimum");
});

console.log(`\n${passed} passed / ${failures.length} failed`);
process.exit(failures.length === 0 ? 0 : 1);
