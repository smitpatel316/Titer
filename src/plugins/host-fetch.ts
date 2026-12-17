// Host-scoped network fetch — the host side of `titer.fetch` (LabForge R1).
//
// A plugin's network calls never touch the network itself: its JS runs in
// an Isolation frame with no Tauri bridge and no fetch of its own, so every
// call arrives here through `interceptPluginCall` (isolation.ts) and the
// capability guard (the `network` permission must be granted — see
// capabilities.ts). This module is the host implementation the app wires
// into the plugin host router (plugin-host.ts).
//
// ── Host scoping ─────────────────────────────────────────────────────────
// The plugin may only fetch origins declared in its manifest
// (`networkHosts` — a manifest.ts field, PENDING registration; see the
// note on `HostFetchOptions.allowedOrigins`). Anything else denies,
// fail-closed, with a plain-language error the plugin can show the
// scientist. An empty allowlist denies everything: the `network`
// permission alone never opens the network — the hosts must be declared
// too. That is the whole point of "host-scoped": a compromised or
// curious plugin cannot phone an arbitrary server with the scientist's
// pairing token. Redirects are handled by the broker, never the platform
// fetch: every hop's origin (relative Locations resolved first) must be
// declared too, or the fetch stops before that hop is requested.
//
// ── Contract (the LabForge plugin, `plugin/index.js`) ────────────────────
//   args:   { url, method?, headers?, body?, responseType? }
//   result: { status, body } (+ `bodyEncoding: "base64"` when
//           `responseType` is `"arraybuffer"`)
// A non-2xx status is NOT an error here: the result is returned as-is
// and the plugin turns it into its own failure with the server's
// message. Only a transport failure (DNS, refused, timeout) throws.
// The body is capped (25 MB), enforced while the body streams, so a
// malicious response cannot exhaust the app's memory; the cap is a
// plain error, never a silent truncate.
//
// ── Body shapes ──────────────────────────────────────────────────────────
//   string           → sent as-is, no Content-Type added.
//   other JSON value → JSON-stringified, Content-Type application/json
//                       (unless the plugin set one).
//   { multipart }    → encoded as multipart/form-data (RFC 7578) with a
//                       random boundary, Content-Type set by the host:
//                         { multipart: {
//                             fields?: { name: string, … },
//                             files?: [{ field, filename,
//                                        contentType?, dataBase64 }] } }
//                       File bytes arrive base64 — the plugin reads its
//                       file into base64 before the call, so the bridge
//                       (postMessage JSON args) carries binary parts
//                       with no host-side file read and no isolation.ts
//                       change. A multipart body is NEVER JSON-stringified:
//                       the server's `POST /uploads` parses a real form
//                       and refuses a JSON body with a 400.

import { invoke } from "@tauri-apps/api/core";
import type { PluginHostHandler } from "./isolation";
import { isCapabilityDeniedError } from "./capabilities";

/** The fetch args a plugin passes to `titer.fetch`. `body` is a string
 *  (sent as-is), any other JSON value (JSON-stringified), or
 *  `{ multipart: … }` (encoded as multipart/form-data — see the module
 *  header). */
export interface HostFetchArgs {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  responseType?: string;
}

/** One file part of a multipart body: the file's bytes arrive base64
 *  (`dataBase64`) because the bridge carries JSON args only. */
export interface MultipartFilePart {
  field: string;
  filename: string;
  contentType?: string;
  dataBase64: string;
}

/** A multipart body: text fields plus file parts. At least one field
 *  or one file is required. */
export interface MultipartBody {
  fields?: Record<string, string>;
  files?: MultipartFilePart[];
}

/** The fetch result the plugin's `normalizeResponse` expects. */
export interface HostFetchResult {
  status: number;
  body: unknown;
  bodyEncoding?: "base64";
}

/** Methods a plugin may use. CONNECT / TRACE are never proxied. */
const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

/** Statuses that carry a `Location` fetch would follow. The broker handles
 *  redirects itself (`redirect: "manual"`) so every hop is re-checked
 *  against the allowlist before it is requested — the platform default
 *  follows unchecked, which let a declared host bounce the fetch to an
 *  origin the plugin never declared. */
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Redirect hops followed before giving up (the platform fetch default). */
const HOST_FETCH_MAX_REDIRECTS = 20;

