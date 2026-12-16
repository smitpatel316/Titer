// A data table: the grid, and (grouped tables) the Groups panel. Every edit goes to
// the project store, which keeps the Undo history for the whole project.
import * as React from "react";
import {
  GROUPED_LIMITS,
  TAG_COLORS,
  tableErrorFormat,
  type ProjectNode,
  type RowGroup,
  type TableData,
  type TableErrorFormat,
  type TableType,
  type VariableType,
} from "../../store/types";
import type { TableMove } from "../../store/references";
import { useOutline, useProjectActions, useProjectStore } from "../../store/use-project-store";
import { Row, Section, Stepper, WithInspector } from "../../components/inspector";
import { Button, Checkbox, IconButton, Input, NumberInput, RadioList, Segmented, Select } from "../../ui/controls";
import { useLayout } from "../../store/use-layout";
import { ColumnsIcon, MinusIcon, PlusIcon, SnowflakeIcon } from "@phosphor-icons/react";
import { Grid } from "./grid";
import type { ImportChoices, ImportOffer } from "../../lib/import-choices";
import {
  addRowGroup,
  applySummaryFormat,
  applySummaryFormatLoses,
  applySummaryFormatNested,
  applySummaryFormatNestedLoses,
  applySummaryFormatXY,
  applySummaryFormatXYLoses,
  changeErrorFormat,
  changeXConversion,
  changeXFormat,
  defaultRowGroups,
  regroupLoses,
  regroupTable,
  removeRowGroup,
  renestLoses,
  renestTable,
  replicateXY,
  rowGroupTotal,
  setRowGroupCount,
  setRowGroupName,
  xFormatOf,
} from "./table-data";
import { DATE_UNITS, type XColumnFormat, type XConversion } from "../../lib/date-time";
import { isGrouped, isNested } from "../../lib/dataset";
import {
  CALC_FUNCTION_REFERENCE,
  addCalculatedVariable,
  isCalculatedColumn,
  removeCalculatedVariable,
  setCalculatedFormula,
  type CalcFunctionGroup,
} from "../../lib/calcvars";
import {
  categoricalLevels,
  labelVariableOf,
  moveLevel,
  renameLevel,
  setLabelVariable,
  setVariableType,
  setVariableTypeAuto,
  sortLevelOrder,
  variableTypesOf,
  type LevelOrderPreset,
} from "../../lib/variable-types";
import { SUMMARY_FORMATS, summaryFormatOf, summarySubcolumns, type SummaryFormat } from "../../lib/summary-format";
import { MAX_SERIES_VALUES, generateXSeries, validateSeriesSpec } from "../../lib/series";
import { SUMMARY_NAMES } from "./table-detail";
import { seriesKeyOf } from "../../lib/columns";
import { transformSentence } from "../../lib/transform";
import { alert, confirmDelete } from "../../native";
import { refreshLinkedFromFile } from "./linked-data";
import { DataSetsDialog } from "../../components/dataset-manager-dialog";
import { AddFloatingNoteButton, FloatingNotesLayer } from "../../components/floating-notes";
import { TABLES } from ".";

// ── View ───────────────────────────────────────────────────────────────

