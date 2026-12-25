// The mocked Tauri bridge for headless E2E (docs/headless-e2e.md).
//
// This module MUST be the first import in a fixture: ES imports evaluate
// in order, and the app's `native` module reads `isNative` (whether
// `__TAURI_INTERNALS__` exists on `window`) once, at load time. A fixture
// that defines the mock in its own body — after its imports — loads
// `native` with `isNative: false`, and every handler that gates on it
// silently no-ops.
//
// What the mock provides, deterministically and with no Mac/GUI:
//   - `invoke` routing for the commands the app actually calls: file
//     read/write/move against an in-memory FS, native dialogs answered
//     from a scripted queue, the seq-750 process dialog gate backed by
//     the real SharedProcessGate (so cross-window serialization pins run
//     the production gate logic, not a stub), clipboard, updater
//     channel/download/apply, MCP status/jobs bookkeeping, backups.
//   - The event system: `plugin:event|listen` registers the callback id
//     from `transformCallback`; specs emit events into the app through
//     `window.__TITER_E2E__.emitEvent`.
//   - A call log + unhandled-command list on `window.__TITER_E2E__`, so a
//     spec can assert exactly what crossed the bridge — and fail when a
//     new command appears that nobody taught the mock (that is the
//     enforcement surface: new native surface needs a fake + a case).
//
// A fixture may still install a bespoke handler with
// `setTauriInvokeHandler` (the older fixtures do); its result is used
// as-is, except the `TAURI_MOCK_FALLTHROUGH` sentinel, which defers to
// the default router below.
import { SharedProcessGate } from "../../src/lib/dialog-gate";
// Sweep 133: the mocked app version derives from package.json — a
// hardcoded copy went stale (2.6.2 while the app was 2.6.4) and the
// headless-app spec pinned the stale string, so version-gated paths
// tested a version nobody ships.
import pkg from "../../package.json" with { type: "json" };
const packageVersion = pkg.version;

type InvokeFn = (command: string, args?: unknown, options?: unknown) => Promise<unknown> | unknown;

export const TAURI_MOCK_FALLTHROUGH = Symbol("tauri-mock-fallthrough");

let customHandler: InvokeFn | null = null;

export function setTauriInvokeHandler(fn: InvokeFn): void {
  customHandler = fn;
}

export interface MockCall {
  command: string;
  args: unknown;
}

interface DialogAnswer {
  /** Matched against the dialog label/title when set. */
  match?: string;
  answer: unknown;
}

const state = {
  calls: [] as MockCall[],
  unhandled: [] as string[],
  files: new Map<string, Uint8Array>(),
  dialogAnswers: [] as DialogAnswer[],
  clipboard: { text: "", html: "", pngBytes: 0, pdfBytes: 0 },
  /** Answers for plugin:dialog|open / |save, FIFO; null = cancelled. */
  pickAnswers: [] as (string | string[] | null)[],
  channelManifest: null as unknown,
  // Consent records: null = never answered (first-run prompt shows);
  // the setters must stick or the prompt re-presents forever and
  // locator handlers loop on it (shell records them in app-data).
  feedbackConsent: null as boolean | null,
  errorLogConsent: null as boolean | null,
  updateDownloadPath: "/mock/downloads/Titer-update.zip",
  appliedUpdates: [] as { path: string; version: string }[],
  shownDialogs: [] as { label: string; title: unknown; message: unknown }[],
  /** Queued `take_opening` answers (Finder/Open With launch), FIFO. */
  openings: [] as ({ path: string; untitled: boolean } | null)[],
};

const gate = new SharedProcessGate(() => {});
// Mock native menu tree: rid -> child item specs, so menu.items()
// returns the same shape installMenuBar built (Window/Help last).
const menuChildren = new Map<number, unknown[]>();
let nextMenuRid = 100;

// Mock Rust flow event store: flow_import_fcs parses the FCS bytes the
// spec seeded in the mock FS (FCS 3.x, float32/int, little/big endian —
// the subset fixtures use; the real Rust parser stays cargo-tested).
interface MockFlowSample {
  name: string;
  paramNames: string[];
  paramBits: number[];
  paramRanges: number[];
  columns: Float32Array[];
  spillover: { fluorochromes: string[]; rows: number; cols: number; matrix: number[][] } | null;
  instrument: string | null;
  version: string;
}
const flowSamples = new Map<string, MockFlowSample>();

