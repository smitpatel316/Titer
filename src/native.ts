// The only module that talks to the native shell (Tauri): dialogs, files, the R engine,
// the window, the project windows and what they open, and the menus. Everything else in
// the app is plain web code.
import { Channel, invoke } from "@tauri-apps/api/core";
import type { AiChatEffort, AiProviderId, HostedAiProviderId } from "./lib/ai-providers";
import { join } from "@tauri-apps/api/path";
import { getCurrentWindow, LogicalPosition } from "@tauri-apps/api/window";
import { WebviewWindow, getCurrentWebviewWindow, getAllWebviewWindows } from "@tauri-apps/api/webviewWindow";
import { getVersion, setTheme as setAppTheme } from "@tauri-apps/api/app";
import { Image } from "@tauri-apps/api/image";
import { CheckMenuItem, Menu, Submenu, type MenuOptions } from "@tauri-apps/api/menu";
import { emit, listen } from "@tauri-apps/api/event";
import { message, open, save } from "@tauri-apps/plugin-dialog";
import { dialogGate, type ProcessGateBackend } from "./lib/dialog-gate";
import type { RVector } from "./stats/webr";
import type { BinVectorPayload } from "./stats/binary-vectors";
import { cancelActiveEvals, interruptR, resetR, type EngineBootStatus } from "./stats/webr";
import { keynoteSizePoints } from "./lib/office-export";
import { currentPlatform, isMacOs } from "./lib/channel";
import {
  createEvalQueue,
  setRQueueSnapshot,
  type RQueueSnapshot,
} from "./stats/r-queue";
import type {
  CloudAccount,
  CloudStatus,
  ProviderId,
  RemoteDownload,
  RemoteEntry,
  RemoteVersion,
} from "./lib/cloud";
import type {
  AiChatTransport,
  ChatEvents,
  ChatHandle,
  ChatMessage,
  HostedConnect,
  HostedRestore,
  OllamaStatus,
} from "./lib/ollama";
import type { AiChatThread } from "./lib/ai-chat-threads";

/** False when the UI runs in a plain browser (`npm run web`, for development) or in the tests. */
export const isNative = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** True on macOS (the Mac-only menu items, like Close All, hang off this). */
export const isMac =
  typeof navigator !== "undefined" && /Mac/.test(navigator.platform ?? navigator.userAgent ?? "");

const win = () => getCurrentWindow();

// ── Dialogs ────────────────────────────────────────────────────────────
// Every native panel below shows through the dialog gate (seq 750):
// one at a time, FIFO, never while a render/export span is in flight —
// a native sheet presented over WebKit layer commits from Plotly
// export churn is the didCommitLayerTree crash. Wording is unchanged;
// only the showing is serialized. See src/lib/dialog-gate.ts.

// ── Process-wide dialog gate (seq 750 round 13) ──────────────────────
// The JS gate above is per-window: each project window is its own
// webview, so window B's dialog presented over window A's export
// (the 2.6.1 crash repro). The Rust DialogGateState
// (src-tauri/src/dialog_gate.rs) is the one process-wide gate; this
// backend registers every span and slot from this window with it.
// Attached once at module init (the engine window attaches too —
// its label just never opens a dialog). Rust takes the calling
// window's label from the command's window, never from JS.
const processGateBackend: ProcessGateBackend = {
  // Sweep 131: dialog_gate_begin WAITS while a dialog is showing or
  // queued ahead of the span (Rust lane D), so a render never starts
  // churning under an open sheet in any window. `exempt` marks a span
  // nested in the showing dialog's own callback: granted at once,
  // still counted busy so the next dialog waits for it.
  beginRender: (_window, label, opts) =>
    invoke<void>("dialog_gate_begin", { label, exempt: opts?.exempt ?? false }),
  endRender: (_window, label, opts) =>
    invoke<void>("dialog_gate_end", { label, exempt: opts?.exempt ?? false }),
  // Sweep 132: dialog_gate_acquire returns the grant's slot id and
  // the release names it — a retried/watchdog release landing after
  // a later same-label dialog took the slot must not free THAT
  // dialog (the Rust release_id path existed; JS discarded the id
  // and released by window+label, which same-label grants share).
  acquireDialog: (_window, label) => invoke<number>("dialog_gate_acquire", { label }),
  releaseDialog: (_window, label, slotId) =>
    invoke<void>("dialog_gate_release", { label, id: slotId ?? null }),
};
if (isNative) dialogGate.setProcessGate(processGateBackend, windowLabel() ?? "window");

// The plugin guest's buttonsToRust (dist-js), mirrored so the Rust
// dialog_message command receives the same MessageDialogButtons enum
// the plugin's message command received: custom labels ride through
// and come back as the exact strings the callers compare against.
const messageButtonsToRust = (buttons: unknown): unknown => {
  if (buttons === undefined) return undefined;
  if (typeof buttons === "string") return buttons;
  if (typeof buttons === "object" && buttons !== null) {
    const b = buttons as { ok?: string; cancel?: string; yes?: string; no?: string };
    if (b.ok !== undefined && b.cancel !== undefined) return { OkCancelCustom: [b.ok, b.cancel] };
    if (b.yes !== undefined && b.no !== undefined && b.cancel !== undefined) {
      return { YesNoCancelCustom: [b.yes, b.no, b.cancel] };
    }
    if (b.ok !== undefined) return { OkCustom: b.ok };
  }
  return undefined;
};

// Native message dialogs present INSIDE the Rust process gate
// (dialog_message: acquire, blocking_show_with_result, release in one
// command), so the busy check and the sheet presentation are atomic
// across windows — skipProcessAcquire keeps the JS gate from taking a
// second slot around it. The per-window FIFO still runs first. File
// panels (save/open below, and the plugin host's save) present
// through the plugin and take the process slot via the backend
// acquire/release in runDialog. Outside the shell the
// plugin call remains, exactly as before.
type MessageDialogOpts = Exclude<Parameters<typeof message>[1], string>;

const showMessage = (label: string, detail: string, opts: MessageDialogOpts) =>
  isNative
    ? dialogGate.runDialog(
        label,
        () =>
          invoke<string>("dialog_message", {
            label,
            title: opts?.title ?? null,
            message: detail,
            kind: opts?.kind ?? null,
            buttons: messageButtonsToRust(opts?.buttons),
          }),
        { skipProcessAcquire: true },
      )
    : dialogGate.runDialog(label, () => message(detail, opts));

/** Native alert: `title` in bold, `detail` below it. */
export async function alert(title: string, detail = "", kind: "info" | "warning" | "error" = "warning") {
  if (isNative) await showMessage("alert", detail, { title, kind });
  else
    await dialogGate.runDialog("alert", async () => {
      window.alert(`${title}\n\n${detail}`);
    });
}

/** The Save / Don't Save / Cancel prompt shown before unsaved work is discarded. */
export async function askToSave(): Promise<"save" | "discard" | "cancel"> {
  const answer = await showMessage("askToSave", "Your changes will be lost if you don't save them.", {
    title: "Do you want to save the changes you made to your project?",
    kind: "warning",
    buttons: { yes: "Save", no: "Don't Save", cancel: "Cancel" },
  });
  if (answer === "Save" || answer === "Yes") return "save";
  if (answer === "Don't Save" || answer === "No") return "discard";
  return "cancel";
}

/** A Delete / Cancel confirmation. */
export async function confirmDelete(title: string, detail: string): Promise<boolean> {
  if (!isNative) return dialogGate.runDialog("confirmDelete", async () => window.confirm(`${title}\n\n${detail}`));
  const answer = await showMessage("confirmDelete", detail, { title, kind: "warning", buttons: { ok: "Delete", cancel: "Cancel" } });
  return answer === "Delete" || answer === "Ok";
}

/** A Revert / Cancel confirmation for File ▸ Revert to Saved (seq 306):
 *  the caller passes the title and detail — the plain confirm's wording,
 *  or the externally-changed file's, from src/lib/revert.ts. */
export async function confirmRevert(title: string, detail: string): Promise<boolean> {
  if (!isNative) return dialogGate.runDialog("confirmRevert", async () => window.confirm(`${title}\n\n${detail}`));
  const answer = await showMessage("confirmRevert", detail, { title, kind: "warning", buttons: { ok: "Revert", cancel: "Cancel" } });
  return answer === "Revert" || answer === "Ok";
}

/** A Replace / Cancel confirmation for discarding edited text (the
 *  script drafter / sample loader): through the dialog gate like
 *  every other native panel — window.confirm presented unserialized
 *  (seq 750; sweep 183 E). */
export async function confirmDiscardEdits(detail: string): Promise<boolean> {
  if (!isNative) return dialogGate.runDialog("confirmDiscardEdits", async () => window.confirm(detail));
  const answer = await showMessage("confirmDiscardEdits", detail, {
    title: "Replace the current script?",
    kind: "warning",
    buttons: { ok: "Replace", cancel: "Cancel" },
  });
  return answer === "Replace" || answer === "Ok";
}

/** A Replace / Cancel confirmation for a drag-and-drop onto an occupied
 *  figure panel (seq 307): the caller passes the title and detail — the
 *  drop plan's, from src/lib/figure.ts. */
export async function confirmReplace(title: string, detail: string): Promise<boolean> {
  if (!isNative) return dialogGate.runDialog("confirmReplace", async () => window.confirm(`${title}\n\n${detail}`));
  const answer = await showMessage("confirmReplace", detail, { title, kind: "warning", buttons: { ok: "Replace", cancel: "Cancel" } });
  return answer === "Replace" || answer === "Ok";
}

/** A Run / Cancel confirmation (B-14): consent before a project file's
 *  saved run-on-open scripts execute. The caller passes the title and
 *  detail — what will run, named — and only an explicit Run consents. */
export async function confirmRun(title: string, detail: string): Promise<boolean> {
  if (!isNative) return dialogGate.runDialog("confirmRun", async () => window.confirm(`${title}\n\n${detail}`));
  const answer = await showMessage("confirmRun", detail, { title, kind: "warning", buttons: { ok: "Run", cancel: "Cancel" } });
  return answer === "Run" || answer === "Ok";
}

/** The recourse when a GUI import read fails from a macOS TCC-protected
 *  folder (seq 279): the caller passes the title and the detail from
 *  `tccImportRecourse` (src/lib/tcc-import.ts), and the user can open
 *  Privacy Settings (the shell's fixed Files-and-Folders pane), retry the
 *  import (after answering the prompt, or granting access), or cancel.
 *  Outside the shell there is no TCC, so this is never offered there. */
export async function askTccRecourse(
  title: string,
  detail: string,
): Promise<"settings" | "retry" | "cancel"> {
  if (!isNative) return "cancel";
  const answer = await showMessage("askTccRecourse", detail, {
    title,
    kind: "warning",
    buttons: { yes: "Open Privacy Settings", no: "Try Again", cancel: "Cancel" },
  });
  if (answer === "Open Privacy Settings" || answer === "Yes") return "settings";
  if (answer === "Try Again" || answer === "No") return "retry";
  return "cancel";
}

/** How a manual update is installed on one platform (lane L5: the
 *  update dialogs). There is no in-place install off macOS, so these
 *  sentences are the whole instruction a Windows or Linux user gets —
 *  they must name that platform's own artifact and its first-run
 *  steps: the unsigned NSIS exe trips SmartScreen, a fresh AppImage
 *  is not executable until chmod +x. The pre-fix single text ("replace
 *  Titer in your Applications folder") was macOS advice served to
 *  every platform. Pure, so the lane pins drive it without a dialog. */
export function manualUpdateInstructions(platform: "macos" | "windows" | "linux"): string {
  if (platform === "windows") {
    return "Download the Windows installer (.exe) from GitHub and run it to update. If Windows SmartScreen blocks it, choose More info, then Run anyway — the installer is unsigned.";
  }
  if (platform === "linux") {
    return "Download the Linux AppImage from GitHub, make it executable (chmod +x the file), and replace your current AppImage with the new file.";
  }
  return "Download it from GitHub, then replace Titer in your Applications folder.";
}

/** An Update Now / Later prompt for a newer version of Titer. `forced`:
 *  no Later — the channel says this version must not run, so the dialog
 *  has only Update Now. `installable`: false on a platform with no
 *  in-place installable asset (Linux and Windows — manual download
 *  only; Linux ships an AppImage) — the prompt then offers the manual
 *  download instead of promising a restart-to-install. `manualReason`:
 *  why this is a manual download at all — the channel itself is
 *  unreachable, so no in-place update can be offered; the dialog says
 *  so instead of silently sending the user to GitHub. */
export async function askToUpdate(
  version: string,
  forced: boolean,
  installable: boolean,
  manualReason?: string,
): Promise<boolean> {
  // The manual instructions name the Applications folder only on
  // macOS (L8): off macOS there is no such folder, and the click only
  // opens the releases page in the browser — so the button says
  // "Download from GitHub", not "Update Now". The installable text
  // carries the quit's truth: the restart runs through quit_app,
  // which asks about unsaved changes per window, and cancelling
  // that quit keeps this version (the helper is disarmed). A forced
  // dialog has no Later and closing it with the window X quits Titer
  // (updates.ts) — the copy says so up front, on the manual path too
  // (pre-fix a forced Windows dialog was only the download
  // instructions, with no word that this version must not run).
  const forcedPrefix = forced
    ? "This version can no longer run — update to keep using Titer. Closing this dialog will quit Titer — if Titer asks about unsaved changes, cancelling that quit brings this dialog back. "
    : "";
  const detail = !installable
    ? manualReason
      ? `${forcedPrefix}${manualReason} ${manualUpdateInstructions(currentPlatform())}`
      : `${forcedPrefix}${manualUpdateInstructions(currentPlatform())}`
    : forced
      ? `${forcedPrefix}Download it now, and Titer will quit and reopen on the new version to install it.`
      : "Download it now, and Titer will quit and reopen on the new version to install it. If Titer asks you to save changes before it quits, cancelling that quit keeps this version running instead.";
  const okLabel = installable ? "Update Now" : "Download from GitHub";
  const answer = await showMessage("askToUpdate", detail, {
    title: `Titer ${version} is available`,
    kind: "info",
    buttons: forced ? { ok: okLabel } : { ok: okLabel, cancel: "Later" },
  });
  return answer === okLabel || answer === "Ok";
}

/** A Download from GitHub / Not Now prompt after an in-place install
 *  fails (or the channel names no installable asset): the manual
 *  download is offered, never opened on its own — 2.0.3 opened the
 *  releases page after every failed install without asking. */
export async function askToDownloadManually(version: string, detail: string): Promise<boolean> {
  const answer = await showMessage(
    "askToDownloadManually",
    `Titer ${version} could not be installed automatically: ${detail}\n\n${manualUpdateInstructions(currentPlatform())}`,
    {
      title: "Download Manually Instead?",
      kind: "warning",
      buttons: { ok: "Download from GitHub", cancel: "Not Now" },
    },
  );
  return answer === "Download from GitHub" || answer === "Ok";
}

/** A Retry / Quit prompt when a forced update cannot install. */
export async function askToRetryUpdate(version: string, detail: string): Promise<boolean> {
  const answer = await showMessage("askToRetryUpdate", `Titer ${version} could not be installed: ${detail}`, {
    title: "Couldn't Install the Update",
    kind: "warning",
    buttons: { ok: "Retry", cancel: "Quit" },
  });
  return answer === "Retry" || answer === "Ok";
}

