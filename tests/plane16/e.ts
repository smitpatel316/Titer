// Round 16 Lane E pin — bridge/rust adversarial (host-fetch guard + ipc-guard).
//
// Bug-hunt fix pinned here: validateHostFetchArgs accepted header names
// that are not RFC 7230 tokens (" Cookie", "Cookie ", "\tCookie",
// "cookie\n", "Coo kie", "", "X:Injected") and values containing CR/LF.
// The blocked-header check compared the raw name, so whitespace variants
// of blocked names passed the validator — leaving enforcement to each
// transport (fetch Headers rejects them as "Could not reach"; the Rust
// hop transport trims the name before its own blocklist). The validator
// now rejects non-token names and CR/LF values up front. Every other
// check below is a control that passed on base and must keep passing:
// redirect-chain revalidation, loopback canonicalisation, auth-strip
// persistence, and hostile ipc-guard contexts.
//
// Run: node --import tsx tests/plane16/e.ts  (exit 1 on any failure)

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

// --- the fix: header names/values the validator must reject itself ---
for (const bad of [" Cookie", "Cookie ", "\tCookie", "cookie\n", "Coo kie", "", "X:Injected"]) {
  check(
    `non-token/blocked-variant header name ${JSON.stringify(bad)} rejected`,
    throws(() => hf.validateHostFetchArgs({ url: "https://a.example/", headers: { [bad]: "x" } })),
  );
}
for (const badValue of ["a\r\nCookie: evil", "a\nb", "a\rb"]) {
  check(
    `header value with line break ${JSON.stringify(badValue)} rejected`,
    throws(() => hf.validateHostFetchArgs({ url: "https://a.example/", headers: { "X-Ok": badValue } })),
  );
}
// Controls: ordinary headers and the exact blocked names behave as before.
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
    "exact blocked header still rejected with cannot-set wording",
    throws(() => hf.validateHostFetchArgs({ url: "https://a.example/", headers: { Cookie: "x" } })),
  );
}

// --- handler level: a whitespace-blocked header never reaches fetch ---
{
  let fetchCalls = 0;
  const handler = hf.createHostFetchHandler({
    allowedOrigins: ["https://a.example"],
    fetchImpl: async () => {
      fetchCalls++;
      return new Response("ok", { status: 200 });
    },
  });
  let rejected = false;
  try {
    await handler("titer.fetch", { url: "https://a.example/", headers: { " Cookie": "session=1" } });
  } catch {
    rejected = true;
  }
  check("handler rejects whitespace-Cookie before any fetch", rejected && fetchCalls === 0, `fetchCalls=${fetchCalls}`);
}