function parseFcs(bytes: Uint8Array): MockFlowSample {
  const text = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
  const version = text.slice(0, 6).trim();
  const num = (from: number, to: number) => Number(text.slice(from, to).trim()) || 0;
  const textBegin = num(10, 18), textEnd = num(18, 26);
  const delim = text[textBegin];
  // Sweep 137: FCS 3.1 TEXT doubles the delimiter inside a value
  // ($FIL "a//b.fcs" is the name a/b.fcs) — tokenise escape-aware
  // like production parse_text. The one shape that reading welds is
  // an empty value ("$FIL//$CYT/...": the doubled delimiter is the
  // empty value, not an escape, and the escape-aware key token
  // carries delimiter+$); production unwelds exactly that shape, so
  // fall back to the split-everywhere tokens when a key-position
  // token contains the delimiter or pairing breaks.
  const seg = text.slice(textBegin + 1, textEnd);
  const escapeParts: string[] = [];
  {
    let cur = "";
    for (let i = 0; i < seg.length; i++) {
      if (seg[i] === delim && seg[i + 1] === delim) {
        cur += delim;
        i++;
      } else if (seg[i] === delim) {
        escapeParts.push(cur);
        cur = "";
      } else {
        cur += seg[i];
      }
    }
    escapeParts.push(cur);
  }
  const welded =
    escapeParts.length % 2 !== 0 ||
    escapeParts.some((tok, i) => i % 2 === 0 && tok.includes(delim));
  const parts = welded ? seg.split(delim) : escapeParts;
  const kw = new Map<string, string>();
  // Sweep 136: mirror production `lookup` tiers — keys match
  // trimmed + case-insensitively, an exact-spelling occurrence wins
  // over a case/space variant wherever it sits, last occurrence
  // wins within each tier. The old single uppercase pass missed
  // padded keys (" $SPILLOVER ") production finds and let a later
  // variant shadow an exact key production keeps.
  for (const exactTier of [false, true]) {
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const canonical = parts[i].trim().toUpperCase();
      if ((parts[i] === canonical) === exactTier) kw.set(canonical, parts[i + 1]);
    }
  }
  const par = Number(kw.get("$PAR"));
  const tot = Number(kw.get("$TOT"));
  const beginData = Number(kw.get("$BEGINDATA")) || num(26, 34);
  const little = (kw.get("$BYTEORD") ?? "1,2,3,4").startsWith("1");
  const datatype = (kw.get("$DATATYPE") ?? "F").toUpperCase();
  const paramNames: string[] = [];
  const paramBits: number[] = [];
  const paramRanges: number[] = [];
  const columns: Float32Array[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = beginData;
  const widths: number[] = [];
  // Production reads $PnB/$PnR through lookup (trim, exact-wins) and
  // reports a missing/non-numeric one as 0 — never a hardcoded
  // 32/262144 (sweep 137: the hardcode made variant/missing $PnB
  // shapes invisible to every spec).
  const kwUsize = (key: string): number => {
    const v = kw.get(key)?.trim() ?? "";
    return /^\d+$/.test(v) ? Number(v) : 0;
  };
  for (let i = 1; i <= par; i++) {
    const pname = kw.get(`$P${i}N`);
    // Production refuses a missing $PnN naming it (plane7 pin);
    // a fabricated "P{i}" name enshrined the divergence (comp4 a2).
    if (pname === undefined) throw new Error(`mock flow: FCS file is missing $P${i}N`);
    paramNames.push(pname);
    paramBits.push(kwUsize(`$P${i}B`));
    paramRanges.push(kwUsize(`$P${i}R`));
    widths.push((paramBits[i - 1] || 32) / 8);
    columns.push(new Float32Array(tot));
  }
  for (let e = 0; e < tot; e++) {
    for (let i = 0; i < par; i++) {
      const w = widths[i];
      columns[i][e] =
        datatype === "F" ? view.getFloat32(offset, little)
        : datatype === "D" ? view.getFloat64(offset, little)
        : w === 2 ? view.getUint16(offset, little)
        : w === 4 ? view.getUint32(offset, little)
        : view.getUint8(offset);
      offset += w;
    }
  }
  let spillover: MockFlowSample["spillover"] = null;
  // Mirror the production reader: flow-fcs prefers $SPILLOVER > $SPILL
  // > $COMP (exact keys), and the Rust layer renames a bare SPILL to
  // $SPILL (dropping it beside a $SPILL/$SPILLOVER), so bare SPILL
  // outranks $COMP but never $SPILL/$SPILLOVER (Round 23 Lane E).
  const spillRaw = kw.get("$SPILLOVER") ?? kw.get("$SPILL") ?? kw.get("SPILL") ?? kw.get("$COMP");
  if (spillRaw !== undefined) {
    // Sweep 136: a present-but-empty/malformed winner does NOT fall
    // through to the next keyword and does not yield a bogus matrix
    // — production warns and reports no spillover.
    const cells = spillRaw.split(",").map((c) => c.trim());
    const n = Number(cells[0]);
    const fluorochromes = Number.isInteger(n) && n > 0 ? cells.slice(1, 1 + n) : [];
    // Sweep 137: Number("") is 0 and Number("0x1") is 1 — an empty
    // or hex matrix cell fabricated a coefficient instead of
    // reporting the malformed winner as no spillover. Only plain
    // decimal tokens (the crate's f64 grammar) count.
    const decimal = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
    const rawValues = Number.isInteger(n) && n > 0 ? cells.slice(1 + n, 1 + n + n * n) : [];
    const values = rawValues.every((c) => decimal.test(c)) ? rawValues.map(Number) : [];
    if (
      Number.isInteger(n) && n > 0 &&
      fluorochromes.length === n && fluorochromes.every(Boolean) &&
      values.length === n * n && values.every(Number.isFinite)
    ) {
      const matrix = Array.from({ length: n }, (_, r) => values.slice(r * n, (r + 1) * n));
      spillover = { fluorochromes, rows: n, cols: n, matrix };
    }
  }
  return {
    // Production trims $FIL/$CYT and treats empty as absent (name
    // falls back to the file stem at the import site, instrument to
    // null); verbatim padded/empty values diverged (comp4 a2).
    name: kw.get("$FIL")?.trim() ?? "",
    paramNames, paramBits, paramRanges, columns, spillover,
    instrument: kw.get("$CYT")?.trim() || null,
    version,
  };
}
const callbacks = new Map<number, (data: unknown) => void>();
let nextCallbackId = 1;
const listeners = new Map<string, Set<number>>();
let nextEventId = 1;
// Sweep 133: eventId -> {event, handlerId}. The old map kept only
// the event name, so unlisten deleted the eventId from the handler
// set (handler ids are callback ids, a different space) and the
// listener leaked — emitEvent kept firing unlistened handlers.
const eventIds = new Map<number, { event: string; handlerId: number }>();

function takeDialogAnswer(label: string, title: unknown): unknown {
  const idx = state.dialogAnswers.findIndex(
    (a) => a.match === undefined || a.match === label || a.match === title,
  );
  if (idx >= 0) return state.dialogAnswers.splice(idx, 1)[0]!.answer;
  return "Ok";
}

function decodeBytes(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (Array.isArray(data)) return Uint8Array.from(data as number[]);
  return new TextEncoder().encode(String(data ?? ""));
}

// ── Shell read fidelity (sweep 167 C3/C4, file_io.rs) ─────────────
// The shell's read_*_bytes return base64 strings (native.ts atob's
// them); the mock returned number[], so only fixtures that wrapped
// the invoke (headless-numeric) exercised the real shape and every
// other spec's byte read broke/diverged. Text reads likewise:
// strict UTF-8 + BOM strip + prism-template marker for project/
// Prism text, UTF-16/windows-1252 fallback decode for data text,
// per-command caps, and read_image_bytes containment (project
// folder or approved absolute pick). Mirror all of it here.
const MAX_READ_BYTES = 64 * 1024 * 1024;
const MAX_PROJECT_READ_BYTES = 512 * 1024 * 1024;

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/** Path::extension semantics: last component's suffix after its
 *  final dot; a dotfile (".csv") and a trailing dot have none.
 *  The old split(".").pop() called "noext" its own extension. */
