// Round 17 Lane E pin — bridge/rust: Windows CLI stdout proof/fix +
// host-fetch redirect controls beyond Round 16b Lane E (PR #274).
//
// Defect fixed here (OWED (a)): release Windows builds are
// GUI-subsystem (`windows_subsystem = "windows"` when not debugging),
// so the process starts with no console. The pre-fix entry called a
// bare `AttachConsole(ATTACH_PARENT_PROCESS)` in main() and ignored
// the result. Three code-proven failures followed:
//   1. AttachConsole overwrites the process standard-handle table
//      (Microsoft GetStdHandle docs), so a redirected stdout/stderr
//      (`titer --help > help.txt`, `inspect --json | jq`, `2> err.txt`)
//      was replaced by the parent console handles — the file/pipe the
//      user asked for received nothing.
//   2. With no parent console (Explorer/Run-dialog launch of a CLI
//      arg, a background runner with no inherited handles) the attach
//      failed silently: headless output (`--help`, `convert`,
//      `export`, parse errors) went nowhere.
//   3. `print!` output was never flushed before Tauri's exit path
//      reached `std::process::exit`; redirected stdout is
//      block-buffered, so a trailing partial line could be lost.
// Fix (cli.rs `ensure_windows_console`, called first in main()): the
// pure decision path (`argv_needs_console` / `stream_repair` /
// `should_alloc_console`, unit-tested in cli.rs `windows_console_*`
// tests) drives a Windows-only repair — duplicate valid inherited
// handles BEFORE attaching, restore them after, fill missing streams
// from the attached parent console, and allocate a console only for
// headless CLI args with no parent and no inherited output handle.
// A plain GUI launch allocates nothing (no console window — the
// windows_subsystem invariant). Live Windows proof is impossible on
// the Mac that runs this pin; section A pins the code-level proof
// (ordering + handle preservation + gated alloc + flush), the Rust
// unit tests pin the decision matrix.
//
// Sections B/C are behavioural controls over areas re-probed this
// round beyond the Round 16b matrix (protocol-relative and relative
// Location resolution, fragment-only hops, 301/302 POST→GET rewrite,
// explicit-default-port origin equality, backslash host spellings,
// ipc-guard homograph/grant intersections). The header-spelling
// strip class remains PR #274's hunk and is not duplicated here.
//
// Run: node --import tsx tests/plane17/e.ts  (exit 1 on any failure)

import { readFileSync } from "node:fs";
import type { HostFetchHopTransport } from "../../src/plugins/host-fetch";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const hf: typeof import("../../src/plugins/host-fetch") = await import("../../src/plugins/host-fetch");
const ig: typeof import("../../src/plugins/ipc-guard") = await import("../../src/plugins/ipc-guard");

export {};

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const mainRs = read("src-tauri/src/main.rs");
const cliRs = read("src-tauri/src/cli.rs");
const conf = read("src-tauri/tauri.conf.json");
const pluginFetchRs = read("src-tauri/src/plugin_fetch.rs");

