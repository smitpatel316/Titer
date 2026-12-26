import { createdTableId, insertTable } from "../services/tables";
import { requireOperation } from "../services/context";
// Data-table import, create, write, edit, linked-refresh, conversion, and node tree handlers for MCP dispatch.
import { isImportOperationId, sameReleaseSource, sha256, tableDigest } from "../lib/release-source";
import { fileName, fileTitle } from "../lib/paths";
import { missingNodeMessage } from "../lib/missing-node";
import { importTabularFileMulti, type ImportTabularOptions } from "../lib/tabular-import";
import { recordImport } from "../lib/telemetry-usage";
import { defaultDocumentIo, readFileWithTimeout } from "./mcp-document";
import { type McpJob } from "../native";
import { listSavedWorkflows } from "../lib/workflow-library";
import { workflowsForImport } from "../workflows";
import { runWorkflowsOnImport } from "./workflow-host";
import { workflowHostDeps } from "./mcp-dispatch-project";
import type { ProjectNode, TableData } from "./types";
import type { TableMove } from "./references";
import { isGrouped, isNested, leadOf } from "../lib/dataset";
import {
  addCalculatedVariable,
  isCalculatedColumn,
  removeCalculatedVariable,
  setCalculatedFormula,
} from "../lib/calcvars";
import { seriesKeyOf } from "../lib/columns";
import {
  applyLinkedBlock,
  isLinkedSourcePath,
  linkedPasteKindOf,
  parseLinkedSource,
  refreshLinked,
  type LinkedPaste,
} from "../lib/linked-paste";
import { fillSeries, generateSeries, validateSeriesSpec, type SeriesMode } from "../lib/series";
import {
  addDataSet,
  dataSetsOf,
  dependentAnalyses,
  removeDataSet,
  reorderColumnOrder,
  reorderDataSet,
} from "../lib/dataset-manager";
import { entryLevelKeys, isVariableType, setLevelOrder, setVariableType, variableTypesOf } from "../lib/variable-types";
import { decimalPlacesOf, decimalsSupported, loadDecimalSeparator, setDecimalPlaces } from "../lib/decimal-format";
import { SUMMARY_FORMATS, summaryFormatOf, type SummaryFormat } from "../lib/summary-format";
import { CELL_BACKGROUND_COLORS, CELL_BACKGROUND_LABELS, isCellBackgroundColor } from "../lib/cell-colors";
import { isDateUnit, isXColumnFormat, parseDateCell, type XColumnFormat, type XConversion } from "../lib/date-time";
import {
  applySummaryFormat,
  applySummaryFormatNested,
  applySummaryFormatXY,
  changeXFormat,
  checkTableCompatibility,
  columnsDeleted,
  columnsInserted,
  convertCommaDecimals,
  convertThousandsGrouped,
  deleteColumns,
  deleteRows,
  growRowGroups,
  hasCommaDecimals,
  hasThousandsGrouped,
  insertColumns,
  insertRows,
  integerBlockProblems,
  isIntegerColumn,
  isIntegralEntry,
  pasteNames,
  renameColumn,
  renameGroup,
  renameSubgroup,
  renameSubcolumn,
  rowOrderForSort,
  rowsSortedMove,
  setIntegerColumn,
  sortRowsByColumn,
  rowsDeleted,
  rowsInserted,
  setCellBackground,
  transposeBlock,
  writeBlock,
  xFormatOf,
} from "../views/tables/table-data";
import { TABLES } from "../views/tables/index";

import type { JobCompletion, JobDeps } from "./mcp-dispatch-types";
import {
  anyNode,
  argBool,
  argInt,
  argOptBool,
  argOptNumber,
  argOptString,
  argOptStringArray,
  argOptTableType,
  argString,
  argStringArray,
  emptyRows,
  plural,
  argTableType,
  buildTableData,
  checkExactOrder,
  jobErr,
  ordersEqual,
  readLinkedSource,
  reqString,
  settleAfterDispatch,
  tableActions,
  tableNode,
} from "./mcp-dispatch-types";

/** Every non-integer entry sitting in an integer-declared column of `data`
 *  (seq 337 guard, the MCP write-path surface): the grid refuses such entry
 *  cell by cell; a whole-table write is refused whole, naming the cells. */
function integerDataProblems(data: TableData): { r: number; c: number; value: string; column: string }[] {
  const out: { r: number; c: number; value: string; column: string }[] = [];
  data.columns.forEach((name, c) => {
    if (c === 0 || !isIntegerColumn(data, c)) return;
    data.rows.forEach((row, r) => {
      const value = row[c];
      if (value != null && value !== "" && !isIntegralEntry(value)) out.push({ r, c, value, column: name });
    });
  });
  return out;
}

function integerProblemMessage(problems: { r: number; c: number; value: string; column: string }[]): string {
  const named = problems
    .slice(0, 5)
    .map((p) => `“${p.value}” at row ${p.r}, column ${p.c} (“${p.column}”)`)
    .join(", ");
  const more = problems.length > 5 ? `, and ${problems.length - 5} more` : "";
  return `would write non-integer entries into integer-only columns: ${named}${more} — integer columns take whole numbers only and are never silently rounded. Clear a column's integer setting with titer_edit_table set-integer-column first if the values should stand.`;
}

export async function executeFreezeTable(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // `setTableFrozen` — a frozen table can't be edited until unfrozen
  // (seq 165); freezing is idempotent, unfreezing restores edits.
  const args = (job.args ?? {}) as { table_id?: unknown; frozen?: unknown };
  const tableId = reqString(args.table_id, "table_id");
  if (typeof args.frozen !== "boolean") {
    throw new Error(`Job argument “frozen” must be true or false.`);
  }
  const state = deps.getState();
  const node = state.nodes[tableId];
  if (!node || node.type !== "table") {
    throw new Error(
      node
        ? `“${tableId}” is not a table (it is a ${node.type}).`
        : missingNodeMessage("table", tableId),
    );
  }
  const freeze =
    deps.setTableFrozen ??
    (() => {
      throw new Error("This window can't freeze tables (no setTableFrozen).");
    });
  freeze(tableId, args.frozen);
  // The commit has to land before this job returns (v1.6 race fix):
  // the next job reads the table through getState(), and without the
  // wait it would still see the table unfrozen and let an edit through.
  await settleAfterDispatch(deps, state.revision);
  return {
    result: { project_id: job.project_id, table_id: tableId, frozen: args.frozen },
    created: { table_id: tableId },
  };
}

/** In-flight import claims, keyed project + operation id. The claim
 *  is taken synchronously (no await between the retry scan, the
 *  claim check-and-set, and createTableWithData), so a concurrent
 *  duplicate of the same operation waits for the holder and then
 *  reconciles against the one table it created instead of importing
 *  a second copy while the first settle is still deferred. */
interface ImportClaim {
  done: Promise<void>;
  release: () => void;
  /** Set immediately before the create dispatch: a waiter that finds
   *  no matching table after a committed holder must refuse rather
   *  than recreate (the table may merely be unreadable here). */
  committed: boolean;
}
const importClaims = new Map<string, ImportClaim>();

/** Whether the operation context's project is no longer the active
 *  one (a tab switch during an await). Post-commit this must never
 *  throw the receipt away — it only gates further writes/reads. */
function contextProjectChanged(deps: JobDeps): boolean {
  return deps.context !== undefined &&
    deps.context.current().projectId !== deps.context.projectId;
}

/** The name the createTable reducer will give a table requested as
 *  `requested` against the pre-commit state (nextName in
 *  use-project-store: smallest unused "<requested> <n>" among root
 *  names). Captured at commit so a receipt returned after a tab
 *  switch names the table as it actually landed; the plane31 pin
 *  drives the real reducer and catches drift between the two. */
function capturedTableName(requested: string, preState: ReturnType<JobDeps["getState"]>): string {
  const stem = `${requested} `;
  const used = new Set<number>();
  for (const id of preState.rootOrder) {
    const name = preState.nodes[id]?.name ?? "";
    if (!name.startsWith(stem)) continue;
    const suffix = name.slice(stem.length);
    if (/^\d+$/.test(suffix)) used.add(Number(suffix));
  }
  let i = 1;
  while (used.has(i)) i++;
  return `${requested} ${i}`;
}