function extensionOf(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

function isAbsolutePath(path: string): boolean {
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\");
}

/** Lexical normalization for containment: resolve "." / ".."
 *  segments (both separators) without touching a real FS. */
function normalizePath(path: string): string {
  const drive = /^[A-Za-z]:/.exec(path)?.[0] ?? "";
  const rest = drive ? path.slice(2) : path;
  const absolute = isAbsolutePath(path);
  const out: string[] = [];
  for (const seg of rest.split(/[\\/]+/)) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else if (!absolute) out.push("..");
    } else out.push(seg);
  }
  return `${drive}${absolute ? "/" : ""}${out.join("/")}`;
}

function isPrismContainer(bytes: Uint8Array): boolean {
  const starts = (magic: number[]) => magic.every((b, i) => bytes[i] === b);
  return starts([0x50, 0x4b, 0x03, 0x04]) || starts([0x50, 0x4b, 0x05, 0x06]) ||
    starts([0x50, 0x4b, 0x07, 0x08]) ||
    starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
}

function looksLikeUtf16(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes.length % 2 !== 0) return false;
  const pairs = bytes.length / 2;
  let oddNuls = 0, evenNuls = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 0) continue;
    if (i % 2 === 0) evenNuls++; else oddNuls++;
  }
  return (oddNuls * 2 > pairs && evenNuls === 0) || (evenNuls * 2 > pairs && oddNuls === 0);
}

/** decode_data_bytes: UTF-16 (BOM or Excel shape) first, then
 *  strict UTF-8 with BOM stripped, then windows-1252. */
