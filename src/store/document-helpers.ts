import { PROJECT_FILE_EXTENSION } from "../lib/project-file";
import { formatWriteReport, type PrismWriteReport } from "../lib/prism-write-report";
import { fileName } from "../lib/paths";
import { tccImportRecourse } from "../lib/tcc-import";
import { isDataFilePath } from "../lib/tabular-import";
import { isMethodPath, isTemplatePath } from "../lib/template";
import type { ProjectScript } from "./types";
import type { ProjectNode } from "./use-project-store";
import * as native from "../native";

export const UNTITLED = "Untitled";

export const isProjectFile = (path: string) => path.toLowerCase().endsWith(`.${PROJECT_FILE_EXTENSION}`);
export const isPrismFile = (path: string) => {
  const lower = path.toLowerCase();
  return lower.endsWith(".prism") || lower.endsWith(".pzfx") || lower.endsWith(".pzf");
};

/** A flow-cytometry FCS file (any case) — imported as a flow sample,
 *  never opened as a project. */
export const isFcsFile = (path: string) => path.toLowerCase().endsWith(".fcs");

/** A FlowJo workspace file (any case) — imported as flow samples with
 *  their gates, never opened as a project. The reader
 *  (`src/flow/wsp-reader.ts`) existed with no user entry path (FCS
 *  Lane C, Dec 18 2026): every entry surface routes `.wsp` through
 *  this classifier exactly like `.fcs`. */
export const isWspFile = (path: string) => path.toLowerCase().endsWith(".wsp");

/** Every file handed to Titer (drag-drop, Open With, Open Recent, the
 *  Open panel) routes by extension through this one classifier, so no
 *  entry path can send a file to the wrong opener. */
export interface OpenPathClasses {
  projects: string[];
  methods: string[];
  prism: string[];
  data: string[];
  fcs: string[];
  wsp: string[];
  unknown: string[];
}

export function classifyOpenPaths(paths: readonly string[]): OpenPathClasses {
  const out: OpenPathClasses = { projects: [], methods: [], prism: [], data: [], fcs: [], wsp: [], unknown: [] };
  for (const path of paths) {
    if (isFcsFile(path)) out.fcs.push(path);
    else if (isWspFile(path)) out.wsp.push(path);
    else if (isProjectFile(path) || isTemplatePath(path)) out.projects.push(path);
    else if (isMethodPath(path)) out.methods.push(path);
    else if (isPrismFile(path)) out.prism.push(path);
    else if (isDataFilePath(path)) out.data.push(path);
    else out.unknown.push(path);
  }
  return out;
}

// ── Run-on-open consent (B-14) ───────────────────────────────────────────
// A project's saved run-on-open / run-on-close scripts (seq 228) are an
// intentional feature for files the user has confirmed, but executing a
// script from a file that was just handed to Titer — one that can write
// to absolute paths — must not happen silently. The first time a file's
// scripts for a hook are due, the user is asked (Run / Cancel);
// confirming remembers that exact file + hook + script set, so a
// confirmed file keeps the feature on later opens/closes, while changing
// a script (or the file) asks again. Declining remembers nothing, so the
// next open/close asks again too.
const RUN_ON_OPEN_TRUST_KEY = "titer.runOnOpenTrusted.v2";
const RUN_ON_OPEN_TRUST_KEY_LEGACY = "titer.runOnOpenTrusted.v1";

/** 64-bit cyrb53 (N1): two 32-bit halves, hex-joined — an opaque
 *  16-hex-digit identity. Non-cryptographic: it only detects a change in
 *  the consented material, it is not a signature. */
function cyrb53Hex(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

/** The trust identity of one file's due scripts for one hook: an opaque
 *  hash of the source it came from plus the scripts' names and texts, so
 *  editing a script back into the file voids the earlier consent — and
 *  consent for run-on-open never authorizes run-on-close (the hook is
 *  part of the hashed material). The stored key reveals nothing about
 *  the file (B2-high): no path is written to storage. The hash only
 *  detects change; it is not a signature. */
export function runOnOpenTrustKey(
  source: string,
  due: Pick<ProjectScript, "name" | "text">[],
  hook: "runOnOpen" | "runOnClose",
): string {
  return cyrb53Hex(JSON.stringify([hook, source, due.map((s) => [s.name, s.text])]));
}

/** One storage entry per consent: `${RUN_ON_OPEN_TRUST_KEY}.${key}` holds
 *  the constant "1". Nothing is ever read back into a value that gets
 *  re-stored, so no stored value derives from storage — CodeQL's
 *  clear-text-storage rule (B2-high) has no getItem→setItem flow to flag,
 *  and the entry name itself is the opaque hash (no path is written).
 *  The v2 list shape never shipped (this PR is its first release), so
 *  there is nothing to migrate; the v1 list (plaintext paths) is still
 *  removed on first use. */
function trustEntryKey(key: string): string {
  return `${RUN_ON_OPEN_TRUST_KEY}.${key}`;
}

function cleanupLegacyTrust(): void {
  try {
    // One-time cleanup: the v1 list stored plaintext file paths (B2-high).
    localStorage.removeItem(RUN_ON_OPEN_TRUST_KEY_LEGACY);
  } catch {
    // Storage unavailable: nothing to clean.
  }
}

export function isRunOnOpenTrusted(key: string): boolean {
  cleanupLegacyTrust();
  try {
    return localStorage.getItem(trustEntryKey(key)) === "1";
  } catch {
    return false;
  }
}

export function rememberRunOnOpenTrust(key: string): void {
  cleanupLegacyTrust();
  try {
    localStorage.setItem(trustEntryKey(key), "1");
  } catch {
    // Storage unavailable (private mode): consent lasts this question only.
  }
}

/** Open a browser file picker and read the selected file as text or bytes. */
export function pickWebFile(
  accept: string,
  asBinary: (fileName: string) => boolean,
): Promise<{ name: string; data: ArrayBuffer | string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, data: reader.result as ArrayBuffer | string });
      reader.onerror = () => resolve(null);
      if (asBinary(file.name)) reader.readAsArrayBuffer(file);
      else reader.readAsText(file);
    };
    input.click();
  });
}