export async function executeImportDataFile(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // seq 155 MCP coverage: import a data file (.csv / .tsv / .txt /
  // .dat / .prn / .xlsx) as a NEW table in this project — the same parsers as
  // File ▸ Import Data File…, minus the dialog. Unlike the UI, it
  // never appends to the active table: MCP never prompts, so the
  // append choice can't be asked — the import always makes a table.
  const actions = tableActions(job, deps);
  const path = argString(job, job.args, "path");
  const name = argOptString(job, job.args, "name");
  if (name !== undefined && !name.trim()) throw jobErr(job, "needs a non-empty name.");
  // seq 606: the caller may name the table type outright (a kinetic
  // read is an XY table); omitted, only a first column headed "X"
  // makes XY — the importer does NOT sniff a time column here (seq
  // 612: a time-course file needs a Column table for ANOVA as well as
  // an XY table for regression, and the one-shot MCP import must not
  // force the XY shape). The Import dialog still sniffs time.
  const forcedTableType = argOptTableType(job, job.args);
  const ext = path.split(/[\\/]/).pop()?.split(".").pop()?.toLowerCase() ?? "";
  if (ext !== "csv" && ext !== "tsv" && ext !== "txt" && ext !== "dat" && ext !== "prn" && ext !== "xlsx") {
    throw jobErr(
      job,
      `“${fileName(path)}” is not a data file — import a .csv, .tsv, .txt, .dat, .prn or .xlsx file.`,
    );
  }
  // Sweep 173 B1 entry points: the Excel sheet picker and the plate
  // machinery (multi-grid reads, plate-map merge) ride this tool.
  const sheets = argOptStringArray(job, job.args, "sheets");
  const plateMapPath = argOptString(job, job.args, "plate_map_path");
  const plateOutput = argOptString(job, job.args, "plate_output_type");
  if (plateOutput !== undefined && plateOutput !== "xy" && plateOutput !== "grouped")
    throw jobErr(job, `has no plate output type “${plateOutput}” — the types are xy and grouped.`);
  const plateGridIndex = argOptNumber(job, job.args, "plate_grid_index");
  const plateSubtractGridIndex = argOptNumber(job, job.args, "plate_subtract_grid_index");
  for (const [key, value] of [["plate_grid_index", plateGridIndex], ["plate_subtract_grid_index", plateSubtractGridIndex]] as const)
    if (value !== undefined && (!Number.isInteger(value) || value < 0))
      throw jobErr(job, `needs ${key} to be a non-negative integer (0-based grid index).`);
  const io = deps.io ?? defaultDocumentIo;
  let table;
  let extraTables: Awaited<ReturnType<typeof importTabularFileMulti>>["tables"] = [];
  let importNotes: string[] = [];
  try {
    let content: string | Uint8Array;
    if (deps.releaseReference) {
      const bytes = await readFileWithTimeout(() => io.readDataBytes(path), path);
      if (ext !== "csv" || await sha256(bytes) !== deps.releaseReference.csvSha256) {
        throw new Error("The saved CSV differs from the released file. Download the approved table again.");
      }
      content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } else {
      content = ext === "xlsx"
        ? await readFileWithTimeout(() => io.readDataBytes(path), path)
        : await readFileWithTimeout(() => io.readDataText(path), path);
    }
    const options: ImportTabularOptions = {
      sheets,
      plateOutputType: plateOutput as "xy" | "grouped" | undefined,
      plateSubtractBlanks: argOptBool(job, job.args, "plate_subtract_blanks", true),
      plateGridIndex,
      plateSubtractGridIndex,
      plateMultiGrid: argOptBool(job, job.args, "plate_multi_grid", true),
    };
    if (plateMapPath !== undefined) {
      options.plateMapText = await readFileWithTimeout(() => io.readDataText(plateMapPath), plateMapPath);
      options.plateMapName = fileName(plateMapPath);
    }
    const imported = await importTabularFileMulti(path, content, forcedTableType, false, options);
    table = imported.tables[0]!;
    extraTables = imported.tables.slice(1);
    importNotes = imported.notes;
  } catch (err) {
    if (err instanceof Error && err.message.includes("couldn't be read in time")) throw err;
    throw new Error(err instanceof Error ? err.message : String(err));
  }
  if (deps.releaseOperationId !== undefined &&
      (!deps.releaseReference || !isImportOperationId(deps.releaseOperationId))) {
    throw jobErr(job, "this import operation needs a valid release reference and operation id from the plugin host.");
  }
  const releaseSource = deps.releaseReference && {
    ...deps.releaseReference, tableSha256: await tableDigest(table.tableType, table.data),
    ...(deps.releaseOperationId && { importOperationId: deps.releaseOperationId }),
  };
  const tableName = name?.trim() ? name.trim() : fileTitle(path);
  // Idempotent retry: the same operation id with the same release returns
  // the one table it already created instead of importing a second copy.
  // The same id for a different release, or several matches, is refused —
  // reconciliation never guesses and never recreates. The project is
  // rechecked before every scan/return: a tab switch landing during the
  // file read must not let the scan disclose (or answer with) another
  // project's table, e.g. a duplicated tab carrying the operation id.
  let claim: ImportClaim | undefined;
  let claimKey: string | undefined;
  if (releaseSource && deps.releaseOperationId) {
    claimKey = `${deps.context?.projectId ?? job.project_id}\0${deps.releaseOperationId}`;
    let waitedOnCommitted = false;
    for (;;) {
      if (deps.context) requireOperation(deps.context, "create-table");
      const matches = Object.values(deps.getState().nodes).filter((node) =>
        node.type === "table" && node.releaseSource?.importOperationId === deps.releaseOperationId);
      if (matches.length > 0) {
        const existing = matches[0];
        if (matches.length !== 1 || !sameReleaseSource(existing.releaseSource, releaseSource)) {
          throw jobErr(job, "this import operation was already used for a different release — start a new import instead.");
        }
        return {
          result: {
            project_id: job.project_id,
            table_id: existing.id,
            name: existing.name,
            table_type: existing.tableType ? TABLES[existing.tableType].label : "",
            rows: existing.data?.rows.length ?? 0,
            data_columns: (existing.data?.columns.length ?? 1) - 1,
            release_source: existing.releaseSource,
            // Explicit: a retry never re-runs on-import workflows.
            workflow_outcome: { status: "not-run", reason: "already-imported" },
          },
          created: { table_id: existing.id },
        };
      }
      if (waitedOnCommitted) {
        throw jobErr(job, "this import operation already created a table that could not be read back here — ask titer_list_tables for it, or start a new import instead of retrying.");
      }
      const held = importClaims.get(claimKey);
      if (!held) {
        // Synchronous check-and-set: no await between the scan above,
        // this claim, and createTableWithData below.
        let release!: () => void;
        const done = new Promise<void>((resolve) => { release = resolve; });
        claim = { done, release, committed: false };
        importClaims.set(claimKey, claim);
        break;
      }
      await held.done;
      waitedOnCommitted = held.committed;
    }
  }
  try {
    const preState = deps.getState();
    const before = new Set(preState.rootOrder);
    const beforeRevision = preState.revision;
    if (deps.context) requireOperation(deps.context, "create-table", true);
    if (claim) claim.committed = true;
    const importedId = actions.createTableWithData(table.tableType, table.data, tableName, releaseSource);
    // Capture the receipt at commit: if the tab switches during the
    // settle, the table still exists in the origin project and this
    // receipt (not a post-commit throw) is what the caller gets, so
    // a retry reconciles instead of duplicating. Production
    // createTableWithData always returns the id; a void return falls
    // back to the same-project read-back below.
    const captured = importedId ? {
      table_id: importedId,
      name: capturedTableName(tableName, preState),
      table_type: TABLES[table.tableType].label,
      rows: table.data.rows.length,
      data_columns: table.data.columns.length - 1,
      notes: [...importNotes, ...table.notes],
      ...(releaseSource && { release_source: releaseSource }),
    } : undefined;
    await settleAfterDispatch(deps, beforeRevision);
    const projectChanged = contextProjectChanged(deps);
    const after = deps.getState();
    // Same receipt discipline as executeCreateTable: a returned id
    // must read back as a new table, and a void return resolves only
    // when exactly one new table appeared — a concurrent edit that
    // creates a second sheet makes the receipt ambiguous, so fail
    // loud instead of guessing the active/first new table.
    const createdId = projectChanged ? importedId : createdTableId(importedId, before, after);
    const created = !projectChanged && createdId ? after.nodes[createdId] : undefined;
    if (!createdId || (!projectChanged && !created)) {
      throw jobErr(job, "imported the file but its table id could not be read back — ask titer_list_tables for the new table.");
    }
    // Extra selected sheets (sweep 173 B1): one table each, named for
    // its sheet (or the caller's name plus the sheet). A tab switch
    // during settle stops further creation — the receipt says so
    // instead of writing into the wrong project.
    const extraReceipts: Record<string, unknown>[] = [];
    // Sweep 175 C6: extra sheets skipped because the project changed
    // mid-import are named in the receipt — never silently dropped.
    const skippedExtras: string[] = [];
    if (projectChanged) {
      for (const extra of extraTables) skippedExtras.push(extra.suggestedName ?? "Sheet");
    }
    if (!projectChanged) {
      for (const [extraIndex, extra] of extraTables.entries()) {
        const extraName = name?.trim() ? `${name.trim()} — ${extra.suggestedName ?? "Sheet"}` : (extra.suggestedName ?? tableName);
        const extraId = actions.createTableWithData(extra.tableType, extra.data, extraName);
        await settleAfterDispatch(deps, deps.getState().revision);
        const extraNode = extraId ? deps.getState().nodes[extraId] : undefined;
        extraReceipts.push({
          ...(extraId ? { table_id: extraId } : {}),
          name: extraNode?.name ?? extraName,
          table_type: TABLES[extra.tableType].label,
          rows: extra.data.rows.length,
          data_columns: extra.data.columns.length - 1,
          notes: extra.notes,
        });
        if (contextProjectChanged(deps)) {
          for (const rest of extraTables.slice(extraIndex + 1)) {
            skippedExtras.push(rest.suggestedName ?? "Sheet");
          }
          break;
        }
      }
    }
    const importWarnings = skippedExtras.length
      ? [
          `The project changed during import, so ${skippedExtras.length} selected sheet(s) were not imported: ${skippedExtras.join(", ")}. Import the file again in the original project to add them.`,
        ]
      : [];
    // Saved-workflow library hookup (seq 94 remainder): every saved
    // workflow whose on-import trigger matches this import runs against
    // the imported table, in saved order. The outcome is always
    // explicit in the receipt; a context change during settle means
    // matching workflows are NOT run in the wrong project — the
    // receipt says not-run instead of silently skipping or throwing.
    const matching = workflowsForImport(
      listSavedWorkflows(), table.tableType, created?.data ?? table.data);
    let workflowOutcome: { status: string; reason?: string; count?: number };
    let workflowReports: Awaited<ReturnType<typeof runWorkflowsOnImport>> | undefined;
    if (matching.length === 0) {
      workflowOutcome = { status: "none" };
    } else if (projectChanged) {
      workflowOutcome = { status: "not-run", reason: "project-changed" };
    } else if (!deps.actions) {
      workflowOutcome = { status: "not-run", reason: "no-actions" };
    } else {
      workflowReports = await runWorkflowsOnImport(
        workflowHostDeps(job, deps),
        matching,
        table.tableType,
        created?.data ?? table.data,
      );
      workflowOutcome = { status: "ran", count: workflowReports.length };
    }
    // Anonymous usage telemetry (Plane 10, Lane B): a successful MCP
    // data import, by format enum only (the path is never retained).
    recordImport(path);
    return {
      result: {
        project_id: job.project_id,
        ...(created ? {
          table_id: createdId,
          name: created.name,
          table_type: TABLES[table.tableType].label,
          rows: created.data?.rows.length ?? 0,
          data_columns: (created.data?.columns.length ?? 1) - 1,
          notes: [...importNotes, ...table.notes],
          ...(created.releaseSource && { release_source: created.releaseSource }),
        } : captured),
        ...(extraReceipts.length ? { tables: extraReceipts } : {}),
        ...(skippedExtras.length ? { tables_skipped: skippedExtras, warnings: importWarnings } : {}),
        workflow_outcome: workflowOutcome,
        ...(workflowReports ? { workflow_reports: workflowReports } : {}),
      },
      created: { table_id: createdId },
    };
  } finally {
    if (claim && claimKey) {
      if (importClaims.get(claimKey) === claim) importClaims.delete(claimKey);
      claim.release();
    }
  }
}