function decodeDataBytes(bytes: Uint8Array): string {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff) ||
      looksLikeUtf16(bytes)) {
    const little = !(bytes[0] === 0xfe && bytes[1] === 0xff) &&
      !(bytes.length >= 2 && bytes[0] === 0 && bytes[1] !== 0 && looksLikeUtf16(bytes));
    const body = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)
      ? bytes.subarray(2) : bytes;
    return new TextDecoder(little ? "utf-16le" : "utf-16be").decode(body);
  }
  try {
    // Sweep 171: ignoreBOM keeps the decoder from stripping one
    // BOM itself, so the single replace below strips exactly one
    // (a double-BOM file keeps its second BOM, like the shell).
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

async function defaultInvoke(command: string, args?: unknown, options?: unknown): Promise<unknown> {
  const a = (args ?? {}) as Record<string, unknown>;
  switch (command) {
    // ── Events ──────────────────────────────────────────────────────
    case "plugin:event|listen": {
      const event = String(a.event);
      const handlerId = a.handler as number;
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handlerId);
      const id = nextEventId++;
      eventIds.set(id, { event, handlerId });
      return id;
    }
    case "plugin:event|unlisten": {
      const known = eventIds.get(a.eventId as number);
      const event = String(a.event ?? known?.event ?? "");
      if (known) {
        listeners.get(known.event)?.delete(known.handlerId);
        eventIds.delete(a.eventId as number);
      } else {
        listeners.get(event)?.delete(a.eventId as number);
      }
      return undefined;
    }
    case "plugin:event|emit":
    case "plugin:event|emit_to":
      emitEvent(String(a.event), a.payload);
      return undefined;

    // ── App / window / webview metadata ─────────────────────────────
    case "managed_extension":
      return null;
    case "plugin:app|version":
      return packageVersion;
    case "plugin:app|name":
      return "Titer";
    case "plugin:app|identifier":
      return "net.smitpatel.titer";
    case "plugin:app|tauri_version":
      return "2.0.0";
    case "plugin:app|bundle_type":
      return "dmg";
    case "plugin:app|supports_multiple_windows":
      return true;
    case "plugin:window|is_focused":
      return true;
    case "plugin:window|is_visible":
    case "plugin:window|is_maximized":
    case "plugin:window|is_minimized":
    case "plugin:window|is_fullscreen":
    case "plugin:window|is_decorated":
    case "plugin:window|is_resizable":
      return command.endsWith("is_visible") || command.endsWith("is_decorated") || command.endsWith("is_resizable");
    case "plugin:window|scale_factor":
      return 1;
    case "plugin:window|inner_size":
    case "plugin:window|outer_size":
      return { width: 1280, height: 800 };
    case "plugin:window|inner_position":
    case "plugin:window|outer_position":
      return { x: 0, y: 0 };
    case "plugin:window|theme":
      return "light";
    case "plugin:window|get_all_windows":
      return ["main"];
    case "plugin:menu|append":
    case "plugin:menu|prepend": {
      // Keep the mock tree in step: update() removes all then appends
      // the new shape, and the next update reads items() back — a stale
      // tree misaligns indices and hands back MenuItems for submenus.
      const rid = a.rid as number;
      const items = (a.items ?? []) as unknown[];
      const children = menuChildren.get(rid) ?? [];
      menuChildren.set(rid, command.endsWith("append") ? [...children, ...items] : [...items, ...children]);
      return undefined;
    }
    case "plugin:menu|remove": {
      const rid = a.rid as number;
      const item = a.item as unknown[] | undefined;
      const children = menuChildren.get(rid) ?? [];
      menuChildren.set(rid, children.filter((c) => {
        if (!item) return true;
        if (Array.isArray(c)) return c[0] !== item[0];
        return (c as { __mockRid?: number }).__mockRid !== item[0];
      }));
      return undefined;
    }
    case "plugin:resources|close": {
      // Changing between sample and table rebuilds the menu. Release only
      // handles that this mock created. Other resources still need a model.
      // Unknown rids are webR/other Tauri resource handles closing —
      // a no-op, not an error (menu rebuilds fire these unawaited).
      if (typeof a.rid === "number") menuChildren.delete(a.rid);
      return undefined;
    }
    case "plugin:menu|new": {
      const rid = nextMenuRid++;
      const opts = (a.options ?? {}) as { items?: unknown[] };
      menuChildren.set(rid, [...(opts.items ?? [])]);
      return [rid, `mock-menu-${rid}`];
    }
    case "plugin:menu|create_default": {
      const rid = nextMenuRid++;
      menuChildren.set(rid, [{ text: "Window", items: [] }, { text: "Help", items: [] }]);
      return [rid, "mock-menu-default"];
    }
    case "plugin:menu|is_enabled":
    case "plugin:menu|is_checked":
      return true;
    case "plugin:menu|text":
      return "";
    case "plugin:menu|items": {
      const children = menuChildren.get(a.rid as number) ?? [];
      return children.map((child) => {
        if (Array.isArray(child)) return [child[0], `mock-item-${child[0]}`, child[1]];
        const spec = child as { items?: unknown[]; checked?: boolean; item?: unknown; __mockRid?: number };
        // Stable rid per child: remove(old) must find the same child
        // items() handed out, or the tree never shrinks on update.
        if (spec.__mockRid === undefined) {
          spec.__mockRid = nextMenuRid++;
          menuChildren.set(spec.__mockRid, spec.items ?? []);
        }
        const kind = spec.items ? "Submenu" : spec.checked !== undefined ? "Check" : spec.item !== undefined ? "Predefined" : "MenuItem";
        return [spec.__mockRid, `mock-item-${spec.__mockRid}`, kind];
      });
    }
    case "plugin:menu|get":
      return null;
    case "plugin:path|resolve_directory":
      return "/mock/home";
    case "plugin:path|join":
    case "plugin:path|resolve":
      return ((a.paths as string[]) ?? []).join("/").replace(/\/{2,}/g, "/");

    // ── Native dialogs (scripted answers, gate-serialized) ──────────
    case "dialog_message": {
      // Mirrors the Rust command: acquire the process slot, present,
      // release — atomically from the caller's point of view (seq 750).
      const label = String(a.label ?? "dialog");
      // Sweep 133: thread the grant's slot id into the release, as
      // the Rust command does — a label-only release could free a
      // later same-label dialog's slot.
      const slotId = await gate.acquireDialog("main", label);
      try {
        state.shownDialogs.push({ label, title: a.title, message: a.message });
        return takeDialogAnswer(label, a.title);
      } finally {
        await gate.releaseDialog("main", label, slotId);
      }
    }
    case "plugin:dialog|message":
    case "plugin:dialog|ask":
    case "plugin:dialog|confirm": {
      const opts = (a.options ?? a) as Record<string, unknown>;
      state.shownDialogs.push({ label: command, title: opts.title, message: a.message });
      const answer = takeDialogAnswer(command, opts.title);
      return command.endsWith("message") ? answer : answer === true || answer === "Ok" || answer === "Yes";
    }
    case "plugin:dialog|open":
    case "plugin:dialog|save": {
      state.shownDialogs.push({
        label: command,
        title: (a.options as Record<string, unknown> | undefined)?.title,
        message: undefined,
      });
      return state.pickAnswers.length > 0 ? state.pickAnswers.shift()! : null;
    }
    // Sweep 133: pass exempt + slot id through — dropping them made
    // the mock stricter/looser than production in exactly the
    // nested-span and stale-release cases the specs pin.
    case "dialog_gate_begin":
      return gate.beginRender("main", String(a.label), { exempt: a.exempt === true });
    case "dialog_gate_end":
      return gate.endRender("main", String(a.label), { exempt: a.exempt === true });
    case "dialog_gate_acquire":
      return gate.acquireDialog("main", String(a.label));
    case "dialog_gate_release":
      return gate.releaseDialog(
        "main",
        String(a.label),
        typeof a.id === "number" ? a.id : undefined,
      );

    // ── In-memory filesystem ────────────────────────────────────────
    case "write_file": {
      const headers = (options as { headers?: Record<string, string> } | undefined)?.headers;
      const path = decodeURIComponent(headers?.path ?? String(a.path ?? ""));
      state.files.set(path, decodeBytes(args));
      return undefined;
    }
    // Shell fidelity (file_io.rs): each read command has its own
    // extension allowlist, a refused extension is "Titer can't access
    // <path>", and a missing file with an allowed extension is
    // "not found: <path>" — the page tells gone from unreadable by
    // that prefix (FF-F11), and a directly-opened Prism file gets the
    // Import/Convert message only because read_text refuses it
    // (FF-F15). The old mock accepted every extension and invented
    // its own missing-file wording, so entry-path E2E proved a shell
    // that does not exist (a .pzfx "opened" as a damaged project).
    case "read_text":
    case "read_data_text":
    case "read_prism_text":
    case "read_data_bytes":
    case "read_prism_bytes":
    case "read_image_bytes": {
      const allowed: Record<string, string[]> = {
        read_text: ["hlx", "pzt", "pzm", "wsp"],
        read_data_text: ["csv", "tsv", "txt", "dat", "prn"],
        read_prism_text: ["pzfx"],
        read_data_bytes: ["xlsx", "csv"],
        read_prism_bytes: ["prism", "pzf", "pzm"],
        read_image_bytes: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "tif", "tiff"],
      };
      const path = String(a.path);
      const ext = extensionOf(path);
      if (!allowed[command].includes(ext)) throw new Error(`Titer can't access ${path}`);
      const bytes = state.files.get(path);
      if (!bytes) throw new Error(`not found: ${path}`);
      // Sweep 171: containment BEFORE the cap — an out-of-project
      // image must refuse as outside-the-project even when it is
      // also over the cap (the shell checks containment first;
      // cap-first leaked size/existence shape for refused paths).
      if (command === "read_image_bytes") {
        // Containment (linked_image_read_allowed): approved absolute
        // pick, or inside the project file's folder. A project path
        // the shell cannot locate refuses by name, never rebases.
        const approved = a.approvedAbsolute === true && isAbsolutePath(path);
        if (!approved) {
          const projectPath = typeof a.projectPath === "string" ? a.projectPath : null;
          // Sweep 171: locate the project by normalized path — a
          // projectPath with ./ or ../ segments names the same
          // seeded file the shell would find on disk.
          const projectKnown = projectPath != null &&
            [...state.files.keys()].some((k) => normalizePath(k) === normalizePath(projectPath));
          if (!projectPath || !projectKnown) {
            if (projectPath) {
              throw new Error(`refused: the project file “${projectPath}” can't be located to check the linked image against (mock fs: no such file)`);
            }
            throw new Error(`refused: the linked image “${path}” is outside the project folder and was not picked in Titer — a path stored in a project file doesn't by itself permit reading that file. Move the image into the project folder, or locate it again with Link/Locate.`);
          }
          const projectDir = normalizePath(projectPath).replace(/\/[^/]*$/, "");
          const target = normalizePath(path);
          if (!(target === projectDir || target.startsWith(`${projectDir}/`))) {
            throw new Error(`refused: the linked image “${path}” is outside the project folder and was not picked in Titer — a path stored in a project file doesn't by itself permit reading that file. Move the image into the project folder, or locate it again with Link/Locate.`);
          }
        }
      }
      // Caps (file_io.rs read_cap_for): project text hlx/pzt/pzm
      // reads under 512 MiB so a saved project stays reopenable;
      // everything else here is the 64 MiB import cap.
      const cap = command === "read_text" && ["hlx", "pzt", "pzm"].includes(ext)
        ? MAX_PROJECT_READ_BYTES : MAX_READ_BYTES;
      if (bytes.length > cap) {
        throw new Error(`This file is too large to read — over ${cap} bytes. Split it or trim it, then try again.`);
      }
      if (command.endsWith("_bytes")) return bytesToBase64(bytes);
      if (command === "read_data_text") return decodeDataBytes(bytes);
      // Strict text (read_text / read_prism_text): Prism-native
      // .pzt/.pzm containers are marked by magic, non-UTF-8 is
      // "not UTF-8:" (never the gone prefix), BOM stripped.
      if ((ext === "pzt" || ext === "pzm") && isPrismContainer(bytes)) {
        throw new Error(`prism-template: ${path}`);
      }
      try {
        return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes).replace(/^\uFEFF/, "");
      } catch {
        throw new Error(`not UTF-8: ${path}`);
      }
    }
    case "create_export_dir":
      // The in-memory FS has no directories to create; the call itself is
      // logged, so a spec can assert the batch ensured its folder.
      return undefined;
    case "move_file": {
      const bytes = state.files.get(String(a.from));
      if (!bytes) throw new Error(`mock fs: no such file ${String(a.from)}`);
      if (state.files.has(String(a.to))) throw new Error("mock fs: destination exists");
      state.files.delete(String(a.from));
      state.files.set(String(a.to), bytes);
      return undefined;
    }
    case "list_template_files":
      return [...state.files.keys()].filter((p) => p.startsWith(String(a.path)) && p.endsWith(".pzt"));
    case "get_app_temp_dir":
      return "/mock/tmp";
    case "app_current_dir":
      return "/mock/home";

    // ── Clipboard ───────────────────────────────────────────────────
    case "clipboard_text":
      return state.clipboard.text;
    case "copy_table_to_clipboard": {
      // The shell reads the temp files the page wrote (seq 430).
      const tsv = state.files.get(String(a.tsvPath));
      const html = state.files.get(String(a.htmlPath));
      state.clipboard.text = tsv ? new TextDecoder().decode(tsv) : String(a.tsv ?? "");
      state.clipboard.html = html ? new TextDecoder().decode(html) : String(a.html ?? "");
      return undefined;
    }
    case "copy_png_to_clipboard":
      state.clipboard.pngBytes = state.files.get(String(a.pngPath))?.length ?? decodeBytes(a.png ?? args).length;
      return undefined;
    case "copy_pdf_to_clipboard":
      state.clipboard.pdfBytes = state.files.get(String(a.pdfPath))?.length ?? decodeBytes(a.pdf ?? args).length;
      return undefined;
    case "read_clipboard_formats":
      return { text: state.clipboard.text || null, html: state.clipboard.html || null, cells: null };

    // ── Updater ─────────────────────────────────────────────────────
    case "fetch_channel_manifest":
      return state.channelManifest;
    case "download_update":
      return state.updateDownloadPath;
    case "apply_update":
      state.appliedUpdates.push({ path: String(a.path), version: String(a.version) });
      return "applied";

    // ── Flow (mock Rust event store) ────────────────────────────────
    case "flow_import_fcs": {
      const path = String(a.path);
      const bytes = state.files.get(path);
      if (!bytes) throw new Error(`mock flow: no such file ${path}`);
      const sample = parseFcs(bytes);
      const sampleId = String(a.sampleId ?? `flow-${flowSamples.size + 1}`);
      flowSamples.set(sampleId, sample);
      // Empty/absent $FIL: production falls back to the file stem.
      const stem = path.split("/").pop()?.replace(/\.[^.]*$/, "") || "FCS sample";
      return {
        sampleId,
        name: String(a.name ?? (sample.name || stem)),
        sourcePath: path,
        version: sample.version,
        dataset: 0,
        eventCount: sample.columns[0]?.length ?? 0,
        parameters: sample.paramNames.map((name, i) => ({ name, bits: sample.paramBits[i], range: sample.paramRanges[i] })),
        datasets: [{ index: 0, parameters: sample.paramNames.length, events: sample.columns[0]?.length ?? 0 }],
        spillover: sample.spillover,
        instrument: sample.instrument,
        timeStep: null,
        normalisations: [],
        warnings: [],
        store: { sampleId, eventCount: sample.columns[0]?.length ?? 0 },
      };
    }
    case "flow_export_fcs": {
      // Mock Rust FCS writer: evaluate the population chain over the
      // mock store's columns, write a real FCS 3.1 float32 file into
      // the mock FS, so an export can be re-imported by the same mock
      // reader (the gated-export → reimport leg). The real writer
      // stays cargo-tested; this mirrors its summary shape.
      const sample = flowSamples.get(String(a.sampleId));
      if (!sample) throw new Error(`mock flow: sample ${String(a.sampleId)} not loaded`);
      type Pred = Record<string, unknown> & { kind?: string };
      type Pop = { id: string; name: string; parentId: string | null; predicate?: Pred };
      const pops = (Array.isArray(a.populations) ? a.populations : []) as Pop[];
      const colOf = (name: unknown) => sample.columns[sample.paramNames.indexOf(String(name))] ?? new Float32Array(0);
      const total = sample.columns[0]?.length ?? 0;
      const inside = (pred: Pred | undefined, e: number, byId: Map<string, Set<number>>): boolean => {
        if (!pred) return true;
        const v = (name: unknown) => colOf(name)[e];
        switch (pred.kind) {
          case "range": {
            const x = v(pred.param);
            return (pred.min === undefined || x >= Number(pred.min)) && (pred.max === undefined || x < Number(pred.max));
          }
          case "rect": {
            const x = v(pred.xParam), y = v(pred.yParam);
            const upper = pred.upperExclusive === true;
            return x >= Number(pred.xMin) && (upper ? x < Number(pred.xMax) : x <= Number(pred.xMax)) &&
              y >= Number(pred.yMin) && (upper ? y < Number(pred.yMax) : y <= Number(pred.yMax));
          }
          case "polygon": {
            const x = v(pred.xParam), y = v(pred.yParam);
            const verts = pred.vertices as [number, number][];
            let hit = false;
            for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
              const [xi, yi] = verts[i], [xj, yj] = verts[j];
              if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
            }
            return hit;
          }
          case "ellipse": {
            const dx = v(pred.xParam) - Number(pred.cx), dy = v(pred.yParam) - Number(pred.cy);
            const th = ((Number(pred.rotation ?? 0)) * Math.PI) / 180;
            const u = dx * Math.cos(th) + dy * Math.sin(th);
            const w = -dx * Math.sin(th) + dy * Math.cos(th);
            return (u / Number(pred.rx)) ** 2 + (w / Number(pred.ry)) ** 2 <= 1;
          }
          case "quadrant": {
            const xHi = v(pred.xParam) >= Number(pred.xThreshold);
            const yHi = v(pred.yParam) >= Number(pred.yThreshold);
            return pred.quadrant === "Q1" ? xHi && yHi : pred.quadrant === "Q2" ? !xHi && yHi : pred.quadrant === "Q3" ? !xHi && !yHi : xHi && !yHi;
          }
          case "boolean": {
            const sets = (pred.populationIds as string[]).map((id) => byId.get(id) ?? new Set<number>());
            return pred.op === "or" ? sets.some((set) => set.has(e)) : pred.op === "not" ? !sets[0]?.has(e) : sets.every((set) => set.has(e));
          }
          default:
            return true;
        }
      };
      const byId = new Map<string, Set<number>>();
      for (let pass = 0; pass <= pops.length; pass++) {
        for (const pop of pops) {
          if (byId.has(pop.id)) continue;
          const parent = pop.parentId === null ? null : byId.get(pop.parentId);
          if (pop.parentId !== null && !parent) continue;
          const set = new Set<number>();
          for (let e = 0; e < total; e++) {
            if (parent && !parent.has(e)) continue;
            if (inside(pop.predicate, e, byId)) set.add(e);
          }
          byId.set(pop.id, set);
        }
      }
      const populationId = (a.populationId as string | null) ?? null;
      const chosen = populationId ? byId.get(populationId) : undefined;
      if (populationId && !chosen) throw new Error(`mock flow: unknown population ${populationId}`);
      const indices = chosen ? [...chosen].sort((x, y) => x - y) : Array.from({ length: total }, (_, e) => e);
      const path = String(a.path);
      const name = String(a.name ?? path.split("/").pop() ?? "export.fcs");
      const fluors = (a.sourceFluorochromes as string[] | null) ?? null;
      const spill = (a.sourceSpillover as number[][] | null) ?? null;
      const keywords: [string, string][] = [
        ["$BEGINANALYSIS", "0"], ["$BEGINDATA", "0"], ["$BEGINSTEXT", "0"],
        ["$BYTEORD", "1,2,3,4"], ["$DATATYPE", "F"], ["$ENDANALYSIS", "0"],
        ["$ENDDATA", "0"], ["$ENDSTEXT", "0"], ["$FIL", name], ["$MODE", "L"],
        ["$NEXTDATA", "0"], ["$PAR", String(sample.paramNames.length)], ["$TOT", String(indices.length)],
      ];
      sample.paramNames.forEach((param, i) => {
        keywords.push([`$P${i + 1}B`, "32"], [`$P${i + 1}N`, param], [`$P${i + 1}R`, String(sample.paramRanges[i] || 262144)]);
      });
      if (fluors?.length && spill?.length) {
        keywords.push(["$SPILLOVER", `${fluors.length},${fluors.join(",")},${spill.flat().join(",")}`]);
      }
      // Offsets depend on TEXT length and vice versa; iterate to a fixpoint.
      let text = "";
      let beginData = 0;
      for (let i = 0; i < 6; i++) {
        const endData = beginData + indices.length * sample.paramNames.length * 4 - 1;
        const map = new Map(keywords);
        map.set("$BEGINDATA", String(beginData));
        map.set("$ENDDATA", String(Math.max(endData, beginData)));
        text = "/" + [...map.entries()].map(([k, v]) => `${k}/${v.replaceAll("/", "//")}`).join("/") + "/";
        const next = 58 + text.length;
        if (next === beginData) break;
        beginData = next;
      }
      const header =
        "FCS3.1    " +
        String(58).padStart(8) + String(58 + text.length - 1).padStart(8) +
        String(beginData).padStart(8) + String(beginData + indices.length * sample.paramNames.length * 4 - 1).padStart(8) +
        "       0       0";
      const bytes = new Uint8Array(beginData + indices.length * sample.paramNames.length * 4);
      bytes.set(new TextEncoder().encode(header.slice(0, 58)), 0);
      bytes.set(new TextEncoder().encode(text), 58);
      const view = new DataView(bytes.buffer);
      let offset = beginData;
      for (const e of indices) {
        for (let i = 0; i < sample.paramNames.length; i++) {
          view.setFloat32(offset, sample.columns[i][e], true);
          offset += 4;
        }
      }
      state.files.set(path, bytes);
      return {
        path,
        sampleId: String(a.sampleId),
        populationId,
        populationName: populationId ? (pops.find((p) => p.id === populationId)?.name ?? null) : null,
        eventCount: indices.length,
        totalEvents: total,
        parameters: sample.paramNames,
        spillover: fluors?.length && spill?.length ? "preserved" : "none",
        timeStep: (a.timeStep as number | null) ?? null,
        bytes: bytes.length,
      };
    }
    case "flow_get_column": {
      const sample = flowSamples.get(String(a.sampleId));
      const idx = sample?.paramNames.indexOf(String(a.param)) ?? -1;
      return sample && idx >= 0 ? Array.from(sample.columns[idx]) : null;
    }
    case "flow_list_samples":
      return [...flowSamples.keys()];
    case "flow_store_status":
      return { samples: flowSamples.size, bytes: 0, budgetBytes: 536870912 };
    case "flow_unload_sample":
      return flowSamples.delete(String(a.sampleId));
    case "flow_apply_compensation": {
      // Simulated Rust store: record + report applied (the math itself
      // is pinned by the comp specs on the in-memory store).
      const sample = flowSamples.get(String(a.sampleId));
      if (!sample) throw new Error(`mock flow: sample ${String(a.sampleId)} is not loaded`);
      return {
        fluorochromes: a.fluorochromes,
        spillover: a.matrix,
        inverse: a.matrix,
        source: a.source,
        applied: true,
      };
    }
    case "flow_get_compensation":
      return null;
    case "flow_clear_compensation":
      return flowSamples.has(String(a.sampleId));
    case "flow_apply_transform": {
      const sample = flowSamples.get(String(a.sampleId));
      if (!sample) throw new Error(`mock flow: sample ${String(a.sampleId)} is not loaded`);
      const stats = { name: String(a.parameter), count: sample.columns[0]?.length ?? 0, min: 0, max: 0, mean: 0 };
      return {
        sampleId: String(a.sampleId),
        parameter: String(a.parameter),
        kind: String(a.kind),
        eventCount: sample.columns[0]?.length ?? 0,
        before: stats,
        after: stats,
      };
    }
    case "flow_get_base_column": {
      const sample = flowSamples.get(String(a.sampleId));
      const idx = sample?.paramNames.indexOf(String(a.param)) ?? -1;
      return sample && idx >= 0 ? Array.from(sample.columns[idx]) : null;
    }

    // ── AI chat bookkeeping ─────────────────────────────────────────
    case "ai_chat_list_threads":
      return [];
    case "ai_restore_hosted":
      return null;
    case "ai_chat_save_thread":
    case "ai_chat_delete_thread":
    case "ai_chat_stop":
    case "ai_disconnect_hosted":
      return undefined;
    case "ai_set_hosted_consent":
    case "ai_set_hosted_model":
    case "ai_delete_legacy_keychain_key":
      return true;
    case "ai_legacy_keychain_cleanup_pending":
      return false;
    case "ai_import_legacy_keychain_key":
      return { imported: false, reason: "no_legacy_record" };
    case "ai_list_models":
      return [];
    case "ai_chat_tools_settings":
    case "ai_chat_tools_set_groups":
      return { groups: [], default_tools: [] };
    case "cloud_status":
      return { accounts: [], boxHasCredentials: false, boxHasBroker: false, boxBrokerReachable: false, boxPreferByo: false };

    // ── MCP bookkeeping ─────────────────────────────────────────────
    case "mcp_status":
      return { enabled: true, running: true, port: 0, tools: 0 };
    case "mcp_take_jobs":
      return [];
    case "mcp_publish_snapshot":
    case "mcp_publish_result":
    case "mcp_withdraw_result":
    case "mcp_complete_job":
      return undefined;
    case "mcp_token":
      return "mock-token";
    case "mcp_activity":
      return [];
    case "mcp_feedback":
    case "mcp_error_log":
      return [];
    case "mcp_allowlist":
      return [];
    case "mcp_set_feedback_consent":
      state.feedbackConsent = Boolean(a.sharing);
      return state.feedbackConsent;
    case "mcp_set_error_log_consent":
      state.errorLogConsent = Boolean(a.sharing);
      return state.errorLogConsent;
    case "mcp_feedback_consent":
      return state.feedbackConsent;
    case "mcp_error_log_consent":
      return state.errorLogConsent;

    // ── Backups / palettes / misc bookkeeping ───────────────────────
    case "backup_write":
      return { key: `backup:${String(a.identity ?? "mock")}` };
    case "backup_list":
      return [];
    case "backup_status":
      return null;
    case "backup_read":
      throw new Error("mock fs: no backup");
    case "backup_delete":
      return undefined;
    case "read_my_palettes":
      return "";
    case "write_my_palettes":
      return undefined;
    case "take_opening":
      return state.openings.shift() ?? null;
    case "take_new_project_window":
      return null;
    case "first_launch_check":
      return { firstLaunch: false, migrated: false };
    case "accent_color":
      return null;
    case "set_document":
    case "choose_project":
    case "choose_prism_file":
    case "choose_data_file":
    case "choose_fcs_file":
    case "choose_wsp_file":
    case "choose_method_file":
    case "choose_merge_file":
    case "set_recent_documents":
    case "set_spinner":
      return undefined;
    case "open_projects": {
      // Sweep 167 C3: mirror the shell (main.rs open_projects) —
      // it checks EVERY path first and rejects {kind:"gone",path}
      // for the first missing one, opening nothing. The mock used
      // to silently succeed on unseeded paths, masking the gone-
      // file path (forget-recent + alert) in every E2E that never
      // seeded the project. Seeded files emit open-in-tab.
      const paths = Array.isArray(a.paths) ? (a.paths as string[]) : [];
      const gone = paths.find((path) => !state.files.has(path));
      if (gone !== undefined) throw { kind: "gone", path: gone };
      for (const path of paths) {
        queueMicrotask(() =>
          emitEvent("open-in-tab", { path, untitled: path.toLowerCase().endsWith(".pzt") }),
        );
      }
      return undefined;
    }
    case "new_project":
    case "open_file":
    case "open_sample":
    case "open_url":
    case "open_link":
    case "open_support_email":
    case "close_all":
    case "quit_app":
    case "cancel_quit":
    case "cancel_r":
    case "r_ready":
    case "r_starting":
      return undefined;
    default: {
      // Sweep 133: exact command names, not prefixes — a typo'd or
      // renamed plugin command used to succeed silently under the
      // prefix whitelist. Known Tauri plugin surface returns
      // undefined (the cases above answer the ones with values);
      // anything else is recorded, and an unknown plugin command
      // rejects so the caller hears it instead of proceeding on a
      // fake success. App commands keep record+undefined: several
      // fire-and-forget callers have no catch, and the unhandled
      // list is their enforcement surface.
      if (KNOWN_PLUGIN_COMMANDS.has(command)) return undefined;
      state.unhandled.push(command);
      // eslint-disable-next-line no-console
      console.warn(`[titer-e2e mock] unhandled invoke: ${command} — teach tests/ui/tauri-internals-mock.ts`);
      if (command.startsWith("plugin:"))
        throw new Error(`mock bridge: unknown plugin command ${command} — teach tests/ui/tauri-internals-mock.ts`);
      return undefined;
    }
  }
}