/** This app's version ("1.0.0"), from its bundle. */
export const appVersion = getVersion;

/** `defaultPath` may be a bare file name; the panel then picks the folder.
 *  GTK's save panel does not append the filter extension when the user edits
 *  the Name field directly (it only does so via the location bar), and the
 *  shell refuses extensionless writes — so the extension is ensured here, for
 *  every caller, rather than trusting the dialog to return one. */
export async function pickSavePath(
  title: string,
  defaultPath: string,
  name: string,
  ext: string,
  defaultFolder?: string,
) {
  // The preferred folder (seq 225 remainder L14): a bare file name starts
  // there; a path that already names a folder is left alone.
  const start =
    defaultFolder && !defaultPath.includes("/") && !defaultPath.includes("\\")
      ? `${defaultFolder.replace(/[/\\]+$/, "")}/${defaultPath}`
      : defaultPath;
  const path = await dialogGate.runDialog("pickSavePath", () => save({ title, defaultPath: start, filters: [{ name, extensions: [ext] }] }));
  return path === null ? null : ensureSaveExtension(path, ext);
}

/** The extensions `write_file` accepts — mirror of `WRITE_FILE_EXTENSIONS`
 *  in src-tauri/src/file_io.rs; keep in step. A trailing dot-segment outside
 *  this list is not an extension the shell will write. */
const WRITABLE_EXTENSIONS = new Set([
  "hlx", "prism", "pzt", "pzm", "pzfx", "png", "jpg", "jpeg", "svg", "pdf",
  "tif", "tiff", "bmp", "eps", "csv", "txt", "xlsx", "xml", "docx", "pptx", "wsp",
  "fcs", "r", "zip", "json",
]);

/** The path a save dialog returned, with the format extension ensured: an
 *  extensionless name gets `.${ext}` (a trailing dot is stripped first, so
 *  "figure." becomes "figure.png", not "figure..png"). A name that already
 *  ends in a recognized extension is left alone — the target extension
 *  itself, or any extension `write_file` accepts, so a user who typed
 *  "figure.jpg" for a PNG export keeps what they typed and a Keynote
 *  ".key" path is not doubled. A trailing dot-segment that is neither
 *  ("Fig 1.2", whose "2" is no extension) gains `.${ext}`. Dots in a
 *  folder name are not an extension, and the basename is split on both
 *  "/" and "\\", so a dot in a Windows parent directory is not mistaken
 *  for the file's extension. `defaultFolder` (seq 225 remainder L14) is
 *  the preferred folder from Preferences: a bare file name starts there,
 *  while a path that already names a folder is left alone. */
export function ensureSaveExtension(path: string, ext: string): string {
  const base = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = base.lastIndexOf(".");
  const suffix = dot > 0 && dot < base.length - 1 ? base.slice(dot + 1).toLowerCase() : "";
  if (suffix !== "" && (suffix === ext.toLowerCase() || WRITABLE_EXTENSIONS.has(suffix))) return path;
  return `${path.replace(/\.+$/, "")}.${ext}`;
}

/** A folder picker (File ▸ Move To…): the native dialog, starting in the
 *  given folder. Null when the user cancels. */
export async function pickFolder(title: string, defaultPath: string) {
  return dialogGate.runDialog("pickFolder", () => open({ title, defaultPath, directory: true, multiple: false }));
}

/** How long the gate holds the slot for a print panel whose
 *  `afterprint` never fires (an engine that presents the panel but
 *  drops the event): generous against a user reading the panel,
 *  finite against a wedged gate. Expiry is logged, never silent. */
export const PRINT_PANEL_TIMEOUT_MS = 120_000;

/** Print the page through the dialog gate (seq 750 residual, plane30):
 *  `window.print()` presents the native print panel, so it shows
 *  through the gate like every other panel — one at a time, never
 *  over an in-flight render/export span in any window. The slot is
 *  held until `afterprint` (the event the gallery print cleanup
 *  already trusts) or the timeout above. A throwing print() rejects
 *  to the caller and releases the gate. */
export async function printDocument(): Promise<void> {
  return dialogGate.runDialog("print", async () => {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (err?: unknown) => {
        if (settled) return;
        settled = true;
        window.removeEventListener("afterprint", onAfterPrint);
        clearTimeout(timer);
        if (err !== undefined) reject(err instanceof Error ? err : new Error(String(err)));
        else resolve();
      };
      const onAfterPrint = () => finish();
      const timer = setTimeout(() => {
        console.info("[titer/dialog] print gate released by timeout (afterprint never fired)");
        finish();
      }, PRINT_PANEL_TIMEOUT_MS);
      (timer as { unref?: () => void }).unref?.();
      window.addEventListener("afterprint", onAfterPrint, { once: true });
      try {
        window.print();
      } catch (err) {
        finish(err);
      }
    });
  });
}

/** Moves a file on disk (File ▸ Rename… / Move To…): the shell refuses a
 *  collision and a missing source — see `move_file` in main.rs. */
export const moveFile = (from: string, to: string) => invoke<void>("move_file", { from, to });

/** The `.pzt` template files directly inside a folder (seq 167 remainder,
 *  M6): the Welcome dialog's shared-template gallery. A missing or
 *  unreadable folder rejects, so the caller can leave the folder listed
 *  with nothing under it instead of silently dropping it. */
export const listTemplateFiles = (path: string) => invoke<string[]>("list_template_files", { path });

/** The app's own temp dir (`get_app_temp_dir` in main.rs): the shell
 *  only hands osascript — or deletes — files under this dir, so a
 *  compromised page can't point a clipboard or Keynote command at
 *  another app's temp file (BUG-REPORT #1). The shell creates the dir;
 *  the page only ever asks for its path. */
export const appTempDir = () => invoke<string>("get_app_temp_dir");

// ── Files ──────────────────────────────────────────────────────────────

export const readText = (path: string) => invoke<string>("read_text", { path });

/** An image picker for a linked figure panel (seq 725): the native
 *  dialog, so the panel gets a path to store, not just bytes. Null when
 *  the user cancels (or on the web, where there is no path to link). */
export async function pickImageFile(title: string) {
  if (!isNative) return null;
  const path = await dialogGate.runDialog("pickImageFile", () =>
    open({
      title,
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "tif", "tiff"] }],
    }),
  );
  return typeof path === "string" ? path : null;
}

/** A Word/PowerPoint picker for File ▸ Update Graphs in Word/PowerPoint…
 *  (sweep 173 B1): the native dialog, so the relink gets a path to read
 *  and write back. Null when the user cancels (or on the web). */
export async function pickOfficeFile(title: string) {
  if (!isNative) return null;
  const path = await dialogGate.runDialog("pickOfficeFile", () =>
    open({
      title,
      multiple: false,
      filters: [{ name: "Word / PowerPoint", extensions: ["docx", "pptx"] }],
    }),
  );
  return typeof path === "string" ? path : null;
}

/** A project-file picker for Compare with Project File… (sweep 173
 *  B1): the native dialog, filtered to `.hlx` — the only format that
 *  diffs sheet by sheet. Null when the user cancels (or on the web,
 *  where there is no path to read). */
export async function pickProjectFile(title: string) {
  if (!isNative) return null;
  const path = await dialogGate.runDialog("pickProjectFile", () =>
    open({
      title,
      multiple: false,
      filters: [{ name: "Titer Project", extensions: ["hlx"] }],
    }),
  );
  return typeof path === "string" ? path : null;
}

/** A linked figure image's bytes, base64 (`read_image_bytes` in the
 *  shell: image extensions only, capped like every other read). The
 *  shell enforces the containment boundary: a read is allowed only for
 *  a target inside the project folder, or an absolute target the user
 *  picked in Titer (`approvedAbsolute`, stamped at Link/Locate time) —
 *  a project-supplied path alone never authorizes the read. */
export const readImageBytes = (
  path: string,
  context?: { projectPath?: string | null; approvedAbsolute?: boolean },
) =>
  invoke<string>("read_image_bytes", {
    path,
    projectPath: context?.projectPath ?? null,
    approvedAbsolute: context?.approvedAbsolute ?? false,
  });

/** The shell process's working directory (`app_current_dir`): relative
 *  MCP/script save targets resolve against it — the same directory the
 *  native writer would place a relative path in. */
export const currentDir = () => invoke<string>("app_current_dir");

/** The project-file size policy, mirrored in the shell
 *  (`MAX_PROJECT_READ_BYTES` in file_io.rs): a saved `.hlx` must stay
 *  reopenable, so the write path refuses text past the read cap
 *  BEFORE reporting a successful save instead of stranding the file. */
export const MAX_PROJECT_FILE_BYTES = 512 * 1024 * 1024;

/** Create an export folder (and its parents) before a batch writes into
 *  it: the bulk dialogs default to a `<project-stem> Exports` folder that
 *  may not exist yet, and `write_file` does not create parents (sweep 139). */
export const createExportDir = (path: string) => invoke<void>("create_export_dir", { path });

/** Atomic write (temp file + rename). Bytes go as a raw body, not JSON. */
export function writeFile(path: string, data: string | Uint8Array) {
  if (
    typeof data === "string" &&
    /\.(hlx|pzt|pzm)$/i.test(path) &&
    new Blob([data]).size > MAX_PROJECT_FILE_BYTES
  ) {
    throw new Error(
      `“${path}” is over the ${MAX_PROJECT_FILE_BYTES}-byte limit for a project file — it would save but never reopen. Split the project or remove embedded pictures/data, then save again.`,
    );
  }
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return invoke("write_file", bytes, { headers: { path: encodeURIComponent(path) } });
}

/** Runs the Keynote handoff in the shell (`send_to_keynote` in
 *  main.rs): the shell builds the AppleScript itself from these values —
 *  the page never hands it a script string — Keynote makes the
 *  presentation and saves the .key at `path`. The shell deletes the temp
 *  PNG once osascript finishes; macOS-only — the shell refuses
 *  anywhere else. */
export const sendToKeynote = (pngPath: string, path: string, title: string, widthPt: number, heightPt: number) =>
  invoke<string>("send_to_keynote", { pngPath, path, title, widthPt, heightPt });

/** Hands a PNG to Keynote on macOS (seq 217): the PNG goes to a temp
 *  file in the app's own temp dir, and the shell builds the AppleScript
 *  for it and runs it in Keynote, which saves the real .key at `outPath`
 *  and stays open on it, as Prism leaves it. Returns the .key path.
 *  Throws on non-macOS — the menu hides the item there, and the MCP
 *  tool refuses the target there first. */
export async function handoffPngToKeynote(
  png: Uint8Array,
  title: string,
  outPath: string,
  widthPx: number,
  heightPx: number,
  dpi: number,
): Promise<string> {
  if (!isMacOs()) throw new Error("Send to Keynote needs macOS with Keynote installed.");
  // Size first (sweep 139): an invalid size used to throw only after
  // the temp PNG was staged, orphaning it — the shell deletes temps
  // only on the send path.
  const { widthPt, heightPt } = keynoteSizePoints(widthPx, heightPx, dpi);
  const tmp = await appTempDir();
  const pngPath = await join(tmp, `titer-keynote-${Date.now()}-${Math.random().toString(36).slice(2)}.png`);
  await writeFile(pngPath, png);
  return sendToKeynote(pngPath, outPath, title, widthPt, heightPt);
}

/** Hands several PNGs to Keynote on macOS (seq 217, Gallery
 *  multi-select send): each PNG goes to a temp file, and the shell
 *  builds one AppleScript for all of them (`send_images_to_keynote` in
 *  main.rs) — one slide per image — and runs it in Keynote, which
 *  saves the real .key at `outPath` and stays open on it. Returns the
 *  .key path. Throws on non-macOS. */
export interface KeynoteHandoffImage {
  png: Uint8Array;
  title: string;
  widthPx: number;
  heightPx: number;
  dpi: number;
}

export async function handoffPngsToKeynote(images: KeynoteHandoffImage[], outPath: string): Promise<string> {
  if (!isMacOs()) throw new Error("Send to Keynote needs macOS with Keynote installed.");
  if (images.length === 0) throw new Error("Send to Keynote needs at least one graph.");
  // Every size first (sweep 139): one bad image used to throw after
  // the earlier temps were staged, orphaning all of them.
  const sized = images.map((image) => ({
    ...image,
    ...keynoteSizePoints(image.widthPx, image.heightPx, image.dpi),
  }));
  const tmp = await appTempDir();
  const staged = await Promise.all(
    sized.map(async (image) => {
      const pngPath = await join(tmp, `titer-keynote-${Date.now()}-${Math.random().toString(36).slice(2)}.png`);
      await writeFile(pngPath, image.png);
      return { pngPath, title: image.title, widthPt: image.widthPt, heightPt: image.heightPt };
    }),
  );
  return invoke<string>("send_images_to_keynote", { images: staged, path: outPath });
}

/** Hands a PNG to the system clipboard on macOS (seq 296): the PNG goes
 *  to a temp file in the app's own temp dir, and the shell puts it on
 *  the pasteboard via osascript (`copy_png_to_clipboard` in main.rs) —
 *  the webview's `navigator.clipboard.write` refuses without a user
 *  gesture, and the MCP copy path has no gesture. The shell deletes the
 *  temp PNG and its script file once osascript finishes. Throws on
 *  non-macOS. */
export async function copyPngToClipboard(png: Uint8Array): Promise<void> {
  if (!isMacOs()) throw new Error("Copying a graph image to the clipboard needs macOS.");
  const tmp = await appTempDir();
  const pngPath = await join(tmp, `titer-clipboard-${Date.now()}-${Math.random().toString(36).slice(2)}.png`);
  await writeFile(pngPath, png);
  await invoke<void>("copy_png_to_clipboard", { pngPath });
}

/** Hands a vector PDF plus its PNG fallback to the system clipboard on
 *  macOS (seq 446, seq 457; BUG-REPORT #68/#75): both go to temp files
 *  in the app's own temp dir, and the shell puts them on the pasteboard
 *  as ONE multi-flavour item via JavaScript for Automation
 *  (`copy_pdf_to_clipboard` in main.rs) — the webview's
 *  `ClipboardItem.supports("application/pdf")` is false on Mac WebKit,
 *  so the web path can never write the PDF item. The shell deletes both
 *  temp files and its script file once osascript finishes. Throws on
 *  non-macOS. */
export async function copyPdfToClipboard(pdf: Uint8Array, png: Uint8Array): Promise<void> {
  if (!isMacOs()) throw new Error("Copying a vector PDF to the clipboard needs macOS.");
  const tmp = await appTempDir();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const pdfPath = await join(tmp, `titer-clipboard-${stamp}.pdf`);
  const pngPath = await join(tmp, `titer-clipboard-${stamp}.png`);
  await writeFile(pdfPath, pdf);
  await writeFile(pngPath, png);
  await invoke<void>("copy_pdf_to_clipboard", { pdfPath, pngPath });
}

/** Hands a table to the system clipboard as a real table (seq 430, Prism
 *  E3.5): the TSV text plus the HTML-table form, on ONE pasteboard item
 *  via JavaScript for Automation (`copy_table_to_clipboard` in main.rs) —
 *  the webview's `navigator.clipboard.write` refuses without a user
 *  gesture, and the MCP copy path has none, so the shell write is the
 *  only path that works there (same temp-file pattern as the PNG/PDF
 *  copies). Word and Excel paste the HTML form as a table; plain-text
 *  consumers take the TSV. Throws on non-macOS. */
