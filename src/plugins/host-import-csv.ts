// One panel, one pending import. Targets and receipts are local to the
// host, and contain neither paths nor the downloaded CSV. A new intent
// invalidates any outstanding confirmation, including one still in flight.
import { releaseReference, sha256, tableDigest, type ReleaseReference, type ReleaseSource } from "../lib/release-source";
import { importTabularFile } from "../lib/tabular-import";
import type { ProjectState } from "../store/use-project-store";
import type { TableData, TableType } from "../store/types";
import type { PluginHostIdentity } from "./plugin-host";

export const IMPORT_CSV_COMMAND = "titer.importCsv";
export const MAX_IMPORT_CSV_BYTES = 8 * 1024 * 1024;
const TTL = 120_000;
const changed = "The destination changed or expired. Start the import again in the intended project.";

interface CsvHost {
  get: () => ProjectState;
  title: () => string;
  confirm: (project: string, name: string) => Promise<boolean>;
  create: (expected: ProjectState, type: TableType, data: TableData, name: string, source: ReleaseSource) => string;
  now?: () => number;
}

interface Intent {
  id: string;
  destination: string;
  expires: number;
  phase: "started" | "confirming" | "ready" | "committing" | "done" | "stopped";
  approved?: { name: string; source: ReleaseReference };
  created?: { tableId: string; source: ReleaseSource };
}

function csvBytes(raw: unknown): Uint8Array {
  if (typeof raw !== "string" || !raw.length || raw.length > 4 * Math.ceil(MAX_IMPORT_CSV_BYTES / 3) ||
      raw.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
    throw new Error("Choose a base64 CSV of at most 8 MiB.");
  }
  const binary = atob(raw);
  if (binary.length > MAX_IMPORT_CSV_BYTES) throw new Error("The CSV exceeds 8 MiB.");
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

export function createCsvImportSession(identity: PluginHostIdentity, host: CsvHost) {
  const now = host.now ?? Date.now;
  const snapshots = new WeakMap<ProjectState, string>();
  let active: Intent | undefined;
  // A reloaded file, duplicate tab or edited project gets a new identity,
  // even if it has the same name, path, table IDs and revision number.
  function projectId(state: ProjectState) {
    const id = snapshots.get(state) ?? crypto.randomUUID();
    snapshots.set(state, id);
    return id;
  }

  function validate(intent: Intent) {
    const state = host.get();
    if (intent !== active || now() >= intent.expires || projectId(state) !== intent.destination) {
      throw new Error(changed);
    }
    return state;
  }

  function receipt(intent: Intent) {
    const created = intent.created;
    const node = created && host.get().nodes[created.tableId];
    // Undo, removal or a new project must never cause automatic recreation.
    if (!node || node.releaseSource !== created?.source) return { status: "unresolved" };
    return { status: "imported", table_id: node.id, name: node.name, release_source: node.releaseSource };
  }

  async function handle(raw: unknown) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid CSV import request.");
    const args = raw as Record<string, unknown>;
    if (args.action === "target") {
      active = { id: crypto.randomUUID(), destination: projectId(host.get()), expires: now() + TTL, phase: "started" };
      return { operationId: active.id, maxBytes: MAX_IMPORT_CSV_BYTES, recoverable: true };
    }
    const intent = active;
    // A reopened project may settle a pending operation. Require the
    // original plugin, exact release and a single matching table. Never
    // use project data to authorize a new write or disclose other tables.
    if (args.action === "status" && args.releaseSource !== undefined) {
      const wanted = releaseReference(args.releaseSource, identity.id);
      if (!wanted || !identity.networkHosts?.includes(wanted.origin) || typeof args.operationId !== "string") {
        return { status: "unresolved" };
      }
      const matches = Object.values(host.get().nodes).filter(node =>
        node.type === "table" && node.releaseSource?.importOperationId === args.operationId);
      const source = matches[0]?.releaseSource;
      if (matches.length !== 1 || !source ||
          !Object.entries(wanted).every(([key, value]) => source[key as keyof ReleaseReference] === value)) {
        return { status: "unresolved" };
      }
      return { status: "imported", table_id: matches[0].id, release_source: source };
    }
    if (args.action === "status") {
      if (!intent || intent.id !== args.operationId || now() >= intent.expires) return { status: "unresolved" };
      if (intent.phase === "stopped") return { status: "stopped" };
      return receipt(intent);
    }
    if (!intent || args.operationId !== intent.id) throw new Error(changed);
    if (args.action === "confirm" && intent.phase === "started") {
      validate(intent);
      const name = typeof args.name === "string" ? args.name.trim() : "";
      const source = releaseReference(args.releaseSource, identity.id);
      if (!name || name.length > 300 || Array.from(name).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) ||
          !source || !identity.networkHosts?.includes(source.origin)) {
        throw new Error("The CSV needs a table name, declared server and valid release checksum.");
      }
      intent.phase = "confirming";
      const approved = await host.confirm(host.title(), name);
      validate(intent);
      if (!approved) {
        intent.phase = "stopped";
        return { confirmed: false };
      }
      intent.approved = { name, source };
      intent.phase = "ready";
      return { confirmed: true };
    }
    if (args.action !== "commit" || intent.phase !== "ready" || !intent.approved) {
      throw new Error("This import needs a fresh confirmation. Check its status before retrying.");
    }
    // Claim before the first await so duplicate calls cannot create a copy.
    intent.phase = "committing";
    const { name, source } = intent.approved;
    let dispatched = false;
    try {
      validate(intent);
      const bytes = csvBytes(args.dataBase64);
      if (await sha256(bytes) !== source.csvSha256) throw new Error("The CSV differs from the approved release.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const { tableType, data } = await importTabularFile("release.csv", text);
      const release = { ...source, importOperationId: intent.id, tableSha256: await tableDigest(tableType, data) };
      const expected = validate(intent);
      dispatched = true;
      const tableId = host.create(expected, tableType, data, name, release);
      intent.created = { tableId, source: release };
      intent.phase = "done";
      return receipt(intent);
    } catch (error) {
      // After dispatch an error can also mean a lost acknowledgement.
      if (!dispatched) intent.phase = "stopped";
      throw error;
    }
  }

  return { handle, projectId, reset: () => { active = undefined; } };
}
