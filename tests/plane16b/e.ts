// Round 16b Lane E pin — bridge/rust adversarial round 2 (host-fetch
// strip layer + redirect/loopback/ipc-guard held areas).
//
// Defect fixed here: the broker's header strips in host-fetch.ts
// (cross-origin Authorization, 303 Content-Type/Content-Length, and
// the multipart/JSON Content-Type guards) compared caller-supplied
// header keys by exact lowercase, so whitespace-spelled variants
// ("authorization ", "\tauthorization", "content-type ") survived
// the strip in the record handed to the next hop. The production
// Rust hop transport trims header names before sending
// (plugin_fetch.rs: name.trim().to_ascii_lowercase()), so a variant
// Authorization reached the cross-origin hop intact — the broker's
// "stripped cross-origin and never restored" invariant was false for
// those spellings. The fetch transport rejects invalid names
// (fail-closed there), which is why this is Low defence-in-depth.
// Fix: every strip/guard comparison now trims + lowercases the key
// (headerKeyIs) — a superset of both transports' normalisation.
// Neighbour: open PR #261 pins the validator layer (rejecting
// non-token header names/CRLF values in validateHostFetchArgs);
// this pin hardens the strip layer independently and does not
// duplicate that hunk. All other checks are controls over areas
// re-probed this round (redirect spellings both transports,
// loopback declared-host matching, ipc-guard hostile matrix).
//
// Run: node --import tsx tests/plane16b/e.ts  (exit 1 on any failure)

