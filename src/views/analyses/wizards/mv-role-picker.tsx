// Multiple-Variables role picker & live canonical table preview (Roadmap S2-2b).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../../../ui/dialog";
import { Button } from "../../../ui/controls";
import type { TableData } from "../../../store/types";
import {
  adaptMvToColumnTable,
  adaptMvToGroupedTable,
  adaptMvToSurvivalTable,
  adaptMvToXyTable,
} from "../../../stats/multiple/mv-adapter";

export type MvTargetMode = "column" | "grouped" | "xy" | "survival";

export interface MvRoleSelection {
  mode: MvTargetMode;
  response?: string;
  group?: string;
  rowFactor?: string;
  colFactor?: string;
  x?: string;
  y?: string;
  seriesBy?: string;
  time?: string;
  event?: string;
}

export type MvMappingOutcome =
  | { ok: true; mode: MvTargetMode; table: TableData; droppedRows: number }
  | { ok: false; mode: MvTargetMode; error: string };

/** Pure adapter dispatcher over `src/stats/multiple/mv-adapter.ts`. */
export function runMvRoleMapping(
  data: TableData,
  sel: MvRoleSelection,
): MvMappingOutcome {
  switch (sel.mode) {
    case "column": {
      if (!sel.response || !sel.group) {
        return { ok: false, mode: sel.mode, error: "Select both response and group columns." };
      }
      const res = adaptMvToColumnTable(data, { response: sel.response, group: sel.group });
      return "error" in res
        ? { ok: false, mode: sel.mode, error: res.error }
        : { ok: true, mode: sel.mode, table: res.table, droppedRows: res.droppedRows };
    }
    case "grouped": {
      if (!sel.response || !sel.rowFactor || !sel.colFactor) {
        return {
          ok: false,
          mode: sel.mode,
          error: "Select response, row factor, and column factor columns.",
        };
      }
      const res = adaptMvToGroupedTable(data, {
        response: sel.response,
        rowFactor: sel.rowFactor,
        colFactor: sel.colFactor,
      });
      return "error" in res
        ? { ok: false, mode: sel.mode, error: res.error }
        : { ok: true, mode: sel.mode, table: res.table, droppedRows: res.droppedRows };
    }
    case "xy": {
      if (!sel.x || !sel.y) {
        return { ok: false, mode: sel.mode, error: "Select both X and Y columns." };
      }
      const res = adaptMvToXyTable(data, {
        x: sel.x,
        y: sel.y,
        ...(sel.seriesBy ? { seriesBy: sel.seriesBy } : {}),
      });
      return "error" in res
        ? { ok: false, mode: sel.mode, error: res.error }
        : { ok: true, mode: sel.mode, table: res.table, droppedRows: res.droppedRows };
    }
    case "survival": {
      if (!sel.time || !sel.event) {
        return { ok: false, mode: sel.mode, error: "Select both time and event columns." };
      }
      const res = adaptMvToSurvivalTable(data, {
        time: sel.time,
        event: sel.event,
        ...(sel.group ? { group: sel.group } : {}),
      });
      return "error" in res
        ? { ok: false, mode: sel.mode, error: res.error }
        : { ok: true, mode: sel.mode, table: res.table, droppedRows: res.droppedRows };
    }
  }
}

const MODES: { id: MvTargetMode; label: string }[] = [
  { id: "column", label: "Column" },
  { id: "grouped", label: "Grouped" },
  { id: "xy", label: "XY" },
  { id: "survival", label: "Survival" },
];