export async function executeCreateTable(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const type = argTableType(job, job.args);
  const name = argOptString(job, job.args, "name");
  if (name !== undefined && !name.trim()) throw jobErr(job, "needs a non-empty name.");
  const hasColumns = (job.args as Record<string, unknown> | null | undefined)?.columns !== undefined;
  const hasRows = (job.args as Record<string, unknown> | null | undefined)?.rows !== undefined;
  const preState = deps.getState();
  const before = new Set(preState.rootOrder);
  const beforeRevision = preState.revision;
  const args = job.args as Record<string, unknown> | null | undefined;
  if (deps.context) requireOperation(deps.context, "create-table");
  let returned: string | void = undefined;
  // Receipt fields captured at commit (below), so a tab switch
  // during settle returns this receipt instead of throwing the
  // committed create away and inviting a duplicate on retry.
  const capturedName = capturedTableName(name ?? "Table", preState);
  let capturedRows = 0;
  let capturedDataColumns = 0;
  if (!hasColumns && !hasRows) {
    // Marks/colors address cells of the supplied data — without it there
    // is nothing to mark, and silently dropping them is seq 757.
    if (args?.excluded != null || args?.cell_backgrounds != null || args?.row_groups != null) {
      throw jobErr(job, "needs columns and rows with excluded, cell_backgrounds, or row_groups — pass them together, or omit all for an empty table.");
    }
    // The empty table of that type — Table ▸ New Table, with its
    // defaults. Routed through createTableWithData even unnamed
    // (same reducer default data and nextName("Table") naming) so
    // the commit returns the id the receipt is captured from.
    const data = TABLES[type].defaultData();
    capturedRows = data.rows.length;
    capturedDataColumns = data.columns.length - 1;
    returned = insertTable(actions.createTableWithData, type, data, name ?? "Table", deps.context);
  } else {
    if (!hasColumns || !hasRows) {
      throw jobErr(job, "needs columns and rows together — pass both, or neither for an empty table.");
    }
    const data = buildTableData(job, type, args?.columns, args?.rows, undefined, args?.excluded, args?.row_groups, args?.cell_backgrounds);
    capturedRows = data.rows.length;
    capturedDataColumns = data.columns.length - 1;
    returned = insertTable(actions.createTableWithData, type, data, name ?? "Table", deps.context);
  }
  await settleAfterDispatch(deps, beforeRevision);
  const projectChanged = contextProjectChanged(deps);
  const after = deps.getState();
  // No post-commit requireOperation throw: production
  // createTableWithData always returns the id; a void return can
  // only be read back in the same project.
  const createdId = projectChanged ? returned : createdTableId(returned, before, after);
  if (!createdId) {
    throw jobErr(job, "created the table but its id could not be read back — ask titer_list_tables for the new table.");
  }
  const created = projectChanged ? undefined : after.nodes[createdId];
  return {
    result: {
      project_id: job.project_id,
      table_id: createdId,
      name: created?.name ?? capturedName,
      table_type: TABLES[type].label,
      rows: created ? created.data?.rows.length ?? 0 : capturedRows,
      data_columns: created ? (created.data?.columns.length ?? 1) - 1 : capturedDataColumns,
    },
    created: { table_id: createdId },
  };
}