/** (Mansi P0 #3) The .prism write report as notice lines: the verbatim
 *  report from `formatWriteReport` — tables / analyses written, analyses
 *  dropped with their reasons, the graphs warning — plus the file it was
 *  saved as. The report content itself is untouched; only the surfacing is
 *  new. Pure, so checks.ts pins the exact wording. */
export function prismSaveReportLines(report: PrismWriteReport, savedName: string): string[] {
  return [...formatWriteReport(report).split("\n"), "", `Saved as “${savedName}”.`];
}

/** (FF-F15) Message for a multi-file Prism drop: the first file imports,
 *  the rest are named, never silently swallowed. Pure, so checks.ts pins
 *  the exact wording. */
export function prismDropSkippedMessage(firstName: string, skippedNames: string[]): string {
  const skipped = skippedNames.join(", ");
  return `Imported ${firstName}; ${skipped} ${skippedNames.length === 1 ? "was" : "were"} not imported — drop one file at a time, or use File ▸ Convert….`;
}

/** (FF-F11) Whether a `read_text` failure means the file is gone: the shell
 *  prefixes a missing file with "not found:" — any other read failure (a
 *  file that exists but isn't UTF-8, a refusal, no permission) is unreadable,
 *  not gone, and stays in Open Recent. Tauri rejects the invoke with the
 *  plain string, so both a string and an Error are accepted. Pure, so
 *  checks.ts pins it. */
export function isGoneReadError(err: unknown): boolean {
  const message = typeof err === "string" ? err : err instanceof Error ? err.message : "";
  return message.startsWith("not found:");
}

/** (F2) The read-stage oversize refusal, as a user-facing message: the
 *  shell's read caps (64 MiB for data files, the larger project cap for
 *  `.hlx`) reject with "This file is too large to read — over N bytes…".
 *  Returns the refusal in plain words for the named file — naming the
 *  cap the shell actually refused at — or null when the error is
 *  anything else: callers then fall back to their generic "couldn't be
 *  read" alert. Tauri rejects the invoke with the plain string, so both
 *  a string and an Error are accepted. Pure, so checks.ts pins it. */
export function oversizeReadMessage(err: unknown, name: string): string | null {
  const message = typeof err === "string" ? err : err instanceof Error ? err.message : "";
  if (!message.includes("too large to read")) return null;
  const bytes = /over (\d+) bytes/.exec(message)?.[1];
  const mib = bytes ? Number(bytes) / (1024 * 1024) : NaN;
  const size = Number.isFinite(mib) ? `over ${Number.isInteger(mib) ? mib : mib.toFixed(1)} MiB` : "over the size limit";
  return `“${name}” is too large to read (${size}). Split it or trim it, then try again.`;
}

/** (FF-F15) What a Prism file opened directly — double-clicked in the Finder,
 *  dropped on the Dock icon — is told: Titer can't open it as a project, and
 *  where to take it instead (Import Prism File, or File ▸ Convert…). Pure,
 *  so checks.ts pins the exact wording. */
export function prismFileOpenMessage(name: string): string {
  return `Titer can't open “${name}” directly — it's a Prism file, not a Titer project. Use File ▸ Import Prism File… to open it, or File ▸ Convert… to convert it to a Titer project.`;
}

/** A GUI import/merge/method read failed (seq 279): a permission refusal
 *  or timeout from a macOS TCC-protected folder gets the recourse dialog,
 *  while other failures keep the oversize/fallback wording. */
export async function alertImportReadFailure(
  title: string,
  path: string,
  err: unknown,
  fallback: string,
  retry: () => Promise<unknown> | unknown,
): Promise<void> {
  const recourse = tccImportRecourse(path, err, native.isMac);
  if (!recourse) {
    return native.alert(title, oversizeReadMessage(err, fileName(path)) ?? fallback, "error");
  }
  const choice = await native.askTccRecourse(title, recourse.message);
  if (choice === "settings") native.openLink("macos-privacy-files-and-folders");
  else if (choice === "retry") await retry();
}

/** Deletes a table (its analyses stay as orphaned results, its graphs go), an
 *  analysis or a graph once the user confirms (Edit ▸ Undo brings it back).
 *  `detail` overrides the confirm's second line — a table with analyses says
 *  its analyses will be kept, not deleted. */
export async function removeWithConfirm(
  node: Pick<ProjectNode, "id" | "name" | "type">,
  remove: (id: string) => void,
  detail?: string,
) {
  const fallback =
    node.type === "table" ? "Its analyses and graphs will be deleted too. You can undo this." : "You can undo this.";
  if (await native.confirmDelete(`Delete “${node.name}”?`, detail ?? fallback)) remove(node.id);
}