// --- controls: redirect revalidation (stub fetch, public handler surface) ---
interface StubStep {
  status: number;
  body?: string;
  headers?: Record<string, string>;
}
interface StubCall {
  url: string;
  headers: Record<string, string>;
}
function stubFetch(sequence: StubStep[], calls: StubCall[]) {
  let i = 0;
  return async (url: string, init?: { headers?: Record<string, string> }) => {
    calls.push({ url, headers: { ...(init?.headers ?? {}) } });
    const step = sequence[Math.min(i++, sequence.length - 1)];
    return new Response(step.body ?? "", { status: step.status, headers: step.headers ?? {} });
  };
}
async function redirectsTo(sequence: StubStep[], allowed: string[], url = "https://a.example/start") {
  const calls: StubCall[] = [];
  const handler = hf.createHostFetchHandler({ allowedOrigins: allowed, fetchImpl: stubFetch(sequence, calls) as typeof fetch });
  let result: unknown = null;
  let error = "";
  try {
    result = await handler("titer.fetch", { url });
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return { calls, result, error };
}
{
  const { calls, error } = await redirectsTo(
    [
      { status: 302, headers: { location: "https://b.example/mid" } },
      { status: 302, headers: { location: "https://evil.example/x" } },
      { status: 200, body: "secret" },
    ],
    ["https://a.example", "https://b.example"],
  );
  check("chain A->B->C(undeclared) stops pre-hop", calls.length === 2 && error.includes("evil.example"), `calls=${calls.length}`);
  const protoRel = await redirectsTo([{ status: 302, headers: { location: "//evil.example/x" } }], ["https://a.example"]);
  check("protocol-relative redirect denied", protoRel.calls.length === 1 && protoRel.error.includes("evil.example"));
  const userinfo = await redirectsTo(
    [{ status: 302, headers: { location: "https://a.example@evil.example/x" } }],
    ["https://a.example"],
  );
  check("userinfo redirect denied", userinfo.calls.length === 1 && userinfo.error.includes("evil.example"));
  const loopSeq = Array.from({ length: 30 }, () => ({ status: 302, headers: { location: "https://a.example/loop" } }));
  const loop = await redirectsTo(loopSeq, ["https://a.example"]);
  check("redirect loop capped", loop.error.includes("too many redirects"), `calls=${loop.calls.length}`);
}
{
  // Authorization stripped on cross-origin hop and never restored (A->B->A).
  const calls: StubCall[] = [];
  const handler = hf.createHostFetchHandler({
    allowedOrigins: ["https://a.example", "https://b.example"],
    fetchImpl: stubFetch(
      [
        { status: 302, headers: { location: "https://b.example/mid" } },
        { status: 302, headers: { location: "https://a.example/back" } },
        { status: 200, body: "ok" },
      ],
      calls,
    ) as typeof fetch,
  });
  await handler("titer.fetch", {
    url: "https://a.example/start",
    headers: { Authorization: "tok", "X-Keep": "1" },
  });
  const hasAuth = (i: number) => Object.keys(calls[i]?.headers ?? {}).some((k) => k.toLowerCase() === "authorization");
  check("auth stripped cross-origin and stays stripped", hasAuth(0) && !hasAuth(1) && !hasAuth(2));
}

// --- controls: loopback IP spellings canonicalise through the URL parser ---
for (const [u, origin] of [
  ["http://2130706433:8080/", "http://127.0.0.1:8080"],
  ["http://0x7f000001:8080/", "http://127.0.0.1:8080"],
  ["http://0177.0.0.1:8080/", "http://127.0.0.1:8080"],
  ["http://[0:0:0:0:0:0:0:1]:8080/", "http://[::1]:8080"],
] as const) {
  let got = "";
  try {
    got = new URL(hf.validateHostFetchArgs({ url: u }).url).origin;
  } catch {
    got = "";
  }
  check(`loopback spelling ${u} canonical`, got === origin, got);
}
check("0.0.0.0 http rejected", throws(() => hf.validateHostFetchArgs({ url: "http://0.0.0.0:8080/" })));
check("declared userinfo origin rejected", hf.normalizeAllowedOrigin("https://a.example@evil.example") === null);
check("punycode pair normalises equal", hf.normalizeAllowedOrigin("https://exämple.example") === hf.normalizeAllowedOrigin("https://xn--exmple-cua.example"));

// --- controls: ipc-guard hostile contexts deny without running the handler ---
{
  const ctx: Parameters<typeof ig.dispatchPluginCommand>[0] = {
    pluginId: "p",
    grantedPermissions: ["network"],
    declaredPermissions: ["network"],
  };
  for (const cmd of ["__proto__", "constructor", "titer.fetch ", "TITER.FETCH", ""]) {
    let called = false;
    let denied = false;
    try {
      await ig.dispatchPluginCommand(ctx, cmd, () => {
        called = true;
      });
    } catch {
      denied = true;
    }
    check(`ipc-guard denies ${JSON.stringify(cmd)}`, denied && !called);
  }
  let called = false;
  try {
    await ig.dispatchPluginCommand(ctx, "titer.fetch", () => {
      called = true;
    });
  } catch {
    /* control path */
  }
  check("ipc-guard allows declared+granted titer.fetch (control)", called);
}

console.log(`\nplane16/e: ${passed} passed / ${failed} failed`);
if (failed > 0) process.exit(1);