/** Headers a plugin must never set through the bridge. `Cookie` is the
 *  important one: the fetch runs in the app window, so ambient cookies
 *  for the target origin would otherwise be exfiltratable by plugin
 *  code. `Authorization` is allowed — it is the plugin's own pairing
 *  token, set by the plugin itself, never ambient. */
const BLOCKED_HEADERS = new Set([
  // Blocked (sweep 132): the Rust hop transport has decompression
  // off and forces identity, so a plugin asking for gzip would get
  // raw compressed bytes back as if they were the body.
  "accept-encoding",
  "host",
  "content-length",
  "connection",
  "cookie",
  "set-cookie",
  "transfer-encoding",
  "upgrade",
  "proxy-authorization",
  "te",
]);

/** Header names must be RFC 7230 tokens. Anything else — leading/trailing
 *  whitespace, a colon, controls, an empty name — is rejected here rather
 *  than left for the transport: transports disagree on such names (fetch
 *  `Headers` refuses them, the Rust hop transport trims then either drops
 *  the header as blocked or errors the whole hop), and a name like
 *  `" Cookie"` must never be able to reach a transport that trims
 *  whitespace and forwards it — that is the ambient-cookie exfiltration
 *  the blocklist exists to stop. */
const HEADER_NAME_TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** Largest response body the host will read (25 MB). */
export const HOST_FETCH_MAX_BODY_BYTES = 25 * 1024 * 1024;

/** Default network timeout (60 s — the LabForge server is a small
 *  on-prem box; a slow first byte is not a failure). */
export const HOST_FETCH_TIMEOUT_MS = 60_000;

/** Whether a URL's origin is fetchable at all: https anywhere, or http
 *  only for a loopback host (local dev servers). Anything else — plain
 *  http to a remote host, any other scheme — is never proxied. */
export function isFetchableOrigin(url: URL): boolean {
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
}

/** Normalise a declared origin to its canonical form (`URL.origin`:
 *  lowercase host, no path, no trailing slash), or `null` when the
 *  value is not a usable origin. A declaration with a path, userinfo
 *  or an unfetchable scheme is rejected at construction, not per call. */
export function normalizeAllowedOrigin(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.username !== "" || url.password !== "") return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  if (!isFetchableOrigin(url)) return null;
  return url.origin;
}

/** The origin of a fetch URL, or `null` when the URL does not parse. */
export function fetchUrlOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function plainError(message: string): Error {
  return new Error(message);
}

/** Whether a caller-supplied header key names `expected`, across the
 *  spellings a transport would normalise to it. The broker's strips
 *  (cross-origin Authorization, 303 Content-Type/Content-Length, the
 *  multipart/JSON Content-Type guards) must not depend on the exact
 *  key spelling surviving validation: the Rust hop transport trims
 *  header names before sending (`plugin_fetch.rs` lowercases
 *  `name.trim()`), so `"authorization "` would reach the next origin
 *  intact while an exact comparison let it through. Trim + lowercase
 *  is a superset of both transports' normalisation, so nothing a
 *  transport accepts as that header escapes the strip. */
function headerKeyIs(name: string, expected: string): boolean {
  return name.trim().toLowerCase() === expected;
}

/** A multipart part's name, filename or content type must not carry
 *  characters that would break out of its header line (`"` starts a
 *  quoted-string, CR/LF starts a new header). */
function assertHeaderSafe(value: string, what: string): void {
  if (value.includes('"') || value.includes("\r") || value.includes("\n")) {
    throw plainError(`titer.fetch multipart ${what} must not contain quotes or line breaks.`);
  }
}

/** Strict base64: `atob` alone is lenient about stray characters in
 *  some engines, so the shape is checked first. The empty string is
 *  valid base64 (zero bytes). */