/** Tauri plugin commands the mock answers with undefined (exact
 *  names — sweep 133). Value-returning ones have cases above. */
const KNOWN_PLUGIN_COMMANDS = new Set([
  ...["center","close","create","current_monitor","cursor_position","destroy","hide","is_always_on_top","is_closable","is_enabled","is_maximizable","is_minimizable","maximize","minimize","monitor_from_point","available_monitors","primary_monitor","request_user_attention","set_always_on_bottom","set_always_on_top","set_badge_count","set_badge_label","set_closable","set_content_protected","set_cursor_grab","set_cursor_icon","set_cursor_position","set_cursor_visible","set_decorations","set_effects","set_enabled","set_focus","set_focusable","set_fullscreen","set_icon","set_ignore_cursor_events","set_max_size","set_maximizable","set_min_size","set_minimizable","set_overlay_icon","set_position","set_progress_bar","set_resizable","set_shadow","set_simple_fullscreen","set_size","set_skip_taskbar","set_theme","set_title","set_title_bar_style","set_visible_on_all_workspaces","show","start_dragging","start_resize_dragging","toggle_maximize","unmaximize","unminimize"].map((c) => `plugin:window|${c}`),
  ...["clear_all_browsing_data","close_devtools","create_webview","create_webview_window","get_all_webviews","internal_toggle_devtools","is_devtools_open","open_devtools","print","set_auto_resize","set_background_color","set_focus","set_position","set_size","webview_close","webview_hide","webview_position","webview_show","webview_size","zoom"].map((c) => `plugin:webview|${c}`),
  ...["append","get","insert","popup","prepend","remove","remove_at","set_accelerator","set_as_app_menu","set_as_help_menu_for_nsapp","set_as_window_menu","set_as_windows_menu_for_nsapp","set_checked","set_enabled","set_text"].map((c) => `plugin:menu|${c}`),
  ...["default_window_icon","fetch_data_store_identifiers","remove_data_store","set_app_theme","set_dock_visibility"].map((c) => `plugin:app|${c}`),
  "plugin:resources|close",
]);