import type { HostFetchHopTransport } from "../../src/plugins/host-fetch";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
function throws(fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

const hf: typeof import("../../src/plugins/host-fetch") = await import("../../src/plugins/host-fetch");
const ig: typeof import("../../src/plugins/ipc-guard") = await import("../../src/plugins/ipc-guard");

export {};

interface StubStep {
  status: number;
  body?: string;
  headers?: Record<string, string>;
}
interface StubCall {
  url: string;
  method?: string;
  headers: Record<string, string>;
  body?: unknown;
}
function stubFetch(sequence: StubStep[], calls: StubCall[]) {
  let i = 0;
  return async (url: string, init?: { headers?: Record<string, string>; method?: string; body?: unknown }) => {
    calls.push({ url, method: init?.method, headers: { ...(init?.headers ?? {}) }, body: init?.body });
    const step = sequence[Math.min(i++, sequence.length - 1)];
    return new Response(step.body ?? "", { status: step.status, headers: step.headers ?? {} });
  };
}
async function runFetch(sequence: StubStep[], allowed: string[], args: Record<string, unknown>) {
  const calls: StubCall[] = [];
  const handler = hf.createHostFetchHandler({ allowedOrigins: allowed, fetchImpl: stubFetch(sequence, calls) as typeof fetch });
  let error = "";
  try {
    await handler("titer.fetch", args);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return { calls, error };
}
async function runHop(sequence: StubStep[], allowed: string[], args: Record<string, unknown>) {
  const calls: StubCall[] = [];
  let i = 0;
  const hopTransport: HostFetchHopTransport = async (req) => {
    calls.push({ url: req.url, method: req.method, headers: { ...req.headers }, body: req.bodyBase64 });
    const step = sequence[Math.min(i++, sequence.length - 1)];
    return {
      status: step.status,
      location: step.headers?.location ?? null,
      contentType: step.headers?.["content-type"] ?? null,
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
/** Transport-aware key test: would any transport accept this key as `want`? */
function keyIs(rec: Record<string, string>, want: string): boolean {
  return Object.keys(rec).some((k) => k.trim().toLowerCase() === want);
}

// --- the fix: strip/guard comparisons must cover transport spellings ---
for (const variant of ["authorization ", " Authorization", "\tauthorization", "authorization\t", "AUTHORIZATION "]) {
  const viaHop = await runHop(
    [
      { status: 302, headers: { location: "https://b.example/mid" } },
      { status: 302, headers: { location: "https://a.example/back" } },
      { status: 200, body: "ok" },
    ],
    ["https://a.example", "https://b.example"],
    { url: "https://a.example/start", headers: { [variant]: "tok", "X-Keep": "1" } },
  );
  check(
    `auth variant ${JSON.stringify(variant)} stripped cross-origin (hop transport) and stays stripped`,
    viaHop.calls.length === 3 &&
      keyIs(viaHop.calls[0].headers, "authorization") &&
      !keyIs(viaHop.calls[1].headers, "authorization") &&
      !keyIs(viaHop.calls[2].headers, "authorization") &&
      viaHop.calls[1].headers["X-Keep"] === "1",
    `hop2=${JSON.stringify(viaHop.calls[1]?.headers ?? {})}`,
  );
}
{
  const viaFetch = await runFetch(
    [
      { status: 302, headers: { location: "https://b.example/mid" } },
      { status: 200, body: "ok" },
    ],
    ["https://a.example", "https://b.example"],
    { url: "https://a.example/start", headers: { "authorization ": "tok" } },
  );
  check(
    "auth variant stripped cross-origin (fetch transport record)",
    viaFetch.calls.length === 2 && !keyIs(viaFetch.calls[1].headers, "authorization"),
    `hop2=${JSON.stringify(viaFetch.calls[1]?.headers ?? {})}`,
  );
  const ct = await runHop(
    [
      { status: 302, headers: { location: "https://a.example/final" } },
      { status: 200, body: "ok" },
    ],
    ["https://a.example"],
    { url: "https://a.example/up", method: "POST", headers: { "content-type ": "text/plain" }, body: { x: 1 } },
  );
  check(
    "content-type variant stripped on 302 POST->GET",
    ct.calls.length === 2 && ct.calls[1].method === "GET" && !keyIs(ct.calls[1].headers, "content-type"),
    `hop2=${JSON.stringify(ct.calls[1]?.headers ?? {})} method=${ct.calls[1]?.method ?? ""}`,
  );
  check(
    "multipart guard rejects content-type variant",
    throws(() =>
      hf.validateHostFetchArgs({
        url: "https://a.example/up",
        method: "POST",
        headers: { "content-type ": "text/plain" },
        body: { multipart: { fields: { a: "1" } } },
      }),
    ),
  );
  const jsonOut = hf.validateHostFetchArgs({
    url: "https://a.example/up",
    method: "POST",
    headers: { "content-type ": "text/plain" },
    body: { x: 1 },
  });
  const ctKeys = Object.keys(jsonOut.headers).filter((k) => k.trim().toLowerCase() === "content-type");
  check(
    "JSON default does not duplicate a content-type variant header",
    ctKeys.length === 1 && jsonOut.headers[ctKeys[0]] === "text/plain",
    `headers=${JSON.stringify(jsonOut.headers)}`,
  );
}

// --- controls: validator behaviour unchanged for ordinary spellings ---
{
  const out = hf.validateHostFetchArgs({
    url: "https://a.example/",
    headers: { Authorization: "tok", "X-LabForge-Token": "t", "X-Custom_1": "v" },
  });
  check(
    "token-valid headers pass unchanged",
    out.headers.Authorization === "tok" && out.headers["X-LabForge-Token"] === "t" && out.headers["X-Custom_1"] === "v",
  );
  check(
    "exact blocked header still rejected",
    throws(() => hf.validateHostFetchArgs({ url: "https://a.example/", headers: { Cookie: "x" } })),
  );
  const exact = await runHop(
    [
      { status: 302, headers: { location: "https://b.example/mid" } },
      { status: 302, headers: { location: "https://a.example/back" } },
      { status: 200, body: "ok" },
    ],
    ["https://a.example", "https://b.example"],
    { url: "https://a.example/start", headers: { Authorization: "tok", "X-Keep": "1" } },
  );
  const hasAuth = (i: number) => keyIs(exact.calls[i]?.headers ?? {}, "authorization");
  check(
    "exact Authorization stripped A->B->A and stays stripped (control)",
    exact.calls.length === 3 && hasAuth(0) && !hasAuth(1) && !hasAuth(2) && exact.calls[2].headers["X-Keep"] === "1",
  );
}

// --- controls: redirect Location spellings stop pre-hop (both transports) ---
for (const [label, loc] of [
  ["space-padded", "  https://evil.example/x  "],
  ["tab-in-authority", "https://a.example\t.evil.example/x"],
  ["backslash-host", "https:\\\\evil.example/x"],
  ["data-scheme", "data:text/plain,hi"],
] as const) {
  const viaFetch = await runFetch(
    [
      { status: 302, headers: { location: loc } },
      { status: 200, body: "secret" },
    ],
    ["https://a.example"],
    { url: "https://a.example/start" },
  );
  check(
    `redirect ${label} denied pre-hop (fetch)`,
    viaFetch.calls.length === 1 && viaFetch.error !== "",
    `calls=${viaFetch.calls.length} err=${viaFetch.error.slice(0, 60)}`,
  );
  const viaHop = await runHop(
    [
      { status: 302, headers: { location: loc } },
      { status: 200, body: "secret" },
    ],
    ["https://a.example"],
    { url: "https://a.example/start" },
  );
  check(
    `redirect ${label} denied pre-hop (hop transport)`,
    viaHop.calls.length === 1 && viaHop.error !== "",
    `calls=${viaHop.calls.length} err=${viaHop.error.slice(0, 60)}`,
  );
}
{
  const chain = await runHop(
    [
      { status: 302, headers: { location: "https://b.example/mid" } },
      { status: 302, headers: { location: "https://evil.example/x" } },
      { status: 200, body: "secret" },
    ],
    ["https://a.example", "https://b.example"],
    { url: "https://a.example/start" },
  );
  check(
    "hopTransport chain A->B->evil stops pre-hop",
    chain.calls.length === 2 && chain.error.includes("evil.example"),
    `calls=${chain.calls.length} err=${chain.error.slice(0, 60)}`,
  );
  const c303 = await runHop(
    [
      { status: 303, headers: { location: "https://a.example/final" } },
      { status: 200, body: "ok" },
    ],
    ["https://a.example"],
    { url: "https://a.example/up", method: "POST", headers: { "Content-Type": "application/json" }, body: { x: 1 } },
  );
  check(
    "303 POST->GET drops body and Content-Type (control)",
    c303.calls[1]?.method === "GET" && c303.calls[1]?.body === undefined && !keyIs(c303.calls[1]?.headers ?? {}, "content-type"),
  );
  const c307 = await runHop(
    [
      { status: 307, headers: { location: "https://a.example/final" } },
      { status: 200, body: "ok" },
    ],
    ["https://a.example"],
    { url: "https://a.example/up", method: "POST", body: { x: 1 } },
  );
  check(
    "307 POST preserved with body (control)",
    c307.calls[1]?.method === "POST" && typeof c307.calls[1]?.body === "string",
  );
  const loopSeq = Array.from({ length: 30 }, () => ({ status: 302, headers: { location: "https://a.example/loop" } }));
  const loop = await runFetch(loopSeq, ["https://a.example"], { url: "https://a.example/start" });
  check("redirect loop capped (control)", loop.error.includes("too many redirects"), `calls=${loop.calls.length}`);
}

// --- controls: loopback spellings vs declared-host matching ---
{
  const short = await runFetch([{ status: 200, body: "ok" }], ["http://127.0.0.1:8080"], { url: "http://127.1:8080/x" });
  check("127.1 canonicalises to declared 127.0.0.1 (control)", short.error === "" && short.calls.length === 1);
  const cross = await runFetch([{ status: 200, body: "ok" }], ["http://127.0.0.1:8080"], { url: "http://[::1]:8080/x" });
  check("declared 127.0.0.1 denies [::1] fetch (fail-closed control)", cross.error !== "" && cross.calls.length === 0);
  const upper = await runFetch([{ status: 200, body: "ok" }], ["http://localhost:8080"], { url: "http://LOCALHOST:8080/x" });
  check("LOCALHOST canonicalises to declared localhost (control)", upper.error === "" && upper.calls.length === 1);
  const dot = await runFetch([{ status: 200, body: "ok" }], ["http://localhost:8080"], { url: "http://localhost.:8080/x" });
  check("localhost. rejected fail-closed (control)", dot.error !== "" && dot.calls.length === 0);
  check("normalize http://0.0.0.0:8080 rejected (control)", hf.normalizeAllowedOrigin("http://0.0.0.0:8080") === null);
  check(
    "IPv4-mapped IPv6 loopback rejected (control)",
    throws(() => hf.validateHostFetchArgs({ url: "http://[::ffff:127.0.0.1]:8080/" })),
  );
  let dotOrigin = "";
  try {
    dotOrigin = new URL(hf.validateHostFetchArgs({ url: "http://127.0.0.1.:8080/x" }).url).origin;
  } catch {
    dotOrigin = "";
  }
  check("127.0.0.1. trailing-dot canonicalises to declared origin (control)", dotOrigin === "http://127.0.0.1:8080", dotOrigin);
}

// --- controls: ipc-guard hostile matrix denies without running handler ---
{
  const ctx = { pluginId: "p", grantedPermissions: ["network"] as const, declaredPermissions: ["network"] as const };
  const hostile: unknown[] = [
    "prototype",
    "titer.fetch\n",
    "titer.fetch\u0000x",
    new String("titer.fetch"),
    ["titer.fetch"],
    { toString: () => "titer.fetch" },
  ];
  for (const cmd of hostile) {
    let called = false;
    let denied = false;
    try {
      await ig.dispatchPluginCommand(ctx, cmd as string, () => {
        called = true;
      });
    } catch {
      denied = true;
    }
    check(`ipc-guard denies hostile command ${Object.prototype.toString.call(cmd)}`, denied && !called);
  }
  let calledUndeclared = false;
  try {
    await ig.dispatchPluginCommand(
      { pluginId: "p", grantedPermissions: ["network"] as never, declaredPermissions: [] as never },
      "titer.fetch",
      () => {
        calledUndeclared = true;
      },
    );
  } catch {
    /* expected denial */
  }
  check("ipc-guard granted-but-undeclared denies (control)", !calledUndeclared);
  let calledSpace = false;
  try {
    await ig.dispatchPluginCommand(
      { pluginId: "p", grantedPermissions: ["network "] as never, declaredPermissions: ["network"] as never },
      "titer.fetch",
      () => {
        calledSpace = true;
      },
    );
  } catch {
    /* expected denial */
  }
  check("ipc-guard trailing-space permission denies (control)", !calledSpace);
  let calledOk = false;
  try {
    await ig.dispatchPluginCommand(ctx, "titer.fetch", () => {
      calledOk = true;
    });
  } catch {
    /* control path must not throw */
  }
  check("ipc-guard allows declared+granted titer.fetch (control)", calledOk);
}

console.log(`\nplane16b/e: ${passed} passed / ${failed} failed`);
if (failed > 0) process.exit(1);