export async function copyTableToClipboard(tsv: string, html: string): Promise<void> {
  if (!isMacOs()) throw new Error("Copying a table to the clipboard needs macOS.");
  const tmp = await appTempDir();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const tsvPath = await join(tmp, `titer-clipboard-${stamp}.tsv`);
  const htmlPath = await join(tmp, `titer-clipboard-${stamp}.html`);
  await writeFile(tsvPath, tsv);
  await writeFile(htmlPath, html);
  await invoke<void>("copy_table_to_clipboard", { tsvPath, htmlPath });
}

/** Reads the clipboard's text and HTML forms natively on macOS (seq 439):
 *  `pbpaste` for the plain text, `pbpaste -Prefer html` for the HTML table,
 *  `pbpaste -Prefer application/x-titer-cells` for the internal payload
 *  (bug 129) — `read_clipboard_formats` in main.rs. Paste Special's
 *  menu-bar entry carries no page activation, so the webview's
 *  `navigator.clipboard.read()` can never succeed from it — the shell read
 *  is the only path that works there. Returns null when the clipboard holds
 *  none of the three forms. Throws on non-macOS, where the caller falls
 *  back to the webview read. */
export async function readClipboardFormats(): Promise<{
  text: string;
  html: string | null;
  cells: string | null;
} | null> {
  if (!isMacOs()) throw new Error("Reading the clipboard this way needs macOS.");
  const clip = await invoke<{ text: string | null; html: string | null; cells: string | null }>(
    "read_clipboard_formats",
  );
  if (clip.text === null && clip.html === null && clip.cells === null) return null;
  return { text: clip.text ?? "", html: clip.html, cells: clip.cells };
}

/** My Palettes' file in Titer's data folder: its text ("" before the first), and a new one. */
export const readMyPalettes = () => invoke<string>("read_my_palettes");
export const writeMyPalettes = (text: string) => invoke("write_my_palettes", { text });

// ── Automatic backup (Plane seq 226, 1.8.0) ─────────────────────────────
// The separate-copy store in src-tauri/src/backup.rs: one `.hlx` snapshot
// per project, in Titer's data folder. The engine in
// src/store/use-document.ts calls these; nothing else should.

/** One backup, as the shell lists it. `saved_at_ms` is when the snapshot
 *  was written; `source_mtime_ms` is when the project file itself was last
 *  written (null for untitled and cloud projects). */
export interface BackupEntry {
  key: string;
  display_name: string;
  source_path: string | null;
  saved_at_ms: number;
  source_mtime_ms: number | null;
  size_bytes: number;
}

/** Writes (or overwrites) this project's backup snapshot. `bytes` is the
 *  `.hlx` serialization of the current project, sent as a raw body (like
 *  `writeFile`): as a base64 JSON string a 500k-row snapshot paid ~0.5s of
 *  chunked `fromCharCode` encoding plus the shell's decode on every save. */
export const backupWrite = (identity: string, displayName: string, sourcePath: string | null, bytes: Uint8Array) =>
  invoke<BackupEntry>("backup_write", bytes, {
    headers: {
      identity: encodeURIComponent(identity),
      display_name: encodeURIComponent(displayName),
      source_path: encodeURIComponent(sourcePath ?? ""),
    },
  });
/** The backups on disk, newest first (stale and incomplete ones pruned). */
export const backupList = () => invoke<BackupEntry[]>("backup_list");
/** The backup for one project identity, if it has one within the keep. */
export const backupStatus = (identity: string) => invoke<BackupEntry | null>("backup_status", { identity });
/** One backup's snapshot bytes, as base64, for restoring. */
export const backupRead = (key: string) => invoke<string>("backup_read", { key });
/** Deletes a project's backup. Missing is fine. */
export const backupDelete = (key: string) => invoke<void>("backup_delete", { key });

// ── AI connections (v3 Phase 1: the in-process MCP server) ─────────────
// The server is off by default and starts only from Settings → AI
// connections. These are the app's own commands — no MCP tool can call
// them, so an agent can never change the safety settings (roadmap §3).

/** Whether the server is on, where it listens, and whether a token exists. */
export interface McpStatus {
  enabled: boolean;
  running: boolean;
  port: number | null;
  endpoint: string | null;
  has_token: boolean;
}

export const mcpStatus = () => invoke<McpStatus>("mcp_status");
export const mcpSetEnabled = (enabled: boolean) => invoke<McpStatus>("mcp_set_enabled", { enabled });

/** What connecting to Antigravity did: `connected` (entry written) or
 *  `already_connected` (the entry was already there — nothing touched). */
export interface McpAntigravityConnect {
  outcome: "connected" | "already_connected";
  command: string;
  config_path: string;
}

/** One-click Antigravity setup: turns the MCP server on (persisted opt-in)
 *  and writes the stdio `titer` entry into ~/.gemini/config/mcp_config.json.
 *  No token anywhere — the bridge reads it from Titer's own connection file. */
export const mcpConnectAntigravity = () => invoke<McpAntigravityConnect>("mcp_connect_antigravity");
/** Brings Antigravity forward (macOS) so the user can Refresh its MCP servers. */
export const mcpOpenAntigravity = () => invoke<void>("mcp_open_antigravity");
/** What connecting to ChatGPT did: `connected` (server turned on) or
 *  `already_connected` (the server was already on — nothing touched),
 *  plus the live endpoint for the paste-ready details and the Plugins
 *  page the dialog opens. No token here: the dialog fetches it through
 *  `mcpToken` when copying, like the existing copy actions. */
export interface McpChatGptConnect {
  outcome: "connected" | "already_connected";
  endpoint: string;
  plugins_url: string;
}
/** One-click ChatGPT setup: turns the MCP server on (persisted opt-in)
 *  and returns the live endpoint. ChatGPT has no local config file to
 *  write and no registration deep link, so the dialog still needs the
 *  user to paste the details into Add → Connect to a custom MCP — this
 *  only does the part Titer can do. */
export const mcpConnectChatGpt = () => invoke<McpChatGptConnect>("mcp_connect_chatgpt");
/** Opens ChatGPT's Plugins page — in the ChatGPT app when installed,
 *  else in the default browser. Returns where it opened. */
export const mcpOpenChatGpt = () => invoke<{ opened_in: "app" | "browser" }>("mcp_open_chatgpt");
/** The local bearer token, for Settings to show (never for an agent). */
export const mcpToken = () => invoke<string>("mcp_token");
/** Rotates the token; only while the server is stopped. */
export const mcpRegenerateToken = () => invoke<string>("mcp_regenerate_token");
/** The `claude mcp add …` command for Claude Code, for Settings to copy. */
export const mcpClaudeCodeCommand = () => invoke<string>("mcp_claude_code_command");
/** The Activity log's last lines (newest last). */
export const mcpActivity = (limit: number) => invoke<string[]>("mcp_activity", { limit });

/** One feedback report saved by `titer_send_feedback`, as Settings lists it. */
export interface FeedbackEntry {
  feedback_id: string;
  ts: number;
  kind: string;
  summary: string;
  details: string;
  context: {
    app_version?: string;
    os?: string;
    failed_tool?: string;
    project_file?: string;
    recent_activity?: { ts?: number; tool: string; ok?: boolean }[];
  };
}

/** The saved feedback entries (newest first). */
export const mcpFeedback = () => invoke<FeedbackEntry[]>("mcp_feedback");

/** One allowlist group as Settings shows it, with its current on/off state. */
export interface McpAllowlistGroup {
  id: string;
  label: string;
  description: string;
  tools: string[];
  enabled: boolean;
}

/** The tool-allowlist groups (contract §12) with their current on/off state. */
export const mcpAllowlist = () => invoke<McpAllowlistGroup[]>("mcp_allowlist");

/** Records the enabled allowlist groups (Settings → AI Connections).
 *  Takes effect immediately — connected AI apps get
 *  `notifications/tools/list_changed` and the Antigravity entry is
 *  re-applied; no reconnect needed. Returns the groups now in effect. */
export const mcpSetAllowlist = (groups: string[]) =>
  invoke<McpAllowlistGroup[]>("mcp_set_allowlist", { groups });

/** One chat-tool group as Settings shows it, with its current on/off
 *  state for the in-app AI chat (seq 683). The external-MCP allowlist
 *  groups above, with `flow` split for the chat into gating (`flow`)
 *  and the opt-in import/export group (`flow_files`), and a separate
 *  record: the chat's Tier 3/4 enablement lives in `chat-tools.json`,
 *  not the allowlist. */
export interface AiChatToolGroup {
  id: string;
  label: string;
  description: string;
  tools: string[];
  enabled: boolean;
}

/** The chat tool settings: the groups with their on/off state, and the
 *  default set the model always gets (Tier 1 reads + Tier 2 analysis
 *  runs) whether or not any group is on. */
export interface AiChatToolSettings {
  groups: AiChatToolGroup[];
  default_tools: string[];
}

/** The chat tool settings (Settings → AI Connections, seq 683). */
export const aiChatToolsSettings = () => invoke<AiChatToolSettings>("ai_chat_tools_settings");

/** Records the enabled chat-tool groups (Settings → AI Connections).
 *  Takes effect on the next chat turn: the loop reads the record live
 *  per turn. Returns the settings now in effect. */
export const aiChatToolsSetGroups = (groups: string[]) =>
  invoke<AiChatToolSettings>("ai_chat_tools_set_groups", { groups });

/** The user's feedback-sharing choice, if they have made one: `true` Share,
 *  `false` Don't share, `null` never asked (fresh install or upgrade — the
 *  first-run prompt shows). Lives in the app-data `mcp/` folder, so it
 *  survives restarts and the MCP server reads the same record. */
export const mcpFeedbackConsent = () => invoke<boolean | null>("mcp_feedback_consent");

/** Records the user's feedback-sharing choice (first-run prompt, or the
 *  Settings toggle). Returns the choice now in effect. */
export const mcpSetFeedbackConsent = (sharing: boolean) =>
  invoke<boolean | null>("mcp_set_feedback_consent", { sharing });

/** One captured error, as stored in the local error log (seq 452) and
 *  shown in Settings. `sent` says whether it went to the Titer team
 *  through the feedback channel (only when error-report sharing is on). */
export interface ErrorLogEntry {
  error_id: string;
  ts: number;
  kind: string;
  error_type: string;
  message: string;
  stack: string;
  action: string;
  app_version?: string;
  os?: string;
  sent: boolean;
  /** Local-only extended detail (user agent + location URL, #144) —
   *  stored in the local log, never sent to the feedback server. */
  extended?: string;
}

/** The saved error-log entries (newest first). */
export const mcpErrorLog = () => invoke<ErrorLogEntry[]>("mcp_error_log");

/** The user's error-report-sharing choice, if they have made one: `true`
 *  Share, `false` Don't share, `null` never asked. Separate record from
 *  feedback sharing — sharing feedback does not imply sharing error
 *  reports. Lives in the app-data `mcp/` folder beside the feedback
 *  consent record. */
export const mcpErrorLogConsent = () => invoke<boolean | null>("mcp_error_log_consent");

/** Records the user's error-report-sharing choice (first-run prompt, or
 *  the Settings toggle). Returns the choice now in effect. */
export const mcpSetErrorLogConsent = (sharing: boolean) =>
  invoke<boolean | null>("mcp_set_error_log_consent", { sharing });

/** Report one captured error to the shell: scrubbed, appended to the
 *  local rotating log, and — only when error-report sharing is on — sent
 *  through the feedback channel. Returns what happened to it. */
export const mcpLogError = (entry: {
  kind: string;
  error_type: string;
  message: string;
  stack: string;
  action: string;
  /** Local-only extended detail (#144) — stored in the local log, never sent. */
  extended?: string;
}) =>
  invoke<{ error_id: string; received: boolean; sent: boolean; sharing: string }>("mcp_log_error", entry);

/** Send unsent error-log entries (e.g. from a previous run's crash) now
 *  that the app is up — only when error-report sharing is on, a few at a
 *  time. Returns how many were considered, sent, deduplicated (an
 *  identical error already reached the team), and left failed. */
export const mcpFlushErrorLog = () =>
  invoke<{ flushed: number; sent: number; duplicates: number; failed: number; sharing: string }>("mcp_flush_error_log");

/** This window's project, for the MCP server to serve. Published on every
 *  revision change (debounced, see store/mcp-publish.ts). A no-op where
 *  there is no native shell (web preview, tests). */
export function mcpPublishSnapshot(snapshot: unknown) {
  if (!isNative) return Promise.resolve();
  return invoke("mcp_publish_snapshot", { snapshot });
}

/** An analysis outcome computed in-session, for `titer_read_results`. */
export function mcpPublishResult(analysisId: string, outcome: unknown) {
  if (!isNative) return Promise.resolve();
  return invoke("mcp_publish_result", { analysisId, outcome });
}

/** Withdraw a just-published outcome that turned stale/frozen during
 *  the publish await (sweep 129 M3): Rust drops the session entry only
 *  when it still holds exactly this outcome, so a fresher publish from
 *  another run is never withdrawn by mistake. */
export function mcpWithdrawResult(analysisId: string, outcome: unknown) {
  if (!isNative) return Promise.resolve();
  return invoke("mcp_withdraw_result", { analysisId, outcome });
}

// ── Job queue (L0, GAP-1: the Rust→frontend dispatch channel) ───────────
// Rust enqueues a job and wakes this window with an `mcp-run-job` event;
// the dispatcher (src/store/mcp-dispatch.ts) claims it with `mcp_take_jobs`
// and reports completion with `mcp_complete_job`.

/** A dispatch job, as the Rust queue hands it to this window. */
export interface McpJob {
  job_id: string;
  project_id: string;
  action: string;
  args: unknown;
  status: string;
}

/** This window's queued jobs it has never been handed (the single claim
 *  path — a job is dispatched once, ever). A no-op outside the app. */
export function mcpTakeJobs(): Promise<McpJob[]> {
  if (!isNative) return Promise.resolve([]);
  return invoke<McpJob[]>("mcp_take_jobs");
}

/** Report a job's completion, from the window that ran it: `result` is the
 *  outcome (`run-analysis`: the `AnalysisResult`), `created` what the job
 *  created, if any. A no-op outside the app. */
export function mcpCompleteJob(
  jobId: string,
  status: "done" | "error",
  result?: unknown,
  error?: string,
  created?: unknown,
) {
  if (!isNative) return Promise.resolve();
  return invoke("mcp_complete_job", {
    jobId,
    status,
    result: result ?? null,
    error: error ?? null,
    created: created ?? null,
  });
}

/** Calls `handler` with a job id whenever Rust wakes this window about a
 *  queued job — the dispatcher then claims it with `mcpTakeJobs`. No-op
 *  outside the app. Returns the unlisten function. */
export async function onMcpRunJob(handler: (jobId: string) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string>("mcp-run-job", ({ payload }) => handler(payload));
}

/** Calls `handler` with a job id when Rust cancels a job this window is
 *  running — the dispatcher stops that job's execution (`cancel_r` for a
 *  run-analysis job). No-op outside the app. Returns the unlisten function. */
export async function onMcpCancelJob(handler: (jobId: string) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string>("mcp-cancel-job", ({ payload }) => handler(payload));
}