function emitEvent(event: string, payload?: unknown): void {
  for (const id of listeners.get(event) ?? []) {
    callbacks.get(id)?.({ event, id, payload });
  }
}

/** The driver surface specs use via page.evaluate. */
export const tauriMock = {
  calls: state.calls,
  unhandled: state.unhandled,
  shownDialogs: state.shownDialogs,
  clipboard: state.clipboard,
  appliedUpdates: state.appliedUpdates,
  queueDialogAnswer(answer: unknown, match?: string) {
    state.dialogAnswers.push({ answer, match });
  },
  queuePickAnswer(answer: string | string[] | null) {
    state.pickAnswers.push(answer);
  },
  queueOpening(opening: { path: string; untitled: boolean } | null) {
    state.openings.push(opening);
  },
  setFile(path: string, text: string) {
    state.files.set(path, new TextEncoder().encode(text));
  },
  setFileBytes(path: string, bytes: number[]) {
    state.files.set(path, Uint8Array.from(bytes));
  },
  getFile(path: string): string | null {
    const bytes = state.files.get(path);
    return bytes ? new TextDecoder().decode(bytes) : null;
  },
  listFiles(): string[] {
    return [...state.files.keys()];
  },
  setChannelManifest(manifest: unknown) {
    state.channelManifest = manifest;
  },
  emitEvent,
  gateSnapshot: () => gate.snapshot(),
  /** Simulate another window's render span / dialog slot (seq 750). */
  beginRenderAs: (windowLabel: string, label: string) => gate.beginRender(windowLabel, label),
  endRenderAs: (windowLabel: string, label: string) => gate.endRender(windowLabel, label),
  forgetWindow: (windowLabel: string) => gate.forgetWindow(windowLabel),
  callsFor: (command: string) => state.calls.filter((c) => c.command === command),
  reset() {
    // Sweep 133: complete — files/clipboard/manifest/flow samples
    // leaked between tests sharing a page, so a later test could
    // read an earlier test's seeded file or channel manifest.
    // Listeners, callbacks and the gate stay: the mounted app holds
    // those registrations and reset must not unplug it.
    state.calls.length = 0;
    state.unhandled.length = 0;
    state.shownDialogs.length = 0;
    state.dialogAnswers.length = 0;
    state.pickAnswers.length = 0;
    state.openings.length = 0;
    // menuChildren stays: the mounted app's menu rid still points at
    // this tree (like the listeners above) — clearing it makes the
    // next menu update read items() as [] and lose Window/Help.
    state.appliedUpdates.length = 0;
    state.files.clear();
    state.clipboard.text = "";
    state.clipboard.html = "";
    state.clipboard.pngBytes = 0;
    state.clipboard.pdfBytes = 0;
    state.channelManifest = null;
    state.feedbackConsent = null;
    state.errorLogConsent = null;
    state.updateDownloadPath = "/mock/downloads/Titer-update.zip";
    flowSamples.clear();
  },
};