export function TableView({
  node,
  importOffer,
  onConfirmImport,
  onCancelImport,
  onChooseImportFile,
}: {
  node: ProjectNode;
  /** A file offered to the Import dialog (seq 429), passed to the grid. */
  importOffer?: ImportOffer | null;
  onConfirmImport?: (choices: ImportChoices, insertion: { r: number; c: number } | null) => void;
  onCancelImport?: () => void;
  onChooseImportFile?: () => void;
}) {
  const data = node.data!;
  // #654 (2.0.31 tab-targeting): the manual refresh reads its source file
  // asynchronously — capture the originating tab up front, and land the
  // update in that tab only, skipping it when the table changed meanwhile
  // (same guard as the auto-update path in `checkLinkedData`). The old
  // `updateTable` wrote into whichever tab was active when the read
  // returned, so a copy of the project in another tab — same table id —
  // took the refresh instead.
  const { updateTable, updateTableInTab, getTabState, setTableFrozen } = useProjectActions();
  const { activeTabId } = useProjectStore();
  const update = (next: TableData, label: string, move?: TableMove) => {
    if (next !== data) updateTable(node.id, next, label, move);
  };
  const { setLayout } = useLayout();
  const { tables } = useOutline();
  const type = node.tableType ?? "column";
  // The Data sets dialog (seq 309): reorder / add / remove the table's sets.
  const [dataSetsOpen, setDataSetsOpen] = React.useState(false);
  // What it is, and what a table of summaries holds on each row.
  const tags = [TABLES[type].label, ...(data.summary ? [SUMMARY_NAMES[data.summary]] : []), ...(node.frozen ? ["Frozen"] : [])];
  // A table computed from another says from which and how; its grid can't be typed in.
  if (node.transform) {
    const from = tables.find((t) => t.id === node.transform!.from)?.name ?? "";
    return (
      <WithInspector title={node.name} tags={tags} node={node}>
        <p className="border-b border-separator px-4 py-2 text-small text-secondary">
          {transformSentence(node.transform, type, from)}
        </p>
        <Grid
          id={node.id}
          label={node.name}
          data={data}
          type={type}
          update={update}
          showGroups={() => {}}
          showDataSets={() => {}}
          locked
        />
      </WithInspector>
    );
  }
  // The freeze toggle, next to the floating-note button on every table kind
  // (seq 165 — the same snowflake the analysis view uses for its results).
  const actions = (
    <>
      <IconButton
        aria-label={node.frozen ? "Unfreeze table" : "Freeze table"}
        onClick={() => setTableFrozen(node.id, !node.frozen)}
      >
        <SnowflakeIcon weight={node.frozen ? "fill" : "regular"} />
      </IconButton>
      <AddFloatingNoteButton node={node} />
    </>
  );
  const link = data.linkedPaste;
  // Linked paste (Prism 11, seq 168): the table's link, as a slim bar over
  // the grid — what file it follows, whether it updates itself on open,
  // and Update / Break Link beside it (the same actions as Edit ▸ Update
  // Linked Data / Break Link and the grid menu's).
  const refreshLink = async () => {
    // #654 (2.0.31 tab-targeting): same binding as the grid's refresh
    // below — capture the originating tab, write through updateTableInTab,
    // skip when the table changed while the source read was in flight.
    const tabId = activeTabId;
    const before = data;
    try {
      const res = await refreshLinkedFromFile(data, node.tableType ?? "column");
      if (!res.changed) return;
      const current = getTabState(tabId)?.nodes[node.id];
      if (current?.data !== before) return;
      updateTableInTab(tabId, node.id, res.data, "Update Linked Data");
    } catch (err) {
      await alert(
        "Couldn't Update Linked Data",
        err instanceof Error ? err.message : "The linked file couldn't be read.",
        "error",
      );
    }
  };
  const linkedBar = link ? (
    <div className="flex shrink-0 items-center gap-2 border-b border-separator bg-surface px-3 py-1 text-xs text-muted">
      <span>
        Linked to “{link.sourceName}”
        {link.autoUpdate ? " — updates automatically when the file changes" : " — updates by hand"}
      </span>
      <span className="flex-1" />
      <Button onClick={() => void refreshLink()}>Update Now</Button>
      <Button
        onClick={() => {
          if (data.linkedPaste) update({ ...data, linkedPaste: undefined }, "Break Link");
        }}
      >
        Break Link
      </Button>
    </div>
  ) : null;
  const grid = (
    <Grid
      id={node.id}
      label={node.name}
      data={data}
      type={node.tableType ?? "column"}
      update={update}
      showGroups={() => setLayout({ inspector: true })}
      showDataSets={() => setDataSetsOpen(true)}
      tableFrozen={node.frozen}
      importOffer={importOffer}
      onConfirmImport={onConfirmImport}
      onCancelImport={onCancelImport}
      onChooseImportFile={onChooseImportFile}
    />
  );
  // The sheet the notes pin to: the grid fills it, and the layer covers it.
  const sheet = (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {node.frozen && (
        <p className="border-b border-separator bg-control px-8 py-2 text-regular text-secondary">
          Frozen — this table can't be edited until unfrozen.
        </p>
      )}
      {linkedBar}
      {grid}
      <FloatingNotesLayer node={node} />
      <DataSetsDialog open={dataSetsOpen} node={node} onClose={() => setDataSetsOpen(false)} />
    </div>
  );

  // An XY table has settings of its own: its replicates. A grouped or nested
  // table has settings of its own: its groups. Every table that can carry
  // error values (column, XY, grouped, nested) has one more: its error format.
  if (node.tableType === "xy") {
    return (
      <WithInspector
        title={node.name}
        tags={tags}
        node={node}
        settings={
          <>
            <ReplicatesPanel data={data} update={update} />
            <XSeriesPanel data={data} update={update} />
            <XFormatPanel data={data} update={update} />
            <FormatPanel data={data} update={update} />
          </>
        }
        actions={actions}
      >
        {sheet}
      </WithInspector>
    );
  }
  // A Parts-of-Whole table carries error values the same way a Column table
  // does (its import sets the error format from the YFormat), so it gets
  // the same Format panel.
  if (node.tableType === "column" || node.tableType === "parts-of-whole") {
    return (
      <WithInspector
        title={node.name}
        tags={tags}
        node={node}
        settings={
          data.summary ? (
            <>
              <GroupsPanel data={data} update={update} type={type} />
              <FormatPanel data={data} update={update} />
            </>
          ) : (
            <FormatPanel data={data} update={update} />
          )
        }
        actions={actions}
      >
        {sheet}
      </WithInspector>
    );
  }
  if (node.tableType === "multiple") {
    return (
      <WithInspector
        title={node.name}
        tags={tags}
        node={node}
        settings={
          <>
            <VariableTypesPanel data={data} update={update} />
            <CalculatedVariablesPanel data={data} update={update} />
          </>
        }
        actions={actions}
      >
        {sheet}
      </WithInspector>
    );
  }
  if (!data.summary && !isGrouped(data) && !isNested(data)) {
    // No settings of its own: the right panel shows the table's note only.
    return (
      <WithInspector title={node.name} tags={tags} node={node} actions={actions}>
        {sheet}
      </WithInspector>
    );
  }
  return (
    <WithInspector
      title={node.name}
      tags={tags}
      node={node}
      settings={
        <>
          <GroupsPanel data={data} update={update} type={type} />
          <FormatPanel data={data} update={update} />
        </>
      }
      actions={actions}
    >
      {sheet}
    </WithInspector>
  );
}

/** An XY table's X column as a series (Prism: Format Data Table → generate
 *  X values): an arithmetic series over the table's stored rows. Prism's
 *  version deletes existing X values without asking; this one asks first
 *  when X values would be replaced (Undo brings them back either way). */