// ── R engine ───────────────────────────────────────────────────────────
// One R for the whole app, in the hidden "engine" window. The native shell
// passes each request there and its answer back (see main.rs, `REngine`).

/** From a project window: runs R code in the engine. Binary vector
 *  payloads the code references (stats/binary-vectors.ts) travel with
 *  it; the engine writes them resident before evaluating. */
export function evalR(code: string, vectors?: BinVectorPayload[]): Promise<RVector> {
  return invoke<RVector>("eval_r", { code, vectors: vectors?.length ? vectors : null }).catch(
    (err: unknown) => {
      throw new Error(String(err));
    },
  );
}

/** From a project window: stop this window's own R work in the engine, if
 *  any is. The shell drops only this window's waiting requests and tells
 *  the engine window which ones, so a queued evaluation is dequeued
 *  without touching R — another window's in-flight install is left alone
 *  (FL-F14). From the engine window (its stuck-engine recovery) it drops
 *  every waiting request instead. Best effort, never throws. */
export async function cancelR(): Promise<void> {
  if (!isNative) return;
  try {
    await invoke("cancel_r");
  } catch {
    // Best effort: the caller's watchdog rejects with the timeout/cancel
    // error either way.
  }
}

/** De-duplicates engine request ids within one engine page: the shell can
 *  re-send an id `r_ready` already sent directly (CC-m6) — this page runs
 *  it once. A fresh page starts with an empty set, so a genuine restart's
 *  re-send still runs. Returns whether this id is new (run it) or a repeat
 *  (drop it). */
export function createEvalDedupe() {
  const seen = new Set<number>();
  return (id: number): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };
}

/** In the engine window: answers every request with `evaluate`, one at a
 *  time, in arrival order — the app's explicit FIFO (M17: webR serializes
 *  internally too, but that queue is invisible; this one publishes its
 *  state on "r-queue" so project windows can show a queue position instead
 *  of bare "Running…"). A request cancelled by its window is dequeued
 *  (FL-F14), so a queued check's cancel never touches the running
 *  evaluation; a request whose caller gave up some other way still runs
 *  once when it reaches the front — the shell discards its late result —
 *  so a cancelled caller never wedges the queue. */
export async function serveR(
  evaluate: (code: string, vectors?: BinVectorPayload[], signal?: AbortSignal) => Promise<RVector>,
) {
  // The engine (re)started: until it says it is ready, no request may be
  // sent straight to it (R3-03). The shell clears its `ready` flag here,
  // so a request arriving between this window's listeners attaching and
  // `r_ready` is queued once and re-sent once — never emitted twice.
  await invoke("r_starting");
  const dedupeEval = createEvalDedupe();
  const queue = createEvalQueue((snapshot) => {
    setRQueueSnapshot(snapshot);
    // Best effort: project windows listen for "r-queue" and show the depth.
    void getCurrentWebviewWindow().emit("r-queue", snapshot).catch(() => {});
  });
  await getCurrentWebviewWindow().listen<[number, string, BinVectorPayload[] | null]>(
    "r-eval",
    ({ payload: [id, code, vectors] }) => {
      // The shell can re-send an id `r_ready` already sent directly (CC-m6):
      // this page runs each id once, so the re-send is dropped here. A fresh
      // page starts with an empty set, so a genuine restart's re-send — the
      // old page's evaluations are dead with it — still runs.
      if (!dedupeEval(id)) return;
      queue
        .enqueue((signal) => evaluate(code, vectors ?? undefined, signal), id)
        .then(
          (values) => invoke("r_result", { id, values }),
          (err: unknown) =>
            invoke("r_result", { id, error: err instanceof Error ? err.message : String(err) }),
        );
    },
  );
  // A project window cancelled its own requests (its watchdog fired, or
  // the user hit Cancel): the shell dropped them and sends their ids.
  // Dequeue the ones still waiting — without touching R — and interrupt R
  // only if the evaluation now running is one of them. A queued cancel
  // used to clear every window's waiting requests and restart the engine,
  // killing another window's in-flight install (FL-F14).
  await getCurrentWebviewWindow().listen<number[]>("r-cancel", ({ payload: ids }) => {
    if (queue.cancel(ids).runningCancelled) {
      // A bare interrupt is a no-op on Tauri's PostMessage channel, so it
      // alone would leave the engine wedged until the 5-minute watchdog
      // budget ran out (R3-03): abort this window's live evaluations too,
      // which starts their watchdog's 5-second grace — if R is still stuck
      // after it, the engine is abandoned and reloaded (onEngineStuck).
      // The queue runs one evaluation at a time, and `runningCancelled`
      // means that one is the canceller's, so no other window's work is
      // touched.
      interruptR();
      cancelActiveEvals();
    }
  });
  // The engine window itself asked R to stop (its stuck-engine recovery,
  // before the reload): interrupt this window's R, and abort its live
  // evaluations so the watchdog's grace / reload escalation runs even
  // where the interrupt itself is a no-op (R3-03).
  await getCurrentWebviewWindow().listen("r-interrupt", () => {
    interruptR();
    cancelActiveEvals();
  });
  await invoke("r_ready");
}

/** In a project window: keeps this window's copy of the R queue's state
 *  current (the engine window publishes "r-queue" whenever it changes).
 *  No-op outside the app (tests, `npm run web`) — the snapshot stays null
 *  there. Returns the unlisten function. */
export async function onRQueue() {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<RQueueSnapshot>("r-queue", ({ payload }) => setRQueueSnapshot(payload));
}

/** In a project window: the engine window (re)started, so its R is fresh
 *  with an empty VFS — this window's installed-package states are void
 *  with it (R3-02). Clear them (`resetR`), or the next analysis would see
 *  its packages `ready`, skip the install, and fail with `there is no
 *  package called '…'` in the fresh engine. The shell broadcasts
 *  "r-reset" from `r_ready` (main.rs) on every engine start, including
 *  the first boot (when there is nothing to clear). No-op outside the app.
 *  Returns the unlisten function. */
export async function onEngineReset() {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen("r-reset", () => resetR());
}

/** In the engine window: publish the R boot status to every project window
 *  (CC-m7). A failed boot is no longer silent: project windows show it in
 *  the analysis view instead of leaving the user to discover it on the
 *  first analysis. No-op outside the app. */
export function publishEngineBootStatus(status: EngineBootStatus) {
  if (!isNative) return;
  void getCurrentWebviewWindow().emit("r-boot-status", status).catch(() => {});
}

/** In the engine window: answer a project window asking for the current
 *  boot status (a window opened after the boot missed the publish).
 *  No-op outside the app. Returns the unlisten function. */
export async function onEngineBootStatusRequest(handler: () => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen("r-boot-status-request", handler);
}

/** In a project window: keep this window's copy of the R engine's boot
 *  status current (the engine window publishes "r-boot-status" whenever it
 *  changes). The listen attaches before asking, so the answer cannot slip
 *  past it. No-op outside the app (tests, `npm run web`) — the status
 *  stays null there. Returns the unlisten function. */
export async function onEngineBootStatus(handler: (status: EngineBootStatus) => void) {
  if (!isNative) return () => {};
  const off = await getCurrentWebviewWindow().listen<EngineBootStatus>("r-boot-status", ({ payload }) =>
    handler(payload),
  );
  // Ask the engine window for its current status: a window opened after
  // the boot missed the publish, and a retry that finally booted must
  // clear a failure this window already showed.
  void getCurrentWebviewWindow().emit("r-boot-status-request").catch(() => {});
  return off;
}

// ── Window ─────────────────────────────────────────────────────────────

/** The window's title, and what the shell needs to know of its project: its file,
 *  its unsaved changes (the dot in the close button), and whether it is blank. */
export function setDocument(title: string, path: string | null, edited: boolean, blank: boolean) {
  if (!isNative) return;
  void invoke("set_document", { title, path, edited, blank });
}

/** Recent projects (newest first), also listed by macOS in the Dock icon's menu. */
export function setRecentDocuments(paths: string[]) {
  if (isNative) void invoke("set_recent_documents", { paths });
}

/** How long the page gets to go quiet before the window is destroyed (BUG-12). */
const CLOSE_QUIESCE_MS = 250;

/** Quiets the page before the window is destroyed (BUG-12): Titer 1.6.1 crashed on
 *  close (EXC_BAD_ACCESS in WebKit's RemoteLayerTreeDrawingAreaProxy::commitLayerTree)
 *  because the live, actively-committing WKWebView was destroyed in the same runloop
 *  turn as the close approval, while layer-tree commit IPC was still queued. Hiding
 *  the window detaches the display link — the commit pump behind both the Nov 17
 *  commitLayerTree crashes and the Nov 15 didRefreshDisplay crash; stopping loads
 *  and clearing the document stop content-change commits (timers, animations,
 *  ResizeObserver re-renders); the drain lets already-queued IPC dispatch while the
 *  drawing-area proxy still exists. The window is already hidden, so the close still
 *  feels instant. Best-effort throughout: a failure here must never leave a window
 *  unclosable. Runs only once the save question is settled (see onCloseRequested). */
async function quiesceBeforeClose(): Promise<void> {
  try {
    await win().hide();
  } catch {
    // A window that won't hide still closes; the drain below still helps.
  }
  try {
    window.stop();
  } catch {
    // Nothing was loading; nothing to stop.
  }
  try {
    document.body?.replaceChildren();
  } catch {
    // The document is already gone; nothing to clear.
  }
  await new Promise<void>((resolve) => setTimeout(resolve, CLOSE_QUIESCE_MS));
}

/** Run `canClose` whenever the window is about to close (red button, ⌘W, ⌘Q). A window
 *  that stays open while Titer quits stops the quitting. Once `canClose` says the
 *  window may go, the page is quieted first (quiesceBeforeClose, BUG-12) and only
 *  then is the window destroyed. */
export function onCloseRequested(canClose: () => Promise<boolean>) {
  if (!isNative) return () => {};
  const off = win().onCloseRequested(async (event) => {
    // Fail closed: a rejected save question (an IPC failure inside
    // canClose) must hold the window open, never destroy it unsaved —
    // without this catch the rejection settled the handler with no
    // preventDefault, and Tauri closed the window anyway.
    let allowed = false;
    try {
      allowed = await canClose();
    } catch {
      allowed = false;
    }
    if (allowed) {
      await quiesceBeforeClose();
      return;
    }
    event.preventDefault();
    void invoke("cancel_quit");
  });
  return () => void off.then((f) => f());
}

/** The accent color chosen in System Settings ▸ Appearance (#RRGGBB), or null. */
export const accentColor = () => (isNative ? invoke<string | null>("accent_color") : Promise.resolve(null));

/** The text on the clipboard, read for a command of Titer's own (a paste gets it with its
 *  event); in a browser, as it allows. */
export const clipboardText = () =>
  isNative ? invoke<string | null>("clipboard_text") : navigator.clipboard.readText().catch(() => null);

// One request at a time: two sent together may reach the shell in either order, and a
// wheel shown after it was taken away would spin for ever.
let spinner = Promise.resolve();

/** macOS's spinning wheel over this window, centered at `at` (x, y from its top left); null takes it away. */
export function setSpinner(at: [number, number] | null) {
  spinner = spinner.then(() => invoke<void>("set_spinner", { at })).catch(() => {});
}

/** Titer's GitHub page, its releases, the full releases list, the user
 *  guide, the Prism guides, the support pages, the Titer web site,
 *  the validation results page, Buy Me a Coffee, or Ollama's
 *  local-setup guide, in the default browser. */
export const openLink = (
  link:
    | "github"
    | "releases"
    | "releases-list"
    | "coffee"
    | "guide"
    | "curve-fitting"
    | "statistics"
    | "support"
    | "support-policies"
    | "discussions"
    | "site"
    | "validation"
    | "chatgpt-mcp-guide"
    | "ollama-setup"
    | "openai-api-key"
    | "anthropic-api-key"
    | "gemini-api-key"
    | "muse-api-key"
    | "openrouter-api-key"
    | "deepseek-api-key"
    | "qwen-api-key"
    | "kimi-api-key"
    | "glm-api-key"
    // Not a web link: macOS System Settings → Privacy & Security → Files
    // and Folders (seq 279). The shell opens that one fixed pane; on other
    // platforms it does nothing, and the recourse is only offered on macOS.
    | "macos-privacy-files-and-folders",
) => void invoke("open_link", { link });

/** The support mailbox (seq 453): opens the user's mail app addressed
 *  to smit@muse.ai, with the app version in the subject. The shell only
 *  ever opens that one fixed `mailto:` address. */
export const openSupportEmail = () => invoke<void>("open_support_email");

// ── AI sidebar chat ──────────────────────────────────────────────

export class TauriAiTransport implements AiChatTransport {
  async status(): Promise<OllamaStatus> {
    const raw = await invoke<{
      version: string;
      cloud_disabled: boolean;
      cloud_source: string;
    }>("ai_status");
    return { version: raw.version, cloudDisabled: raw.cloud_disabled, cloudSource: raw.cloud_source };
  }

  tags(): Promise<string[]> {
    return invoke<string[]>("ai_list_models");
  }

  show(_provider: "ollama-local", model: string): Promise<string[]> {
    return invoke<string[]>("ai_model_capabilities", { model });
  }

  async connectHosted(
    provider: HostedAiProviderId,
    apiKey: string,
    endpoint?: string,
    model?: string,
  ): Promise<HostedConnect> {
    const raw = await invoke<
      Omit<HostedConnect, "toolsModels" | "persisted"> & { tools_models: string[] | null; persisted?: boolean }
    >("ai_connect_hosted", { provider, apiKey, endpoint: endpoint ?? null, model: model ?? null });
    return {
      models: raw.models,
      endpoint: raw.endpoint,
      model: raw.model,
      toolsModels: raw.tools_models,
      persisted: raw.persisted !== false,
    };
  }

  async restoreHosted(): Promise<HostedRestore | null> {
    const result = await invoke<
      (Omit<HostedRestore, "allowHosted" | "toolsModels"> & { allow_hosted: boolean; tools_models: string[] | null }) | null
    >("ai_restore_hosted");
    if (result === null) return null;
    return {
      provider: result.provider,
      models: result.models,
      endpoint: result.endpoint,
      model: result.model,
      allowHosted: result.allow_hosted,
      toolsModels: result.tools_models,
    };
  }

  importLegacyKeychainKey(): Promise<{ imported: boolean; reason: string }> {
    return invoke<{ imported: boolean; reason: string }>("ai_import_legacy_keychain_key");
  }

  legacyKeychainCleanupPending(): Promise<boolean> {
    return invoke<boolean>("ai_legacy_keychain_cleanup_pending");
  }

  deleteLegacyKeychainKey(): Promise<boolean> {
    return invoke<boolean>("ai_delete_legacy_keychain_key");
  }

  setHostedConsent(allowed: boolean): Promise<boolean> {
    return invoke<boolean>("ai_set_hosted_consent", { allowHosted: allowed });
  }

  setHostedModel(model: string | null): Promise<boolean> {
    return invoke<boolean>("ai_set_hosted_model", { model });
  }

  disconnectHosted(provider: HostedAiProviderId): Promise<void> {
    return invoke<void>("ai_disconnect_hosted", { provider });
  }

  async listThreads(projectKey: string, provider: AiProviderId): Promise<AiChatThread[]> {
    return invoke<AiChatThread[]>("ai_chat_list_threads", { projectKey, provider });
  }