const BASE64_SHAPE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function base64ToBytes(dataBase64: string, what: string): Uint8Array {
  if (!BASE64_SHAPE.test(dataBase64)) {
    throw plainError(`titer.fetch multipart ${what} is not valid base64.`);
  }
  const binary = atob(dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** A boundary that cannot collide with part content in practice:
 *  128 random bits as hex, behind a fixed prefix. */
function randomBoundary(): string {
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return `----TiterFormBoundary${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  }
  // Fallback for a context without WebCrypto — still unique per call.
  return `----TiterFormBoundary${Date.now().toString(16)}${Math.floor(Math.random() * 0xffffffff).toString(16)}${Math.floor(Math.random() * 0xffffffff).toString(16)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate a `{ multipart: … }` body and encode it as multipart/form-data
 * (RFC 7578). Throws a plain-language Error on anything malformed — the
 * plugin shows the message, so it never carries a stack or internals.
 * The body is returned as raw bytes: the caller sets the Content-Type
 * with the boundary, and fetch sends the bytes untouched.
 */
function encodeMultipartBody(body: unknown): { bytes: ArrayBuffer; boundary: string } {
  if (!isRecord(body) || Object.keys(body).length !== 1 || !("multipart" in body)) {
    throw plainError("titer.fetch multipart body must be exactly { multipart: { fields?, files? } }.");
  }
  const multipart = body.multipart;
  if (!isRecord(multipart)) {
    throw plainError("titer.fetch multipart body must be { multipart: { fields?, files? } }.");
  }
  const fields: [string, string][] = [];
  if (multipart.fields !== undefined) {
    if (!isRecord(multipart.fields)) {
      throw plainError("titer.fetch multipart fields must be an object of name → value strings.");
    }
    for (const [name, value] of Object.entries(multipart.fields)) {
      if (name === "") throw plainError("titer.fetch multipart field names must not be empty.");
      if (typeof value !== "string") {
        throw plainError(`titer.fetch multipart field “${name}” must be a string.`);
      }
      assertHeaderSafe(name, `field name “${name}”`);
      fields.push([name, value]);
    }
  }
  const files: { field: string; filename: string; contentType: string; bytes: Uint8Array }[] = [];
  if (multipart.files !== undefined) {
    if (!Array.isArray(multipart.files)) {
      throw plainError("titer.fetch multipart files must be an array.");
    }
    for (const part of multipart.files) {
      if (!isRecord(part)) throw plainError("titer.fetch multipart files must be objects.");
      if (typeof part.field !== "string" || part.field === "") {
        throw plainError("titer.fetch multipart files need a non-empty field name.");
      }
      if (typeof part.filename !== "string" || part.filename === "") {
        throw plainError("titer.fetch multipart files need a non-empty filename.");
      }
      const contentType =
        part.contentType === undefined || part.contentType === "" ? "application/octet-stream" : part.contentType;
      if (typeof contentType !== "string") {
        throw plainError("titer.fetch multipart file contentType must be a string.");
      }
      if (typeof part.dataBase64 !== "string") {
        throw plainError("titer.fetch multipart files need their bytes as a base64 string (dataBase64).");
      }
      assertHeaderSafe(part.field, `file field name “${part.field}”`);
      assertHeaderSafe(part.filename, `filename “${part.filename}”`);
      assertHeaderSafe(contentType, `content type “${contentType}”`);
      files.push({
        field: part.field,
        filename: part.filename,
        contentType,
        bytes: base64ToBytes(part.dataBase64, `file “${part.filename}”`),
      });
    }
  }
  if (fields.length === 0 && files.length === 0) {
    throw plainError("titer.fetch multipart body needs at least one field or file.");
  }
  const boundary = randomBoundary();
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    total += bytes.length;
  };
  for (const [name, value] of fields) {
    push(encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }
  for (const file of files) {
    push(
      encoder.encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
      ),
    );
    push(file.bytes);
    push(encoder.encode("\r\n"));
  }
  push(encoder.encode(`--${boundary}--\r\n`));
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  // The buffer is freshly allocated above, so it holds exactly these
  // bytes — and ArrayBuffer (unlike Uint8Array) is a BodyInit fetch
  // accepts in this project's TS lib.
  return { bytes: bytes.buffer as ArrayBuffer, boundary };
}

/** Validate the plugin's fetch args into a normalised form. Throws a
 *  plain-language Error on anything malformed — the plugin shows the
 *  message to the scientist, so it never carries a stack or internals. */
export function validateHostFetchArgs(args: unknown): {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | ArrayBuffer | undefined;
  responseType: "json" | "text" | "arraybuffer" | "auto";
} {
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    throw plainError("titer.fetch needs { url, method?, headers?, body?, responseType? }.");
  }
  const a = args as Record<string, unknown>;
  if (typeof a.url !== "string" || a.url.trim().length === 0) {
    throw plainError("titer.fetch needs a url.");
  }
  let url: URL;
  try {
    url = new URL(a.url.trim());
  } catch {
    throw plainError(`“${String(a.url)}” is not a URL titer.fetch can fetch.`);
  }
  if (url.username !== "" || url.password !== "") {
    throw plainError("titer.fetch never sends credentials in a URL.");
  }
  if (!isFetchableOrigin(url)) {
    throw plainError(
      url.protocol === "https:" || url.protocol === "http:"
        ? `titer.fetch only fetches https URLs (and http on this computer) — “${url.protocol}//${url.host}” is not allowed.`
        : `titer.fetch cannot fetch “${url.protocol}” URLs.`,
    );
  }
  const method = typeof a.method === "string" && a.method.trim() !== "" ? a.method.trim().toUpperCase() : "GET";
  if (!ALLOWED_METHODS.has(method)) {
    throw plainError(`titer.fetch cannot use the “${method}” method.`);
  }
  if ((method === "GET" || method === "HEAD") && a.body !== undefined) {
    throw plainError(`titer.fetch cannot send a body with ${method}.`);
  }
  const headers: Record<string, string> = {};
  if (a.headers !== undefined) {
    if (typeof a.headers !== "object" || a.headers === null || Array.isArray(a.headers)) {
      throw plainError("titer.fetch headers must be an object of name → value strings.");
    }
    const seenHeaderNames = new Set<string>();
    for (const [name, value] of Object.entries(a.headers as Record<string, unknown>)) {
      if (typeof value !== "string") throw plainError(`titer.fetch header “${name}” must be a string.`);
      if (!HEADER_NAME_TOKEN.test(name)) {
        throw plainError(`titer.fetch header name “${name}” is not a valid header name.`);
      }
      // Sweep 133: case-variant duplicates ("X-A" + "x-a") both
      // passed and the wire picked one unpredictably (or sent
      // both) — reject the second spelling outright.
      const lowerName = name.toLowerCase();
      if (seenHeaderNames.has(lowerName)) {
        throw plainError(`titer.fetch header “${name}” is set twice (header names are case-insensitive).`);
      }
      seenHeaderNames.add(lowerName);
      // Sweep 133: any control character, not just CR/LF — NUL/ESC/
      // DEL in a value is header smuggling into downstream parsers
      // that strip or split on them. Tab stays legal (obs-fold
      // whitespace per RFC 9110 field values).
      // eslint-disable-next-line no-control-regex -- rejecting control chars is the point
      if (/[\u0000-\u0008\u000a-\u001f\u007f]/.test(value)) {
        throw plainError(`titer.fetch header “${name}” must not contain control characters or line breaks.`);
      }
      if (BLOCKED_HEADERS.has(lowerName)) {
        throw plainError(`titer.fetch cannot set the “${name}” header.`);
      }
      headers[name] = value;
    }
  }
  let body: string | ArrayBuffer | undefined;
  if (a.body !== undefined) {
    if (typeof a.body === "string") {
      body = a.body;
    } else if (isRecord(a.body) && "multipart" in a.body) {
      // A multipart body is encoded as a real form, never JSON: the
      // boundary lives in the Content-Type the host sets, so a
      // caller-supplied Content-Type would disagree with the wire
      // body and is rejected instead of silently overridden.
      if (Object.keys(headers).some((h) => headerKeyIs(h, "content-type"))) {
        throw plainError("titer.fetch sets the multipart Content-Type itself — do not set one on a multipart upload.");
      }
      const encoded = encodeMultipartBody(a.body);
      body = encoded.bytes;
      headers["Content-Type"] = `multipart/form-data; boundary=${encoded.boundary}`;
    } else {
      try {
        body = JSON.stringify(a.body);
      } catch {
        throw plainError("titer.fetch body could not be sent as JSON.");
      }
      if (!Object.keys(headers).some((h) => headerKeyIs(h, "content-type"))) {
        headers["Content-Type"] = "application/json";
      }
    }
  }
  const responseTypeRaw = typeof a.responseType === "string" ? a.responseType.trim().toLowerCase() : "";
  let responseType: "json" | "text" | "arraybuffer" | "auto" = "auto";
  if (responseTypeRaw === "") responseType = "auto";
  else if (responseTypeRaw === "json" || responseTypeRaw === "text" || responseTypeRaw === "arraybuffer")
    responseType = responseTypeRaw;
  else throw plainError(`titer.fetch responseType “${String(a.responseType)}” is not json, text or arraybuffer.`);
  return { url: url.href, method, headers, body, responseType };
}

/** Base64-encode an ArrayBuffer without `Buffer` (the host runs in the
 *  webview, where Node's Buffer does not exist). Chunked so a large
 *  download does not blow the argument stack. */
export function arrayBufferToBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < view.length; i += CHUNK) {
    binary += String.fromCharCode(...view.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/** One redirect hop as the Rust transport (`plugin_fetch_hop`) reports
 *  it: status and Location visible per hop (Med #31). */
export interface HostFetchHopResult {
  status: number;
  location?: string | null;
  contentType?: string | null;
  bodyBase64: string;
  bodyTruncated?: boolean;
}

/** A single-hop transport: perform one request WITHOUT following
 *  redirects and report the raw response. The broker loop above still
 *  owns allowlist revalidation between hops. Production wires the
 *  Tauri invoke transport (`createInvokeFetchHopTransport`); tests
 *  inject a stub. When absent, the broker falls back to global fetch
 *  (Node/tests), whose `redirect: "manual"` exposes each hop. */
export type HostFetchHopTransport = (req: {
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyBase64?: string;
  timeoutMs: number;
}) => Promise<HostFetchHopResult>;

/** The Tauri invoke transport: one `plugin_fetch_hop` round-trip per
 *  redirect hop. A transport timeout surfaces as an AbortError-named
 *  error so the broker maps it to its timeout message. */
export function createInvokeFetchHopTransport(
  invokeImpl: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> = invoke,
): HostFetchHopTransport {
  return async (req) => {
    let raw: unknown;
    try {
      // Sweep 131: race the invoke against the hop deadline — the
      // timeoutMs handed to Rust is advisory, and a hung invoke
      // (wedged command, lost response) otherwise hung the fetch
      // forever despite the broker's deadline. The losing invoke's
      // late settlement is swallowed, never an unhandled rejection.
      const invokePromise = invokeImpl("plugin_fetch_hop", {
        url: req.url,
        method: req.method,
        headers: Object.entries(req.headers),
        bodyBase64: req.bodyBase64 ?? null,
        timeoutMs: req.timeoutMs,
      });
      invokePromise.catch(() => undefined);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadlinePromise = new Promise<never>((_resolve, reject) => {
        const wait = Math.min(Math.max(req.timeoutMs, 0), 2_147_483_647);
        timer = setTimeout(() => {
          const abort = new Error(`plugin_fetch_hop timed out after ${req.timeoutMs} ms`);
          abort.name = "AbortError";
          reject(abort);
        }, wait);
      });
      try {
        raw = await Promise.race([invokePromise, deadlinePromise]);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/timed out/i.test(message)) {
        const abort = new Error(message);
        abort.name = "AbortError";
        throw abort;
      }
      throw err instanceof Error ? err : new Error(message);
    }
    return raw as HostFetchHopResult;
  };
}

export interface HostFetchOptions {
  /** The exact origins this plugin may fetch, as declared in its
   *  manifest (`networkHosts` — PENDING manifest.ts registration).
   *  Empty means nothing is fetchable. Entries are normalised at
   *  construction; a malformed entry throws instead of silently
   *  narrowing the allowlist. */
  allowedOrigins: readonly string[];
  /** Fetch implementation (defaults to the global `fetch`). Tests
   *  inject a stub so no real network is touched. */
  fetchImpl?: typeof fetch;
  /** Single-hop transport (Med #31). When set, each redirect hop goes
   *  through it instead of `fetchImpl` — production WKWebView fetch
   *  hides manual-redirect responses (`opaqueredirect`). */
  hopTransport?: HostFetchHopTransport;
  /** Network timeout in ms (default `HOST_FETCH_TIMEOUT_MS`). */
  timeoutMs?: number;
}

/** Read a response body in chunks, enforcing the cap WHILE streaming:
 *  the old `res.arrayBuffer()` buffered the whole body first and only
 *  then checked the cap, so a malicious 25 MB+ response had already
 *  spent the memory the cap exists to protect. Chunks are accumulated
 *  only up to the cap; the moment a chunk would pass it the reader is
 *  cancelled and the cap error throws. A null body (204 / HEAD) reads
 *  as empty. */
async function readCappedBody(res: Response, origin: string): Promise<ArrayBuffer> {
  const stream = res.body;
  if (stream === null) return new ArrayBuffer(0);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || value === undefined) break;
      total += value.byteLength;
      if (total > HOST_FETCH_MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw plainError(`The response from “${origin}” is larger than 25 MB, so the download was stopped before it was fully read.`);
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("larger than 25 MB")) throw err;
    throw plainError(`The response from “${origin}” could not be read.`);
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

/**
 * Build the `titer.fetch` host handler for one plugin. The allowlist is
 * bound at construction from the plugin's declared hosts — a call can
 * never widen it, and a plugin can never name another plugin's hosts.
 */
export function createHostFetchHandler(options: HostFetchOptions): PluginHostHandler {
  const allowed = new Set<string>();
  for (const entry of options.allowedOrigins) {
    const origin = normalizeAllowedOrigin(entry);
    if (origin === null) {
      throw plainError(
        `Plugin declares an unusable fetch origin “${String(entry)}” — origins must be https (or http on this computer) with no path.`,
      );
    }
    allowed.add(origin);
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const hopTransport = options.hopTransport;
  const timeoutMs = options.timeoutMs ?? HOST_FETCH_TIMEOUT_MS;

  return async (_command: string, args: unknown): Promise<unknown> => {
    const { url, method, headers, body, responseType } = validateHostFetchArgs(args);
    let origin = new URL(url).origin;
    if (!allowed.has(origin)) {
      throw plainError(
        `This plugin may only fetch ${allowed.size === 0 ? "the hosts it declares" : [...allowed].join(", ")} — “${origin}” is not one of them. Ask the plugin's author to declare it, or the scientist to allow it.`,
      );
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const deadline = Date.now() + timeoutMs;
    let res: Response;
    let hopTruncated = false;
    let currentUrl = url;
    let currentMethod = method;
    let currentBody = body;
    const currentHeaders = { ...headers };
    try {
      for (let hops = 0; ; hops++) {
        try {
          if (hopTransport) {
            // Redirect-capable transport (Med #31): WKWebView fetch
            // with redirect:"manual" answers opaqueredirect (no status,
            // no Location), so production hops go through Rust, which
            // reports each hop raw; this loop still revalidates every
            // hop below before the next request is issued.
            const hop = await hopTransport({
              url: currentUrl,
              method: currentMethod,
              headers: { ...currentHeaders },
              bodyBase64:
                currentBody === undefined
                  ? undefined
                  : typeof currentBody === "string"
                    ? arrayBufferToBase64(new TextEncoder().encode(currentBody).buffer as ArrayBuffer)
                    : arrayBufferToBase64(currentBody),
              timeoutMs: Math.max(1, deadline - Date.now()),
            });
            hopTruncated = hop.bodyTruncated === true;
            const hopHeaders = new Headers();
            if (hop.location) hopHeaders.set("location", hop.location);
            if (hop.contentType) hopHeaders.set("content-type", hop.contentType);
            const binary = atob(hop.bodyBase64 ?? "");
            const hopBytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) hopBytes[i] = binary.charCodeAt(i);
            res = {
              status: hop.status,
              type: "basic",
              headers: hopHeaders,
              body: hopTruncated ? null : new Blob([hopBytes.buffer as ArrayBuffer]).stream(),
            } as unknown as Response;
          } else {
            res = await fetchImpl(currentUrl, {
              method: currentMethod,
              headers: currentHeaders,
              body: currentBody,
              signal: controller.signal,
              redirect: "manual",
            });
          }
        } catch (err) {
          // A capability denial is never a network failure (2.0.17 L1):
          // the guard upstream denies ungranted calls before they reach
          // this handler, but a denial thrown by the fetch layer itself
          // must survive as a denial — rewriting it as "Could not reach"
          // is what made a zero-grant enable look like a down server.
          if (isCapabilityDeniedError(err)) throw err;
          if (err instanceof Error && err.name === "AbortError") {
            throw plainError(`Fetching “${origin}” timed out after ${Math.round(timeoutMs / 1000)} seconds.`);
          }
          throw plainError(`Could not reach “${origin}” — check the server is running and this computer is online.`);
        }
        if (res.type === "opaqueredirect") {
          // A browser that hides a CORS redirect behind an opaque
          // response gives no Location to check — fail closed rather
          // than following or returning the opaque shell as a result.
          throw plainError(
            `Fetching “${origin}” was redirected, and the redirect could not be checked, so the fetch was stopped.`,
          );
        }
        if (!REDIRECT_STATUSES.has(res.status)) break;
        const location = res.headers.get("location");
        if (!location) break;
        if (hops >= HOST_FETCH_MAX_REDIRECTS) {
          throw plainError(`Fetching “${origin}” failed with too many redirects, so the fetch was stopped.`);
        }
        await res.body?.cancel().catch(() => undefined);
        let next: URL;
        try {
          next = new URL(location, currentUrl);
        } catch {
          throw plainError(`“${origin}” redirected to a URL titer.fetch cannot fetch.`);
        }
        const nextOrigin = next.origin;
        if (next.username !== "" || next.password !== "" || !isFetchableOrigin(next) || !allowed.has(nextOrigin)) {
          throw plainError(
            `This plugin may only fetch ${[...allowed].join(", ")} — “${nextOrigin}” is not one of them. The declared server redirected the fetch there, so it was stopped before it left Titer. Ask the plugin's author to declare it, or the scientist to allow it.`,
          );
        }
        if (nextOrigin !== origin) {
          for (const name of Object.keys(currentHeaders)) {
            if (headerKeyIs(name, "authorization")) delete currentHeaders[name];
          }
        }
        if (res.status === 303 || ((res.status === 301 || res.status === 302) && currentMethod === "POST")) {
          if (currentMethod !== "HEAD") {
            currentMethod = "GET";
            currentBody = undefined;
            for (const name of Object.keys(currentHeaders)) {
              if (headerKeyIs(name, "content-type") || headerKeyIs(name, "content-length")) delete currentHeaders[name];
            }
          }
        }
        currentUrl = next.href;
        origin = nextOrigin;
      }
    } finally {
      clearTimeout(timer);
    }
    if (hopTruncated) {
      throw plainError(`The response from “${origin}” is larger than 25 MB, so the download was stopped before it was fully read.`);
    }
    const bytes = await readCappedBody(res, origin);
    const contentType = res.headers.get("content-type") ?? "";
    if (responseType === "arraybuffer") {
      return { status: res.status, body: arrayBufferToBase64(bytes), bodyEncoding: "base64" } as HostFetchResult;
    }
    const text = new TextDecoder().decode(bytes);
    if (responseType === "text") return { status: res.status, body: text } as HostFetchResult;
    const wantsJson =
      responseType === "json" || contentType.includes("application/json") || contentType.includes("+json");
    if (wantsJson) {
      if (text.trim() === "") return { status: res.status, body: {} } as HostFetchResult;
      try {
        return { status: res.status, body: JSON.parse(text) } as HostFetchResult;
      } catch {
        if (responseType === "json") {
          throw plainError(`“${origin}” did not return JSON.`);
        }
        return { status: res.status, body: text } as HostFetchResult;
      }
    }
    return { status: res.status, body: text } as HostFetchResult;
  };
}