function XSeriesPanel({ data, update }: { data: TableData; update: (next: TableData, label: string) => void }) {
  const [first, setFirst] = React.useState<number | null>(0);
  const [step, setStep] = React.useState<number | null>(1);
  const rows = data.rows.length;
  const hasX = data.rows.some((row) => row[1] != null);
  const problem =
    rows === 0
      ? null
      : first === null || step === null
        ? "Fill in both fields."
        : validateSeriesSpec({ count: rows, first, mode: "arithmetic", step });
  const generate = async () => {
    if (problem || first === null || step === null) return;
    if (
      hasX &&
      !(await confirmDelete(
        "Replace the X values?",
        "The series overwrites every X value in this table. You can undo this.",
      ))
    )
      return;
    update(generateXSeries(data, first, step), "Generate X Values as a Series");
  };
  return (
    <Section title="X Values as a Series" icon={<ColumnsIcon />}>
      <Row label="Start">
        <NumberInput value={first} aria-label="Series start value" onChange={setFirst} />
      </Row>
      <Row label="Increment">
        <NumberInput value={step} aria-label="Series increment" onChange={setStep} />
      </Row>
      <Button variant="accent" disabled={rows === 0 || problem !== null} onClick={() => void generate()}>
        Generate X Values
      </Button>
      {rows === 0 ? (
        <p className="text-small text-secondary">Add rows to the table first — the series fills one X per row.</p>
      ) : (
        <p className="text-small text-secondary">
          Fills the X column with {rows} values, {first ?? "…"} onwards in steps of {step ?? "…"}. A series runs at
          most {MAX_SERIES_VALUES.toLocaleString()} values.
        </p>
      )}
      {problem && <p className="text-small text-support-red">{problem}</p>}
    </Section>
  );
}

/** A table's error format: what its entered error values are — SD or SEM
 *  (Prism's "Changing a data table format": a table formatted for SEM whose
 *  values are really SD can be switched). Switching relabels its summary
 *  error columns (`_SD` ↔ `_SEM`, values untouched) and sets the default
 *  error bars of graphs made from the table; graphs already made keep their own. */
/** An XY table's X column format (Prism 11, seq 332): what the X values
 *  are — plain numbers, dates, or elapsed times — and how dates/elapsed
 *  times convert to numbers for analyses and graphs. The cells keep their
 *  typed text either way; a cell that can't be read shows "?" in the grid
 *  and counts as missing. The axis itself still plots the converted
 *  numbers — date/elapsed axis labels are a later lane (part D). */
function XFormatPanel({ data, update }: { data: TableData; update: (next: TableData, label: string) => void }) {
  const format: XColumnFormat = xFormatOf(data);
  const conversion: XConversion = data.xConversion ?? { units: "days" };
  const setConversion = (next: XConversion) => {
    update(changeXConversion(data, next), "Change X Conversion");
  };
  return (
    <Section title="X Format" icon={<ColumnsIcon />}>
      <Row label="X values">
        <RadioList
          value={format}
          onChange={(next) => {
            if (next === format) return;
            update(changeXFormat(data, next), "Change X Format");
          }}
          options={[
            { value: "numbers", label: "Numbers" },
            { value: "date", label: "Dates" },
            { value: "elapsed", label: "Elapsed time" },
          ]}
        />
      </Row>
      {format !== "numbers" && (
        <>
          <Row label="Convert to">
            <Select
              value={conversion.units}
              onChange={(units) => setConversion({ ...conversion, units })}
              options={DATE_UNITS.map((u) => ({ value: u, label: `${u.charAt(0).toUpperCase()}${u.slice(1)}` }))}
            />
          </Row>
          {format === "date" && (
            <>
              <Row label="Start date">
                <Input
                  type="date"
                  aria-label="Start date"
                  value={conversion.startDate ?? ""}
                  onChange={(e) =>
                    setConversion({
                      ...conversion,
                      startDate: e.target.value === "" ? undefined : e.target.value,
                    })
                  }
                />
              </Row>
              <Row label="Day first">
                <Checkbox
                  checked={conversion.dayFirst ?? false}
                  onChange={(dayFirst) => setConversion({ ...conversion, dayFirst: dayFirst ? true : undefined })}
                />
              </Row>
            </>
          )}
          <p className="text-small text-secondary">
            {format === "date"
              ? "Dates convert to numbers in the unit above, counted from the start date (blank = the earliest date in the column). A year is 365.25 days. Slash dates read month-first unless Day first is on."
              : "Elapsed times convert to numbers in the unit above (\"1:30:00\" is one hour thirty minutes). A cell that can't be read shows \"?\" and counts as missing."}
          </p>
        </>
      )}
    </Section>
  );
}

function FormatPanel({ data, update }: { data: TableData; update: (next: TableData, label: string) => void }) {
  const format: TableErrorFormat = tableErrorFormat(data);
  return (
    <Section title="Format" icon={<ColumnsIcon />}>
      <Row label="Error format">
        <RadioList
          value={format}
          onChange={(next) => {
            if (next === format) return;
            update(changeErrorFormat(data, next), "Change Error Format");
          }}
          options={[
            { value: "sd", label: "SD (standard deviation)" },
            { value: "sem", label: "SEM (standard error of the mean)" },
          ]}
        />
      </Row>
      <p className="text-small text-secondary">
        The error values in this table are{" "}
        {format === "sd" ? "standard deviations" : "standard errors of the mean"}. Graphs made from this table
        use it for their error bars.
      </p>
    </Section>
  );
}

/** A Multiple Variables table's calculated variables (Prism 11, seq 156):
 *  whole-variable formulas that live in the table and update when a source
 *  value changes. Each one lists its formula (and its error, when it cannot
 *  run); the add form and the per-variable edit take a formula with or
 *  without its leading `=`. Removing one deletes its column and its values
 *  (Undo brings them back). */
/** Variable Types (Prism 11, seq 331): a Multiple Variables table's per-column
 *  types — Categorical, Continuous or Label — and a categorical column's
 *  levels. A gray dot is auto-detected from the values, an orange dot is set
 *  by hand (the Auto checkbox flips between the two); auto-detect never
 *  overwrites a manual type. Renaming a level rewrites every row holding it
 *  (any case); renaming onto another level merges the two, so a typo folds
 *  into its level. A calculated column's levels come from its formula, so
 *  its levels show without a rename box.
 *  Level Order (Prism 11.2, seq 340): a categorical column's levels list in
 *  their stored order — the order the graphs and the dummy-coding reference
 *  follow (the first level is the reference). Drag a level to move it, click
 *  one to select it and use the Top / Up / Down / Bottom buttons, or sort
 *  with a preset (Entry, Name, Row or Frequency, ascending or descending —
 *  a one-time command that sets a new static order, not a persistent rule).
 *  A renamed level keeps its position; a level typed into the table later
 *  appends at the end. Blank cells are no level, so there is no (blank)
 *  level to pin at the top. */