  async saveThread(thread: AiChatThread): Promise<boolean> {
    return invoke<boolean>("ai_chat_save_thread", { thread });
  }

  async deleteThread(id: string): Promise<boolean> {
    return invoke<boolean>("ai_chat_delete_thread", { id });
  }

  async chat(
    provider: AiProviderId,
    model: string,
    messages: ChatMessage[],
    events: ChatEvents,
    allowHosted = false,
    endpoint?: string,
    effort?: AiChatEffort,
  ): Promise<ChatHandle> {
    const requestId = crypto.randomUUID();
    const channel = new Channel<{
      content?: string;
      done: boolean;
      error?: string;
      cancelled: boolean;
      tool_call?: { id: string; name: string; summary: string };
      tool_result?: { id: string; ok: boolean; summary: string; detail?: string | null };
      tool_confirm?: { id: string; name: string; summary: string; args: string; timeout_secs?: number };
    }>();
    let finished = false;
    channel.onmessage = (chunk) => {
      if (finished) return;
      if (chunk.content) events.onChunk(chunk.content);
      if (chunk.tool_call) events.onToolCall(chunk.tool_call);
      if (chunk.tool_result) events.onToolResult(chunk.tool_result);
      if (chunk.tool_confirm) events.onToolConfirm(chunk.tool_confirm);
      // An error is terminal even if a chunk ever arrives without
      // `done` (seq 752): ignoring it would leave the turn hanging
      // with no error shown.
      if (!chunk.done && !chunk.error) return;
      finished = true;
      if (chunk.error) events.onError(chunk.error);
      else if (chunk.cancelled) events.onCancelled();
      else events.onDone();
    };
    await invoke("ai_chat_start", {
      provider,
      requestId,
      model,
      messages,
      allowHosted,
      endpoint: endpoint ?? null,
      effort: effort ?? null,
      onEvent: channel,
    });
    return {
      requestId,
      stop() {
        if (finished) return;
        finished = true;
        void invoke("ai_chat_stop", { requestId }).catch(() => undefined);
        events.onCancelled();
      },
      confirmTool(toolCallId: string, approved: boolean) {
        void invoke("ai_chat_tool_confirm", { requestId, toolCallId, approved }).catch(() => undefined);
      },
    };
  }
}

/** Sends one feedback report straight from the UI (seq 453) — the Help ▸
 *  Send Feedback dialog, no AI needed. Same local-first save and
 *  consent-gated server copy as `titer_send_feedback`. Returns the
 *  share result: `{ feedback_id, received, sent, ... }`. */
export const mcpSendFeedback = (kind: "bug" | "missing-feature" | "other", summary: string, details: string) =>
  invoke<{ feedback_id: string; received: boolean; sent: boolean; sharing?: string; note?: string; error?: string }>(
    "mcp_send_feedback",
    { kind, summary, details },
  );

/** Sends one SAVED feedback report to the team (seq 453) — Settings → AI
 *  Connections. No duplicate save; the server copy is consent-gated. */
export const mcpSendSavedFeedback = (feedbackId: string) =>
  invoke<{ feedback_id: string; received: boolean; sent: boolean; sharing?: string; note?: string; error?: string }>(
    "mcp_send_saved_feedback",
    { feedbackId },
  );

/** Opens a file in its default app (seq 451): the Import dialog's
 *  "Open File to Edit Data" / "Open File" buttons open the file being
 *  imported. The shell refuses a path that names no file. */
export const openFileInDefaultApp = (path: string) => invoke<void>("open_file", { path });

// ── Updates ──────────────────────────────────────────────────────────────
// The shell side lives in src-tauri/src/updater.rs.

/** Fetches the channel manifest through the shell's curl, not the
 *  webview's fetch: the webview enforces CORS and the channel host sends
 *  no Access-Control-Allow-Origin, so the in-page fetch failed fast while
 *  curl answered 200 (P0, Nov 19 2026). Returns the manifest body text. */
export const fetchChannelManifestText = (url: string) =>
  invoke<string>("fetch_channel_manifest", { url });

/** Downloads the update asset to a temp file and checks it against the
 *  channel manifest; the temp path. The shell resolves the artifact
 *  strictly from the channel manifest itself (Round 2 Issue 46) — the
 *  page passes no URL, hash, or size, so a compromised webview cannot
 *  point the updater at an arbitrary host. */
export const downloadUpdate = () => invoke<string>("download_update");

/** Verifies the downloaded asset's version stamp and stages the bundle
 *  swap. Resolves once the swap is staged; the caller then quits, and a
 *  helper swaps the bundle once this process has exited and opens the new
 *  app. */
export const applyUpdate = (path: string, version: string) =>
  invoke<string>("apply_update", { path, version });

/** This Mac's CPU architecture label (`arm64` / `x64` / `unknown`) from
 *  the shell's compile-time arch — authoritative where the webview user
 *  agent is not (WKWebView reports Intel on Apple Silicon). Lane B
 *  sends it in the manifest fetch and selects per-arch assets with it. */
export const hostArch = () => invoke<string>("update_host_arch");

/** The post-update clean-launch state from the shell (Lane B): whether
 *  a swap is awaiting its first confirmed-clean launch, how many
 *  launches have died before confirming, whether the previous bundle's
 *  backup still exists, and the version that was swapped in. */
export interface UpdatePendingState {
  pending: boolean;
  crashes: number;
  backupPresent: boolean;
  version: string | null;
}

export const updatePendingState = () => invoke<UpdatePendingState>("update_pending_state");

/** Confirms this launch reached interactive use: the shell deletes the
 *  pending marker, the crash counter, and — only now — the previous
 *  bundle's backup (kept since the swap exactly for this). Idempotent:
 *  a second window confirming after the first is a no-op. */
export const markCleanLaunch = () => invoke<void>("update_mark_clean_launch");

/** Discards only the pending markers (never the backup bundle): used
 *  when the backup is already gone, so the markers cannot linger into
 *  a false crash-loop dialog on a later launch. */
export const discardPendingUpdate = () => invoke<void>("update_discard_pending");

/** Rolls back to the backup bundle: the shell arms a helper that waits
 *  for this process to exit, swaps the backup back in, and reopens it.
 *  Resolves once armed; the caller then quits through the normal flow.
 *  Refuses loudly (deleting nothing) when no backup exists. */
export const rollbackUpdate = () => invoke<string>("rollback_update");

/** A crash-loop rollback prompt (Lane B): Titer died `crashes` launches
 *  in a row right after an update, before any launch was confirmed
 *  clean. Rolling back restores the previous version from the backup
 *  the swap kept; continuing keeps this version and removes that
 *  backup for good — the dialog says so, because that is the truth. */
export async function askToRollbackUpdate(version: string, crashes: number): Promise<boolean> {
  // Through the dialog gate like every sibling prompt (main's
  // seq-750 pin forbids a direct dialog call here; wording
  // and buttons unchanged.
  const answer = await showMessage(
    "askToRollbackUpdate",
    `Titer ${version} has closed ${crashes} times right after updating, before it finished starting up. The previous version is still here and can be put back. Rolling back quits this version and reopens the previous one. If you keep this version instead, the previous version's backup will be removed.`,
    {
      title: "This Update Keeps Crashing",
      kind: "warning",
      buttons: { ok: "Roll Back", cancel: "Keep This Version" },
    },
  );
  return answer === "Roll Back" || answer === "Ok";
}

/** Quits through the normal flow, as Titer ▸ Quit does: each project
 *  window asks about its unsaved changes first. */
export const quitApp = () => invoke("quit_app");

/** Closes every project window through the normal flow (seq 235): each
 *  asks about its unsaved changes first, a Cancel stops the sequence,
 *  and Titer itself stays open. */
export const closeAll = () => invoke("close_all");

/** Opens a URL in the default browser. Only provider authorize hosts are
 *  allowed (the shell refuses anything else) — used for OAuth sign-in, so
 *  the webview never sees credentials. */
export const managedExtension = () => isNative ? invoke<import("./marketplace/managed").ManagedBundle | null>("managed_extension") : Promise.resolve(null);
export const openPluginReview = (origin: string, reviewId: string) => invoke<void>("open_plugin_review", { origin, reviewId });
export const openUrl = (url: string) => invoke<void>("open_url", { url });

// ── Cloud storage (v2 item 75, Box first) ────────────────────────────────
// The page only ever sees account identity, listings, and file bytes — never
// a token. All errors arrive as `{ kind, ... }` (see src/lib/cloud.ts).
/** Connected accounts + whether Box has credentials saved (BYO) or a broker. */
export const cloudStatus = () => invoke<CloudStatus>("cloud_status");

/** Sets the persisted "Always use my own Box app" preference for Box
 *  sign-in (skips the Titer broker). */
export const cloudSetBoxPreferByo = (prefer_byo: boolean) =>
  invoke<void>("cloud_set_box_prefer_byo", { preferByo: prefer_byo });

/** Saves the user's own Box app credentials (client id + secret) to the OS
 *  keychain. They are validated at connect time, not here. */
export const cloudSaveBoxCredentials = (client_id: string, client_secret: string) =>
  invoke<void>("cloud_save_box_credentials", { clientId: client_id, clientSecret: client_secret });

/** The Box connect flow: opens Box sign-in in the system browser and waits
 *  for it (up to 5 minutes). Resolves with the connected account. */
export const cloudConnectBox = () => invoke<CloudAccount>("cloud_connect_box");

/** Disconnect: revokes server-side AND deletes the keychain entry. */
export const cloudDisconnect = (provider: ProviderId, account_id: string) =>
  invoke<void>("cloud_disconnect", { provider, accountId: account_id });

/** The entries of a remote folder (`"0"` is the Box root). */
export const cloudList = (provider: ProviderId, account_id: string, folder_id: string) =>
  invoke<RemoteEntry[]>("cloud_list", { provider, accountId: account_id, folderId: folder_id });

/** Downloads a remote file (and writes the local cache copy). */
export const cloudDownload = (provider: ProviderId, account_id: string, file_id: string) =>
  invoke<RemoteDownload>("cloud_download", { provider, accountId: account_id, fileId: file_id });

/** The cache copy of a remote file, for opening while offline. */
export const cloudReadCache = (provider: ProviderId, file_id: string, name: string) =>
  invoke<RemoteDownload>("cloud_read_cache", { provider, fileId: file_id, name });

/** Saves a new remote version, conditional on `expected_version` when
 *  given. `force` is the conflict dialog's explicit "overwrite anyway":
 *  without it, an upload with no known version is refused (conflict)
 *  instead of silently clobbering remote edits. Returns the new version. */
export const cloudUpload = (
  provider: ProviderId,
  account_id: string,
  file_id: string,
  name: string,
  base64: string,
  expected_version: string | null,
  force: boolean,
) =>
  invoke<RemoteVersion>("cloud_upload", {
    provider,
    accountId: account_id,
    fileId: file_id,
    name,
    base64,
    expectedVersion: expected_version,
    force,
  });

/** A new remote file in `folder_id` ("Save as a copy" lands here). */
export const cloudUploadNew = (
  provider: ProviderId,
  account_id: string,
  folder_id: string,
  name: string,
  base64: string,
) => invoke<RemoteEntry>("cloud_upload_new", { provider, accountId: account_id, folderId: folder_id, name, base64 });

export const cloudCreateFolder = (provider: ProviderId, account_id: string, parent_id: string, name: string) =>
  invoke<RemoteEntry>("cloud_create_folder", { provider, accountId: account_id, parentId: parent_id, name });

export const cloudMove = (
  provider: ProviderId,
  account_id: string,
  file_id: string,
  new_parent_id: string,
  is_folder: boolean,
) => invoke<RemoteEntry>("cloud_move", { provider, accountId: account_id, fileId: file_id, newParentId: new_parent_id, isFolder: is_folder });

export const cloudMetadata = (provider: ProviderId, account_id: string, file_id: string) =>
  invoke<RemoteEntry>("cloud_metadata", { provider, accountId: account_id, fileId: file_id });

export const cloudRevisions = (provider: ProviderId, account_id: string, file_id: string) =>
  invoke<RemoteVersion[]>("cloud_revisions", { provider, accountId: account_id, fileId: file_id });

/** Calls `handler` now and whenever the window enters or leaves full screen. */
export function onFullscreenChange(handler: (fullscreen: boolean) => void) {
  if (!isNative) return () => {};
  const check = () => void win().isFullscreen().then(handler);
  check();
  const off = win().onResized(check);
  return () => void off.then((f) => f());
}

/** Calls `handler` now and whenever the window comes to the front or goes behind another. */
export function onFocusChange(handler: (focused: boolean) => void) {
  if (!isNative) return () => {};
  void win().isFocused().then(handler);
  const off = win().onFocusChanged(({ payload }) => handler(payload));
  return () => void off.then((f) => f());
}

export type Theme = "system" | "light" | "dark";

/** The appearance of every window. */
export function setTheme(theme: Theme) {
  if (isNative) void setAppTheme(theme === "system" ? null : theme);
}

// ── Projects ───────────────────────────────────────────────────────────
// Each project has its own window. The shell knows which window holds which
// file, so it decides where a project opens (see main.rs, `Projects`).

/** A project file for a window to open; `untitled`: as a new document, like the sample. */
export type Opening = { path: string; untitled: boolean };

/** Why projects didn't open: a file that is gone (moved or deleted since), or a window that
 *  couldn't be made. */
export type OpenFailure = { kind: "gone"; path: string } | { kind: "failed"; message: string };

/** Opens projects: in their window if they're open, in this one if it's blank, else in new
 *  ones. Rejects with an `OpenFailure`; a file gone opens nothing. */
export const openProjects = (paths: string[]) => invoke("open_projects", { paths });

/** True for the first window that asks in this launch: the one that checks for updates. */
export const firstLaunchCheck = () => (isNative ? invoke<boolean>("first_launch_check") : Promise.resolve(false));

/** True for the first window that asks in this launch: the one that runs the rollback watch. Its OWN call in the shell, independent of `firstLaunchCheck` above — the two used to share one per-process token, the daily update check always asked first at module load and took it, and the watcher then saw "not first" on every launch and never confirmed a clean launch or offered a crash-loop rollback. */
export const firstLaunchCheckForRollback = () => (isNative ? invoke<boolean>("first_launch_check_for_rollback") : Promise.resolve(false));

/** The sample project, which ships inside the app, as a new document. */
export const openSample = () => invoke("open_sample");

/** A new window with a new project. The shell stamps it (seq 167 B1), so
 *  its Welcome dialog auto-shows like a first window's. */
export const newProject = () => invoke("new_project");

/** Whether this window was made by File ▸ New Project / New Window (seq 167
 *  B1): the shell stamps such a window, and the Welcome dialog auto-shows
 *  over its fresh project — like a first window. Once taken, the stamp is
 *  gone; a window the shell never stamped answers false. */
export const takeNewProjectWindow = () =>
  isNative ? invoke<boolean>("take_new_project_window") : Promise.resolve(false);

/** File ▸ Open…: the Open panel, then the chosen project opens as `openProjects` decides. */
export const chooseProject = () => invoke("choose_project");

