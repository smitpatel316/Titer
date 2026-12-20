// Versions: whether one comes after another, and the latest one out.

/** Whether version `a` ("v1.10.0") comes after `b` ("1.9"): what the update check asks.
 *
 * Semver precedence: the core is compared numerically, segment by
 * segment; a release outranks a pre-release of the same core
 * ("2.0.2" > "2.0.2-rc.1"), and two pre-releases compare identifier
 * by identifier — numeric identifiers numerically, a numeric
 * identifier below an alphanumeric one, alphanumeric ones lexically,
 * and a shorter list below a longer one that starts with it. Build
 * metadata ("+build") never affects precedence. The old split on "."
 * turned "2.0.2-rc.1" into [2, 0, 2, 1] and called it newer than
 * "2.0.2" (BR-105). */
/** Whether `v` is a usable version string: an optional "v", a numeric
 *  dotted core (each segment 1–20 digits, so float64 cannot collapse
 *  distinct components), an optional -prerelease and +build of
 *  dot-separated alphanumeric identifiers, nothing else (no spaces, no
 *  empty segments), at most 100 characters. The channel and fallback
 *  parsers gate on this — a garbage string must fail loud, never parse
 *  to 0.0.0 and read as "up to date". */
const VERSION_SHAPE = /^v?\d{1,20}(\.\d{1,20})*(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/i;

export function isValidVersion(v: unknown): v is string {
  return typeof v === "string" && v.length <= 100 && VERSION_SHAPE.test(v);
}

export function isNewer(a: string, b: string): boolean {
  const parse = (v: string): { core: bigint[]; pre: string[] | null } => {
    if (typeof v !== "string") throw new Error(`invalid version: expected a string, got ${typeof v}`);
    const withoutBuild = v.replace(/^v/i, "").split("+")[0] ?? "";
    const dash = withoutBuild.indexOf("-");
    const corePart = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
    const prePart = dash === -1 ? null : withoutBuild.slice(dash + 1);
    return {
      // BigInt cores: parseInt collapsed 9007199254740993 and ...92 to
      // the same float, so a genuinely newer patch read as up to date.
      core: corePart.split(".").map((n) => (/^\d+$/.test(n) ? BigInt(n) : 0n)),
      pre: prePart === null || prePart === "" ? null : prePart.split("."),
    };
  };
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < Math.max(x.core.length, y.core.length); i++) {
    if ((x.core[i] ?? 0n) !== (y.core[i] ?? 0n)) return (x.core[i] ?? 0n) > (y.core[i] ?? 0n);
  }
  // Same core: a release outranks any pre-release of it.
  if (x.pre === null && y.pre === null) return false;
  if (x.pre === null) return true;
  if (y.pre === null) return false;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [xi, yi] = [x.pre[i], y.pre[i]];
    if (xi === undefined) return false; // shorter list is older when it is a prefix
    if (yi === undefined) return true;
    if (xi === yi) continue;
    // Numeric identifiers are digits only (semver): Number() would also
    // read "1e3"/"0x10" as numeric, and float64 collapses distinct large
    // identifiers (…993 vs …992) the way the BigInt core fix removed.
    const xNumeric = /^\d+$/.test(xi);
    const yNumeric = /^\d+$/.test(yi);
    if (xNumeric && yNumeric) return BigInt(xi) > BigInt(yi);
    if (xNumeric) return false; // numeric identifiers sort below alphanumeric ones
    if (yNumeric) return true;
    return xi > yi;
  }
  return false;
}

// The version on main's package.json: the fallback when the update
// channel has never answered (its manifest is the authority once it
// exists). A plain static file, never the GitHub API: the API answers 60
// checks an hour per network (a lab's Macs share one). It runs ahead of a
// release only while that release is being built, so it can only ever
// produce an optional offer, never a forced one.
const MAIN_PACKAGE =
  "https://raw.githubusercontent.com/smitpatel316/Titer/main/package.json";

/** How long an update check may take before it is abandoned: a hung
 *  network used to leave the launch check pending forever — and the
 *  once-a-day key was already written, so no re-check happened for 24 h
 *  (CC-m8). Ten seconds: the channel manifest and the package.json
 *  fallback are both small static files. */
export const UPDATE_CHECK_TIMEOUT_MS = 10_000;

/** Byte cap on the fallback package.json body (sweep 146: the read was
 *  time-bounded but not size-bounded, so a fast hostile body could
 *  buffer unbounded text inside the timeout window). */
export const MAX_VERSION_BODY_BYTES = 1024 * 1024;

/** `fetch` that gives up after `timeoutMs` instead of hanging forever:
 *  the abort rejects (an `AbortError`), which the callers treat like any
 *  other failed read. The budget covers the wait for response headers;
 *  a caller that then reads the body must bound that read itself (a
 *  slow drip after a 200 otherwise hangs past this timeout) —
 *  `latestVersion` below does. */
export async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs: number = UPDATE_CHECK_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** The latest version out ("2.0.1"); throws when GitHub refuses the read. */
export async function latestVersion(): Promise<unknown> {
  const main = await fetchWithTimeout(MAIN_PACKAGE);
  if (!main.ok) throw new Error(`GitHub answered ${main.status}`);
  // fetchWithTimeout bounds the wait for response headers; the body read
  // needs its own bound, or a slow drip after a 200 (a captive portal or
  // a sick proxy trickling bytes forever) hangs this promise — and with
  // it every later update check, which joins the hung one. Race the read
  // against the same budget and cancel the body when it loses, so the
  // check settles as a failed read instead of never settling. The read
  // goes through a reader this function owns (Low#157): cancelling the
  // body after `main.json()` would reject — json() holds the stream's
  // lock — and the underlying read would continue after the caller
  // returned. `reader.cancel()` is the owned handle: it tears the
  // underlying source down even while a read is pending.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reader = main.body?.getReader();
  try {
    const parsed: unknown = await Promise.race([
      (async () => {
        if (!reader) return main.json();
        const decoder = new TextDecoder();
        let text = "";
        let seen = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          seen += value.byteLength;
          if (seen > MAX_VERSION_BODY_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new Error(`package.json body over ${MAX_VERSION_BODY_BYTES} bytes — refused`);
          }
          text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
        return JSON.parse(text) as unknown;
      })(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          void reader?.cancel().catch(() => undefined);
          reject(new Error(`timed out after ${UPDATE_CHECK_TIMEOUT_MS}ms waiting for GitHub`));
        }, UPDATE_CHECK_TIMEOUT_MS);
      }),
    ]);
    return (parsed as { version?: unknown }).version;
  } catch (err) {
    void reader?.cancel().catch(() => undefined);
    throw err;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
