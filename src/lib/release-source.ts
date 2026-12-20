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

/** A v4 UUID minted by a host import. Plugin-supplied ids must match too. */
export const isImportOperationId = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);

/**
 * Bidi controls and C0/C1/Cf control characters can make a displayed name
 * read as a different string than the one it is. Consent surfaces reject
 * names carrying them instead of trying to render them safely.
 */
export function containsBidiOrControl(value: string): boolean {
  for (const ch of value) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f) || cp === 0xad || cp === 0x61c || cp === 0x180e ||
        (cp >= 0x200b && cp <= 0x200f) || cp === 0x2028 || cp === 0x2029 ||
        (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2060 && cp <= 0x2064) ||
        (cp >= 0x2066 && cp <= 0x206f) || cp === 0xfeff || (cp >= 0xfff0 && cp <= 0xffff)) {
      return true;
    }
  }
  return false;
}

/**
 * A copy of a release-sourced table keeps its provenance but never the
 * import operation id: that id names the one delivery that created the
 * original table, and a duplicate carrying it would make receipt
 * reconciliation ambiguous (two matches, never one).
 */
export function withoutImportOperationId(source: ReleaseSource): ReleaseSource {
  const { importOperationId: _local, ...rest } = source;
  return rest;
}

/** Structural equality of two release sources (all stored fields). */
export function sameReleaseSource(a: ReleaseSource | undefined, b: ReleaseSource | undefined): boolean {
  if (!a || !b) return false;
  return a.pluginId === b.pluginId && a.origin === b.origin && a.labId === b.labId &&
    a.runId === b.runId && a.packageId === b.packageId && a.version === b.version &&
    a.csvSha256 === b.csvSha256 && a.tableSha256 === b.tableSha256 &&
    a.importOperationId === b.importOperationId;
}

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
    return { ...ref, tableSha256, ...(isImportOperationId(importOperationId) && { importOperationId }) };
  }
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

// Compare what Titer imported (including excluded cells), not an export
// whose line endings, quoting or row-title formatting may differ.
//
// Digest v2 covers the table's semantic fields — the values plus every
// field that changes how analyses, graphs or exports read them
// (calculated formulas, variable types, label variable, level order,
// error format, X conversion, summary format, integer restrictions, and
// the v1 fields). Pure presentation is excluded on purpose: column
// widths, decimals, cell backgrounds, frozen/hidden title column, and
// provenance notes never flip the digest, and neither does renaming the
// node (the name is not part of the digest at all). Serialization is
// canonical — object keys sorted at every level — so the same table
// digests the same however its objects were assembled or reordered in a
// file. The version tag is part of the hashed preimage; stored digests
// keep the plain 64-hex shape.
//
// Digests stored by earlier imports used the v1 field list and plain
// JSON.stringify order. `tableMatchesDigest` still accepts those for the
// unmodified comparison, so upgrading never marks an untouched imported
// table as edited; new imports always store v2.
const DIGEST_VERSION = "titer-table-digest:v2";

function canonical(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
}

function digestContents(type: TableType, data: TableData): unknown[] {
  return [type, data.columns, data.rows, [...(data.excluded ?? [])].sort(),
    data.groups, data.subgroups, data.replicates, data.summary, data.rowGroups, data.xFormat, data.rowTitleHeader,
    data.calculated, data.variableTypes, data.labelVariable, data.levelOrder,
    data.errorFormat, data.xConversion, data.summaryFormat, data.integerColumns,
    // Sweep 142: cell formulas, a linked paste and a simulation spec
    // all change what the table becomes on the next edit/refresh/
    // re-run, so they are semantic, not presentation.
    data.cellFormulas, data.linkedPaste, data.simulation];
}

export function tableDigest(type: TableType, data: TableData): Promise<string> {
  return sha256(new TextEncoder().encode(canonical([DIGEST_VERSION, ...digestContents(type, data)])));
}

/** The pre-v2 digest, kept only so stored v1 digests still compare. */
function legacyTableDigest(type: TableType, data: TableData): Promise<string> {
  const contents = [type, data.columns, data.rows, [...(data.excluded ?? [])].sort(),
    data.groups, data.subgroups, data.replicates, data.summary, data.rowGroups, data.xFormat, data.rowTitleHeader];
  return sha256(new TextEncoder().encode(JSON.stringify(contents)));
}

/** The 2.13.0 v2 digest (before sweep 142 added cellFormulas /
 *  linkedPaste / simulation): still accepted so an untouched table
 *  imported by that build never reads as edited after upgrading. */
function priorV2TableDigest(type: TableType, data: TableData): Promise<string> {
  const contents = [type, data.columns, data.rows, [...(data.excluded ?? [])].sort(),
    data.groups, data.subgroups, data.replicates, data.summary, data.rowGroups, data.xFormat, data.rowTitleHeader,
    data.calculated, data.variableTypes, data.labelVariable, data.levelOrder,
    data.errorFormat, data.xConversion, data.summaryFormat, data.integerColumns];
  return sha256(new TextEncoder().encode(canonical([DIGEST_VERSION, ...contents])));
}

/** True when the table still matches a stored digest (current or legacy). */
export async function tableMatchesDigest(type: TableType, data: TableData, expected: string): Promise<boolean> {
  if (await tableDigest(type, data) === expected) return true;
  // Sweep 144: the prior-v2 digest does not cover cellFormulas /
  // linkedPaste / simulation, so accepting it unconditionally reads a
  // table edited in exactly those fields as unedited. An untouched
  // imported table carries none of them (a CSV import mints none), so
  // accept the prior digest only while they are absent.
  const hasNewSemanticFields = !!(
    (data.cellFormulas && Object.keys(data.cellFormulas).length) ||
    data.linkedPaste ||
    data.simulation
  );
  if (!hasNewSemanticFields && (await priorV2TableDigest(type, data)) === expected) return true;
  // Sweep 146: same scope hole one level down. The legacy v1 digest
  // covers neither the v2 semantic fields (calculated, variableTypes,
  // labelVariable, levelOrder, errorFormat, xConversion, summaryFormat,
  // integerColumns) nor the sweep-142 fields above, so accepting it
  // unconditionally reads a pre-v2 import edited in any of them as
  // unedited. An untouched CSV import carries none of them (the import
  // mints a plain column/XY table), so accept the legacy digest only
  // while they are all absent.
  const hasLegacyUncoveredFields = !!(
    hasNewSemanticFields ||
    data.calculated?.length ||
    // Auto-detected variable types (manual: false) are minted by the
    // store funnel on an untouched Multiple table, so they are not an
    // edit; a manual type choice is.
    (data.variableTypes &&
      Object.values(data.variableTypes).some((info) => info?.manual)) ||
    data.labelVariable ||
    (data.levelOrder && Object.keys(data.levelOrder).length) ||
    data.errorFormat ||
    data.xConversion ||
    data.summaryFormat ||
    (data.integerColumns && Object.keys(data.integerColumns).length)
  );
  if (hasLegacyUncoveredFields) return false;
  return (await legacyTableDigest(type, data)) === expected;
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
  return { releaseSource: { ...reference, modified: !(await tableMatchesDigest(node.tableType, node.data, tableSha256)) } };
}
