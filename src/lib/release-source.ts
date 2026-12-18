// Source metadata is descriptive, never an authorization or a signature.
// Keep the release identity on the table node, independent of names and paths.
import type { ProjectNode, TableData, TableType } from "../store/types";

export interface ReleaseReference {
  readonly pluginId: string;
  readonly origin: string;
  readonly labId: string;
  readonly runId: string;
  readonly packageId: string;
  readonly version: number;
  readonly csvSha256: string;
}

export interface ReleaseSource extends ReleaseReference {
  readonly tableSha256: string;
  /** Minted at direct import only. A project never stores the account or token. */
  readonly importOperationId?: string;
}

const identifier = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,255}$/.test(v);
const digest = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

export function releaseReference(raw: unknown, pluginId: unknown): ReleaseReference | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const { origin, labId, runId, packageId, version, csvSha256 } = raw as Record<string, unknown>;
  if (!identifier(pluginId) || !identifier(labId) || !identifier(runId) || !identifier(packageId) ||
      typeof version !== "number" || !Number.isSafeInteger(version) || version < 1 || !digest(csvSha256) ||
      typeof origin !== "string" || origin.length > 256 || !origin.startsWith("https://")) return;
  try {
    if (new URL(origin).origin !== origin) return;
  } catch { return; }
  return { pluginId, origin, labId, runId, packageId, version, csvSha256 };
}

export function readReleaseSource(raw: unknown): ReleaseSource | undefined {
  if (!raw || typeof raw !== "object") return;
  const { pluginId, tableSha256, importOperationId } = raw as Record<string, unknown>;
  const ref = releaseReference(raw, pluginId);
  if (ref && digest(tableSha256)) {
    const validOperation = typeof importOperationId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(importOperationId);
    return { ...ref, tableSha256, ...(validOperation && { importOperationId }) };
  }
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

// Compare what Titer imported (including excluded cells), not an export
// whose line endings, quoting or row-title formatting may differ.
export function tableDigest(type: TableType, data: TableData): Promise<string> {
  const contents = [type, data.columns, data.rows, [...(data.excluded ?? [])].sort(),
    data.groups, data.subgroups, data.replicates, data.summary, data.rowGroups, data.xFormat, data.rowTitleHeader];
  return sha256(new TextEncoder().encode(JSON.stringify(contents)));
}

/** `releaseForPlugin` across its async digest: when the receipt
 *  carries release provenance, `isCurrent` must still hold on
 *  completion — the caller rechecks live node identity and
 *  permission, and a changed table refuses the stale receipt. */
export async function releaseForPluginChecked(
  node: ProjectNode,
  plugin: { id: string; networkHosts?: readonly string[] },
  isCurrent: () => boolean,
) {
  const receipt = await releaseForPlugin(node, plugin);
  if ("releaseSource" in receipt && receipt.releaseSource && !isCurrent()) {
    throw new Error("The table changed while its release details were being checked. Ask again.");
  }
  return receipt;
}

export async function releaseForPlugin(node: ProjectNode, plugin: { id: string; networkHosts?: readonly string[] }) {
  const source = node.releaseSource;
  if (!source || !node.data || !node.tableType || source.pluginId !== plugin.id ||
      !plugin.networkHosts?.includes(source.origin)) return {};
  const { tableSha256, importOperationId: _local, ...reference } = source;
  return { releaseSource: { ...reference, modified: await tableDigest(node.tableType, node.data) !== tableSha256 } };
}