export async function executeWriteTable(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const tableId = argString(job, job.args, "table_id");
  const node = tableNode(job, deps.getState(), tableId);
  if (node.frozen) {
    throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before writing to it.`);
  }
  const type = node.tableType ?? "column";
  const columns = (job.args as Record<string, unknown> | null | undefined)?.columns;
  const rows = (job.args as Record<string, unknown> | null | undefined)?.rows;
  if (columns === undefined || rows === undefined) {
    throw jobErr(job, "needs columns and rows (the whole table).");
  }
  // BUG-17: a whole-data replace with zero rows would silently erase
  // the table's data and report success. Empty tables are made with
  // titer_create_table (omit columns and rows) and emptied with
  // titer_edit_table delete-rows — never here.
  if (Array.isArray(rows) && rows.length === 0) {
    throw jobErr(
      job,
      "needs rows to be a non-empty array — writing zero rows would erase the table's data. To empty a table, delete its rows with titer_edit_table (delete-rows); to start a new empty table, use titer_create_table with no columns or rows.",
    );
  }
  const label = argOptString(job, job.args, "label") ?? "Edit Table";
  const excluded = (job.args as Record<string, unknown> | null | undefined)?.excluded;
  const rowGroups = (job.args as Record<string, unknown> | null | undefined)?.row_groups;
  const cellBackgrounds = (job.args as Record<string, unknown> | null | undefined)?.cell_backgrounds;
  const data = buildTableData(job, type, columns, rows, node.data, excluded, rowGroups, cellBackgrounds);
  // Integer-only columns (seq 337) refuse a write that would put a
  // fraction in them — whole write refused, cells named, never rounded.
  // Declarations carry over the replace (buildTableData), keyed by name.
  // A fraction already sitting in the same cell before this write is
  // pre-existing data (the column may have been declared around it, as
  // the grid allows) — only offenders this write introduces refuse it.
  const intProblems = integerDataProblems(data).filter((p) => node.data?.rows[p.r]?.[p.c] !== p.value);
  if (intProblems.length) throw jobErr(job, integerProblemMessage(intProblems));
  if (JSON.stringify(data) === JSON.stringify(node.data)) {
    // The same table back: no undo step, no dirty flag.
    return {
      result: {
        project_id: job.project_id,
        table_id: tableId,
        rows: data.rows.length,
        data_columns: data.columns.length - 1,
      },
    };
  }
  actions.updateTable(tableId, data, label);
  await deps.flush?.();
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      rows: data.rows.length,
      data_columns: data.columns.length - 1,
    },
  };
}

export async function executeEditTable(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const tableId = argString(job, job.args, "table_id");
  const op = argString(job, job.args, "op");
  const state = deps.getState();
  const beforeRevision = state.revision;
  const node = tableNode(job, state, tableId);
  if (node.frozen) {
    throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before editing it.`);
  }
  const type = node.tableType ?? "column";
  const data = node.data ?? { columns: ["Title"], rows: [] };
  // One grid-menu op: a new TableData via the table-data.ts helpers,
  // the Undo label the grid uses, and the `move` that lets the table's
  // analyses and graphs follow renames and row moves. `next === data`
  // is a helper refusing the op — a plain error, never a silent no-op
  // dispatch (which would still cost an undo step).
  let next: TableData | null = null;
  let unplacedNames = 0;
  let label = "";
  let move: TableMove | undefined;
  switch (op) {
    case "insert-rows": {
      const at = argInt(job, job.args, "at");
      const count = argInt(job, job.args, "count", 1);
      if (count < 1) throw jobErr(job, "needs count to be at least 1.");
      if (at > data.rows.length) {
        throw jobErr(job, `has no row ${at} to insert above — the table holds ${data.rows.length} stored rows.`);
      }
      label = `Insert ${plural(count, "Row")}`;
      move = { rows: rowsInserted(at, count) };
      next =
        at < data.rows.length
          ? insertRows(data, at, count)
          : {
              ...data,
              rows: [...data.rows, ...emptyRows(count, data.columns.length)],
              rowGroups: data.rowGroups ? growRowGroups(data.rowGroups, count) : undefined,
            };
      break;
    }
    case "delete-rows": {
      const at = argInt(job, job.args, "at");
      const count = argInt(job, job.args, "count", 1);
      if (count < 1) throw jobErr(job, "needs count to be at least 1.");
      if (at >= data.rows.length) {
        throw jobErr(job, `has no row ${at} to delete — the table holds ${data.rows.length} stored rows.`);
      }
      const n = Math.min(count, data.rows.length - at);
      label = `Delete ${plural(n, "Row")}`;
      move = { rows: rowsDeleted(at, n) };
      next = deleteRows(data, at, n);
      break;
    }
    case "insert-columns": {
      if (isGrouped(data) || isNested(data)) {
        throw jobErr(job, "cannot insert a column into a grouped or nested table — its columns come from its groups, not from inserts.");
      }
      const at = argInt(job, job.args, "at");
      const count = argInt(job, job.args, "count", 1);
      if (count < 1) throw jobErr(job, "needs count to be at least 1.");
      if (at < 1 || at > data.columns.length) {
        throw jobErr(job, `has no column ${at} to insert before — columns run 1 to ${data.columns.length} (column 0 is the row titles).`);
      }
      label = `Insert ${plural(count, "Column")}`;
      next = insertColumns(data, at, count, type);
      // TITER-588 follow-up 4: the insertion carries its column-move,
      // so a fit pinned at or after the insertion point shifts with its
      // column — without it the fit keeps the old slot, which the column
      // that moved into it silently rebinds it to.
      move = columnsInserted(data, at, count);
      break;
    }
    case "delete-columns": {
      if (isGrouped(data) || isNested(data)) {
        throw jobErr(job, "cannot delete a column from a grouped or nested table — its columns come from its groups, not from deletes.");
      }
      const at = argInt(job, job.args, "at");
      const count = argInt(job, job.args, "count", 1);
      if (count < 1) throw jobErr(job, "needs count to be at least 1.");
      if (at < 1 || at >= data.columns.length) {
        throw jobErr(job, `has no column ${at} to delete — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`);
      }
      next = deleteColumns(data, at, count);
      if (next === data) throw jobErr(job, "cannot delete the table's last data column — a table keeps at least one.");
      // TITER-588 follow-up 3: the deletion carries its column-move, so
      // a fit pinned to a deleted column is orphaned and survivors
      // remap — without it the fit keeps the old slot, which a
      // same-titled surviving column silently rebinds it to.
      move = columnsDeleted(data, at, count);
      label = `Delete ${plural(data.columns.length - next.columns.length, "Column")}`;
      break;
    }
    case "rename-column": {
      const column = argInt(job, job.args, "column");
      const name = argString(job, job.args, "name");
      if (column >= data.columns.length) {
        throw jobErr(job, `has no column ${column} — the table has ${data.columns.length} columns (0 is the row titles).`);
      }
      const old = data.columns[column];
      if (name === old) break; // already that name: no-op success, no undo step
      if (!name.trim()) throw jobErr(job, "needs a non-empty column name.");
      if (data.columns.includes(name)) throw jobErr(job, `has a column named “${name}” already.`);
      label = "Rename Column";
      move = { renamed: { [old]: name } };
      next = renameColumn(data, column, name);
      if (next === data) throw jobErr(job, `cannot rename column ${column} to “${name}”.`);
      break;
    }
    case "rename-group": {
      if (!isGrouped(data) && !isNested(data)) {
        throw jobErr(job, "cannot rename a group — only grouped and nested tables have groups.");
      }
      const column = argInt(job, job.args, "column");
      const name = argString(job, job.args, "name");
      if (column < leadOf(data) || column >= data.columns.length) {
        throw jobErr(job, `has no group at column ${column} — the groups start at column ${leadOf(data)}.`);
      }
      const oldKey = seriesKeyOf(data.columns[column]);
      if (name === oldKey) break; // already that name: no-op success
      if (!name.trim() || name.includes(":")) {
        throw jobErr(job, "needs a non-empty group name without a “:” in it.");
      }
      if (data.columns.some((n) => seriesKeyOf(n) === name)) {
        throw jobErr(job, `has a group named “${name}” already.`);
      }
      label = "Rename Group";
      move = { renamed: { [oldKey]: name } };
      next = renameGroup(data, oldKey, name);
      if (next === data) throw jobErr(job, `cannot rename group “${oldKey}” to “${name}”.`);
      break;
    }
    case "rename-subgroup": {
      // Nested tables only: the subgroup's name within its group (the
      // grid's inline subgroup edit). `column` picks any of the
      // subgroup's sub-columns; the group and old subgroup come from
      // its "Group:Subgroup:Replicate" name, as in the UI edit.
      if (!isNested(data)) {
        throw jobErr(job, "cannot rename a subgroup — only nested tables have subgroups.");
      }
      const column = argInt(job, job.args, "column");
      const name = argString(job, job.args, "name");
      if (column < leadOf(data) || column >= data.columns.length) {
        throw jobErr(job, `has no subgroup at column ${column} — the subgroups start at column ${leadOf(data)}.`);
      }
      const parts = data.columns[column].split(":");
      if (parts.length !== 3) {
        throw jobErr(job, `column ${column} (“${data.columns[column]}”) is not a subgroup sub-column.`);
      }
      const [groupKey, oldSub] = parts as [string, string, string];
      if (name === oldSub) break; // already that name: no-op success
      if (!name.trim() || name.includes(":")) {
        throw jobErr(job, "needs a non-empty subgroup name without a “:” in it.");
      }
      if (data.columns.some((n) => {
        const p = n.split(":");
        return p.length === 3 && p[0] === groupKey && p[1] === name;
      })) {
        throw jobErr(job, `group “${groupKey}” already has a subgroup named “${name}”.`);
      }
      label = "Rename Subgroup";
      next = renameSubgroup(data, groupKey, oldSub, name);
      if (next === data) throw jobErr(job, `cannot rename subgroup “${oldSub}” of group “${groupKey}” to “${name}”.`);
      // The grid passes the renamed columns through so per-point styles
      // follow the rename (grid.tsx subgroup edit).
      move = {
        renamed: Object.fromEntries(
          data.columns
            .map((n, i) => [n, next!.columns[i]] as const)
            .filter(([from, to]) => from !== to),
        ),
      };
      break;
    }
    case "paste-names": {
      // The grid's "Paste Column/Group/Data Set Names": `text` is the
      // clipboard block (a row or a column of names), pasted from
      // `column` rightwards — the helper parses, validates and reports
      // names that did not fit, exactly as the menu action does.
      const column = argInt(job, job.args, "column");
      const text = argString(job, job.args, "text");
      if (column >= data.columns.length) {
        throw jobErr(job, `has no column ${column} to paste names at — the table has ${data.columns.length} columns (0 is the row titles).`);
      }
      const pasted = pasteNames(data, type, column, text);
      if ("problem" in pasted) throw jobErr(job, pasted.problem);
      unplacedNames = pasted.unplaced;
      if (pasted.data === data) break; // nothing renamed: no-op success, no undo step
      label = "Paste Names";
      move = { renamed: pasted.renamed };
      next = pasted.data;
      break;
    }
    case "exclude-cells":
    case "include-cells": {
      const include = op === "include-cells";
      const cells = argStringArray(job, job.args, "cells");
      if (cells.length === 0) throw jobErr(job, "needs at least one cell in cells.");
      const keys: string[] = [];
      for (const key of cells) {
        const [r, c] = /^\d+,\d+$/.test(key) ? key.split(",").map(Number) : [Infinity, Infinity];
        if (r >= data.rows.length || c >= data.columns.length || c < 1) {
          throw jobErr(job, `has a cell “${key}” outside the table (${data.rows.length} rows, ${data.columns.length} columns; column 0 is never excluded).`);
        }
        if (!include && data.rows[r][c] === null) {
          throw jobErr(job, `cannot exclude cell “${key}” — it holds no value, and an excluded empty cell would stay marked when a value is typed there later.`);
        }
        keys.push(`${r},${c}`);
      }
      label = include ? "Include in Analysis" : "Exclude from Analysis";
      const kept = new Set(data.excluded ?? []);
      for (const key of keys) {
        if (include) kept.delete(key);
        else kept.add(key);
      }
      const sorted = [...kept].sort((a, b) => {
        const [ar, ac] = a.split(",").map(Number);
        const [br, bc] = b.split(",").map(Number);
        return ar - br || ac - bc;
      });
      next = { ...data, excluded: sorted.length ? sorted : undefined };
      break;
    }
    case "set-cell-background": {
      // Prism's paint-bucket (seq 325): one cell, one of the 8 colors,
      // or null to clear it. A color is presentation only — the value
      // stays, and an empty cell or a row title (column 0) can be
      // painted too (a cell flagged to be filled in, a row flagged).
      const row = argInt(job, job.args, "at_row");
      const col = argInt(job, job.args, "at_col");
      if (row < 0 || row >= data.rows.length || col < 0 || col >= data.columns.length) {
        throw jobErr(
          job,
          `has no cell (${row}, ${col}) — the table holds ${data.rows.length} rows and ${data.columns.length} columns.`,
        );
      }
      const colorRaw = (job.args as Record<string, unknown> | null | undefined)?.color;
      const color = colorRaw === undefined || colorRaw === null ? null : colorRaw;
      if (color !== null && !isCellBackgroundColor(color)) {
        throw jobErr(
          job,
          `has color “${String(colorRaw)}” — the colors are ${CELL_BACKGROUND_COLORS.join(", ")}, or null to clear.`,
        );
      }
      label = color === null ? "Clear Cell Background Color" : `Cell Background Color: ${CELL_BACKGROUND_LABELS[color]}`;
      const painted = setCellBackground(data, { r0: row, r1: row, c0: col, c1: col }, color);
      if (painted !== data) next = painted; // already that color: no-op success, no undo step
      break;
    }
    case "freeze-title": {
      const frozen = argBool(job, job.args, "frozen");
      if ((data.freezeTitle ?? false) === frozen) break; // already that way: no-op success
      label = "Keep Visible";
      next = { ...data, freezeTitle: frozen ? true : undefined };
      break;
    }
    case "convert-comma-decimals": {
      if (!hasCommaDecimals(data)) break; // nothing to convert: no-op success
      label = "Convert Decimal Commas to Points";
      next = convertCommaDecimals(data);
      break;
    }
    case "convert-thousands-grouped": {
      // Mirror of convert-comma-decimals for Excel thousands separators
      // ("10,000" -> "10000"): the grid banner/menu op (seq 951) had no
      // MCP surface, so an agent could not clear grouped cells that read
      // as text. Sweep 171: read the stored decimal-separator
      // preference like the grid does — under a comma separator
      // "10,000" is a decimal-comma number, not a grouped one, and
      // only the alternate spellings (space/apostrophe grouping,
      // typographic minus) convert.
      const separator = loadDecimalSeparator();
      if (!hasThousandsGrouped(data, separator)) break; // nothing to convert: no-op success
      label = "Convert Thousands Separators to Numbers";
      next = convertThousandsGrouped(data, separator);
      break;
    }
    case "paste-link": {
      // Linked paste (Prism 11, seq 168): paste a data file as a link at
      // (row, column) — the values land and the link is stored, so a
      // later refresh re-reads the file into the same region.
      const sourcePath = argString(job, job.args, "source_path");
      if (!isLinkedSourcePath(sourcePath)) {
        throw jobErr(job, `needs source_path to name a data file (.csv, .tsv, .txt or .xlsx), not “${sourcePath}”.`);
      }
      const row = argInt(job, job.args, "row", 0);
      const col = argInt(job, job.args, "column", 0);
      const autoUpdate = argOptBool(job, job.args, "auto_update", true);
      const kind = linkedPasteKindOf(sourcePath);
      const sourceName = fileName(sourcePath);
      const content = await readLinkedSource(job, deps, sourcePath, kind);
      let block: (string | null)[][];
      try {
        block = await parseLinkedSource(sourceName, content);
      } catch (err) {
        throw jobErr(job, err instanceof Error ? err.message : "couldn't be read as data.");
      }
      const width = block.reduce((w, r) => Math.max(w, r.length), 0);
      const link: LinkedPaste = {
        sourcePath,
        sourceName,
        kind,
        row,
        col,
        rows: block.length,
        cols: width,
        autoUpdate,
      };
      const res = applyLinkedBlock(data, link, block, type);
      if (res.changed) {
        label = "Paste Link";
        next = res.data;
        break;
      }
      // The values already match: still a link when there wasn't this one.
      if (JSON.stringify(data.linkedPaste) !== JSON.stringify(link)) {
        label = "Paste Link";
        next = { ...data, linkedPaste: link };
      }
      break;
    }
    case "remove-link": {
      // Linked paste (Prism 11, seq 168): the values stay, the link goes.
      if (!data.linkedPaste) {
        throw jobErr(job, "has no linked paste to remove — paste a file as a link first (paste-link).");
      }
      label = "Break Link";
      next = { ...data, linkedPaste: undefined };
      break;
    }
    case "set-summary-format": {
      // Seq 208: the sub-column format (raw replicates, or
      // pre-calculated summaries) is a table setting on grouped, XY
      // and nested tables — the MCP twin of the Groups / Replicates
      // panel's format picker. Values stay in their group's slot;
      // narrowing to a shorter format drops only the slots past its
      // width, exactly as the UI does (the helpers decide that).
      if (type !== "grouped" && type !== "xy" && type !== "nested") {
        throw jobErr(
          job,
          `cannot set a sub-column format — only grouped, xy and nested tables have sub-columns, and this is a ${type} table.`,
        );
      }
      const format = argString(job, job.args, "format") as SummaryFormat;
      if (!SUMMARY_FORMATS.some((f) => f.value === format)) {
        throw jobErr(
          job,
          `has no sub-column format “${format}” — the formats are ${SUMMARY_FORMATS.map((f) => f.value).join(", ")}.`,
        );
      }
      if (summaryFormatOf(data) === format) break; // already that format: no-op success
      label = "Change Sub-column Format";
      next =
        type === "xy"
          ? applySummaryFormatXY(data, format)
          : type === "nested"
            ? applySummaryFormatNested(data, format)
            : applySummaryFormat(data, format);
      break;
    }
    case "set-x-format": {
      // Seq 332: what an XY table's X column holds (numbers, dates or
      // elapsed times) and how dates/elapsed times convert to numbers —
      // the MCP twin of the X Format panel. The cells keep their typed
      // text; the conversion is what the analyses and graphs see.
      if (type !== "xy") {
        throw jobErr(
          job,
          `cannot set an X format — only XY tables have an X column, and this is a ${type} table.`,
        );
      }
      const format = argString(job, job.args, "x_format") as XColumnFormat;
      if (!isXColumnFormat(format)) {
        throw jobErr(
          job,
          `has no X format “${format}” — the formats are numbers, date or elapsed.`,
        );
      }
      const units = argOptString(job, job.args, "x_units");
      if (units !== undefined && !isDateUnit(units)) {
        throw jobErr(
          job,
          `has no X unit “${units}” — the units are seconds, minutes, hours, days, weeks or years.`,
        );
      }
      const startDate = argOptString(job, job.args, "x_start_date");
      if (startDate !== undefined && parseDateCell(startDate) === null) {
        throw jobErr(job, `has no start date “${startDate}” — give a date the X column can read, like 2024-01-16.`);
      }
      const dayFirst = argOptBool(job, job.args, "x_day_first", data.xConversion?.dayFirst ?? false);
      const conversion: XConversion = {
        units: units ?? data.xConversion?.units ?? "days",
        ...(startDate === undefined
          ? data.xConversion?.startDate === undefined
            ? {}
            : { startDate: data.xConversion.startDate }
          : { startDate }),
        ...(dayFirst ? { dayFirst } : {}),
      };
      const nextData = changeXFormat(data, format, conversion);
      if (nextData === data) break; // already that format and conversion: no-op success
      label = "Change X Format";
      next = nextData;
      break;
    }
    case "add-calculated-variable":
    case "set-calculated-variable":
    case "remove-calculated-variable": {
      // Calculated Variables (Prism 11, seq 156): Multiple Variables
      // tables only — the formula core lives in lib/calcvars.ts.
      if (type !== "multiple") {
        throw jobErr(job, `cannot use ${op} — calculated variables only exist in Multiple Variables tables, and this is a ${type} table.`);
      }
      const name = argString(job, job.args, "name");
      if (op === "remove-calculated-variable") {
        if (!isCalculatedColumn(data, name)) {
          throw jobErr(job, `has no calculated variable named “${name}” — ask titer_list_tables for the table's variables first.`);
        }
        label = "Remove Calculated Variable";
        next = removeCalculatedVariable(data, name);
        break;
      }
      const formula = argString(job, job.args, "formula");
      const bare = formula.startsWith("=") ? formula.slice(1) : formula;
      const res =
        op === "add-calculated-variable"
          ? addCalculatedVariable(data, name, bare)
          : setCalculatedFormula(data, name, bare);
      if ("error" in res) throw jobErr(job, res.error);
      label = op === "add-calculated-variable" ? "Add Calculated Variable" : "Edit Calculated Variable";
      next = res.data;
      break;
    }
    case "set-variable-type": {
      // Seq 331: a Multiple Variables column's type, set by hand
      // (manual) — the MCP twin of the Variable Types panel's picker.
      // Auto-detect never overwrites a manual type afterwards.
      if (type !== "multiple") {
        throw jobErr(
          job,
          `cannot set a variable type — only Multiple Variables tables have variable types, and this is a ${type} table.`,
        );
      }
      const column = argInt(job, job.args, "column");
      const variableType = argString(job, job.args, "variable_type");
      if (!isVariableType(variableType)) {
        throw jobErr(
          job,
          `has no variable type “${variableType}” — the types are categorical, continuous and label.`,
        );
      }
      if (column < 1 || column >= data.columns.length) {
        throw jobErr(
          job,
          `has no column ${column} — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`,
        );
      }
      const name = data.columns[column];
      const current = variableTypesOf(data)[name];
      if (current.type === variableType && current.manual) break; // already that way: no-op success
      label = "Set Variable Type";
      next = setVariableType(data, name, variableType);
      break;
    }
    case "set-level-order": {
      // Seq 340: a Multiple Variables column's level order, set by hand
      // — the MCP twin of the Variable Types panel's Level Order
      // section. A later write appends a new level at the end (the
      // store funnel maintains the stored order on every edit).
      if (type !== "multiple") {
        throw jobErr(
          job,
          `cannot set a level order — only Multiple Variables tables have level orders, and this is a ${type} table.`,
        );
      }
      const column = argInt(job, job.args, "column");
      const levelOrder = argStringArray(job, job.args, "level_order");
      if (column < 1 || column >= data.columns.length) {
        throw jobErr(
          job,
          `has no column ${column} — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`,
        );
      }
      const name = data.columns[column];
      if (variableTypesOf(data)[name]?.type !== "categorical") {
        throw jobErr(
          job,
          `column “${name}” is not a categorical variable — only a categorical column has a level order.`,
        );
      }
      if (levelOrder.length === 0) {
        throw jobErr(job, `needs level_order to name at least one level.`);
      }
      const entry = entryLevelKeys(data, name);
      const unknown = levelOrder.find((l) => !entry.includes(l.trim().toLowerCase()));
      if (unknown !== undefined) {
        throw jobErr(
          job,
          `column “${name}” has no level “${unknown}” — ask titer_list_tables for the column's levels first.`,
        );
      }
      const ordered = setLevelOrder(data, name, levelOrder);
      if (ordered === data) break; // already that way: no-op success
      label = "Set Level Order";
      next = ordered;
      break;
    }
    case "set-decimal-places": {
      // Seq 374: a data column's decimal places, set by hand — the MCP
      // twin of the grid's Decimal Places submenu. Display-only: the
      // stored values keep full precision, only the grid rounds what it
      // shows. places is 0–6, or null to clear back to Default (full
      // precision); an out-of-range value errors plainly, never silently
      // clamps (the GUI clamps, MCP errors). Not offered on contingency
      // or survival tables, per decimalsSupported.
      if (!decimalsSupported(type)) {
        throw jobErr(
          job,
          `cannot set decimal places — ${type} tables do not offer decimal places.`,
        );
      }
      const column = argInt(job, job.args, "column");
      if (column < 1 || column >= data.columns.length) {
        throw jobErr(
          job,
          `has no column ${column} — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`,
        );
      }
      const raw = (job.args as Record<string, unknown> | null | undefined)?.places;
      if (raw === undefined) {
        throw jobErr(job, `needs places (0–6, or null to clear to Default).`);
      }
      const places =
        raw === null
          ? undefined
          : typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 6
            ? raw
            : (() => {
                throw jobErr(job, `needs places to be 0–6, not ${JSON.stringify(raw)}.`);
              })();
      const name = data.columns[column];
      if (decimalPlacesOf(data, name) === places) break; // already that way: no-op success
      label = places === undefined ? "Decimal Places: Default" : `Decimal Places: ${places}`;
      next = setDecimalPlaces(data, name, places);
      break;
    }
    case "paste-transposed": {
      // Seq 230, the MCP half of Edit ▸ Paste Transposed: `rows` is the
      // clipboard block; it lands transposed (rows become columns) at
      // (at_row, at_col), growing the table as a GUI paste does.
      const raw = (job.args as Record<string, unknown> | null | undefined)?.rows;
      if (
        !Array.isArray(raw) ||
        raw.length === 0 ||
        raw.some(
          (row) =>
            !Array.isArray(row) ||
            row.some((v) => v !== null && typeof v !== "string" && typeof v !== "number"),
        )
      ) {
        throw jobErr(job, "needs rows to be a non-empty array of rows, each an array of strings, numbers or null.");
      }
      const block = (raw as (string | number | null)[][]).map((row) =>
        row.map((v) => (v === null ? null : String(v))),
      );
      const atRow = argInt(job, job.args, "at_row", 0);
      const atCol = argInt(job, job.args, "at_col", 0);
      if (atRow > data.rows.length || atCol >= data.columns.length) {
        throw jobErr(
          job,
          `has no cell (${atRow}, ${atCol}) to paste at — the table holds ${data.rows.length} rows and ${data.columns.length} columns.`,
        );
      }
      // Integer-only columns (seq 337): the transposed block refuses whole
      // if it would write a fraction into one — the grid paste rule.
      const landed = transposeBlock(block);
      const pasteProblems = integerBlockProblems(data, atRow, atCol, landed);
      if (pasteProblems.length) throw jobErr(job, integerProblemMessage(pasteProblems));
      label = "Paste Transposed";
      next = writeBlock(data, atRow, atCol, landed, type);
      break;
    }
    case "generate-series": {
      // Create Series (Prism: Insert → Create Series…; seq 169): fill
      // a column with an arithmetic or geometric series. Defaults
      // follow the dialog: the X column on XY/Survival tables, from
      // row 0, for the table's stored rows, starting at 0 in steps of 1.
      const column =
        argOptNumber(job, job.args, "column") ??
        (type === "xy" || type === "survival"
          ? 1
          : (() => {
              throw jobErr(job, "needs column — only XY and Survival tables default to the X column (1).");
            })());
      if (column < 1) {
        throw jobErr(job, "needs a data column (1 or later) — column 0 holds the row titles, and takes no series.");
      }
      if (column >= data.columns.length) {
        throw jobErr(job, `has no column ${column} — the table has ${data.columns.length} columns (0 is the row titles).`);
      }
      const at = argInt(job, job.args, "at", 0);
      if (at > data.rows.length) {
        throw jobErr(job, `has no row ${at} to start at — the table holds ${data.rows.length} stored rows.`);
      }
      const count = argOptNumber(job, job.args, "count") ?? Math.max(1, data.rows.length - at);
      const spec = {
        count,
        first: argOptNumber(job, job.args, "first") ?? 0,
        mode: ((argOptString(job, job.args, "mode") ?? "arithmetic") as SeriesMode),
        step: argOptNumber(job, job.args, "step") ?? 1,
      };
      const problem = validateSeriesSpec(spec);
      if (problem) throw jobErr(job, problem);
      // Integer-only columns (seq 337): a fractional series refuses whole,
      // the grid's Create Series rule — never rounded into the column.
      const series = generateSeries(spec);
      const seriesProblems = integerBlockProblems(
        data,
        at,
        column,
        series.map((v) => [String(v)]),
      );
      if (seriesProblems.length) throw jobErr(job, integerProblemMessage(seriesProblems));
      label = "Create Series";
      next = fillSeries(data, column, at, series);
      break;
    }
    case "add-data-set": {
      // Data sets (seq 309): the dialog's Add — a new empty set at the end.
      label = "Add Data Set";
      next = addDataSet(data, type);
      break;
    }
    case "reorder-data-set": {
      // Data sets (seq 309): the dialog's Up/Down — move the named set
      // to data-set position `at` (0-based). The graphs' series follow
      // the table order, so no graph edit is needed.
      const name = argString(job, job.args, "name");
      const sets = dataSetsOf(data, type);
      const from = sets.findIndex((s) => s.name === name);
      if (from < 0) {
        throw jobErr(
          job,
          `has no data set “${name}” — the sets are ${sets.map((s) => s.name).join(", ")}.`,
        );
      }
      const to = argInt(job, job.args, "at");
      if (to < 0 || to >= sets.length) {
        throw jobErr(
          job,
          `has no data-set position ${to} — the table has ${sets.length} data sets (0 to ${sets.length - 1}).`,
        );
      }
      if (from === to) break; // already there: no-op success
      label = "Reorder Data Sets";
      next = reorderDataSet(data, type, from, to);
      // TITER-588 follow-up 2: the permutation travels with the edit, so
      // the analyses pinned by column index follow the moved columns
      // (followTable remaps their yColumn) instead of keeping the old slot.
      const order = reorderColumnOrder(data, type, from, to);
      if (order) move = { permuted: order };
      break;
    }
    case "remove-data-set": {
      // Data sets (seq 309): the dialog's Remove. Without `confirm`, an
      // analysis that runs on the set blocks the removal with its name
      // instead of orphaning silently; with `confirm: true` the removal
      // goes through the store's removeDataSet, so the orphaning lands
      // in the same undo step. The last set is refused outright.
      const name = argString(job, job.args, "name");
      const sets = dataSetsOf(data, type);
      const index = sets.findIndex((s) => s.name === name);
      if (index < 0) {
        throw jobErr(
          job,
          `has no data set “${name}” — the sets are ${sets.map((s) => s.name).join(", ")}.`,
        );
      }
      const dependents = dependentAnalyses(state.nodes, tableId, name);
      const confirm = argOptBool(job, job.args, "confirm", false);
      if (dependents.length > 0 && !confirm) {
        throw jobErr(
          job,
          `data set “${name}” can't be removed yet — ${dependents.map((n) => `“${n.name}”`).join(", ")} ${dependents.length > 1 ? "run" : "runs"} on it. Pass confirm: true to remove it and orphan ${dependents.length > 1 ? "those analyses" : "that analysis"} (frozen results, re-pointable).`,
        );
      }
      const removed = removeDataSet(data, type, index);
      if ("error" in removed) throw jobErr(job, removed.error);
      const beforeRevision = state.revision;
      actions.removeDataSet(tableId, removed.data, name, "Remove Data Set");
      await settleAfterDispatch(deps, beforeRevision);
      return {
        result: {
          project_id: job.project_id,
          table_id: tableId,
          rows: removed.data.rows.length,
          data_columns: removed.data.columns.length - 1,
          data_sets: dataSetsOf(removed.data, type).map((s) => s.name),
          orphaned_analyses: dependents.map((n) => n.name),
        },
      };
    }
    case "sort-rows": {
      // Seq 334: sort the rows by one data column (stable; numbers before
      // text, blanks last both ways). Refused over row bands — they tile
      // the rows and must stay together; the grid alerts the same way.
      const column = argInt(job, job.args, "column");
      const directionRaw = argOptString(job, job.args, "direction") ?? "asc";
      if (directionRaw !== "asc" && directionRaw !== "desc") {
        throw jobErr(job, `needs direction to be “asc” or “desc”, not “${directionRaw}”.`);
      }
      if (column < 1 || column >= data.columns.length) {
        throw jobErr(job, `has no column ${column} to sort by — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`);
      }
      if (data.rowGroups?.length) {
        throw jobErr(job, "cannot sort rows — the table's rows are in bands (a third factor) that must stay together. Remove the bands, then sort.");
      }
      const order = rowOrderForSort(data, column, directionRaw);
      if (!order) throw jobErr(job, `cannot sort rows by column ${column}.`);
      if (order.every((old, i) => old === i)) break; // already sorted: no-op success
      label = directionRaw === "asc" ? "Sort Rows Ascending" : "Sort Rows Descending";
      move = rowsSortedMove(data, column, directionRaw);
      next = sortRowsByColumn(data, column, directionRaw);
      break;
    }
    case "rename-subcolumn": {
      // Seq 335: rename the part after the last “:” of one column (the
      // error/summary subcolumn title on grouped/nested tables). Blank,
      // colon-bearing and duplicate titles refuse by name.
      const column = argInt(job, job.args, "column");
      const name = argString(job, job.args, "name");
      if (column < 0 || column >= data.columns.length) {
        throw jobErr(job, `has no column ${column} — the table has ${data.columns.length} columns (0 is the row titles).`);
      }
      const old = data.columns[column];
      if (!old.includes(":")) {
        throw jobErr(job, `column ${column} (“${old}”) has no subcolumn title to rename — grouped and nested tables name their subcolumns “Group:Suffix”.`);
      }
      const clean = name.trim();
      if (!clean || clean.includes(":")) {
        throw jobErr(job, "needs a non-empty subcolumn title without a “:” in it.");
      }
      const suffix = old.slice(old.lastIndexOf(":") + 1);
      if (clean === suffix) break; // already that title: no-op success
      const nextName = old.slice(0, old.lastIndexOf(":") + 1) + clean;
      if (data.columns.includes(nextName)) {
        throw jobErr(job, `has a column named “${nextName}” already — the renamed subcolumn would collide with it.`);
      }
      label = "Rename Subcolumn";
      move = { renamed: { [old]: nextName } };
      next = renameSubcolumn(data, column, name);
      if (next === data) throw jobErr(job, `cannot rename the subcolumn of column ${column} to “${name}”.`);
      break;
    }
    case "set-integer-column": {
      // Seq 337: declare (or clear) whole-number-only entry on one column.
      // Existing values stand either way (the grid toggle is the same);
      // the guard bites on later writes, which refuse fractions by name.
      const column = argInt(job, job.args, "column");
      const integer = argBool(job, job.args, "integer");
      if (column < 1 || column >= data.columns.length) {
        throw jobErr(job, `has no column ${column} — data columns run 1 to ${data.columns.length - 1} (column 0 is the row titles).`);
      }
      if (isIntegerColumn(data, column) === integer) break; // already that way: no-op success
      label = integer ? "Integer Entries Only" : "Allow Non-Integer Entries";
      next = setIntegerColumn(data, data.columns[column], integer);
      if (next === data) throw jobErr(job, `cannot ${integer ? "set" : "clear"} the integer setting on column ${column}.`);
      break;
    }
    case "set-row-titles-hidden": {
      // Seq 338: show or hide the row-title column (display only; the
      // stored titles, analyses and exports are unchanged).
      const hidden = argBool(job, job.args, "hidden");
      if (Boolean(data.hideRowTitles) === hidden) break; // already that way: no-op success
      label = hidden ? "Hide Row Titles" : "Show Row Titles";
      next = { ...data, hideRowTitles: hidden ? true : undefined };
      break;
    }
    default:
      throw jobErr(
        job,
        `has no edit op “${op}” — the ops are insert-rows, delete-rows, insert-columns, delete-columns, rename-column, rename-group, rename-subgroup, paste-names, exclude-cells, include-cells, set-cell-background, freeze-title, convert-comma-decimals, convert-thousands-grouped, add-calculated-variable, set-calculated-variable, remove-calculated-variable, set-variable-type, set-level-order, set-decimal-places, set-summary-format, set-x-format, paste-link, remove-link, generate-series, paste-transposed, add-data-set, reorder-data-set, remove-data-set, sort-rows, rename-subcolumn, set-integer-column, set-row-titles-hidden.`,
      );
  }
  if (next === null) {
    // A vacuous op (already that name, already frozen, nothing to
    // convert): success, no dispatch, no undo step.
    return {
      result: {
        project_id: job.project_id,
        table_id: tableId,
        rows: data.rows.length,
        data_columns: data.columns.length - 1,
        ...(op === "set-summary-format" ? { summary_format: summaryFormatOf(data) } : {}),
        ...(op === "add-data-set" || op === "reorder-data-set"
          ? { data_sets: dataSetsOf(data, type).map((s) => s.name) }
          : {}),
        ...(op === "set-x-format"
          ? { x_format: xFormatOf(data), x_conversion: data.xConversion ?? null }
          : {}),
        ...(op === "paste-names" && unplacedNames > 0 ? { unplaced_names: unplacedNames } : {}),
      },
    };
  }
  actions.updateTable(tableId, next, label, move);
  // Same read-back shape as create-table (v1.6 race fix): the commit
  // must land before the next job reads the table, or a following
  // edit-table op sees pre-edit state and can silently no-op (a
  // set-summary-format back to Replicates reads "replicates" and
  // reports success while the Mean/SD/N columns stay).
  await settleAfterDispatch(deps, beforeRevision);
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      rows: next.rows.length,
      data_columns: next.columns.length - 1,
      ...(op === "set-summary-format" ? { summary_format: next.summaryFormat ?? "replicates" } : {}),
      ...(op === "add-data-set" || op === "reorder-data-set"
        ? { data_sets: dataSetsOf(next, type).map((s) => s.name) }
        : {}),
      ...(op === "set-x-format" ? { x_format: xFormatOf(next), x_conversion: next.xConversion ?? null } : {}),
      ...(op === "paste-names" && unplacedNames > 0 ? { unplaced_names: unplacedNames } : {}),
    },
  };
}