export function VariableTypesPanel({
  data,
  update,
}: {
  data: TableData;
  update: (next: TableData, label: string) => void;
}) {
  const [filter, setFilter] = React.useState<"all" | VariableType>("all");
  const [open, setOpen] = React.useState<string | null>(null);
  const [renames, setRenames] = React.useState<Record<string, string>>({});
  const [sortPreset, setSortPreset] = React.useState<LevelOrderPreset>("entry");
  const [sortDirection, setSortDirection] = React.useState<"asc" | "desc">("asc");
  const [selectedLevel, setSelectedLevel] = React.useState<string | null>(null);
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const types = variableTypesOf(data);
  const columns = data.columns.slice(1);
  const shown = columns.filter((name) => filter === "all" || types[name].type === filter);
  const labelColumns = columns.filter((name) => types[name].type === "label");
  const typeLabel = (t: VariableType) =>
    t === "categorical" ? "Categorical" : t === "continuous" ? "Continuous" : "Label";
  const clearRename = (key: string) =>
    setRenames((r) => {
      const next = { ...r };
      delete next[key];
      return next;
    });
  return (
    <Section title="Variable Types">
      {labelColumns.length > 0 && (
        <div className="flex items-center gap-2" title="Which variable names the points on this table's graphs">
          <span className="min-w-0 flex-1 truncate text-regular font-medium">Row labels</span>
          <Select<string>
            value={labelVariableOf(data) ?? ""}
            onChange={(next) => update(setLabelVariable(data, next === "" ? undefined : next), "Set Row Labels")}
            options={[
              { value: "", label: "Row titles" },
              ...labelColumns.map((name) => ({ value: name, label: name })),
            ]}
          />
        </div>
      )}
      <Segmented<"all" | VariableType>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "All" },
          { value: "categorical", label: "Categorical" },
          { value: "continuous", label: "Continuous" },
          { value: "label", label: "Label" },
        ]}
        wrap
      />
      {shown.map((name) => {
        const info = types[name];
        const calculated = isCalculatedColumn(data, name);
        const levels = info.type === "categorical" ? categoricalLevels(data, name) : [];
        const expanded = open === name;
        return (
          <div
            key={name}
            className="flex flex-col gap-1 border-b border-separator pb-2 last:border-0 last:pb-0"
          >
            <div className="flex items-center gap-2">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: info.manual ? TAG_COLORS.orange : TAG_COLORS.gray }}
                title={info.manual ? "Set by hand" : "Auto-detected from the values"}
              />
              <span className="min-w-0 flex-1 truncate text-regular font-medium">{name}</span>
              <Select<VariableType>
                value={info.type}
                onChange={(next) => update(setVariableType(data, name, next), "Set Variable Type")}
                options={[
                  { value: "categorical", label: "Categorical" },
                  { value: "continuous", label: "Continuous" },
                  { value: "label", label: "Label" },
                ]}
              />
              <label className="flex shrink-0 items-center gap-1 text-small text-secondary">
                <Checkbox
                  checked={!info.manual}
                  onChange={(auto) =>
                    update(
                      setVariableTypeAuto(data, name, auto),
                      auto ? "Auto-detect Variable Type" : "Set Variable Type",
                    )
                  }
                />
                Auto
              </label>
            </div>
            {info.type === "categorical" && (
              <>
                <div>
                  <Button
                    size="small"
                    aria-expanded={expanded}
                    onClick={() => {
                      setOpen(expanded ? null : name);
                      setSelectedLevel(null);
                    }}
                  >
                    {expanded ? "Hide levels" : `Show levels (${levels.length})`}
                  </Button>
                </div>
                {expanded &&
                  (levels.length === 0 ? (
                    <p className="text-small text-secondary">No values yet — levels appear as you type them.</p>
                  ) : (
                    <>
                      {levels.length > 1 && (
                        <div className="flex items-center gap-2 pl-4">
                          <span className="text-small text-secondary">Sort</span>
                          <Select<LevelOrderPreset>
                            value={sortPreset}
                            onChange={setSortPreset}
                            options={[
                              { value: "entry", label: "Entry" },
                              { value: "name", label: "Name" },
                              { value: "row", label: "Row" },
                              { value: "frequency", label: "Frequency" },
                            ]}
                          />
                          <Select<"asc" | "desc">
                            value={sortDirection}
                            onChange={setSortDirection}
                            options={[
                              { value: "asc", label: "Ascending" },
                              { value: "desc", label: "Descending" },
                            ]}
                          />
                          <Button
                            size="small"
                            onClick={() =>
                              update(sortLevelOrder(data, name, sortPreset, sortDirection), "Sort Levels")
                            }
                          >
                            Apply
                          </Button>
                        </div>
                      )}
                      {(() => {
                        const selectedIdx = levels.findIndex((l) => l.name === selectedLevel);
                        if (selectedIdx < 0) return null;
                        const move = (to: number) =>
                          update(moveLevel(data, name, selectedIdx, to), "Move Level");
                        return (
                          <div className="flex items-center gap-1 pl-4">
                            <Button size="small" disabled={selectedIdx === 0} onClick={() => move(0)}>
                              Top
                            </Button>
                            <Button size="small" disabled={selectedIdx === 0} onClick={() => move(selectedIdx - 1)}>
                              Up
                            </Button>
                            <Button
                              size="small"
                              disabled={selectedIdx === levels.length - 1}
                              onClick={() => move(selectedIdx + 1)}
                            >
                              Down
                            </Button>
                            <Button
                              size="small"
                              disabled={selectedIdx === levels.length - 1}
                              onClick={() => move(levels.length - 1)}
                            >
                              Bottom
                            </Button>
                          </div>
                        );
                      })()}
                      {levels.map((level, idx) => {
                        const key = `${name}:${level.name}`;
                        const draft = renames[key] ?? level.name;
                        const canRename =
                          !calculated &&
                          draft.trim() !== "" &&
                          draft.trim().toLowerCase() !== level.name.toLowerCase();
                        const rename = () => {
                          update(renameLevel(data, name, level.name, draft), "Rename Level");
                          clearRename(key);
                        };
                        return (
                          <div
                            key={level.name}
                            draggable
                            onDragStart={() => setDragIndex(idx)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (dragIndex !== null && dragIndex !== idx) {
                                update(moveLevel(data, name, dragIndex, idx), "Move Level");
                              }
                              setDragIndex(null);
                            }}
                            onDragEnd={() => setDragIndex(null)}
                            className="flex items-center gap-2 pl-4"
                            title="Drag to reorder — click to select, then Top / Up / Down / Bottom"
                          >
                            <button
                              type="button"
                              aria-pressed={selectedLevel === level.name}
                              onClick={() => setSelectedLevel(level.name)}
                              className="min-w-0 flex-1 truncate text-left text-small"
                            >
                              {level.name} · {level.count}
                              {level.excluded > 0 ? ` (${level.excluded} excluded)` : ""}
                            </button>
                            {!calculated && (
                              <>
                                <Input
                                  value={draft}
                                  aria-label={`Rename level ${level.name}`}
                                  className="w-28"
                                  onChange={(e) => setRenames((r) => ({ ...r, [key]: e.target.value }))}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" && canRename) rename();
                                  }}
                                />
                                <Button size="small" disabled={!canRename} onClick={rename}>
                                  Rename
                                </Button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </>
                  ))}
                {calculated && (
                  <p className="text-small text-secondary">A calculated column's levels come from its formula.</p>
                )}
              </>
            )}
          </div>
        );
      })}
      {shown.length === 0 && (
        <p className="text-small text-secondary">
          No {filter === "all" ? "" : `${typeLabel(filter).toLowerCase()} `}variables.
        </p>
      )}
      <p className="text-small text-secondary">
        A gray dot is auto-detected from the values; an orange dot was set by hand and stays put. A column of numbers
        is Continuous, text is Categorical, and an ID column with more than 10 distinct values is a Label.
      </p>
    </Section>
  );
}

