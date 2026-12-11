// TCC-protected-folder import recourse (seq 279).
//
// On macOS, Documents, Desktop and Downloads are protected by TCC: the
// first read of a file there pops a permission prompt ("Titer would like
// to access your Documents folder") and the read waits until it is
// answered; a denied (or previously denied) read fails with EPERM. The
// MCP import path already bounds that wait (seq 248, `readFileWithTimeout`
// in src/store/mcp-document.ts), but the GUI import paths had no bound at
// all and ended in the generic "couldn't be read" alert — whose only
// recourse was moving the file by hand. This module is the GUI half:
// detect a protected-folder path, bound the read on the same budget, and
// select the recourse wording (answer the prompt, or allow Titer in
// System Settings → Privacy & Security → Files and Folders, then retry).
// Pure, so tests/checks.ts pins the detection and selection logic; the
// dialog and the Settings deep link live in src/native.ts / the shell.
import { fileName } from "./paths";

/** A macOS TCC-protected home folder, as the user sees it named. */
export type ProtectedFolder = "Documents" | "Desktop" | "Downloads";

const PROTECTED_FOLDERS: readonly ProtectedFolder[] = ["Documents", "Desktop", "Downloads"];

/** Which protected folder `path` sits in, or null. Only the three TCC
 *  folders directly under a macOS home count: `/Users/<name>/Documents/…`
 *  (any depth below it) or the `~/Documents/…` spelling. A `Documents`
 *  folder nested anywhere else (`~/Projects/Documents/…`,
 *  `~/Library/Documents/…`), a Linux home, and a Windows path are not
 *  TCC folders, so they return null — blaming macOS privacy for those
 *  would send the user to a settings pane that cannot help. Folder names
 *  match case-insensitively (the default macOS filesystem is), and the
 *  canonical spelling is returned for the message. A symlink into a
 *  protected folder is not detected: the page only sees the picked path,
 *  and the shell resolves links inside the read. */
export function protectedFolderOf(path: string): ProtectedFolder | null {
  const segments = path.split("/").filter((segment) => segment !== "" && segment !== ".");
  let folder: string | undefined;
  if (segments[0] === "~") {
    folder = segments[1];
  } else if (segments.length >= 3 && segments[0].toLowerCase() === "users" && path.startsWith("/")) {
    folder = segments[2];
  } else {
    return null;
  }
  if (folder === undefined) return null;
  return PROTECTED_FOLDERS.find((name) => name.toLowerCase() === folder.toLowerCase()) ?? null;
}

const errorMessage = (err: unknown): string =>
  typeof err === "string" ? err : err instanceof Error ? err.message : "";

/** Whether a read failure is a permission refusal, as the shell surfaces
 *  it: Rust's `io::Error` display for EPERM/EACCES ("Operation not
 *  permitted (os error 1)", "Permission denied (os error 13)"). Tauri
 *  rejects the invoke with the plain string, so both a string and an
 *  Error are accepted. A missing file ("not found: …") and a non-UTF-8
 *  file ("not UTF-8: …") are not permission failures. */
export function isPermissionReadError(err: unknown): boolean {
  return /operation not permitted|permission denied|os error (?:1|13)\b|\bEPERM\b|\bEACCES\b/i.test(
    errorMessage(err),
  );
}

/** Whether a read failure is this module's own timeout (below), or the
 *  seq 248 MCP timeout with the same wording. */
export function isReadTimeoutError(err: unknown): boolean {
  return errorMessage(err).includes("couldn't be read in time");
}

/** The recourse for a failed GUI read, or null when the generic
 *  "couldn't be read" alert is the honest one: not macOS, not a protected
 *  folder, or a failure privacy settings cannot fix (missing, damaged,
 *  oversized). Only a permission refusal or a timeout — the prompt was
 *  denied, never appeared, or is still waiting — earns the recourse. */
export function tccImportRecourse(
  path: string,
  err: unknown,
  isMac: boolean,
): { folder: ProtectedFolder; message: string } | null {
  if (!isMac) return null;
  const folder = protectedFolderOf(path);
  if (folder === null) return null;
  if (!isPermissionReadError(err) && !isReadTimeoutError(err)) return null;
  return {
    folder,
    message:
      `“${fileName(path)}” couldn't be read. It's in your ${folder} folder, which macOS protects, ` +
      `so Titer needs your permission to read files there. ` +
      `If macOS asked whether Titer may access your ${folder} folder, choose Allow, then try again. ` +
      `If no prompt appeared, open System Settings → Privacy & Security → Files and Folders ` +
      `and allow Titer access to ${folder}, then try again. ` +
      `Or move or copy the file out of ${folder} and import the copy.`,
  };
}

/** How long a GUI import read may take before it fails with the recourse
 *  above instead of waiting forever on an unanswered TCC prompt. The
 *  same 60 s budget as the seq 248 MCP timeout — never shorter, so a
 *  prompt the user is still reading is not cut off, and a slow local
 *  read is not mistaken for a blocked one. The shell read itself is
 *  async (seq 248), so the app stays responsive either way; this only
 *  ends the import attempt, and Try Again re-reads. */
export const GUI_READ_TIMEOUT_MS = 60_000;

/** Reads a file for a GUI import, or fails after `timeoutMs` with the
 *  timeout wording `tccImportRecourse` recognizes. A read that fails on
 *  its own rejects with its original error, unchanged. The underlying
 *  shell read is not cancelled (Tauri invokes cannot be): if the user
 *  answers the prompt late, that read completes unobserved and the
 *  retry succeeds. */
export async function withGuiReadTimeout<T>(
  read: () => Promise<T>,
  path: string,
  timeoutMs: number = GUI_READ_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`“${fileName(path)}” couldn't be read in time.`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