/** File ▸ Import Prism File…: the Open panel for a Prism file (`.pzfx` or `.prism`).
 *  Non-blocking: the invoke returns at once, and the shell emits
 *  "prism-file-picked" with the path, or null on Cancel, once the user
 *  picks. A blocking picker here deadlocked the app (Nov 9, macOS +
 *  Linux): it parked the main thread while the panel needed that thread
 *  to process clicks. `folder` is the panel's starting folder (seq 225
 *  remainder L14): the projects folder when one is set, else the system's. */
export const choosePrismFile = (folder?: string) => invoke("choose_prism_file", { folder: folder ?? null });

/** Calls `handler` once with the path picked in the Import Prism File
 *  panel, or null if the user cancelled. Await it before opening the
 *  panel so the pick is never missed; it returns the unlisten function. */
export async function onPrismFilePicked(handler: (path: string | null) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string | null>("prism-file-picked", ({ payload }) => handler(payload));
}

/** File ▸ Import Data File…: the Open panel for a data file (`.csv`,
 *  `.tsv`, `.txt`, `.dat`, `.prn` or `.xlsx`). Non-blocking: the invoke returns at once,
 *  and the shell emits "data-file-picked" with the path, or null on Cancel,
 *  once the user picks. A blocking picker here deadlocked the app (Nov 9,
 *  macOS + Linux): it parked the main thread while the panel needed that
 *  thread to process clicks. `folder` is the panel's starting folder (seq
 *  225 remainder L14): the imports folder when one is set, else the system's. */
export const chooseDataFile = (folder?: string) => invoke("choose_data_file", { folder: folder ?? null });

/** Calls `handler` once with the path picked in the Import Data File
 *  panel, or null if the user cancelled. Await it before opening the
 *  panel so the pick is never missed; it returns the unlisten function. */
export async function onDataFilePicked(handler: (path: string | null) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string | null>("data-file-picked", ({ payload }) => handler(payload));
}

/** File ▸ Import FCS File…: the Open panel for a flow-cytometry `.fcs`
 *  file. Non-blocking, like chooseDataFile. */
export const chooseFcsFile = (folder?: string) => invoke("choose_fcs_file", { folder: folder ?? null });

/** Calls `handler` once with the path picked in the Import FCS File
 *  panel, or null if the user cancelled. */
export async function onFcsFilePicked(handler: (path: string | null) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string | null>("fcs-file-picked", ({ payload }) => handler(payload));
}

/** File ▸ Import FlowJo Workspace…: the Open panel for a FlowJo `.wsp`
 *  workspace file. Non-blocking, like chooseFcsFile. */
export const chooseWspFile = (folder?: string) => invoke("choose_wsp_file", { folder: folder ?? null });

/** Calls `handler` once with the path picked in the Import FlowJo
 *  Workspace panel, or null if the user cancelled. */
export async function onWspFilePicked(handler: (path: string | null) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string | null>("wsp-file-picked", ({ payload }) => handler(payload));
}

/** A data file's (`.csv`, `.tsv`, `.txt`, `.dat`, `.prn`) text, for import. */
export const readDataText = (path: string) => invoke<string>("read_data_text", { path });

/** Raw workbook, CSV or Office-document bytes. Release imports hash the exact CSV bytes
 *  before decoding, including any byte-order mark. */
export async function readDataBytes(path: string): Promise<Uint8Array> {
  const base64 = await invoke<string>("read_data_bytes", { path });
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** An exported figure file's bytes for print-preflight inspection
 *  (`.pdf`/`.eps`/`.tif`/`.tiff` only — sweep 176 D2: the dedicated
 *  native reader, since `read_data_bytes` refuses those formats). */
export async function readPreflightBytes(path: string): Promise<Uint8Array> {
  const base64 = await invoke<string>("read_preflight_bytes", { path });
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** A linked-paste source file's contents (Prism 11, seq 168): bytes for an
 *  `.xlsx` workbook, text for a delimited file. */
export async function readLinkedSource(sourcePath: string, kind: "csv" | "xlsx"): Promise<string | Uint8Array> {
  return kind === "xlsx" ? readDataBytes(sourcePath) : readDataText(sourcePath);
}

/** Linked paste (Prism 11, seq 168): after picking a source file, ask
 *  whether the link updates itself when the file changes (Prism's
 *  "Automatically update" checkbox, checked by default), updates by hand,
 *  or cancels the paste. In the web build there is no three-way prompt,
 *  so Cancel is not offered — the paste goes ahead by hand. */
export async function askPasteLink(sourceName: string): Promise<"auto" | "manual" | "cancel"> {
  if (!isNative)
    return (await dialogGate.runDialog("askPasteLink", async () =>
      window.confirm(`Update “${sourceName}” automatically when the file changes?`),
    ))
      ? "auto"
      : "manual";
  const answer = await showMessage("askPasteLink", `“${sourceName}” will stay linked to this table.`, {
    title: "Paste Link",
    kind: "info",
    buttons: { yes: "Update Automatically", no: "Update By Hand", cancel: "Cancel" },
  });
  if (answer === "Update Automatically" || answer === "Yes") return "auto";
  if (answer === "Update By Hand" || answer === "No") return "manual";
  return "cancel";
}

/** Analysis ▸ Apply Method…: the Open panel for a method file (`.pzm`).
 *  Non-blocking, like `choosePrismFile`: the invoke returns at once, and the
 *  shell emits "method-file-picked" with the path, or null on Cancel, once
 *  the user picks. */
export const chooseMethodFile = () => invoke("choose_method_file");

/** Calls `handler` once with the path picked in the Apply Method panel, or
 *  null if the user cancelled. Await it before opening the panel so the pick
 *  is never missed; it returns the unlisten function. */
export async function onMethodFilePicked(handler: (path: string | null) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string | null>("method-file-picked", ({ payload }) => handler(payload));
}

/** File ▸ Merge…: the Open panel for a project file (`.hlx`, `.pzt`,
 *  `.prism`, `.pzfx` or `.pzf`) to merge into this project. Non-blocking, like
 *  `choosePrismFile`: the invoke returns at once, and the shell emits
 *  "merge-file-picked" with the path, or null on Cancel, once the user
 *  picks. A blocking picker here deadlocked the app (Nov 9, macOS +
 *  Linux): it parked the main thread while the panel needed that thread
 *  to process clicks. */
export const chooseMergeFile = () => invoke("choose_merge_file");

/** Calls `handler` once with the path picked in the Merge panel, or null
 *  if the user cancelled. Await it before opening the panel so the pick
 *  is never missed; it returns the unlisten function. */
export async function onMergeFilePicked(handler: (path: string | null) => void) {
  if (!isNative) return () => {};
  return getCurrentWebviewWindow().listen<string | null>("merge-file-picked", ({ payload }) => handler(payload));
}

/** A Prism `.pzfx` file's text, for import. */
export const readPrismText = (path: string) => invoke<string>("read_prism_text", { path });

/** A Prism `.prism` or `.pzf` file's bytes, for import — a `.prism` file is a ZIP
 *  and a `.pzf` file is binary, so text won't do for either. The shell returns base64; this decodes it. */
export async function readPrismBytes(path: string): Promise<Uint8Array> {
  const base64 = await invoke<string>("read_prism_bytes", { path });
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** In the engine window: calls `handler` when the last project window has closed. */
export function onNoWindows(handler: () => void) {
  if (!isNative) return () => {};
  const off = getCurrentWebviewWindow().listen("no-windows", handler);
  return () => void off.then((f) => f());
}

/** This window's label ("project-1", "project-2"…), or null outside the
 *  shell. The Welcome dialog auto-shows only on the first project window. */
export function windowLabel(): string | null {
  if (!isNative) return null;
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    return null;
  }
}

/** Calls `handler` with what this window should open: once its page is ready, and
 *  whenever the shell gives it more (⌘O, Open Recent, the Finder, the Dock). */
export function onOpening(handler: (opening: Opening) => void) {
  if (!isNative) return () => {};
  const take = () => invoke<Opening | null>("take_opening").then((opening) => opening && handler(opening));
  // Listening first: an opening given while this window takes the first is not lost.
  const off = getCurrentWebviewWindow().listen("opening", take);
  void off.then(take);
  return () => void off.then((f) => f());
}

/** Calls `handler` with the files dropped on the window. */
export function onDrop(handler: (paths: string[]) => void) {
  if (!isNative) return () => {};
  const off = getCurrentWebviewWindow().onDragDropEvent(({ payload }) => {
    if (payload.type === "drop") handler(payload.paths);
  });
  return () => void off.then((f) => f());
}

/** TITER-468: calls `handler` with a project the shell routes to this
 *  window as a new tab (File ▸ Open…, Open Recent, drag-drop, a Finder
 *  double-click) instead of a new window. The event carries the whole
 *  opening — `untitled` matters, so a template still opens as a new
 *  document instead of saving over itself — unlike `opening`, there is
 *  nothing to take. */
export function onOpenInTab(handler: (opening: Opening) => void) {
  if (!isNative) return () => {};
  const off = getCurrentWebviewWindow().listen<Opening>("open-in-tab", ({ payload }) => handler(payload));
  return () => void off.then((f) => f());
}

// ── Menus ──────────────────────────────────────────────────────────────

export type MenuItems = NonNullable<MenuOptions["items"]>;

// The menu bar is made once, then changed in place: macOS redraws it, a flash across the
// screen, only when the menus themselves are replaced, as when another window (or the
// engine) set its own, which it tells every window. A menu whose items keep their kinds
// and order gets its items' words, states and shortcuts set one by one; one whose items
// changed gets them anew. An item's action is found by its place at the moment it is
// chosen, so it is always the latest.
type Spec = {
  text?: string;
  item?: unknown;
  items?: Spec[];
  action?: () => void;
  enabled?: boolean;
  checked?: boolean;
  accelerator?: string;
};
type Live = { menu: Menu; specs: Spec[]; shown: boolean };
let live: Live | null = null;
const MENU_BAR = "menu-bar";
if (isNative)
  void listen<string>(MENU_BAR, ({ payload }) => {
    if (live && payload !== win().label) live.shown = false;
  });
const actions = new Map<string, () => void>();
// One menu bar is set at a time, in the order asked: an earlier one, slower, never ends up
// over a later one. Context menus wait their turn too: while one is open Tauri holds its
// menus' lock, so a menu bar changed then would wait on it forever (Helix hung).
let menuWork: Promise<void> = Promise.resolve();
const inTurn = (work: () => Promise<void>) => (menuWork = menuWork.then(work, work));

/** What can't change in place: its kind, its predefined item, its items' shapes. */
const shape = (s: Spec): string =>
  s.item !== undefined
    ? `item ${JSON.stringify(s.item)} ${s.text ?? ""}`
    : s.items
      ? `menu(${s.items.map(shape).join(",")})`
      : s.checked === undefined
        ? "text"
        : "check";
const sameShapes = (a: Spec[], b: Spec[]) => a.length === b.length && a.every((s, i) => shape(s) === shape(b[i]));

/** `items` as made, their actions found at `path` when chosen. */
const routed = (items: Spec[], path: string): Spec[] =>
  items.map((s, i) => {
    const at = `${path}/${i}`;
    if (s.items) return { ...s, items: routed(s.items, at) };
    return s.action ? { ...s, action: () => actions.get(at)?.() } : s;
  });
function keepActions(items: Spec[], path: string) {
  items.forEach((s, i) => {
    if (s.items) keepActions(s.items, `${path}/${i}`);
    else if (s.action) actions.set(`${path}/${i}`, s.action);
  });
}

/** Menu `menu`, showing `before`, made to show `after`. */
async function update(menu: Menu | Submenu, before: Spec[], after: Spec[], path: string) {
  if (!sameShapes(before, after)) {
    for (const old of await menu.items()) {
      await menu.remove(old);
      void old.close();
    }
    return menu.append(routed(after, path) as never);
  }
  const items = await menu.items();
  for (const [i, s] of after.entries()) {
    const was = before[i];
    const item = items[i] as Submenu & CheckMenuItem;
    if (s.item !== undefined) continue;
    if (s.text !== was.text) await item.setText(s.text ?? "");
    if ((s.enabled ?? true) !== (was.enabled ?? true)) await item.setEnabled(s.enabled ?? true);
    if (s.items) await update(item, was.items!, s.items, `${path}/${i}`);
    else {
      if (s.checked !== undefined && s.checked !== was.checked) await item.setChecked(s.checked);
      if (s.accelerator !== was.accelerator) await item.setAccelerator(s.accelerator ?? null);
    }
  }
}


/** One open project window, for the Window menu's list (seq 299). */
export type OpenProjectWindow = {
  label: string;
  /** The window's title — its project file's name, or "Untitled". */
  title: string;
  /** True for the window in front. */
  focused: boolean;
};

/** The Window menu's open-project list, in open order: the frontmost window
 *  is checkmarked; picking one focuses it. Empty when no project window is
 *  open — the section is then left out. */
export function windowMenuItems(windows: OpenProjectWindow[], focus: (label: string) => void): MenuItems {
  if (windows.length === 0) return [];
  return [
    { item: "Separator" } as const,
    ...windows.map((w) => ({
      text: w.title || "Untitled",
      checked: w.focused,
      action: () => focus(w.label),
    })),
  ];
}

/** A `project-N` label's N: the shell hands labels out in creation order,
 *  so sorting by it is open order. Anything else sorts first. */
const projectLabelIndex = (label: string) => {
  const n = Number(label.slice("project-".length));
  return Number.isInteger(n) ? n : -1;
};

/** The open project windows, in open order, with the frontmost one marked.
 *  The engine window is not a project window and is left out. No-op
 *  outside the app (tests, `npm run web`) — the list stays empty there. */
export async function openProjectWindows(): Promise<OpenProjectWindow[]> {
  if (!isNative) return [];
  const windows = (await getAllWebviewWindows())
    .filter((w) => w.label.startsWith("project-"))
    .sort((a, b) => projectLabelIndex(a.label) - projectLabelIndex(b.label));
  return Promise.all(
    windows.map(async (w) => ({
      label: w.label,
      // A window still being made has no title yet: it reads as Untitled.
      title: (await w.title().catch(() => "")) || "Untitled",
      focused: await w.isFocused().catch(() => false),
    })),
  );
}

/** Whether the Window menu carries the app's own open-project list (seq 396):
 *  on macOS AppKit appends its own working window list once the menu is the
 *  app's windows menu, and the app's entries there never focus their window
 *  (proven live Nov 23: the app's entries no-op while AppKit's focus) — so
 *  macOS leaves the list to AppKit and the menu has exactly one working
 *  entry per project, no duplicates. Other platforms keep the app's list:
 *  their only window switcher, and the windows-menu registration is a
 *  macOS-only no-op there. */
export function includeAppWindowList(isMacOs: boolean): boolean {
  return !isMacOs;
}

/** Installs the app's menu bar: `menus`, then Window (Minimize / Maximize /
 *  BringAllToFront, plus the open-project list from seq 299 — on Linux and
 *  Windows only; on macOS the list is AppKit's, seq 396) and Help, which
 *  macOS fills with its menu search. The bar is made once, then changed in
 *  place where its items keep their kinds and order (see `update`), so macOS
 *  doesn't redraw it — a flash across the screen — on every install. */
export function installMenuBar(menus: MenuItems, windowItems: MenuItems, helpItems: MenuItems): Promise<void> {
  // Seq 780: in the web fallback the bar renders as DOM (same specs,
  // same actions) instead of silently not existing.
  if (!isNative) {
    installFallbackMenuBar(menus, windowItems, helpItems);
    return Promise.resolve();
  }
  const install = async () => {
    try {
      await installMenuBarInner(menus, windowItems, helpItems);
    } catch (err) {
      // A failed install leaves the app on Tauri's default menu — no
      // custom menus, no "Check for Updates…" — and the callers fire
      // and forget (`void setMenuBar(…)`), so without this the failure
      // is silent in the engine window, which has no error capture.
      // The rejection still propagates: a project window's
      // unhandled-rejection capture logs it in the local error log.
      console.error(`[menu] installMenuBar failed in ${win().label}:`, err);
      // Seq 780: the items must not be lost with the native path — the
      // HTML fallback bar carries the same specs and actions. (Under
      // the Playwright fixtures' Tauri mock the native install always
      // throws, so the fallback is what those builds render.)
      installFallbackMenuBar(menus, windowItems, helpItems);
      throw err;
    }
  };
  return inTurn(install);
}

async function installMenuBarInner(menus: MenuItems, windowItems: MenuItems, helpItems: MenuItems): Promise<void> {
  // The open-project list (seq 299): every project window by file name,
  // frontmost checkmarked, picking one focuses it. The menu is rebuilt
  // whenever the window in front changes, so the list follows windows
  // opening and closing. On macOS the list is AppKit's, not the app's
  // (seq 396): the app's entries there never focus, and AppKit appends
  // its own working list anyway — building the app's too would duplicate
  // every project and leave dead entries in the menu.
  const open = includeAppWindowList(isMac) ? await openProjectWindows() : [];
  const specs: Spec[] = [
    ...(menus as Spec[]),
    {
      text: "Window",
      items: [
        ...(windowItems as Spec[]),
        ...(windowMenuItems(open, (label) => void WebviewWindow.getByLabel(label).then((w) => w?.setFocus())) as Spec[]),
      ],
    },
    { text: "Help", items: helpItems as Spec[] },
  ];
  actions.clear();
  keepActions(specs, "");
  const titles = (all: Spec[]) => all.map((s) => s.text).join("\n");
  if (live?.shown && titles(live.specs) === titles(specs)) {
    const menus = await live.menu.items();
    for (const [i, s] of specs.entries()) await update(menus[i] as Submenu, live.specs[i].items!, s.items!, `/${i}`);
    live.specs = specs;
    return;
  }
  const menu = await Menu.new({ items: routed(specs, "") as never });
  await menu.setAsAppMenu();
  const [windows, help] = (await menu.items()).slice(-2) as Submenu[];
  await windows.setAsWindowsMenuForNSApp();
  await help.setAsHelpMenuForNSApp();
  void live?.menu.close();
  live = { menu, specs, shown: true };
  void emit(MENU_BAR, win().label);
}

/** A menu item's picture: RGBA pixels, shown 18 points high (36 pixels on Retina). */
export type Picture = { rgba: Uint8Array; width: number; height: number };
type PictureItem = { text: string; icon: Picture; action: () => void };
type PopupItem = MenuItems[number] | PictureItem | { text: string; items: PopupItem[] };
const isPicture = (icon: unknown): icon is Picture =>
  typeof icon === "object" && icon !== null && (icon as Picture).rgba instanceof Uint8Array;

// macOS leaves 8 points more right of a menu's pictures than left of them (room for key
// equivalents): in a menu of pictures alone, each gets that much more on its left
// (16 pixels on Retina), so it shows centered.
const CENTERING = 16;

/** `picture` with `by` transparent pixels more on its left. */
function shifted({ rgba, width, height }: Picture, by: number): Picture {
  const wider = new Uint8Array((width + by) * height * 4);
  for (let y = 0; y < height; y++) {
    wider.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), (y * (width + by) + by) * 4);
  }
  return { rgba: wider, width: width + by, height };
}