function CalculatedVariablesPanel({
  data,
  update,
}: {
  data: TableData;
  update: (next: TableData, label: string) => void;
}) {
  const vars = data.calculated ?? [];
  const [name, setName] = React.useState("");
  const [formula, setFormula] = React.useState("");
  const [addError, setAddError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [editFormula, setEditFormula] = React.useState("");
  const [editError, setEditError] = React.useState<string | null>(null);
  const [browserOpen, setBrowserOpen] = React.useState(false);
  const [browserQuery, setBrowserQuery] = React.useState("");
  // A formula as typed, with or without its leading `=`.
  const bare = (text: string) => (text.startsWith("=") ? text.slice(1) : text);
  const add = () => {
    const res = addCalculatedVariable(data, name, bare(formula));
    if ("error" in res) {
      setAddError(res.error);
      return;
    }
    update(res.data, "Add Calculated Variable");
    setName("");
    setFormula("");
    setAddError(null);
  };
  const saveEdit = (variable: string) => {
    const res = setCalculatedFormula(data, variable, bare(editFormula));
    if ("error" in res) {
      setEditError(res.error);
      return;
    }
    update(res.data, "Edit Calculated Variable");
    setEditing(null);
    setEditError(null);
  };
  const remove = async (variable: string) => {
    if (
      !(await confirmDelete(
        `Delete calculated variable “${variable}”?`,
        "Its column and its values will be deleted too. You can undo this.",
      ))
    )
      return;
    update(removeCalculatedVariable(data, variable), "Remove Calculated Variable");
  };
  return (
    <Section title="Calculated Variables" icon={<ColumnsIcon />}>
      {vars.map((v) => (
        <div key={v.name} className="flex flex-col gap-1 border-b border-separator pb-2 last:border-0 last:pb-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-regular font-medium">{v.name}</span>
            <span className="flex gap-1">
              <Button
                size="small"
                onClick={() => {
                  setEditing(v.name);
                  setEditFormula(`=${v.formula}`);
                  setEditError(null);
                }}
              >
                Edit
              </Button>
              <Button size="small" onClick={() => void remove(v.name)}>
                Remove
              </Button>
            </span>
          </div>
          {editing === v.name ? (
            <>
              <Input
                value={editFormula}
                aria-label={`Formula for ${v.name}`}
                onChange={(e) => setEditFormula(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveEdit(v.name);
                  else if (e.key === "Escape") setEditing(null);
                }}
              />
              <div className="flex gap-1">
                <Button size="small" variant="accent" onClick={() => saveEdit(v.name)}>
                  Save
                </Button>
                <Button size="small" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </div>
              {editError && <p className="text-small text-support-red">{editError}</p>}
            </>
          ) : (
            <span className="text-small text-secondary">={v.formula}</span>
          )}
          {v.error && <p className="text-small text-support-red">{v.error}</p>}
        </div>
      ))}
      <div className="flex flex-col gap-1">
        <Input value={name} placeholder="New variable name" aria-label="New variable name" onChange={(e) => setName(e.target.value)} />
        <Input
          value={formula}
          placeholder="=A + B"
          aria-label="New variable formula"
          onChange={(e) => setFormula(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
        />
        <div>
          <Button variant="accent" onClick={add} disabled={!name.trim() || !formula.trim()}>
            Add Calculated Variable
          </Button>
        </div>
        {addError && <p className="text-small text-support-red">{addError}</p>}
      </div>
      <p className="text-small text-secondary">
        Type `=` in an empty variable in the grid, or add one here. Values update live when a source changes, and a
        calculated variable can be used in any analysis like a typed variable.
      </p>
      <FunctionBrowser
        open={browserOpen}
        onToggle={() => setBrowserOpen((v) => !v)}
        query={browserQuery}
        onQuery={setBrowserQuery}
        onInsert={(template) => {
          // Into the formula being written: the add field, or the row
          // being edited. Appended at the end (a space joins it to what
          // is already there, unless the text already ends mid-expression).
          const current = editing === null ? formula : editFormula;
          const next = !current
            ? template
            : /[\s(,+\-*/%^=<>]$/.test(current)
              ? current + template
              : `${current} ${template}`;
          if (editing === null) setFormula(next);
          else setEditFormula(next);
        }}
      />
    </Section>
  );
}

/** The formula language's function browser (seq 156 remainder): every
 *  function the engine runs, grouped with its syntax and one line saying
 *  what it does, searchable, and clickable to insert into the formula
 *  being written. It renders CALC_FUNCTION_REFERENCE, the engine's own
 *  list, so the panel can never drift from what formulas accept — a
 *  window clause (OVER / WHERE / ORDER BY / ROWS) inserts as its keyword,
 *  a function as its name with empty parentheses. */
const FUNCTION_BROWSER_GROUPS: CalcFunctionGroup[] = ["Math", "Trigonometry", "Statistics", "Logic", "Text", "Random", "Window"];
const FUNCTION_BROWSER_CLAUSES = new Set(["OVER", "WHERE", "ORDER BY", "ROWS"]);

function FunctionBrowser({
  open,
  onToggle,
  query,
  onQuery,
  onInsert,
}: {
  open: boolean;
  onToggle: () => void;
  query: string;
  onQuery: (q: string) => void;
  onInsert: (template: string) => void;
}) {
  const q = query.trim().toLowerCase();
  const visible = CALC_FUNCTION_REFERENCE.filter(
    (fn) =>
      !q ||
      fn.name.toLowerCase().includes(q) ||
      fn.syntax.toLowerCase().includes(q) ||
      fn.description.toLowerCase().includes(q),
  );
  return (
    <div className="flex flex-col gap-1 border-t border-separator pt-2">
      <div className="flex items-center justify-between">
        <span className="text-small-strong uppercase tracking-wide text-primary">Functions</span>
        <Button size="small" onClick={onToggle}>
          {open ? "Hide" : `Browse (${CALC_FUNCTION_REFERENCE.length})`}
        </Button>
      </div>
      {open && (
        <>
          <Input
            value={query}
            placeholder="Search functions…"
            aria-label="Search functions"
            onChange={(e) => onQuery(e.target.value)}
          />
          {visible.length === 0 ? (
            <p className="text-small text-secondary">No functions match “{query.trim()}”.</p>
          ) : (
            FUNCTION_BROWSER_GROUPS.map((group) => {
              const inGroup = visible.filter((fn) => fn.group === group);
              if (inGroup.length === 0) return null;
              return (
                <div key={group} className="flex flex-col">
                  <span className="pt-1 text-small-strong uppercase tracking-wide text-secondary">{group}</span>
                  {inGroup.map((fn) => (
                    <button
                      key={fn.name}
                      type="button"
                      onClick={() => onInsert(FUNCTION_BROWSER_CLAUSES.has(fn.name) ? `${fn.name} ` : `${fn.name}()`)}
                      className="flex w-full flex-col items-start rounded-md px-2 py-1 text-left hover:bg-control"
                      title={`Insert ${fn.name} into the formula`}
                    >
                      <span className="text-regular">
                        <span className="font-medium">{fn.name}</span>{" "}
                        <span className="text-secondary">{fn.syntax}</span>
                      </span>
                      <span className="text-small text-secondary">{fn.description}</span>
                    </button>
                  ))}
                </div>
              );
            })
          )}
          <p className="text-small text-secondary">Click a function to insert it into the formula above.</p>
        </>
      )}
    </div>
  );
}

/** A grouped table's structure: groups and sub-columns per group, each change at once.
 *  Taking away a group or sub-column that holds values asks first (Undo brings it back).
 *  A nested table's panel adds the subgroups level (add/remove subgroup within a
 *  group, add/remove group) and drops the row-groups editor — a nested table's
 *  rows carry no third factor. */
function GroupsPanel({
  data,
  update,
  type,
}: {
  data: TableData;
  update: (next: TableData, label: string) => void;
  type: TableType;
}) {
  const groups = data.groups!;
  const replicates = data.replicates!;
  // Its words: a Grouped table's groups, the other tables' data sets.
  const [one, many, edit] =
    type === "grouped" ? ["group", "Groups", "Change Groups"] : ["data set", "Data sets", "Change Data Sets"];
  const lead = type === "xy" ? "xy" : "grouped";
  if (isNested(data)) {
    const subgroups = data.subgroups!;
    const renest = async (g: number, s: number, r: number) => {
      if (renestLoses(data, g, s, r)) {
        const [what, its] =
          g < groups
            ? [`${one} “${seriesKeyOf(data.columns.at(-1)!)}”`, "Its"]
            : s < subgroups
              ? [`subgroup ${subgroups} of each group`, "Their"]
              : [`replicate ${replicates} of each subgroup`, "Their"];
        if (!(await confirmDelete(`Delete ${what}?`, `${its} values will be deleted too. You can undo this.`))) return;
      }
      update(renestTable(data, g, s, r), edit);
    };
    // The sub-columns' format, as on a grouped table: raw replicates, or
    // pre-calculated summaries (mean / SD or SEM / N…) entered instead of
    // replicates, one set per subgroup ("A:S1:Mean", "A:S1:SD", "A:S1:N").
    const format = summaryFormatOf(data);
    const formatWidth = format === "replicates" ? replicates : summarySubcolumns(format).length;
    const changeFormat = async (next: SummaryFormat) => {
      if (next === format) return;
      if (applySummaryFormatNestedLoses(data, next)) {
        const newWidth = next === "replicates" ? replicates : summarySubcolumns(next).length;
        const dropped = data.columns
          .slice(1, 1 + replicates)
          .map((n) => n.slice(n.lastIndexOf(":") + 1))
          .slice(newWidth);
        if (
          !(await confirmDelete(
            `Delete sub-column ${dropped.map((s) => `“${s}”`).join(", ")} of each subgroup?`,
            DELETED,
          ))
        )
          return;
      }
      update(applySummaryFormatNested(data, next), "Change Sub-column Format");
    };
    return (
      <Section title="Groups" icon={<ColumnsIcon />}>
        <Stepper
          label="Groups"
          value={groups}
          {...GROUPED_LIMITS.nested.groups}
          step={1}
          onChange={(g) => void renest(g, subgroups, replicates)}
        />
        <Stepper
          label="Subgroups"
          value={subgroups}
          {...GROUPED_LIMITS.nested.subgroups}
          step={1}
          onChange={(s) => void renest(groups, s, replicates)}
        />
        {/* A summary format's width is fixed — the Replicates stepper is
          pinned to it (min = max = its width, so both buttons disable) —
          and narrowing to a shorter format asks first when a sub-column
          past its width holds values. */}
        {/* As on a grouped table: a table of summaries has no sub-column
          format to pick — its Mean/SD/N columns ARE its format, and picking
          another would leave `summary` set with a format its collapsed
          columns can't satisfy (a graph that draws nothing). (Sweep-88:
          the sweep-85 guard covered the grouped and XY Selects but missed
          this nested one.) */}
        {!data.summary && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-small text-secondary">Sub-column format</span>
              <Select
                value={format}
                onChange={(f) => void changeFormat(f)}
                options={SUMMARY_FORMATS.map((f) => ({ value: f.value, label: f.label }))}
              />
            </div>
            <Stepper
              label="Replicates"
              value={replicates}
              min={format === "replicates" ? GROUPED_LIMITS.nested.replicates.min : formatWidth}
              max={format === "replicates" ? GROUPED_LIMITS.nested.replicates.max : formatWidth}
              step={1}
              onChange={(r) => void renest(groups, subgroups, r)}
            />
          </>
        )}
      </Section>
    );
  }
  const regroup = async (g: number, r: number) => {
    if (regroupLoses(data, g, r, lead)) {
      const [what, its] =
        g < groups
          ? [`${one} “${seriesKeyOf(data.columns.at(-1)!)}”`, "Its"]
          : [`sub-column ${replicates} of each group`, "Their"];
      if (!(await confirmDelete(`Delete ${what}?`, `${its} values will be deleted too. You can undo this.`))) return;
    }
    update(regroupTable(data, g, r, lead), edit);
  };
  // The sub-columns' format: raw replicates, or pre-calculated summaries
  // (mean / SD or SEM / N…) entered instead of replicates. A summary format's
  // width is fixed — the Sub-columns stepper is pinned to it (min = max =
  // its width, so both buttons disable) — and narrowing to a shorter format
  // asks first when a sub-column past its width holds values.
  const format = summaryFormatOf(data);
  const formatWidth = format === "replicates" ? replicates : summarySubcolumns(format).length;
  const changeFormat = async (next: SummaryFormat) => {
    if (next === format) return;
    if (applySummaryFormatLoses(data, next)) {
      const newWidth = next === "replicates" ? replicates : summarySubcolumns(next).length;
      const dropped = data.columns
        .slice(1, 1 + replicates)
        .map((n) => n.slice(n.indexOf(":") + 1))
        .slice(newWidth);
      if (
        !(await confirmDelete(
          `Delete sub-column ${dropped.map((s) => `“${s}”`).join(", ")} of each group?`,
          DELETED,
        ))
      )
        return;
    }
    update(applySummaryFormat(data, next), "Change Sub-column Format");
  };
  return (
    <Section title={many} icon={<ColumnsIcon />}>
      <Stepper
        label={many}
        value={groups}
        {...GROUPED_LIMITS.groups}
        step={1}
        onChange={(g) => void regroup(g, replicates)}
      />
      {/* A table of summaries has no sub-column format to pick: its
        Mean/SD/N columns ARE its format, and picking another would leave
        `summary` set with a format its collapsed columns can't satisfy —
        a graph that draws nothing. */}
      {!data.summary && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-small text-secondary">Sub-column format</span>
            <Select
              value={format}
              onChange={(f) => void changeFormat(f)}
              options={SUMMARY_FORMATS.map((f) => ({ value: f.value, label: f.label }))}
            />
          </div>
          <Stepper
            label="Sub-columns"
            help="How many replicate values each group holds at a row, side by side."
            value={replicates}
            min={format === "replicates" ? GROUPED_LIMITS.replicates.min : formatWidth}
            max={format === "replicates" ? GROUPED_LIMITS.replicates.max : formatWidth}
            step={1}
            onChange={(r) => void regroup(groups, r)}
          />
          <RowGroupsEditor data={data} update={update} />
        </>
      )}
    </Section>
  );
}

/** A grouped table's third factor: consecutive bands of rows, one level each
 *  (e.g. WT rows, then KO rows) — what a three-way ANOVA reads as factor C.
 *  Before the user edits them there is one band covering every row, which
 *  disables the three-way option; splitting into ≥ 2 bands enables it. */
function RowGroupsEditor({ data, update }: { data: TableData; update: (next: TableData, label: string) => void }) {
  const rows = data.rows.length;
  const stored = data.rowGroups;
  const bands: RowGroup[] = stored ?? (rows > 0 ? defaultRowGroups(data) : []);
  const setBands = (next: RowGroup[], label: string) =>
    update({ ...data, rowGroups: next.length > 1 ? next : undefined }, label);
  if (rows === 0) {
    return <p className="text-small text-secondary">Add rows to split them into row groups (a third factor).</p>;
  }
  const canSplit = bands.some((b) => b.count > 1);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-small text-secondary">Row groups (third factor)</span>
      {bands.map((band, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            aria-label={`Row group ${i + 1} name`}
            value={band.name}
            onChange={(e) => setBands(setRowGroupName(bands, i, e.target.value), "Rename Row Group")}
          />
          <Stepper
            label={`Rows in ${band.name}`}
            value={band.count}
            min={1}
            max={Math.max(1, rowGroupTotal(bands) - (bands.length - 1))}
            step={1}
            onChange={(c) => setBands(setRowGroupCount(bands, i, c), "Change Row Groups")}
          />
          {bands.length > 1 && (
            <Button
              size="icon"
              aria-label={`Remove row group ${band.name}`}
              onClick={() => setBands(removeRowGroup(bands, i), "Remove Row Group")}
            >
              <MinusIcon className="size-3.5" />
            </Button>
          )}
        </div>
      ))}
      <Button size="small" disabled={!canSplit} onClick={() => setBands(addRowGroup(bands), "Add Row Group")}>
        <PlusIcon className="size-3.5" /> Add row group
      </Button>
      {bands.length < 2 && (
        <p className="text-small text-secondary">
          One band covers every row. Split it into 2 or more bands to run a three-way ANOVA.
        </p>
      )}
    </div>
  );
}

const DELETED = "The values will be deleted too. You can undo this.";

/** How many values a table holds. */
const valuesIn = (data: TableData) => data.rows.reduce((n, row) => n + row.slice(1).filter((c) => c).length, 0);

/** An XY table's replicates: how many each Y data set holds (1: one column each) and, with
 *  replicates, how many data sets. Taking away one that holds values asks first (Undo
 *  brings it back). */
function ReplicatesPanel({
  data,
  update,
}: {
  data: TableData;
  update: (next: TableData, label: string, move?: TableMove) => void;
}) {
  const replicates = data.replicates ?? 1;
  const change = async (next: TableData, label: string, what: string, renamed?: Record<string, string>) => {
    if (valuesIn(next) < valuesIn(data) && !(await confirmDelete(`Delete ${what}?`, DELETED))) return;
    update(next, label, renamed && Object.keys(renamed).length ? { renamed } : undefined);
  };
  const replicate = (r: number) => {
    const { data: next, renamed } = replicateXY(data, r);
    void change(
      next,
      "Change Replicates",
      r === 1 ? "every replicate but the first" : `replicate ${replicates} of each data set`,
      renamed,
    );
  };
  // The Y sub-columns' format: raw replicates, or pre-calculated summaries
  // (mean / SD or SEM / N…) entered instead of replicates, one set per Y
  // data set ("A:Mean", "A:SD", "A:N"). A summary format's width is fixed —
  // the Replicates stepper is pinned to it — and narrowing to a shorter
  // format asks first when a sub-column past its width holds values. A
  // table with one column per Y data set has no sets yet: picking a format
  // makes each Y column a set of its own.
  const format = summaryFormatOf(data);
  const formatWidth = format === "replicates" ? replicates : summarySubcolumns(format).length;
  const changeFormat = async (next: SummaryFormat) => {
    if (next === format) return;
    if (applySummaryFormatXYLoses(data, next)) {
      const lead = data.columns[1]?.includes(":") ? 1 : 2;
      const oldWidth = data.replicates ?? 1;
      const newWidth = next === "replicates" ? oldWidth : summarySubcolumns(next).length;
      const dropped = data.columns
        .slice(lead, lead + oldWidth)
        .map((n) => n.slice(n.indexOf(":") + 1))
        .slice(newWidth);
      if (
        !(await confirmDelete(
          `Delete sub-column ${dropped.map((s) => `“${s}”`).join(", ")} of each data set?`,
          DELETED,
        ))
      )
        return;
    }
    update(applySummaryFormatXY(data, next), "Change Sub-column Format");
  };
  return (
    <Section title="Replicates" icon={<ColumnsIcon />}>
      {/* As on a grouped table: a table of summaries has no sub-column
        format to pick — its Mean/SD/N columns are its format. */}
      {!data.summary && (
        <div className="flex items-center justify-between">
          <span className="text-small text-secondary">Sub-column format</span>
          <Select
            value={format}
            onChange={(f) => void changeFormat(f)}
            options={SUMMARY_FORMATS.map((f) => ({ value: f.value, label: f.label }))}
          />
        </div>
      )}
      <Stepper
        label="Replicates"
        help="How many Y values each data set holds at an X: 1, a column each; more, its replicates side by side."
        value={replicates}
        min={format === "replicates" ? GROUPED_LIMITS.replicates.min : formatWidth}
        max={format === "replicates" ? GROUPED_LIMITS.replicates.max : formatWidth}
        step={1}
        onChange={replicate}
      />
      {isGrouped(data) && (
        <Stepper
          label="Data sets"
          value={data.groups!}
          {...GROUPED_LIMITS.groups}
          step={1}
          onChange={(g) =>
            void change(
              regroupTable(data, g, replicates, "xy"),
              "Change Data Sets",
              `data set “${seriesKeyOf(data.columns.at(-1)!)}”`,
            )
          }
        />
      )}
    </Section>
  );
}