export async function executeRefreshLinkedData(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  // Linked paste (Prism 11, seq 168): re-read a table's linked source
  // file into its region. An unchanged source is a no-op success — no
  // dispatch, no undo step, no dirty flag — so a refresh that finds
  // nothing new costs nothing.
  const actions = tableActions(job, deps);
  const tableId = argString(job, job.args, "table_id");
  const state = deps.getState();
  const node = tableNode(job, state, tableId);
  const type = node.tableType ?? "column";
  const data = node.data ?? { columns: ["Title"], rows: [] };
  const link = data.linkedPaste;
  if (!link) {
    throw jobErr(job, "has no linked data — paste a file as a link first (paste-link).");
  }
  const content = await readLinkedSource(job, deps, link.sourcePath, link.kind);
  let res: { data: TableData; changed: boolean; droppedColumns: number };
  try {
    res = await refreshLinked(data, link, content, type);
  } catch (err) {
    throw jobErr(job, err instanceof Error ? err.message : "couldn't be read as data.");
  }
  if (!res.changed) {
    return {
      result: {
        project_id: job.project_id,
        table_id: tableId,
        rows: data.rows.length,
        data_columns: data.columns.length - 1,
        updated: false,
        dropped_columns: 0,
      },
    };
  }
  // Same read-back shape as edit-table (v1.6 race fix): the commit
  // must land before the next job reads the table, or a following
  // refresh reads pre-refresh state and reports a change that already
  // happened. `deps.flush` alone does not settle a lagging getState.
  const beforeRevision = state.revision;
  actions.updateTable(tableId, res.data, "Update Linked Data");
  await settleAfterDispatch(deps, beforeRevision);
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      rows: res.data.rows.length,
      data_columns: res.data.columns.length - 1,
      updated: true,
      dropped_columns: res.droppedColumns,
    },
  };
}