export function MvRolePicker({
  data,
  targetMode: initialMode = "column",
  initialRoles,
  onAdapted,
}: {
  data: TableData;
  targetMode?: MvTargetMode;
  initialRoles?: Partial<Omit<MvRoleSelection, "mode">>;
  onAdapted?: (payload: { mode: MvTargetMode; table: TableData; droppedRows: number }) => void;
}) {
  const cols = useMemo(
    () => data.columns.filter((c) => c !== "Title"),
    [data.columns],
  );

  const [mode, setMode] = useState<MvTargetMode>(initialMode);
  const [response, setResponse] = useState(initialRoles?.response ?? cols[0] ?? "");
  const [group, setGroup] = useState(initialRoles?.group ?? cols[1] ?? cols[0] ?? "");
  const [rowFactor, setRowFactor] = useState(initialRoles?.rowFactor ?? cols[1] ?? "");
  const [colFactor, setColFactor] = useState(initialRoles?.colFactor ?? cols[2] ?? "");
  const [x, setX] = useState(initialRoles?.x ?? cols[0] ?? "");
  const [y, setY] = useState(initialRoles?.y ?? cols[1] ?? cols[0] ?? "");
  const [seriesBy, setSeriesBy] = useState(initialRoles?.seriesBy ?? "");
  const [time, setTime] = useState(initialRoles?.time ?? cols[0] ?? "");
  const [event, setEvent] = useState(initialRoles?.event ?? cols[1] ?? "");

  // Sweep 176 C16: when the picker is reused with a different table,
  // roles naming columns that no longer exist reset to the defaults
  // instead of silently mapping the old table's columns.
  const colsKey = cols.join("\u0000");
  useEffect(() => {
    const current = colsKey ? colsKey.split("\u0000") : [];
    const fix = (value: string, fallback: string) =>
      value === "" || current.includes(value) ? value : fallback;
    setResponse((v) => fix(v, current[0] ?? ""));
    setGroup((v) => fix(v, current[1] ?? current[0] ?? ""));
    setRowFactor((v) => fix(v, current[1] ?? ""));
    setColFactor((v) => fix(v, current[2] ?? ""));
    setX((v) => fix(v, current[0] ?? ""));
    setY((v) => fix(v, current[1] ?? current[0] ?? ""));
    setSeriesBy((v) => fix(v, ""));
    setTime((v) => fix(v, current[0] ?? ""));
    setEvent((v) => fix(v, current[1] ?? ""));
  }, [colsKey]);

  const outcome = useMemo(
    () =>
      runMvRoleMapping(data, {
        mode,
        response,
        group,
        rowFactor,
        colFactor,
        x,
        y,
        seriesBy: seriesBy || undefined,
        time,
        event,
      }),
    [data, mode, response, group, rowFactor, colFactor, x, y, seriesBy, time, event],
  );

  const selectCls =
    "h-7 rounded-md border border-separator bg-control px-2 text-regular text-primary outline-none focus:ring-2 focus:ring-accent";

  const renderSelect = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    optional = false,
  ) => (
    <label className="flex flex-col gap-1 text-small">
      <span className="text-secondary">{label}</span>
      <select
        data-testid={`mv-role-${id}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={selectCls}
      >
        {optional && <option value="">(none)</option>}
        {cols.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );

  const previewRows = outcome.ok ? outcome.table.rows.slice(0, 6) : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Target table type">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            data-testid={`mv-mode-${m.id}`}
            onClick={() => setMode(m.id)}
            className={`rounded-md px-3 py-1 text-small-strong transition-colors ${
              mode === m.id
                ? "bg-accent text-on-accent"
                : "bg-control text-secondary hover:text-primary"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {mode === "column" && (
          <>
            {renderSelect("response", "Response", response, setResponse)}
            {renderSelect("group", "Group", group, setGroup)}
          </>
        )}
        {mode === "grouped" && (
          <>
            {renderSelect("response", "Response", response, setResponse)}
            {renderSelect("rowFactor", "Row factor", rowFactor, setRowFactor)}
            {renderSelect("colFactor", "Column factor", colFactor, setColFactor)}
          </>
        )}
        {mode === "xy" && (
          <>
            {renderSelect("x", "X", x, setX)}
            {renderSelect("y", "Y", y, setY)}
            {renderSelect("seriesBy", "Series (optional)", seriesBy, setSeriesBy, true)}
          </>
        )}
        {mode === "survival" && (
          <>
            {renderSelect("time", "Time", time, setTime)}
            {renderSelect("event", "Event (0/1)", event, setEvent)}
            {renderSelect("group", "Group (optional)", group, setGroup, true)}
          </>
        )}
      </div>

      {outcome.ok ? (
        <>
          <div
            data-testid="mv-role-status"
            className="rounded-md border border-separator bg-control px-2.5 py-1.5 text-small text-primary"
          >
            {outcome.table.rows.length} rows adapted, {outcome.droppedRows} dropped
          </div>
          <div className="overflow-x-auto rounded-md border border-separator">
            <table
              data-testid="mv-role-preview"
              className="w-full border-collapse text-left font-mono text-[11px]"
            >
              <thead className="bg-control text-secondary">
                <tr>
                  {outcome.table.columns.map((c) => (
                    <th key={c} className="whitespace-nowrap px-2 py-1">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, rIdx) => (
                  <tr key={rIdx} className="border-t border-separator">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="whitespace-nowrap px-2 py-1 text-primary">
                        {cell ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div
          role="alert"
          data-testid="mv-role-error"
          className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
        >
          {outcome.error}
        </div>
      )}

      {onAdapted && (
        <div className="flex justify-end">
          <Button
            variant="accent"
            data-testid="mv-role-apply"
            disabled={!outcome.ok}
            onClick={() => {
              if (outcome.ok) {
                onAdapted({
                  mode: outcome.mode,
                  table: outcome.table,
                  droppedRows: outcome.droppedRows,
                });
              }
            }}
          >
            Use Mapped Table
          </Button>
        </div>
      )}
    </div>
  );
}

export function MvRolePickerDialog({
  open,
  onClose,
  ...props
}: {
  open: boolean;
  onClose: () => void;
} & React.ComponentProps<typeof MvRolePicker>) {
  return (
    <Dialog open={open} onClose={onClose} title="Map Multiple Variables Roles" size="wide" dismissLabel="Close">
      <MvRolePicker {...props} />
    </Dialog>
  );
}