// --- A: Windows console invariants (source-level proof) ---
check("windows_subsystem GUI attribute still present (no console window on GUI launch)", mainRs.includes('windows_subsystem = "windows"'));
const ensureCall = mainRs.indexOf("cli::ensure_windows_console(cli::argv_needs_console(&argv))");
const builderAt = mainRs.indexOf("tauri::Builder::default()");
check("main() repairs console handles before the Tauri builder (before any CLI output)", ensureCall >= 0 && builderAt >= 0 && ensureCall < builderAt);
const dupAt = cliRs.indexOf("DuplicateHandle(");
const attachAt = cliRs.indexOf("AttachConsole(ATTACH_PARENT_PROCESS)");
check("valid inherited handles are duplicated BEFORE AttachConsole (redirection preserved)", dupAt >= 0 && attachAt >= 0 && dupAt < attachAt);
check("saved handles are restored after attach (StreamRepair::RestoreSaved via SetStdHandle)", cliRs.includes("StreamRepair::RestoreSaved") && cliRs.includes("SetStdHandle(*id, saved[index]"));
check("already-attached consoles are recognised (ERROR_ACCESS_DENIED, debug builds)", cliRs.includes("ERROR_ACCESS_DENIED"));
check("AllocConsole is gated by the pure should_alloc_console decision", cliRs.includes("should_alloc_console(needs_console, console_attached, output_missing)") && cliRs.includes("AllocConsole()"));
check("allocated console streams are opened explicitly (CONOUT$/CONIN$)", cliRs.includes('b"CONOUT$\\0"') && cliRs.includes('b"CONIN$\\0"'));
check("argv classification covers headless subcommands and flags", cliRs.includes("fn argv_needs_console") && cliRs.includes('"convert"') && cliRs.includes('"export"') && cliRs.includes('"inspect"') && cliRs.includes('"diff"') && cliRs.includes("starts_with('-')"));
const exitAppAt = cliRs.indexOf("fn exit_app");
const flushAt = cliRs.indexOf("flush_stdio();", exitAppAt);
const appExitAt = cliRs.indexOf("app.exit(code);", exitAppAt);
const exitAppUses = (cliRs.match(/exit_app\(app,/g) ?? []).length;
check("CLI exits flush stdio before app.exit (no buffered tail lost)", exitAppAt >= 0 && flushAt > exitAppAt && appExitAt > flushAt && exitAppUses >= 15, `${exitAppUses} exit sites`);
check("stale Windows output-may-not-appear docs removed from cli.rs", !cliRs.includes("may not appear there"));
check("stale Windows output-may-not-appear help text removed from tauri.conf", !conf.includes("cannot write back to the calling console"));
check("Rust hop transport still trims+blocks blocked headers (control)", pluginFetchRs.includes("name.trim().to_ascii_lowercase()") && pluginFetchRs.includes("BLOCKED_HEADERS"));

// --- B: host-fetch redirect controls beyond Round 16b ---
interface StubStep {
  status: number;
  body?: string;
  location?: string;
}
async function runHop(sequence: StubStep[], allowed: string[], args: Record<string, unknown>) {
  const calls: { url: string; method: string; headers: Record<string, string>; body?: string }[] = [];
  let i = 0;
  const hopTransport: HostFetchHopTransport = async (req) => {
    calls.push({ url: req.url, method: req.method, headers: { ...req.headers }, body: req.bodyBase64 });
    const step = sequence[Math.min(i++, sequence.length - 1)];
    return {
      status: step.status,
      location: step.location ?? null,
      contentType: null,
      bodyBase64: Buffer.from(step.body ?? "").toString("base64"),
    };
  };
  const handler = hf.createHostFetchHandler({ allowedOrigins: allowed, hopTransport });
  let error = "";
  try {
    await handler("titer.fetch", args);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return { calls, error };
}
const A = "https://a.example";
const B = "https://b.example";
const hasAuth = (c: { headers: Record<string, string> }) => Object.keys(c.headers).some((k) => k.toLowerCase() === "authorization");
const hasCT = (c: { headers: Record<string, string> }) => Object.keys(c.headers).some((k) => k.toLowerCase() === "content-type");

{
  const r = await runHop([{ status: 302, location: "//b.example/x" }, { status: 200, body: "ok" }], [A, B], {
    url: "https://a.example/s",
    headers: { Authorization: "tok" },
  });
  check("protocol-relative Location to declared origin followed, auth stripped", r.calls.length === 2 && r.calls[1].url === "https://b.example/x" && !hasAuth(r.calls[1]));
}
{
  const r = await runHop([{ status: 302, location: "//evil.example/x" }, { status: 200, body: "ok" }], [A], { url: "https://a.example/s" });
  check("protocol-relative Location to undeclared origin blocked pre-hop", r.calls.length === 1 && r.error !== "");
}
{
  const r = await runHop([{ status: 302, location: "/next" }, { status: 200, body: "ok" }], [A], {
    url: "https://a.example/s",
    headers: { Authorization: "tok" },
  });
  check("relative Location same-origin followed, auth kept", r.calls.length === 2 && r.calls[1].url === "https://a.example/next" && hasAuth(r.calls[1]));
}
{
  const r = await runHop([{ status: 302, location: "#frag" }, { status: 200, body: "ok" }], [A], { url: "https://a.example/s" });
  check("fragment-only Location stays on the same origin", r.calls.length === 2 && r.calls[1].url.startsWith("https://a.example/s#"));
}
{
  const r = await runHop([{ status: 302, location: "https://a.example@evil.example/x" }, { status: 200, body: "ok" }], [A], { url: "https://a.example/s" });
  check("userinfo Location blocked pre-hop", r.calls.length === 1 && r.error !== "");
}
for (const status of [301, 302]) {
  const r = await runHop([{ status, location: "https://a.example/next" }, { status: 200, body: "ok" }], [A], {
    url: "https://a.example/s",
    method: "POST",
    headers: { Authorization: "tok", "Content-Type": "text/plain" },
    body: "payload",
  });
  check(
    `${status} POST→GET rewrite drops body+Content-Type, keeps same-origin auth`,
    r.calls.length === 2 && r.calls[1].method === "GET" && r.calls[1].body === undefined && !hasCT(r.calls[1]) && hasAuth(r.calls[1]),
  );
}
{
  const r = await runHop([{ status: 303, location: "https://a.example/next" }, { status: 200, body: "" }], [A], {
    url: "https://a.example/s",
    method: "HEAD",
  });
  check("303 HEAD stays HEAD", r.calls.length === 2 && r.calls[1].method === "HEAD");
}
{
  const r = await runHop([{ status: 302, location: "https://a.example:443/next" }, { status: 200, body: "ok" }], [A], {
    url: "https://a.example/s",
    headers: { Authorization: "tok" },
  });
  check("explicit default port is the same origin (auth kept)", r.calls.length === 2 && r.calls[1].url === "https://a.example/next" && hasAuth(r.calls[1]));
}
{
  const r = await runHop([{ status: 302, location: "https://a.example:8443/next" }, { status: 200, body: "ok" }], [A], { url: "https://a.example/s" });
  check("non-default port redirect blocked (different origin)", r.calls.length === 1 && r.error !== "");
}
{
  const r = await runHop([{ status: 302, location: "\\\\b.example/x" }, { status: 200, body: "ok" }], [A, B], {
    url: "https://a.example/s",
    headers: { Authorization: "tok" },
  });
  check("backslash protocol-relative Location resolves to declared origin, auth stripped", r.calls.length === 2 && r.calls[1].url === "https://b.example/x" && !hasAuth(r.calls[1]));
}

// --- C: ipc-guard controls (new spellings/intersections) ---
{
  let ran = false;
  let denied = false;
  try {
    await ig.dispatchPluginCommand({ pluginId: "p", grantedPermissions: ["network"], declaredPermissions: ["network"] }, "titer.fetсh", () => {
      ran = true;
    });
  } catch {
    denied = true;
  }
  check("ipc-guard homograph command (Cyrillic) denied without running handler", denied && !ran);
}
{
  let ran = false;
  try {
    await ig.dispatchPluginCommand({ pluginId: "p", grantedPermissions: ["network"], declaredPermissions: ["network"] }, "titer.fetch", () => {
      ran = true;
    });
  } catch {
    ran = false;
  }
  check("ipc-guard granted+declared command runs handler (control)", ran);
}
{
  let ran = false;
  let denied = false;
  try {
    await ig.dispatchPluginCommand({ pluginId: "p", grantedPermissions: ["network"], declaredPermissions: [] }, "titer.fetch", () => {
      ran = true;
    });
  } catch {
    denied = true;
  }
  check("ipc-guard granted-but-undeclared permission denied (intersection recomputed)", denied && !ran);
}

console.log(`\nplane17/e: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