export type TauriMock = typeof tauriMock;

if (typeof window !== "undefined" && !("__TAURI_INTERNALS__" in window)) {
  Object.defineProperty(window, "__TAURI_INTERNALS__", {
    value: {
      invoke: async (command: string, args?: unknown, options?: unknown) => {
        state.calls.push({ command, args });
        if (customHandler) {
          const result = await customHandler(command, args, options);
          if (result !== TAURI_MOCK_FALLTHROUGH) return result;
        }
        return defaultInvoke(command, args, options);
      },
      transformCallback: (callback: (data: unknown) => void) => {
        const id = nextCallbackId++;
        callbacks.set(id, callback);
        return id;
      },
      unregisterCallback: (id: number) => {
        callbacks.delete(id);
      },
      convertFileSrc: (path: string) => `mock-file://${path}`,
      metadata: {
        currentWindow: { label: "main" },
        currentWebview: { label: "main", windowLabel: "main" },
      },
    },
  });
  Object.defineProperty(window, "__TITER_E2E__", { value: tauriMock });
  // @tauri-apps/api/event's unlisten path calls this directly.
  Object.defineProperty(window, "__TAURI_EVENT_PLUGIN_INTERNALS__", {
    value: {
      unregisterListener: (event: string, eventId: number) => {
        // Sweep 133: eventId names the listen grant, not the
        // handler — resolve it through the map (see eventIds).
        const known = eventIds.get(eventId);
        if (known) {
          listeners.get(known.event)?.delete(known.handlerId);
          eventIds.delete(eventId);
        } else {
          listeners.get(event)?.delete(eventId);
        }
      },
    },
  });
}
