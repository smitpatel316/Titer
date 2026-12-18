// Import-into-open-project — the host side of `titer.importData` (LabForge R2).
//
// The plugin downloads approved results to disk (via `titer.saveFile`),
// then hands the file to Titer to import as a NEW table in the open
// project — the same parsers as File ▸ Import Data File…, minus the
// dialog. (The P0 fallback — download-to-disk + "Open in Titer" —
// stood until this command landed.)
//
// The host implementation is the existing `import-data-file` dispatch
// job (src/store/mcp-dispatch.ts), which never appends to the active
// table — an import always makes a table. This module only validates
// the plugin's args (same extension allowlist, same plain-language
// errors) and forwards the job through the app-supplied dispatch
// function; it never touches the store or the filesystem itself.
//
// ── Registration ───────────────────────────────────────────────────────
// The command name is `titer.importData` and its permission is
// `import-data`. Both are registered — the permission in manifest.ts
// (`KNOWN_PERMISSIONS` + `PERMISSION_DESCRIPTIONS`) and the command in
// capabilities.ts (`KNOWN_COMMANDS`, `COMMAND_PERMISSIONS`,
// `COMMAND_DESCRIPTIONS`) — so the capability guard upstream admits the
// command for a plugin granted `import-data` and denies it otherwise,
// fail-closed. The permission name is defined here as a plain string
// (not the `PluginPermission` union) so this module never depends on
// the manifest type.

import { isImportOperationId, releaseReference, type ReleaseReference } from "../lib/release-source";
import type { PluginHostHandler } from "./isolation";

/** The command name, pending capabilities.ts registration. */
export const IMPORT_DATA_COMMAND = "titer.importData";

/** The permission the command needs, pending manifest.ts registration. */
export const IMPORT_DATA_PERMISSION = "import-data";

/** The file types the import accepts — the same allowlist as the
 *  `import-data-file` dispatch job (src/store/mcp-dispatch.ts). */
export const IMPORT_DATA_EXTENSIONS: readonly string[] = ["csv", "tsv", "txt", "dat", "prn", "xlsx"];

/** The dispatch function the app binds: `(action, args) => result`,
 *  with the project already bound (the app's `executeJob` wrapper). */
export type PluginDispatchFn = (action: string, args: Record<string, unknown>, source?: ReleaseReference, operationId?: string) => Promise<unknown>;

/** The args `titer.importData` takes. `path` is a filesystem path the
 *  app can read (the file the plugin just saved); `name` is the table
 *  name, defaulting to the file's name. For a linked CSV, also pass
 *  releaseSource with origin, labId, runId, packageId, version and
 *  csvSha256. The host supplies the plugin id and computes the table
 *  digest. Validate these separately at the router's identity boundary.
 *  `operationId` (a v4 UUID the caller mints before the first attempt
 *  and reuses on retry) makes the linked import idempotent: a retry
 *  after a lost reply returns the one table that operation created
 *  instead of creating a second. It is only meaningful together with
 *  a releaseSource. */
export interface ImportDataArgs {
  path: string;
  name?: string;
  operationId?: string;
}

function plainError(message: string): Error {
  return new Error(message);
}

/** Validate the plugin's import args. Throws a plain-language Error on
 *  anything malformed — the plugin shows the message to the scientist. */
export function validateImportDataArgs(args: unknown): ImportDataArgs {
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    throw plainError("titer.importData needs { path, name? }.");
  }
  const a = args as Record<string, unknown>;
  if (typeof a.path !== "string" || a.path.trim().length === 0) {
    throw plainError("titer.importData needs a file path.");
  }
  const path = a.path.trim();
  const ext = path.split(/[\\/]/).pop()?.split(".").pop()?.toLowerCase() ?? "";
  if (!IMPORT_DATA_EXTENSIONS.includes(ext)) {
    const fileName = path.split(/[\\/]/).pop() ?? path;
    throw plainError(`“${fileName}” is not a data file — import a .csv, .tsv, .txt, .dat, .prn or .xlsx file.`);
  }
  if (a.operationId !== undefined && !isImportOperationId(a.operationId)) {
    throw plainError("titer.importData operationId must be a UUID.");
  }
  const operation = isImportOperationId(a.operationId) ? { operationId: a.operationId } : {};
  if (a.name !== undefined) {
    if (typeof a.name !== "string" || a.name.trim().length === 0) {
      throw plainError("titer.importData needs a non-empty name.");
    }
    return { path, name: a.name.trim(), ...operation };
  }
  return { path, ...operation };
}

/**
 * Build the `titer.importData` host handler. The dispatch function is
 * supplied by the app (bound to the open project); the handler only
 * validates and forwards, and returns the job's result unchanged —
 * `{ project_id, table_id, name, table_type, rows, data_columns, notes }`
 * plus `release_source` when the store attached a release to the table.
 */
export function createImportDataHandler(dispatch: PluginDispatchFn, identity?: { id: string; networkHosts?: readonly string[] }): PluginHostHandler {
  return async (_command: string, args: unknown): Promise<unknown> => {
    const validated = validateImportDataArgs(args);
    const raw = (args as Record<string, unknown>).releaseSource;
    if (raw === undefined) {
      // An operation id without a release would be stored nowhere and
      // could not reconcile a lost reply — refuse it instead of
      // pretending the retry is safe.
      if (validated.operationId !== undefined) {
        throw plainError("titer.importData operationId needs a releaseSource to attach to.");
      }
      return dispatch("import-data-file", { ...validated });
    }
    const source = releaseReference(raw, identity?.id);
    if (!source || !identity?.networkHosts?.includes(source.origin) || !/\.csv$/i.test(validated.path)) {
      throw plainError("This release reference needs a CSV, a declared server and a valid package checksum.");
    }
    // Identity comes from the router. MCP job arguments cannot claim a plugin identity.
    return dispatch("import-data-file", { ...validated }, source, validated.operationId);
  };
}