export async function executeDuplicateFamily(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const tableId = argString(job, job.args, "table_id");
  const state = deps.getState();
  tableNode(job, state, tableId);
  const before = new Set(state.rootOrder);
  const beforeRevision = state.revision;
  actions.duplicateFamily(tableId);
  await settleAfterDispatch(deps, beforeRevision);
  const after = deps.getState();
  const createdId =
    after.activeNodeId && !before.has(after.activeNodeId) && after.nodes[after.activeNodeId]?.type === "table"
      ? after.activeNodeId
      : after.rootOrder.find((id) => !before.has(id) && after.nodes[id]?.type === "table");
  if (!createdId) {
    throw jobErr(job, "duplicated the table but its id could not be read back — ask titer_list_tables for the new table.");
  }
  const children = (after.childOrder?.[createdId] ?? [])
    .map((id) => after.nodes[id])
    .filter((n): n is ProjectNode => n !== undefined);
  return {
    result: {
      project_id: job.project_id,
      table_id: createdId,
      children: {
        analyses: children.filter((n) => n.type === "analysis").map((n) => n.id),
        graphs: children.filter((n) => n.type === "graph").map((n) => n.id),
      },
    },
    created: { table_id: createdId },
  };
}

export async function executeConvertToNested(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const tableId = argString(job, job.args, "table_id");
  const subgroups = argInt(job, job.args, "subgroups");
  const replicates = argInt(job, job.args, "replicates_per_subgroup");
  const labels = argOptStringArray(job, job.args, "subgroup_labels");
  const node = tableNode(job, deps.getState(), tableId);
  if (node.frozen) {
    throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before converting it.`);
  }
  if (node.tableType !== "column") {
    throw jobErr(
      job,
      `only a Column table converts to Nested — “${node.name}” is a ${TABLES[node.tableType!].label} table.`,
    );
  }
  const beforeRevision = deps.getState().revision;
  try {
    actions.convertTableToNested(tableId, {
      subgroups,
      replicates,
      ...(labels !== undefined ? { subgroupLabels: labels } : {}),
    });
  } catch (err) {
    // The store action's plain-language refusal (rows that don't tile,
    // a bad label) — the job reports it, not a bare throw.
    throw jobErr(job, err instanceof Error ? err.message : String(err));
  }
  await settleAfterDispatch(deps, beforeRevision);
  const after = deps.getState().nodes[tableId]!;
  const data = after.data!;
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      name: after.name,
      table_type: TABLES["nested"].label,
      groups: data.groups ?? 0,
      subgroups: data.subgroups ?? 0,
      replicates: data.replicates ?? 0,
      rows: data.rows.length,
      data_columns: (data.columns.length ?? 1) - 1,
    },
  };
}

export async function executeConvertNestedImport(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const tableId = argString(job, job.args, "table_id");
  const node = tableNode(job, deps.getState(), tableId);
  if (node.frozen) {
    throw jobErr(job, `Table “${node.name}” is frozen — unfreeze it before converting it.`);
  }
  if (node.tableType !== "column") {
    throw jobErr(
      job,
      `only a Column table converts to Nested — “${node.name}” is a ${TABLES[node.tableType!].label} table.`,
    );
  }
  const beforeRevision = deps.getState().revision;
  try {
    actions.convertNestedImportToNested(tableId);
  } catch (err) {
    // The store action's plain-language refusal (not an imported
    // nested shape) — the job reports it, not a bare throw.
    throw jobErr(job, err instanceof Error ? err.message : String(err));
  }
  await settleAfterDispatch(deps, beforeRevision);
  const after = deps.getState().nodes[tableId]!;
  const data = after.data!;
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      name: after.name,
      table_type: TABLES["nested"].label,
      groups: data.groups ?? 0,
      subgroups: data.subgroups ?? 0,
      replicates: data.replicates ?? 0,
      rows: data.rows.length,
      data_columns: (data.columns.length ?? 1) - 1,
    },
  };
}

/** Prism-compatibility preflight for one table (seq 328): the same
 *  deterministic checker the grid's Check Prism Compatibility menu runs,
 *  plus this node's floating-notes finding (screen-only, never exported).
 *  Read-only: nothing is written; findings ride back verbatim. */
export async function executeCheckTableCompatibility(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const tableId = argString(job, job.args, "table_id");
  const node = tableNode(job, deps.getState(), tableId);
  const type = node.tableType ?? "column";
  const findings = checkTableCompatibility(node.data ?? { columns: ["Title"], rows: [] }, type, node.name);
  if (node.floatingNotes?.length) {
    findings.push({
      code: "floating-notes-not-exported",
      severity: "info",
      table: node.name,
      message: `“${node.name}” carries ${node.floatingNotes.length} floating note${node.floatingNotes.length === 1 ? "" : "s"}: shown on screen, never printed or exported.`,
    });
  }
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      table_name: node.name,
      findings,
      error_count: findings.filter((f) => f.severity === "error").length,
      warning_count: findings.filter((f) => f.severity === "warn").length,
    },
  };
}

export async function executeRenameNode(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const nodeId = argString(job, job.args, "node_id");
  const name = argString(job, job.args, "name");
  const node = anyNode(job, deps.getState(), nodeId);
  if (!name.trim()) throw jobErr(job, "needs a non-empty name.");
  if (node.name !== name) {
    actions.renameNode(nodeId, name);
    await deps.flush?.();
  }
  return { result: { project_id: job.project_id, node_id: nodeId, name } };
}

export async function executeDeleteNode(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const nodeId = argString(job, job.args, "node_id");
  const state = deps.getState();
  const node = anyNode(job, state, nodeId);
  if (node.type === "table") {
    const tables = state.rootOrder.filter((id) => state.nodes[id]?.type === "table");
    if (tables.length <= 1) {
      throw jobErr(
        job,
        `cannot delete table “${node.name}” — it is the last table in the project, and a project always has at least one table.`,
      );
    }
  }
  actions.removeNode(nodeId);
  await deps.flush?.();
  return { result: { project_id: job.project_id, node_id: nodeId, deleted: true } };
}

export async function executeReorderNodes(job: McpJob, deps: JobDeps): Promise<JobCompletion> {
  const actions = tableActions(job, deps);
  const order = argStringArray(job, job.args, "order");
  const parentId = argOptString(job, job.args, "parent_id");
  const state = deps.getState();
  if (parentId === undefined) {
    checkExactOrder(job, order, state.rootOrder, "the project's root items");
    if (!ordersEqual(order, state.rootOrder)) {
      actions.reorderTables(order);
      await deps.flush?.();
    }
  } else {
    const parent = anyNode(job, state, parentId);
    if (parent.type !== "table") {
      throw jobErr(job, `cannot reorder the children of “${parentId}” — only a table has children to reorder (it is a ${parent.type}).`);
    }
    const current = state.childOrder?.[parentId] ?? [];
    checkExactOrder(job, order, current, `the children of table “${parent.name}”`);
    if (!ordersEqual(order, current)) {
      actions.reorderChildren(parentId, order);
      await deps.flush?.();
    }
  }
  return { result: { project_id: job.project_id, order } };
}