/** Shows a native context menu at the pointer (the call returns once it has closed). An
 *  item may show a picture before its text, in a submenu too. With the click `event`,
 *  the menu pops up at the click's position in this window: on macOS a position-less
 *  popup takes muda's nil-view + mouse-location branch, which parked the main thread
 *  inside NSMenu's tracking loop and destroyed every window (QAB-1). The position is
 *  clamped to the visible viewport: a click's coordinates can arrive stale (below the
 *  fold after a scroll-into-view), and an anchor far off-screen parks the main thread
 *  the same way (BUG-2). */
// ── HTML menu fallback (seq 780) ────────────────────────────────────────
// Without Tauri (`npm run web`, the Playwright fixtures) the native menus
// do not exist, and popupMenu/installMenuBar used to return silently —
// every context-menu action (Rename, Paste Special, sidebar commands…)
// simply vanished. The fallback renders the same item specs as a real
// DOM menu: role=menu/menuitem, arrow-key navigation, Escape closes and
// returns focus to the invoker, and the returned promise resolves when
// the menu closes, exactly like the native popup. Native builds never
// reach this path (`isNative` guard at every entry).
type FallbackMenu = {
  el: HTMLDivElement;
  buttons: HTMLButtonElement[];
  invoker: Element | null;
  resolve: () => void;
  onOutside: (e: PointerEvent) => void;
  onKeys: (e: KeyboardEvent) => void;
  onResize: () => void;
};
let fallbackMenu: FallbackMenu | null = null;
let lastPointer = { x: 16, y: 16 };
if (!isNative && typeof window !== "undefined") {
  const track = (e: PointerEvent | MouseEvent) => {
    lastPointer = { x: e.clientX, y: e.clientY };
  };
  window.addEventListener("pointerdown", track, true);
  window.addEventListener("contextmenu", track, true);
}

const MENU_CSS = {
  el: "position:fixed;z-index:9999;min-width:210px;max-width:min(340px,92vw);max-height:min(70vh,calc(100vh - 16px));overflow-y:auto;background:var(--surface,#fcfcfc);color:var(--fg,#000);border:1px solid var(--color-separator,rgba(0,0,0,.15));border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.25);padding:4px;font:13px system-ui,sans-serif;",
  item: "display:flex;align-items:center;gap:16px;width:100%;text-align:left;padding:4px 8px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer;white-space:nowrap;",
  hint: "margin-left:auto;opacity:.55;font-size:12px;",
  sep: "border-top:1px solid var(--color-separator,rgba(0,0,0,.12));margin:4px 8px;",
};

function closeFallback(restoreFocus: boolean, resolveIt = true) {
  const menu = fallbackMenu;
  if (!menu) return;
  fallbackMenu = null;
  document.removeEventListener("pointerdown", menu.onOutside, true);
  document.removeEventListener("keydown", menu.onKeys, true);
  window.removeEventListener("resize", menu.onResize);
  menu.el.remove();
  if (restoreFocus && menu.invoker instanceof HTMLElement && menu.invoker.isConnected) menu.invoker.focus();
  if (resolveIt) menu.resolve();
}

/** Runs a predefined clipboard command (Low#228) for the fallback menus,
 *  where no OS editing command exists. Focus returns to the invoker first
 *  (the caller restored it): a bubbling copy/cut/paste ClipboardEvent lets
 *  the invoker's own handler build the payload (the grid's onCopy/onPaste),
 *  and execCommand covers plain text selections. Paste reads the clipboard
 *  text itself (a synthetic event carries none) and hands it over the same
 *  way; without clipboard-read permission it falls back to execCommand. */
function runPredefinedClipboard(kind: "Cut" | "Copy" | "Paste", invoker: Element | null) {
  const target = (invoker instanceof HTMLElement && invoker.isConnected ? invoker : document.activeElement) as Element | null;
  if (!target) return;
  if (kind === "Paste") {
    const pasteWith = (text: string | null) => {
      // Sweep 133: the clipboard read is async — by delivery the
      // invoker may be unmounted (tab closed, grid re-rendered) or
      // focus may have moved. Re-resolve the target now: a live
      // invoker wins, else the current focus; never dispatch into a
      // detached node (the paste vanished) and refocus the target so
      // the insertText fallback lands in it, not wherever focus went.
      const live =
        target instanceof HTMLElement && target.isConnected
          ? target
          : document.activeElement instanceof HTMLElement && document.activeElement.isConnected
            ? document.activeElement
            : null;
      if (!live) return;
      if (document.activeElement !== live && typeof live.focus === "function") live.focus();
      if (text === null) {
        document.execCommand("paste");
        return;
      }
      const ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "clipboardData", {
        value: {
          getData: (mime: string) => (mime === "text/plain" ? text : ""),
          setData: () => {},
          types: ["text/plain"],
          files: [],
          items: [],
        },
      });
      live.dispatchEvent(ev);
      // Sweep 132: a synthetic paste has no default insertion, so a
      // target that did not consume it (a plain text field, the grid
      // while editing — its onPaste returns early) got nothing.
      // Insert the text ourselves, as the browser's own paste would.
      if (!ev.defaultPrevented && text) document.execCommand("insertText", false, text);
    };
    if (navigator.clipboard?.readText) void navigator.clipboard.readText().then(pasteWith, () => pasteWith(null));
    else pasteWith(null);
    return;
  }
  // Sweep 132: the copy/cut event must CARRY a clipboardData the
  // handler can write into — a bare synthetic ClipboardEvent's is
  // null, so the grid's onCopy threw on setData before remembering
  // or clearing anything, and the unconditional execCommand then
  // copied/cut the focused input's own selection instead of the
  // cell range. Capture what the handler sets and write that
  // payload to the real clipboard; execCommand is only for a
  // target that left the event alone (a plain text selection).
  const captured = new Map<string, string>();
  // Sweep 133: handlers spell formats loosely ("Text/Plain",
  // "text/plain;charset=utf-8", legacy "Text") — normalize on the
  // way in and out, or the payload below reads as absent and the
  // copy silently does nothing.
  const normalizeMime = (mime: string): string => {
    const base = mime.trim().toLowerCase().split(";")[0].trim();
    return base === "text" ? "text/plain" : base === "url" ? "text/uri-list" : base;
  };
  const ev = new ClipboardEvent(kind.toLowerCase(), { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", {
    value: {
      getData: (mime: string) => captured.get(normalizeMime(mime)) ?? "",
      setData: (mime: string, data: string) => void captured.set(normalizeMime(mime), data),
      clearData: (mime?: string) => (mime ? captured.delete(normalizeMime(mime)) : captured.clear()),
      get types() {
        return [...captured.keys()];
      },
      files: [],
      items: [],
    },
  });
  target.dispatchEvent(ev);
  if (!ev.defaultPrevented && captured.size === 0) {
    document.execCommand(kind.toLowerCase());
    return;
  }
  const html = captured.get("text/html");
  // Sweep 133: a handler that set only text/html (or a custom
  // format) used to fall through silently — the user copied and got
  // nothing. Derive the plain leg from the html, else carry the
  // first custom payload as text so the copy is never a no-op.
  const text =
    captured.get("text/plain") ??
    (html !== undefined
      ? html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "")
      : [...captured.values()][0]);
  if (text === undefined) return;
  // A refused write (permission) leaves the handler's own record
  // (the grid's remembered cells) as the in-app paste source; an
  // execCommand here would overwrite the clipboard with the
  // focused input's selection, which is not what was copied. The
  // Promise.resolve() wrap keeps a synchronous ClipboardItem/write
  // throw from escaping into the menu's click handler, which still
  // has the menu promise to resolve.
  void Promise.resolve()
    .then(() =>
      html !== undefined && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write
        ? navigator.clipboard.write([
            new ClipboardItem({
              "text/plain": new Blob([text], { type: "text/plain" }),
              "text/html": new Blob([html], { type: "text/html" }),
            }),
          ])
        : navigator.clipboard?.writeText(text),
    )
    .catch(() => {});
}

/** The fallback popup at (x, y); resolves when it closes. Submenu items
 *  reopen it with their own items (the parent promise resolves after).
 *  `invoker` overrides the focus-restore target: a submenu passes the
 *  ORIGINAL invoker, captured before the parent menu closed (Low#230) —
 *  after removal, document.activeElement is whatever survived, not the
 *  element that opened the first menu. */
