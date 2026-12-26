// Multiple Variables classic-analysis role adapters (Roadmap S2-2).
//
// Converts tidy Multiple Variables tables into canonical Column, Grouped, XY,
// and Survival `TableData` shapes so every existing R-backed analysis runs
// directly off MV tables without duplicating any statistical code.
import type { TableData } from "../../store/types";

function colIndex(data: TableData, name: string): number {
  return data.columns.findIndex((c) => c === name);
}

function parseFinite(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Sweep 173: excluded cells (`"row,col"` keys) read as blank in every
 *  analysis via readTable(); the adapters read raw rows, so they must
 *  skip a row when any role cell is excluded (counted as dropped). */
function excludedSet(data: TableData): Set<string> {
  return new Set(data.excluded ?? []);
}
function isExcluded(excluded: Set<string>, row: number, cols: readonly number[]): boolean {
  return cols.some((col) => excluded.has(`${row},${col}`));
}

/** Sweep 173: a duplicated source column name made role resolution
 *  silently take the first match. Refuse ambiguous role columns. */
function duplicateRoleError(data: TableData, names: readonly string[]): string | null {
  for (const name of names) {
    if (data.columns.filter((c) => c === name).length > 1) {
      return `Column "${name}" appears more than once; rename the duplicates so roles resolve unambiguously.`;
    }
  }
  return null;
}

/** Sweep 173: an output level/group name containing ":" corrupts the
 *  grouped sub-column encoding (`Level:Y1` splits at the first ":"),
 *  and "Title" (or another reserved output column) duplicates the
 *  leading column. Refuse both instead of emitting a corrupt table. */
function levelNameError(
  name: string,
  reserved: readonly string[] = ["Title"],
  rejectColon = true,
): string | null {
  if (rejectColon && name.includes(":")) {
    return `Level name "${name}" contains ":", which the grouped sub-column encoding cannot represent; rename the level.`;
  }
  if (reserved.includes(name)) {
    return `Level name "${name}" duplicates a reserved output column; rename the level.`;
  }
  return null;
}

/** Adapt an MV table into a canonical Column table (`["Title", ...groups]`). */
export function adaptMvToColumnTable(
  data: TableData,
  roles: { response: string; group: string; groupOrder?: readonly string[] },
): { table: TableData; groups: string[]; droppedRows: number } | { error: string } {
  const rIdx = colIndex(data, roles.response);
  const gIdx = colIndex(data, roles.group);
  if (rIdx < 0) return { error: `Response column "${roles.response}" not found.` };
  if (gIdx < 0) return { error: `Group column "${roles.group}" not found.` };
  const dupErr = duplicateRoleError(data, [roles.response, roles.group]);
  if (dupErr) return { error: dupErr };
  const excluded = excludedSet(data);

  const buckets = new Map<string, string[]>();
  const discoveredOrder: string[] = [];
  let droppedRows = 0;

  for (let r = 0; r < data.rows.length; r++) {
    const row = data.rows[r]!;
    if (isExcluded(excluded, r, [rIdx, gIdx])) {
      droppedRows++;
      continue;
    }
    const val = parseFinite(row[rIdx]);
    const grp = (row[gIdx] ?? "").trim();
    if (val === null || !grp) {
      droppedRows++;
      continue;
    }
    const nameErr = levelNameError(grp, ["Title"], false);
    if (nameErr) return { error: nameErr };
    if (!buckets.has(grp)) {
      buckets.set(grp, []);
      discoveredOrder.push(grp);
    }
    buckets.get(grp)!.push(String(val));
  }

  const groups = roles.groupOrder?.length
    ? [...roles.groupOrder.filter((g) => buckets.has(g)), ...discoveredOrder.filter((g) => !roles.groupOrder!.includes(g))]
    : discoveredOrder;
  if (groups.length === 0) return { error: "No valid numeric observations found for the selected roles." };

  const maxRows = Math.max(...groups.map((g) => buckets.get(g)!.length));
  const rows: (string | null)[][] = Array.from({ length: maxRows }, (_, r) => [
    String(r + 1),
    ...groups.map((g) => buckets.get(g)![r] ?? null),
  ]);

  return { table: { columns: ["Title", ...groups], rows }, groups, droppedRows };
}

/** Adapt an MV table into a Prism-style Grouped table (`ColLevel:Y1`, `ColLevel:Y2`, …). */
export function adaptMvToGroupedTable(
  data: TableData,
  roles: { response: string; rowFactor: string; colFactor: string },
): { table: TableData; rowLevels: string[]; colLevels: string[]; maxReplicates: number; droppedRows: number } | { error: string } {
  const yIdx = colIndex(data, roles.response);
  const rIdx = colIndex(data, roles.rowFactor);
  const cIdx = colIndex(data, roles.colFactor);
  if (yIdx < 0) return { error: `Response column "${roles.response}" not found.` };
  if (rIdx < 0) return { error: `Row factor column "${roles.rowFactor}" not found.` };
  if (cIdx < 0) return { error: `Column factor column "${roles.colFactor}" not found.` };
  const dupErr = duplicateRoleError(data, [roles.response, roles.rowFactor, roles.colFactor]);
  if (dupErr) return { error: dupErr };
  const excluded = excludedSet(data);

  const rowLevels: string[] = [];
  const colLevels: string[] = [];
  const cellMap = new Map<string, string[]>();
  let droppedRows = 0;

  for (let r = 0; r < data.rows.length; r++) {
    const row = data.rows[r]!;
    if (isExcluded(excluded, r, [yIdx, rIdx, cIdx])) {
      droppedRows++;
      continue;
    }
    const val = parseFinite(row[yIdx]);
    const rl = (row[rIdx] ?? "").trim();
    const cl = (row[cIdx] ?? "").trim();
    if (val === null || !rl || !cl) {
      droppedRows++;
      continue;
    }
    const nameErr = levelNameError(cl);
    if (nameErr) return { error: nameErr };
    if (!rowLevels.includes(rl)) rowLevels.push(rl);
    if (!colLevels.includes(cl)) colLevels.push(cl);
    const key = `${rl}\0${cl}`;
    if (!cellMap.has(key)) cellMap.set(key, []);
    cellMap.get(key)!.push(String(val));
  }

  if (rowLevels.length === 0 || colLevels.length === 0) {
    return { error: "No valid grouped observations found for the selected roles." };
  }

  let maxReplicates = 1;
  for (const vals of cellMap.values()) {
    if (vals.length > maxReplicates) maxReplicates = vals.length;
  }

  const columns: string[] = ["Title"];
  for (const cl of colLevels) {
    for (let rep = 1; rep <= maxReplicates; rep++) {
      columns.push(`${cl}:Y${rep}`);
    }
  }

  const rows: (string | null)[][] = rowLevels.map((rl) => {
    const out: (string | null)[] = [rl];
    for (const cl of colLevels) {
      const vals = cellMap.get(`${rl}\0${cl}`) ?? [];
      for (let rep = 0; rep < maxReplicates; rep++) {
        out.push(vals[rep] ?? null);
      }
    }
    return out;
  });

  // Sweep 173: carry groups/replicates so isGrouped(table) holds and
  // grouped analyses read the sub-columns as replicates of each level.
  return {
    table: { columns, rows, groups: colLevels.length, replicates: maxReplicates },
    rowLevels,
    colLevels,
    maxReplicates,
    droppedRows,
  };
}

/** Adapt an MV table into an XY table (`["Title", xName, ...seriesCols]`). */
export function adaptMvToXyTable(
  data: TableData,
  roles: { x: string; y: string; seriesBy?: string },
): { table: TableData; series: string[]; droppedRows: number } | { error: string } {
  const xIdx = colIndex(data, roles.x);
  const yIdx = colIndex(data, roles.y);
  const sIdx = roles.seriesBy ? colIndex(data, roles.seriesBy) : -1;
  // Sweep 175 A11: output is ["Title", roles.x, ...] — x="Title"
  // duplicated the leading column.
  if (roles.x === "Title")
    return { error: `X column "Title" duplicates the output table's Title column; rename the X column.` };
  if (xIdx < 0) return { error: `X column "${roles.x}" not found.` };
  if (yIdx < 0) return { error: `Y column "${roles.y}" not found.` };
  if (roles.seriesBy && sIdx < 0) return { error: `Series column "${roles.seriesBy}" not found.` };
  const dupErr = duplicateRoleError(
    data,
    roles.seriesBy ? [roles.x, roles.y, roles.seriesBy] : [roles.x, roles.y],
  );
  if (dupErr) return { error: dupErr };
  const excluded = excludedSet(data);

  const xOrder: number[] = [];
  const xSet = new Set<number>();
  const series: string[] = [];
  const buckets = new Map<string, string[]>();
  let droppedRows = 0;

  for (let r = 0; r < data.rows.length; r++) {
    const row = data.rows[r]!;
    if (isExcluded(excluded, r, sIdx >= 0 ? [xIdx, yIdx, sIdx] : [xIdx, yIdx])) {
      droppedRows++;
      continue;
    }
    const xv = parseFinite(row[xIdx]);
    const yv = parseFinite(row[yIdx]);
    const sv = sIdx >= 0 ? (row[sIdx] ?? "").trim() : roles.y;
    if (xv === null || yv === null || !sv) {
      droppedRows++;
      continue;
    }
    const nameErr = levelNameError(sv, ["Title", roles.x]);
    if (nameErr) return { error: nameErr };
    if (!xSet.has(xv)) {
      xSet.add(xv);
      xOrder.push(xv);
    }
    if (!series.includes(sv)) series.push(sv);
    const key = `${xv}\0${sv}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(String(yv));
  }

  if (xOrder.length === 0) return { error: "No valid numeric (X, Y) pairs found." };
  xOrder.sort((a, b) => a - b);

  let maxRep = 1;
  for (const list of buckets.values()) {
    if (list.length > maxRep) maxRep = list.length;
  }

  const columns: string[] = ["Title", roles.x];
  for (const s of series) {
    if (maxRep === 1) columns.push(s);
    else {
      for (let r = 1; r <= maxRep; r++) columns.push(`${s}:Y${r}`);
    }
  }

  const rows: (string | null)[][] = xOrder.map((xv, i) => {
    const out: (string | null)[] = [String(i + 1), String(xv)];
    for (const s of series) {
      const vals = buckets.get(`${xv}\0${s}`) ?? [];
      for (let r = 0; r < maxRep; r++) out.push(vals[r] ?? null);
    }
    return out;
  });

  return { table: { columns, rows }, series, droppedRows };
}

/** Adapt an MV table into a canonical Survival table (`["Title", "Time", ...groups]`). */
export function adaptMvToSurvivalTable(
  data: TableData,
  roles: { time: string; event: string; group?: string },
): { table: TableData; groups: string[]; droppedRows: number } | { error: string } {
  const tIdx = colIndex(data, roles.time);
  const eIdx = colIndex(data, roles.event);
  const gIdx = roles.group ? colIndex(data, roles.group) : -1;
  // Sweep 175 A11: same reserved-name refusal for the survival time
  // role ("Title" is the output's row-title column, not a time axis).
  if (roles.time === "Title")
    return { error: `Time column "Title" duplicates the output table's Title column; rename the time column.` };
  if (tIdx < 0) return { error: `Time column "${roles.time}" not found.` };
  if (eIdx < 0) return { error: `Event column "${roles.event}" not found.` };
  if (roles.group && gIdx < 0) return { error: `Group column "${roles.group}" not found.` };
  const dupErr = duplicateRoleError(
    data,
    roles.group ? [roles.time, roles.event, roles.group] : [roles.time, roles.event],
  );
  if (dupErr) return { error: dupErr };
  const excluded = excludedSet(data);

  const records: { time: number; event: 0 | 1; group: string }[] = [];
  const groups: string[] = [];
  let droppedRows = 0;

  for (let i = 0; i < data.rows.length; i++) {
    const row = data.rows[i]!;
    if (isExcluded(excluded, i, gIdx >= 0 ? [tIdx, eIdx, gIdx] : [tIdx, eIdx])) {
      droppedRows++;
      continue;
    }
    const tv = parseFinite(row[tIdx]);
    const ev = parseFinite(row[eIdx]);
    const grp = gIdx >= 0 ? (row[gIdx] ?? "").trim() : "Cohort";
    if (tv === null || ev === null || !grp) {
      droppedRows++;
      continue;
    }
    const nameErr = levelNameError(grp, ["Title", "Time"], false);
    if (nameErr) return { error: nameErr };
    if (tv < 0) return { error: `Negative survival time at row ${i + 1}.` };
    if (ev !== 0 && ev !== 1) {
      return { error: `Survival event indicator at row ${i + 1} must be 0 (censored) or 1 (event), got ${ev}.` };
    }
    if (!groups.includes(grp)) groups.push(grp);
    records.push({ time: tv, event: ev, group: grp });
  }

  if (records.length === 0) return { error: "No valid survival records found." };

  const columns = ["Title", "Time", ...groups];
  const rows: (string | null)[][] = records.map((rec, i) => [
    String(i + 1),
    String(rec.time),
    ...groups.map((g) => (g === rec.group ? String(rec.event) : null)),
  ]);

  return { table: { columns, rows }, groups, droppedRows };
}