function openFallbackMenu(items: PopupItem[], at: { x: number; y: number }, invokerOverride?: Element | null): Promise<void> {
  return new Promise<void>((resolve) => {
    const invoker = invokerOverride ?? fallbackMenu?.invoker ?? document.activeElement;
    closeFallback(false);
    const el = document.createElement("div");
    el.setAttribute("role", "menu");
    // Focusable container: a menu with no enabled item (empty, separators
    // only, every item disabled) still needs a focus home, or keyboard
    // dismissal never reaches it (see onKeys below).
    el.tabIndex = -1;
    el.style.cssText = MENU_CSS.el;
    el.style.left = `${Math.max(0, Math.min(at.x, window.innerWidth - 230))}px`;
    el.style.top = `${Math.max(0, Math.min(at.y, window.innerHeight - 320))}px`;
    const buttons: HTMLButtonElement[] = [];
    let pictureCount = 0;
    const buttonFor = (item: PopupItem): HTMLButtonElement | null => {
      // Only `item: "Separator"` is a separator (Low#228): the predefined
      // clipboard commands Cut/Copy/Paste and the other predefined items
      // (Services, Hide, Quit…) are commands, not rules — they render as
      // labeled buttons (the clipboard three run their action; the rest
      // are inert in a web fallback and render disabled, named).
      const predefined = "item" in item && item.item !== undefined ? (item as { item: unknown }).item : undefined;
      if (predefined === "Separator") {
        const sep = document.createElement("div");
        sep.setAttribute("role", "separator");
        sep.style.cssText = MENU_CSS.sep;
        el.appendChild(sep);
        return null;
      }
      const clipboardKind =
        predefined === "Cut" || predefined === "Copy" || predefined === "Paste" ? predefined : null;
      const spec = item as { text?: string; action?: () => void; enabled?: boolean; checked?: boolean; accelerator?: string; items?: PopupItem[] };
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cssText = MENU_CSS.item;
      const checked = spec.checked !== undefined;
      btn.setAttribute("role", checked ? "menuitemcheckbox" : "menuitem");
      if (checked) btn.setAttribute("aria-checked", String(spec.checked === true));
      const submenu = Array.isArray(spec.items);
      if (submenu) btn.setAttribute("aria-haspopup", "menu");
      if (spec.enabled === false || (predefined !== undefined && !clipboardKind)) {
        btn.disabled = true;
        btn.setAttribute("aria-disabled", "true");
        btn.style.opacity = "0.45";
        btn.style.cursor = "default";
      }
      const [label, hint] = (spec.text ?? "").split("\t");
      // A picture-only choice (Low#229): render the picture itself and give
      // the button a distinguishing accessible name — an empty text span
      // names nothing, and every dash choice would announce identically.
      const icon = (item as { icon?: unknown }).icon;
      if (isPicture(icon)) {
        pictureCount++;
        const canvas = document.createElement("canvas");
        canvas.width = icon.width;
        canvas.height = icon.height;
        canvas.style.cssText = "height:18px;width:auto;flex:none;";
        canvas.setAttribute("aria-hidden", "true");
        try {
          canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(icon.rgba), icon.width, icon.height), 0, 0);
        } catch {
          // A picture that cannot be painted still leaves the named button.
        }
        btn.appendChild(canvas);
        if (!label) btn.setAttribute("aria-label", `Picture choice ${pictureCount}`);
      }
      const text = document.createElement("span");
      text.textContent = clipboardKind ?? (label || (predefined !== undefined && typeof predefined === "string" ? predefined : ""));
      btn.appendChild(text);
      const tail = document.createElement("span");
      tail.style.cssText = MENU_CSS.hint;
      tail.textContent = submenu ? "›" : (hint ?? spec.accelerator ?? "");
      btn.appendChild(tail);
      btn.addEventListener("mouseenter", () => {
        if (!btn.disabled) btn.style.background = "var(--color-control, rgba(0,0,0,.06))";
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = "transparent";
      });
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        const rect = btn.getBoundingClientRect();
        // Capture the ORIGINAL invoker before the parent menu closes
        // (Low#230): after removal the child would record whatever has
        // focus then, and its Escape would restore focus there instead
        // of to the element that opened this menu.
        const originalInvoker = fallbackMenu?.invoker ?? document.activeElement;
        // Detach without resolving: a submenu's promise resolves the
        // parent when IT closes; a leaf action resolves it right away.
        closeFallback(clipboardKind !== null, false);
        // Sweep 133: a leaf action (or the clipboard leg) that throws
        // must still resolve — the menu is already detached, so an
        // escaping throw left popupMenu pending forever and onDismiss
        // never fired. The submenu leg resolves via its own promise.
        try {
          if (clipboardKind) {
            runPredefinedClipboard(clipboardKind, originalInvoker);
          } else if (submenu) {
            void openFallbackMenu(spec.items!, { x: rect.right - 8, y: rect.top - 4 }, originalInvoker).then(resolve, resolve);
          } else {
            spec.action?.();
          }
        } finally {
          if (!submenu) resolve();
        }
      });
      el.appendChild(btn);
      return btn;
    };
    for (const item of items) {
      const btn = buttonFor(item);
      if (btn) buttons.push(btn);
    }
    const focusable = () => buttons.filter((b) => !b.disabled);
    const focusStep = (from: HTMLButtonElement | null, dir: 1 | -1) => {
      const list = focusable();
      if (!list.length) return;
      const i = from ? list.indexOf(from) : dir === 1 ? -1 : 0;
      list[(i + dir + list.length) % list.length].focus();
    };
    el.addEventListener("keydown", (e) => {
      // Sweep 133: an IME composition keystroke is not a menu command
      // (Escape cancels the composition, letters compose) — leave it.
      if (e.isComposing || e.keyCode === 229) return;
      const current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        focusStep(current, 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        focusStep(current, -1);
      } else if (e.key === "Home") {
        e.preventDefault();
        focusable()[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        focusable().at(-1)?.focus();
      } else if (e.key === "Escape") {
        // Sweep 133: stopPropagation too — the document-capture twin
        // below (and any app-level Escape handler) must not also act
        // on the keystroke that closed this menu.
        e.preventDefault();
        e.stopPropagation();
        closeFallback(true);
      } else if (e.key === "Tab") {
        // Sweep 133: land focus on the invoker, not <body> (the
        // focused button is about to be removed).
        e.preventDefault();
        e.stopPropagation();
        closeFallback(true);
      } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const list = focusable();
        const start = current ? list.indexOf(current) : -1;
        const hit = list.findIndex(
          (b, i) => i > start && (b.textContent ?? "").trim().toLowerCase().startsWith(e.key.toLowerCase()),
        );
        const bare = hit >= 0 ? list[hit] : list.find((b) => (b.textContent ?? "").trim().toLowerCase().startsWith(e.key.toLowerCase()));
        if (bare) {
          e.preventDefault();
          bare.focus();
        }
      }
    });
    const onOutside = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) closeFallback(false);
    };
    // Dismissal keys at document capture, not only on the menu element:
    // the element handler below never fires when focus is outside the
    // menu — a menu with no focusable item, or focus moved away while it
    // stood — and Escape/Tab must still close it. A native modal dialog
    // over the menu owns the keyboard (the sheets' guard).
    const onKeys = (e: KeyboardEvent) => {
      if (fallbackMenu?.el !== el || document.querySelector("dialog[open]")) return;
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeFallback(true);
      } else if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        closeFallback(true);
      }
    };
    // Keep the whole menu inside the viewport once measured — at open
    // and again on resize/zoom, which otherwise strands the fixed menu
    // clipped off-viewport while it stands.
    const clampIntoViewport = () => {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > window.innerHeight) el.style.top = `${Math.max(0, window.innerHeight - rect.height - 4)}px`;
      if (rect.right > window.innerWidth) el.style.left = `${Math.max(0, window.innerWidth - rect.width - 4)}px`;
      if (rect.left < 0) el.style.left = "0px";
      if (rect.top < 0) el.style.top = "0px";
    };
    const onResize = () => clampIntoViewport();
    fallbackMenu = {
      el,
      buttons,
      invoker,
      resolve,
      onOutside,
      onKeys,
      onResize,
    };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKeys, true);
    window.addEventListener("resize", onResize);
    document.body.appendChild(el);
    clampIntoViewport();
    const first = focusable()[0];
    if (first) first.focus();
    else el.focus();
  });
}

/** The fallback menu bar (seq 780): the same top-level specs the native
 *  bar carries, as Tab-reachable buttons whose popups reuse the fallback
 *  renderer. Rebuilt per install (web only); focus is kept on the same
 *  top-level button across rebuilds. Seq 780 remainder: ONE Tab stop for
 *  the whole bar (roving tabindex) with ArrowLeft/Right/Home/End moving
 *  between menus — the APG menubar tab pattern, previously every menu
 *  button was its own Tab stop. */
function installFallbackMenuBar(menus: MenuItems, windowItems: MenuItems, helpItems: MenuItems): void {
  if (typeof document === "undefined") return;
  const barId = "titer-fallback-menubar";
  let bar = document.getElementById(barId) as HTMLElement | null;
  const focusIndex = bar && bar.contains(document.activeElement) ? Array.from(bar.querySelectorAll("button")).indexOf(document.activeElement as HTMLButtonElement) : -1;
  if (!bar) {
    bar = document.createElement("nav");
    bar.id = barId;
    bar.setAttribute("aria-label", "Application menu");
    bar.style.cssText = "position:fixed;top:0;left:0;right:0;height:28px;z-index:9998;display:flex;align-items:stretch;gap:2px;padding:2px 8px;background:var(--surface,#fcfcfc);color:var(--fg,#000);border-bottom:1px solid var(--color-separator,rgba(0,0,0,.15));font:13px system-ui,sans-serif;";
    document.body.prepend(bar);
    document.body.style.paddingTop = "28px";
    // Seq 780 remainder: roving tabindex for the bar — exactly one enabled
    // button is tabbable; arrows/Home/End move focus (and the rove) among
    // the enabled menus. Added once, when the bar is created; the buttons
    // are rebuilt per install under it. While a popup is open focus lives
    // in the popup element, so these keys never reach the bar.
    const roveFocusable = (host: HTMLElement) =>
      Array.from(host.querySelectorAll<HTMLButtonElement>("button")).filter((b) => !b.disabled);
    const roveTo = (host: HTMLElement, btn: HTMLButtonElement) => {
      for (const b of roveFocusable(host)) b.tabIndex = b === btn ? 0 : -1;
      btn.focus();
    };
    bar.addEventListener("focusin", (e) => {
      const t = e.target;
      if (t instanceof HTMLButtonElement && bar?.contains(t) && !t.disabled)
        for (const b of roveFocusable(bar)) b.tabIndex = b === t ? 0 : -1;
    });
    bar.addEventListener("keydown", (e) => {
      if (!bar) return;
      const list = roveFocusable(bar);
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        roveTo(bar, list[(i + 1) % list.length]!);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        roveTo(bar, list[(i - 1 + list.length) % list.length]!);
      } else if (e.key === "Home") {
        e.preventDefault();
        roveTo(bar, list[0]!);
      } else if (e.key === "End") {
        e.preventDefault();
        roveTo(bar, list[list.length - 1]!);
      }
    });
  }
  bar.replaceChildren();
  const specs = [
    ...(menus as unknown as PopupItem[]),
    { text: "Window", items: [...(windowItems as unknown as PopupItem[]), ...windowMenuItems([], () => {}) as unknown as PopupItem[]] },
    { text: "Help", items: helpItems as unknown as PopupItem[] },
  ] as PopupItem[];
  const topButtons: HTMLButtonElement[] = [];
  for (const spec of specs) {
    if (!("text" in spec) || typeof spec.text !== "string" || !spec.text) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = spec.text;
    btn.setAttribute("aria-haspopup", "menu");
    const s = spec as { enabled?: boolean; items?: PopupItem[]; action?: () => void };
    if (s.enabled === false) btn.disabled = true;
    btn.style.cssText = "background:transparent;border:0;border-radius:4px;color:inherit;font:inherit;padding:2px 8px;cursor:pointer;";
    btn.addEventListener("mouseenter", () => {
      if (!btn.disabled) btn.style.background = "var(--color-control, rgba(0,0,0,.06))";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.background = "transparent";
    });
    btn.addEventListener("click", () => {
      const rect = btn.getBoundingClientRect();
      btn.setAttribute("aria-expanded", "true");
      const done = () => btn.setAttribute("aria-expanded", "false");
      if (Array.isArray(s.items)) void openFallbackMenu(s.items, { x: rect.left, y: rect.bottom + 2 }).then(done, done);
      else {
        s.action?.();
        done();
      }
    });
    bar.appendChild(btn);
    topButtons.push(btn);
  }
  // Seq 780 remainder: seed the rove — the previously focused menu when a
  // rebuild kept focus, else the first enabled menu; every other button
  // leaves the tab order until focus lands on it.
  const roveTarget =
    focusIndex >= 0 && topButtons[focusIndex] && !topButtons[focusIndex].disabled
      ? topButtons[focusIndex]
      : topButtons.find((b) => !b.disabled);
  for (const b of topButtons) b.tabIndex = b === roveTarget ? 0 : -1;
  if (focusIndex >= 0) topButtons[focusIndex]?.focus();
}

/** Shows a popup menu. `onDismiss` fires exactly once when the menu is
 *  gone — the dismissal signal for callers that carry aria-expanded while
 *  the menu is up (Low#134): the native popup command blocks until the
 *  menu closes on every platform (muda's modal tracking on macOS/Windows,
 *  its nested main loop on Linux/GTK — tauri 2.12.5 `popup_inner` waits on
 *  the main-thread result), and the fallback resolves at close, so both
 *  paths fire it at dismissal, never at show. It also fires when the menu
 *  never appeared (native path refused before showing), so a caller never
 *  waits forever on a menu that isn't there. */
export function popupMenu(items: PopupItem[], event?: { clientX: number; clientY: number }): Promise<void>;
export function popupMenu(items: PopupItem[], event: { clientX: number; clientY: number }, onDismiss: () => void): Promise<void>;
export async function popupMenu(items: PopupItem[], event?: { clientX: number; clientY: number }, onDismiss?: () => void) {
  let dismissed = false;
  const fireDismissed = () => {
    if (dismissed) return;
    dismissed = true;
    onDismiss?.();
  };
  if (!isNative) {
    let at: { x: number; y: number };
    try {
      at = event
        ? { x: Math.min(Math.max(event.clientX, 0), window.innerWidth - 1), y: Math.min(Math.max(event.clientY, 0), window.innerHeight - 1) }
        : lastPointer;
    } catch (err) {
      // Sweep 132: the menu never appeared, so onDismiss still
      // fires (the contract above) before the failure propagates —
      // a caller holding aria-expanded must not stick expanded.
      fireDismissed();
      throw err;
    }
    // Sweep 132: fire on BOTH settle branches — a fallback that
    // rejects (its executor threw) previously left onDismiss
    // unfired and the caller's expanded state stuck, where the
    // native path's fallback already fired either way.
    return openFallbackMenu(items, at).then(fireDismissed, fireDismissed);
  }
  const images: Image[] = [];
  // Each picture becomes an image the menu can show, freed once it has closed; in a menu
  // of pictures alone (as main.rs tells them: no text; separators aside), centered.
  const withImages = async (list: PopupItem[]): Promise<MenuItems> => {
    const picture = (item: PopupItem) => item.text === "" && "icon" in item && isPicture(item.icon);
    const alone = list.every((item) => !("text" in item) || picture(item));
    return Promise.all(
      list.map(async (item) => {
        if ("icon" in item && isPicture(item.icon)) {
          const picture = alone ? shifted(item.icon, CENTERING) : item.icon;
          const image = await Image.new(picture.rgba, picture.width, picture.height);
          images.push(image);
          return { ...item, icon: image };
        }
        if ("items" in item && Array.isArray(item.items)) {
          return { ...item, items: await withImages(item.items as PopupItem[]) };
        }
        return item;
      }),
    ) as Promise<MenuItems>;
  };
  // Seq 780: if the native path is unavailable (no Tauri, or the menu
  // plugin refuses — the test fixtures mock Tauri's internals, under
  // which Menu.new throws), render the same items as an HTML menu
  // instead of losing them. In the real app the native popup succeeds
  // and this catch never runs.
  //
  // The snapshot matters: Tauri's prepareItem MUTATES the items it is
  // given (it deletes `action`, replacing it with a Channel handler, and
  // rewrites submenu `items`), so a failed native attempt that ran
  // prepareItem first would leave the fallback with actionless specs.
  const cloneItems = (list: PopupItem[]): PopupItem[] =>
    list.map((item) => {
      const copy = { ...item } as PopupItem & { items?: PopupItem[] };
      if ("items" in item && Array.isArray(item.items)) copy.items = cloneItems(item.items as PopupItem[]);
      return copy;
    });
  // Sweep 132: the snapshot/position are computed before the
  // fallback catch exists, so a throw here (a throwing item getter
  // under cloneItems' spread) rejected popupMenu with onDismiss
  // never fired. Fire it — the menu never appeared — then propagate.
  let snapshot: PopupItem[];
  let at: { x: number; y: number };
  try {
    snapshot = cloneItems(items);
    at = event
      ? { x: Math.min(Math.max(event.clientX, 0), window.innerWidth - 1), y: Math.min(Math.max(event.clientY, 0), window.innerHeight - 1) }
      : lastPointer;
  } catch (err) {
    fireDismissed();
    throw err;
  }
  return inTurn(async () => {
    const menu = await Menu.new({ items: await withImages(items) });
    // Seq 750 round 13: a native menu popup is a presentation like a
    // dialog sheet — it goes through the gate, so it never presents
    // over this window's render churn or while another window's
    // dialog holds the process slot (and vice versa: the popup holds
    // the slot while open). Busy spans are finite Plotly work, so a
    // right-click during an export waits for the menu, not forever.
    try {
      if (event) {
        const x = Math.min(Math.max(event.clientX, 0), window.innerWidth - 1);
        const y = Math.min(Math.max(event.clientY, 0), window.innerHeight - 1);
        await dialogGate.runDialog("contextMenu", () => menu.popup(new LogicalPosition(x, y), getCurrentWindow()));
      } else await dialogGate.runDialog("contextMenu", () => menu.popup());
    } finally {
      await menu.close().catch(() => {});
      for (const image of images) void image.close();
    }
    // Reached only when the popup settled at dismissal: a throw above
    // propagates to the fallback below, whose close fires instead — so
    // the signal never fires while a menu (native or fallback) is up.
    fireDismissed();
  }).catch(() =>
    openFallbackMenu(snapshot, at).then(
      () => fireDismissed(),
      () => fireDismissed(),
    ),
  );
}
