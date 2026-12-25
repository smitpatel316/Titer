use super::*;
use rmcp::{handler::server::wrapper::Parameters, tool, tool_router, Json};

/// Bounds/color check for the `excluded` + `cell_backgrounds` a create or
/// write carries (seq 757: create used to have neither field, so marks
/// were silently dropped and fits included excluded points). The frontend
/// re-validates in buildTableData, including that an excluded cell holds
/// a value; this is the snapshot-side refusal with the same wording.
fn validate_marks(
    columns: &[String],
    rows: &[Vec<serde_json::Value>],
    excluded: Option<&Vec<String>>,
    cell_backgrounds: Option<&std::collections::BTreeMap<String, String>>,
) -> Result<(), String> {
    if let Some(excluded) = excluded {
        for key in excluded {
            let (r, c) = key
                .split_once(',')
                .and_then(|(r, c)| Some((r.parse::<usize>().ok()?, c.parse::<usize>().ok()?)))
                .unwrap_or((usize::MAX, usize::MAX));
            if r >= rows.len() || c >= columns.len() || c < 1 {
                return Err(format!(
                    "Excluded cell “{key}” is outside the new table ({} rows, {} columns; column 0 is never excluded).",
                    rows.len(),
                    columns.len()
                ));
            }
        }
    }
    // Cell background colors (seq 325) may sit on column 0 (a flagged row
    // title) — the only bounds check is the table itself — and the color
    // must be one of Prism's 8.
    if let Some(colors) = cell_backgrounds {
        for (key, color) in colors {
            let (r, c) = key
                .split_once(',')
                .and_then(|(r, c)| Some((r.parse::<usize>().ok()?, c.parse::<usize>().ok()?)))
                .unwrap_or((usize::MAX, usize::MAX));
            if r >= rows.len() || c >= columns.len() {
                return Err(format!(
                    "Cell background “{key}” is outside the new table ({} rows, {} columns).",
                    rows.len(),
                    columns.len()
                ));
            }
            if !CELL_BACKGROUND_COLORS.contains(&color.as_str()) {
                return Err(format!(
                    "Cell background “{key}” names color “{color}” — the colors are {}.",
                    CELL_BACKGROUND_COLORS.join(", ")
                ));
            }
        }
    }
    Ok(())
}

#[tool_router(router = tools_tables, vis = "pub(super)")]
impl TiterMcpServer {
    // ── Data-table tools (L3) ────────────────────────────────────────────
    // Mutating tools: validate from the snapshot, enqueue a dispatch job,
    // and await its result (see `run_table_job`). Every call is written to
    // the Activity log with ids and counts only — never cell values.

    /// Create a data table: the empty table of a type, or one filled with
    /// the given columns and rows. Column 0 is the row-title column.
    #[tool(
        name = "titer_create_table",
        description = "Create a data table: the empty table of a type (column, xy, grouped, nested, multiple, contingency, survival, parts-of-whole), or one filled with the given columns and rows. With columns and rows, excluded sets excluded-cell marks (\"row,col\") and cell_backgrounds sets cell colors, as in titer_write_table. Grouped tables only: row_groups sets the row bands (factor-C levels) as {\"name\", \"count\"} pairs tiling the rows exactly. Column 0 is the row-title column.",
        annotations(
            title = "Create table",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn create_table(
        &self,
        Parameters(args): Parameters<CreateTableArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({
            "project_id": args.project_id,
            "table_type": args.table_type,
            "name": args.name,
            "columns": args.columns.as_ref().map(|c| c.len()),
            "rows": args.rows.as_ref().map(|r| r.len()),
            "excluded": args.excluded.as_ref().map(|e| e.len()),
            "cell_backgrounds": args.cell_backgrounds.as_ref().map(|c| c.len()),
        });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            if !TABLE_TYPES.contains(&args.table_type.as_str()) {
                return Err(format!("No table type “{}” — the types are {}.", args.table_type, TABLE_TYPES.join(", ")));
            }
            if let Some(name) = &args.name {
                if name.trim().is_empty() {
                    return Err("The table name must not be empty.".into());
                }
            }
            if (args.row_groups.is_some() || args.excluded.is_some() || args.cell_backgrounds.is_some())
                && (args.columns.is_none() || args.rows.is_none())
            {
                return Err("row_groups, excluded, and cell_backgrounds need columns and rows — pass them together.".into());
            }
            let job_args = match (&args.columns, &args.rows) {
                (None, None) => serde_json::json!({ "table_type": args.table_type, "name": args.name }),
                (Some(columns), Some(rows)) => {
                    validate_table_shape(columns, rows)?;
                    validate_marks(columns, rows, args.excluded.as_ref(), args.cell_backgrounds.as_ref())?;
                    serde_json::json!({ "table_type": args.table_type, "name": args.name, "columns": columns, "rows": rows, "row_groups": args.row_groups, "excluded": args.excluded, "cell_backgrounds": args.cell_backgrounds })
                }
                _ => return Err("columns and rows go together — pass both, or neither for an empty table.".into()),
            };
            self.run_table_job(&id, "create-table", job_args).await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_create_table", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_create_table", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Replace a table's whole data: columns and rows, validated against
    /// the table type. Excluded-cell marks are preserved unless the call
    /// passes `excluded`.
    #[tool(
        name = "titer_write_table",
        description = "Replace a table's whole data (columns and rows), validated against the table type. Excluded-cell marks are preserved unless the call passes excluded. Cell background colors (cell_backgrounds, as \"row,col\" -> color-name pairs) replace the table's colors when given (an empty map clears them) and are preserved when omitted only within the new table bounds — colors on rows/columns the write drops are discarded and do not return if the table grows again. Grouped tables only: row_groups sets the row bands (factor-C levels) as {\"name\", \"count\"} pairs tiling the rows exactly; an empty list clears them, omitting preserves them. Column 0 is the row-title column. A write with zero rows is refused — to empty a table use titer_edit_table delete-rows.",
        annotations(
            title = "Write table",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn write_table(
        &self,
        Parameters(args): Parameters<WriteTableArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
            "columns": args.columns.len(),
            "rows": args.rows.len(),
            "label": args.label,
            "excluded": args.excluded.as_ref().map(|e| e.len()),
            "cell_backgrounds": args.cell_backgrounds.as_ref().map(|c| c.len()),
            "row_groups": args.row_groups.as_ref().map(|g| g.len()),
        });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let snap = self.state.snapshot_for_node(&id, snap, &args.table_id).await;
            let node = find_node(&snap, &args.table_id).ok_or_else(|| {
                format!("No table with id “{}” in project {id}. Ask titer_list_tables for the ids.", args.table_id)
            })?;
            if node.get("type").and_then(|v| v.as_str()) != Some("table") {
                return Err(format!(
                    "“{}” is not a table (it is a {}).",
                    args.table_id,
                    node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
                ));
            }
            validate_table_shape(&args.columns, &args.rows)?;
            // BUG-17: a whole-data replace with zero rows would silently
            // erase the table's data and report success. Empty tables are
            // made with titer_create_table (omit columns and rows) and
            // emptied with titer_edit_table delete-rows — never here.
            if args.rows.is_empty() {
                return Err("rows must be a non-empty array — writing zero rows would erase the table's data. To empty a table, delete its rows with titer_edit_table (delete-rows); to start a new empty table, use titer_create_table with no columns or rows.".into());
            }
            validate_marks(&args.columns, &args.rows, args.excluded.as_ref(), args.cell_backgrounds.as_ref())?;
            let done = self.run_table_job(
                &id,
                "write-table",
                serde_json::json!({
                    "table_id": args.table_id,
                    "columns": args.columns,
                    "rows": args.rows,
                    "label": args.label,
                    "excluded": args.excluded,
                    "cell_backgrounds": args.cell_backgrounds,
                    "row_groups": args.row_groups,
                }),
            )
            .await?;
            // Issue 33: the new values stale every non-frozen child
            // analysis's session result — drop it now, while the sheet is
            // closed, instead of serving pre-edit numbers.
            self.state.invalidate_results_for_table(&id, &args.table_id);
            Ok(done)
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_write_table", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_write_table", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// One tool for the grid-menu ops on a table: insert/delete rows and
    /// columns, rename a column or group, exclude/include cells, freeze
    /// the row-title column, convert decimal commas to points, paste a data
    /// file as a link, or break that link.
    #[tool(
        name = "titer_edit_table",
        description = "Edit a table with one grid-menu op: insert-rows, delete-rows, insert-columns, delete-columns, rename-column, rename-group, rename-subgroup, paste-names, exclude-cells, include-cells, set-cell-background, freeze-title, convert-comma-decimals, convert-thousands-grouped, set-summary-format, set-x-format, add-calculated-variable, set-calculated-variable, remove-calculated-variable, set-variable-type, set-level-order, set-decimal-places, paste-link, remove-link, generate-series or paste-transposed, add-data-set, reorder-data-set or remove-data-set, sort-rows, rename-subcolumn, set-integer-column or set-row-titles-hidden. Rows and columns are 0-based; column 0 holds the row titles. set-cell-background { at_row, at_col, color } paints one cell with one of Prism's 8 cell colors (yellow, red, blue, green, purple, orange, tan, gray), or null to clear it; the value stays, and an empty cell or a row title can be painted too. The calculated-variable ops only work on Multiple Variables tables: add-calculated-variable { name, formula } makes a new column from a whole-variable formula (e.g. `=Dose * 2`), set-calculated-variable { name, formula } changes its formula, remove-calculated-variable { name } deletes it with its column. set-variable-type { column, variable_type } sets a Multiple Variables column's type by hand — categorical, continuous or label — and auto-detect never overwrites a hand-set type; read the types back from titer_read_table_summary's variable_type fields. set-level-order { column, level_order } sets a Multiple Variables categorical column's level order — its levels in display order, as a list of level names — and a new level typed into the column later appends at the end; read the order back from titer_read_table_summary's level_order fields. set-decimal-places { column, places } sets a data column's decimal places — 0–6, or null to clear back to Default (full precision); read the setting back from titer_read_table_summary's decimals fields. paste-transposed { rows, at_row, at_col } pastes the block with rows and columns swapped, as Edit ▸ Paste Transposed does. paste-link { source_path, row?, column?, auto_update? } pastes a data file (.csv, .tsv, .txt or .xlsx) as a link at (row, column) — the values land and stay linked, so titer_refresh_linked_data re-reads the file into the same region later; auto_update (default true) refreshes the link when the project opens. remove-link { } keeps the values and drops the link. generate-series { column, at, count, first, mode, step } fills a column with an arithmetic series (add step, default) or a geometric one (multiply by step): column defaults to the X column (1) on XY and Survival tables, at defaults to row 0, count to the table's stored rows, first to 0, step to 1; at most 10,000 values. set-summary-format { format } changes a grouped, xy or nested table's sub-column format between raw replicates and pre-calculated summaries (mean-sd-n, mean-sem-n, mean-sd, mean-sem, mean-cv-n, mean-cv, mean-plus-minus, mean-upper-lower, or replicates); values stay in their group's slot. set-x-format { x_format, x_units?, x_start_date?, x_day_first? } changes an XY table's X format between numbers, dates and elapsed times, with the unit dates/elapsed times convert to (seconds, minutes, hours, days, weeks or years; default days) and the start date dates count from (YYYY-MM-DD; default the earliest date in the column); x_day_first reads ambiguous slash dates day-first. The cells keep their typed text; a cell that can't be read shows \"?\" and counts as missing. add-data-set { } appends a new empty data set (a column, or a group on grouped / nested / XY-with-replicates tables). reorder-data-set { name, at } moves the named data set to data-set position at (0-based); graphs built from the table follow the new order. remove-data-set { name, confirm? } removes the named data set with its values — the last set is refused; when an analysis runs on the set the removal is refused until confirm: true is passed, and then that analysis becomes orphaned (frozen results, re-pointable). sort-rows { column, direction? } sorts the rows by one data column (stable, blanks last; direction asc default or desc) and is refused over row bands. rename-subcolumn { column, name } renames the suffix after the last “:” of one grouped/nested subcolumn. set-integer-column { column, integer } declares (true) or clears (false) whole-number-only entry on a column — later writes into it refuse non-integers by name, never rounding; read the setting back from titer_read_table_summary's integer_only fields. set-row-titles-hidden { hidden } hides or shows the row-title column (display only). convert-thousands-grouped { } strips thousands separators (\"10,000\" becomes 10000; space- or apostrophe-grouped spellings and a typographic minus also convert, and under a comma decimal separator only those alternate spellings convert) from cells that read as text, like the grid banner; convert-comma-decimals { } does the mirror conversion for decimal commas. Both are no-op successes when nothing matches. Integer-only columns also refuse fractional write-table, paste-transposed and generate-series writes, naming the cells.",
        annotations(
            title = "Edit table",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn edit_table(
        &self,
        Parameters(args): Parameters<EditTableArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
            "op": args.op,
            "at": args.at,
            "count": args.count,
            "column": args.column,
            "name": args.name,
            "text": args.text.as_ref().map(|t| t.len()),
            "cells": args.cells.as_ref().map(|c| c.len()),
            "color": match &args.color {
                None => serde_json::Value::Null,
                Some(None) => serde_json::Value::Null,
                Some(Some(c)) => serde_json::Value::String(c.clone()),
            },
            "frozen": args.frozen,
            "source_path": args.source_path,
            "first": args.first,
            "step": args.step,
            "mode": args.mode,
            "format": args.format,
            "variable_type": args.variable_type,
            "x_format": args.x_format,
            "x_units": args.x_units,
            "x_start_date": args.x_start_date,
            "x_day_first": args.x_day_first,
            "level_order": args.level_order,
            "places": match &args.places {
                None => serde_json::Value::Null,
                Some(None) => serde_json::Value::Null,
                Some(Some(p)) => serde_json::json!(p),
            },
            "direction": args.direction,
            "integer": args.integer,
            "hidden": args.hidden,
        });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let snap = self.state.snapshot_for_node(&id, snap, &args.table_id).await;
            let node = find_node(&snap, &args.table_id).ok_or_else(|| {
                format!("No table with id “{}” in project {id}. Ask titer_list_tables for the ids.", args.table_id)
            })?;
            if node.get("type").and_then(|v| v.as_str()) != Some("table") {
                return Err(format!(
                    "“{}” is not a table (it is a {}).",
                    args.table_id,
                    node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
                ));
            }
            const OPS: &[&str] = &[
                "insert-rows",
                "delete-rows",
                "insert-columns",
                "delete-columns",
                "rename-column",
                "rename-group",
                "rename-subgroup",
                "paste-names",
                "exclude-cells",
                "include-cells",
                "set-cell-background",
                "freeze-title",
                "convert-comma-decimals",
                "convert-thousands-grouped",
                "set-summary-format",
                "set-x-format",
                "add-calculated-variable",
                "set-calculated-variable",
                "remove-calculated-variable",
                "set-variable-type",
                "set-level-order",
                "set-decimal-places",
                "paste-link",
                "generate-series",
                "remove-link",
                "paste-transposed",
                "add-data-set",
                "reorder-data-set",
                "remove-data-set",
                "sort-rows",
                "rename-subcolumn",
                "set-integer-column",
                "set-row-titles-hidden",
            ];
            if !OPS.contains(&args.op.as_str()) {
                return Err(format!("No edit op “{}” — the ops are {}.", args.op, OPS.join(", ")));
            }
            // The op's own fields must be present; their values are
            // validated against the live table by the dispatcher.
            match args.op.as_str() {
                "insert-rows" | "delete-rows" | "insert-columns" | "delete-columns" => {
                    if args.at.is_none() {
                        return Err(format!("op {} needs at (the 0-based row or column).", args.op));
                    }
                }
                "rename-column" | "rename-group" | "rename-subgroup" | "rename-subcolumn" => {
                    if args.column.is_none() {
                        return Err(format!("op {} needs column (the column's index).", args.op));
                    }
                    match &args.name {
                        Some(n) if !n.trim().is_empty() => {}
                        _ => return Err(format!("op {} needs a non-empty name.", args.op)),
                    }
                }
                "paste-names" => {
                    if args.column.is_none() {
                        return Err("op paste-names needs column (the column to paste names at).".into());
                    }
                    match &args.text {
                        Some(t) if !t.trim().is_empty() => {}
                        _ => return Err("op paste-names needs text (the clipboard block of names).".into()),
                    }
                }
                "exclude-cells" | "include-cells" => match &args.cells {
                    Some(cells) if !cells.is_empty() => {}
                    _ => return Err(format!("op {} needs cells (at least one “row,col” string).", args.op)),
                },
                "set-cell-background" => {
                    // The cell (at_row/at_col) and the color; a null color
                    // clears it. The color must be present — absent is a
                    // missing argument, not a clear.
                    if args.at_row.is_none() || args.at_col.is_none() {
                        return Err("op set-cell-background needs at_row and at_col (the cell's 0-based row and column).".into());
                    }
                    match &args.color {
                        None => {
                            return Err("op set-cell-background needs color (one of the 8 colors, or null to clear).".into());
                        }
                        Some(None) => {}
                        Some(Some(c)) if CELL_BACKGROUND_COLORS.contains(&c.as_str()) => {}
                        Some(Some(c)) => {
                            return Err(format!(
                                "op set-cell-background has color “{c}” — the colors are {}.",
                                CELL_BACKGROUND_COLORS.join(", ")
                            ));
                        }
                    }
                }
                "freeze-title" => {
                    if args.frozen.is_none() {
                        return Err("op freeze-title needs frozen (true or false).".into());
                    }
                }
                "add-calculated-variable" | "set-calculated-variable" => {
                    match &args.name {
                        Some(n) if !n.trim().is_empty() => {}
                        _ => return Err(format!("op {} needs a non-empty name.", args.op)),
                    }
                    match &args.formula {
                        Some(f) if !f.trim().is_empty() => {}
                        _ => return Err(format!("op {} needs a non-empty formula.", args.op)),
                    }
                }
                "set-summary-format" => {
                    const FORMATS: &[&str] = &[
                        "replicates",
                        "mean-sd-n",
                        "mean-sem-n",
                        "mean-sd",
                        "mean-sem",
                        "mean-cv-n",
                        "mean-cv",
                        "mean-plus-minus",
                        "mean-upper-lower",
                    ];
                    match &args.format {
                        Some(f) if FORMATS.contains(&f.as_str()) => {}
                        _ => {
                            return Err(format!(
                                "op set-summary-format needs format, one of: {}.",
                                FORMATS.join(", ")
                            ))
                        }
                    }
                }
                "set-x-format" => {
                    const FORMATS: &[&str] = &["numbers", "date", "elapsed"];
                    match &args.x_format {
                        Some(f) if FORMATS.contains(&f.as_str()) => {}
                        _ => {
                            return Err(format!(
                                "op set-x-format needs x_format, one of: {}.",
                                FORMATS.join(", ")
                            ))
                        }
                    }
                    if let Some(u) = &args.x_units {
                        const UNITS: &[&str] = &["seconds", "minutes", "hours", "days", "weeks", "years"];
                        if !UNITS.contains(&u.as_str()) {
                            return Err(format!(
                                "op set-x-format needs x_units, one of: {}.",
                                UNITS.join(", ")
                            ));
                        }
                    }
                    if let Some(d) = &args.x_start_date {
                        // The shape of a YYYY-MM-DD date; whether it is a
                        // real date is the dispatcher's call.
                        let ok = d.len() == 10
                            && d.as_bytes()[4] == b'-'
                            && d.as_bytes()[7] == b'-'
                            && d.chars().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit());
                        if !ok {
                            return Err(format!(
                                "op set-x-format needs x_start_date as YYYY-MM-DD, not “{d}”."
                            ));
                        }
                    }
                }
                "remove-calculated-variable" => match &args.name {
                    Some(n) if !n.trim().is_empty() => {}
                    _ => return Err(format!("op {} needs a non-empty name.", args.op)),
                },
                "set-variable-type" => {
                    if args.column.is_none() {
                        return Err("op set-variable-type needs column (the data column's index).".into());
                    }
                    match args.variable_type.as_deref() {
                        Some("categorical") | Some("continuous") | Some("label") => {}
                        _ => {
                            return Err(
                                "op set-variable-type needs variable_type (categorical, continuous or label).".into(),
                            )
                        }
                    }
                }
                "set-level-order" => {
                    if args.column.is_none() {
                        return Err("op set-level-order needs column (the data column's index).".into());
                    }
                    match &args.level_order {
                        Some(list) if !list.is_empty() && list.iter().all(|l| !l.trim().is_empty()) => {}
                        _ => {
                            return Err(
                                "op set-level-order needs level_order (a non-empty array of non-empty level names)."
                                    .into(),
                            )
                        }
                    }
                }
                "set-decimal-places" => {
                    if args.column.is_none() {
                        return Err("op set-decimal-places needs column (the data column's index).".into());
                    }
                    match &args.places {
                        None => {
                            return Err(
                                "op set-decimal-places needs places (0–6, or null to clear to Default).".into(),
                            )
                        }
                        Some(Some(n)) if !(0..=6).contains(n) => {
                            return Err(format!("op set-decimal-places needs places 0–6, not {n}."))
                        }
                        _ => {}
                    }
                }
                "paste-transposed" => match &args.rows {
                    Some(rows) if !rows.is_empty() => {}
                    _ => return Err("op paste-transposed needs rows (at least one row of values).".into()),
                },
                // Data sets (seq 309): the dialog's ops as MCP — the named
                // set, and the destination position for a reorder.
                "remove-data-set" => match &args.name {
                    Some(n) if !n.trim().is_empty() => {}
                    _ => return Err("op remove-data-set needs a non-empty name (the data set to remove).".into()),
                },
                "reorder-data-set" => {
                    match &args.name {
                        Some(n) if !n.trim().is_empty() => {}
                        _ => {
                            return Err(
                                "op reorder-data-set needs a non-empty name (the data set to move).".into()
                            )
                        }
                    }
                    if args.at.is_none() {
                        return Err("op reorder-data-set needs at (the 0-based data-set position to move to).".into());
                    }
                }
                "paste-link" => {
                    match &args.source_path {
                        Some(p) if !p.trim().is_empty() => {}
                        _ => return Err("op paste-link needs source_path (the data file to paste as a link).".into()),
                    }
                    if let Some(p) = &args.source_path {
                        let lower = p.to_lowercase();
                        if !(lower.ends_with(".csv")
                            || lower.ends_with(".tsv")
                            || lower.ends_with(".txt")
                            || lower.ends_with(".xlsx"))
                        {
                            return Err(format!(
                                "op paste-link needs source_path to name a data file (.csv, .tsv, .txt or .xlsx), not “{p}”."
                            ));
                        }
                    }
                }
                "sort-rows" => {
                    if args.column.is_none() {
                        return Err("op sort-rows needs column (the data column to sort by).".into());
                    }
                    match args.direction.as_deref() {
                        None | Some("asc") | Some("desc") => {}
                        Some(d) => {
                            return Err(format!(
                                "op sort-rows needs direction “asc” or “desc”, not “{d}”."
                            ))
                        }
                    }
                }
                "set-integer-column" => {
                    if args.column.is_none() {
                        return Err("op set-integer-column needs column (the data column's index).".into());
                    }
                    if args.integer.is_none() {
                        return Err("op set-integer-column needs integer (true or false).".into());
                    }
                }
                "set-row-titles-hidden" if args.hidden.is_none() => {
                    return Err("op set-row-titles-hidden needs hidden (true or false).".into());
                }
                // generate-series needs nothing: column, at, count, first,
                // mode and step all have dispatcher defaults.
                _ => {}
            }
            let done = self.run_table_job(
                &id,
                "edit-table",
                serde_json::json!({
                    "table_id": args.table_id,
                    "op": args.op,
                    "at": args.at,
                    "count": args.count,
                    "column": args.column,
                    "name": args.name,
                    "text": args.text,
                    "cells": args.cells,
                    "color": match &args.color {
                        None => serde_json::Value::Null,
                        Some(None) => serde_json::Value::Null,
                        Some(Some(c)) => serde_json::Value::String(c.clone()),
                    },
                    "frozen": args.frozen,
                    "formula": args.formula,
                    "rows": args.rows,
                    "at_row": args.at_row,
                    "at_col": args.at_col,
                    "source_path": args.source_path,
                    "row": args.row,
                    "auto_update": args.auto_update,
                    "first": args.first,
                    "step": args.step,
                    "mode": args.mode,
                    "format": args.format,
                    "confirm": args.confirm,
                    "variable_type": args.variable_type,
                    "x_format": args.x_format,
                    "x_units": args.x_units,
                    "x_start_date": args.x_start_date,
                    "x_day_first": args.x_day_first,
                    "level_order": args.level_order,
                    "places": match &args.places {
                        None => serde_json::Value::Null,
                        Some(None) => serde_json::Value::Null,
                        Some(Some(p)) => serde_json::json!(p),
                    },
                    "direction": args.direction,
                    "integer": args.integer,
                    "hidden": args.hidden,
                }),
            )
            .await?;
            // Issue 33: the edit stales every non-frozen child analysis's
            // session result — except the cosmetic ops, which change no
            // value an analysis could have read.
            if !matches!(
                args.op.as_str(),
                "set-cell-background"
                    | "set-decimal-places"
                    | "freeze-title"
                    | "set-row-titles-hidden"
                    | "set-integer-column"
            ) {
                self.state.invalidate_results_for_table(&id, &args.table_id);
            }
            Ok(done)
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_edit_table", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_edit_table", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Preflight one table for Prism compatibility (seq 328): the same
    /// deterministic checker the grid's Check Prism Compatibility menu
    /// runs — duplicate column names, untiled row bands, group limits,
    /// nonstandard subcolumn titles, values-only calculated/linked data,
    /// very large tables, floating notes. Read-only; findings return as
    /// { code, severity (error/warn/info), message } with error/warning
    /// counts. Nothing is changed.
    #[tool(
        name = "titer_check_table_compatibility",
        description = "Check one table for Prism compatibility risks before export/save: duplicate column names, row bands that don't tile the rows, group-limit breaches, nonstandard subcolumn titles, calculated or linked-paste data that exports values-only, tables over 100,000 rows, rich-title markers in plain-text exports, empty tables, and floating notes (screen-only, never exported). Returns { project_id, table_id, table_name, findings: [{ code, severity: error|warn|info, table?, message }], error_count, warning_count }. Read-only: nothing is changed. The .prism/.pzfx writers still report their own not-written items at save time; this is the pre-save preflight plus checks the writer report does not make.",
        annotations(
            title = "Check table compatibility",
            read_only_hint = true,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn check_table_compatibility(
        &self,
        Parameters(args): Parameters<CheckTableCompatibilityArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let log_args = serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id });
        let result: Result<serde_json::Value, String> = async {
            let project_id = self.state.resolve_project(args.project_id.as_deref())?;
            self.run_table_job(
                &project_id,
                "check-table-compatibility",
                serde_json::json!({ "table_id": args.table_id }),
            )
            .await
        }
        .await;
        match result {
            Ok(mut out) => {
                // Sweep 131 Low #11: cap like every other read — the
                // findings list is caller-sized (one finding per
                // duplicate/band/note) and shipped whole. Totals
                // (error_count/warning_count, plus total_findings
                // stamped here) survive the cap at the root.
                if let Some(total) = out.get("findings").and_then(|f| f.as_array()).map(|f| f.len()) {
                    if let Some(obj) = out.as_object_mut() {
                        obj.insert("total_findings".to_string(), serde_json::json!(total));
                    }
                }
                cap_tool_payload(&mut out);
                self.state.log_call("titer_check_table_compatibility", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_check_table_compatibility", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Re-read a table's linked source file into its region (Prism 11,
    /// seq 168): the table pasted as a link from a data file updates when
    /// that file changes. `updated` is false when the source matches what
    /// is already there (no undo step, no dirty flag); `dropped_columns`
    /// counts the source's columns a grouped table had no room for.
    #[tool(
        name = "titer_refresh_linked_data",
        description = "Refresh a table's linked data: re-read the source file a paste-link block stays linked to, and write its current values into the same region (changed values replace, cells the source no longer covers are blanked, a larger source grows the table). Returns { project_id, table_id, rows, data_columns, updated, dropped_columns }. Errors when the table has no linked paste, or the source file can't be read. A table whose link updates itself already refreshes when its project opens; use this for a manual refresh, or a link with auto-update off.",
        annotations(
            title = "Refresh linked data",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn refresh_linked_data(
        &self,
        Parameters(args): Parameters<RefreshLinkedDataArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
        });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let snap = self.state.snapshot_for_node(&id, snap, &args.table_id).await;
            let node = find_node(&snap, &args.table_id).ok_or_else(|| {
                format!("No table with id “{}” in project {id}. Ask titer_list_tables for the ids.", args.table_id)
            })?;
            if node.get("type").and_then(|v| v.as_str()) != Some("table") {
                return Err(format!(
                    "“{}” is not a table (it is a {}).",
                    args.table_id,
                    node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
                ));
            }
            if node
                .get("data")
                .and_then(|d| d.get("linkedPaste"))
                .is_none()
            {
                return Err(format!(
                    "“{}” has no linked data — paste a file as a link first (titer_edit_table paste-link).",
                    args.table_id
                ));
            }
            let done = self.run_table_job(
                &id,
                "refresh-linked-data",
                serde_json::json!({
                    "table_id": args.table_id,
                }),
            )
            .await?;
            // Issue 33: a refresh that changed values stales every
            // non-frozen child analysis's session result; an unchanged
            // source (`updated: false`) stales nothing.
            if done.get("updated").and_then(|v| v.as_bool()).unwrap_or(true) {
                self.state.invalidate_results_for_table(&id, &args.table_id);
            }
            Ok(done)
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_refresh_linked_data", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_refresh_linked_data", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Duplicate a table together with its analyses and graphs (its family).
    #[tool(
        name = "titer_duplicate_table_family",
        description = "Duplicate a data table together with its analyses and graphs (its family). The copy opens after the source table.",
        annotations(
            title = "Duplicate table family",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn duplicate_table_family(
        &self,
        Parameters(args): Parameters<TableArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "table_id": args.table_id });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let snap = self.state.snapshot_for_node(&id, snap, &args.table_id).await;
            let node = find_node(&snap, &args.table_id).ok_or_else(|| {
                format!("No table with id “{}” in project {id}. Ask titer_list_tables for the ids.", args.table_id)
            })?;
            if node.get("type").and_then(|v| v.as_str()) != Some("table") {
                return Err(format!(
                    "“{}” is not a table (it is a {}).",
                    args.table_id,
                    node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
                ));
            }
            self.run_table_job(&id, "duplicate-family", serde_json::json!({ "table_id": args.table_id })).await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_duplicate_table_family", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_duplicate_table_family", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Convert a Column table to a Nested table (seq 450): each Column
    /// dataset becomes a group, and its rows split into `subgroups`
    /// subgroups of `replicates_per_subgroup` replicates each, in order.
    /// `subgroup_labels` names the subgroups, one label per subgroup, the
    /// same labels in every group (omit for "S1", "S2"…). The rows must
    /// tile into subgroups × replicates exactly — a factorization that
    /// doesn't tile is refused, never lossy. Only a Column table converts.
    #[tool(
        name = "titer_convert_to_nested",
        description = "Convert a Column table to a Nested table: each Column dataset becomes a group, and its rows split into subgroups subgroups of replicates_per_subgroup replicates each, in order. subgroup_labels names the subgroups, one label per subgroup, the same labels in every group (omit for \"S1\", \"S2\"…). The rows must tile into subgroups × replicates exactly — a factorization that doesn't tile is refused, never lossy. Only a Column table converts.",
        annotations(
            title = "Convert to Nested",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn convert_to_nested(
        &self,
        Parameters(args): Parameters<ConvertToNestedArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
            "subgroups": args.subgroups,
            "replicates_per_subgroup": args.replicates_per_subgroup,
            "subgroup_labels": args.subgroup_labels.as_ref().map(|l| l.len()),
        });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let snap = self.state.snapshot_for_node(&id, snap, &args.table_id).await;
            let node = find_node(&snap, &args.table_id).ok_or_else(|| {
                format!("No table with id “{}” in project {id}. Ask titer_list_tables for the ids.", args.table_id)
            })?;
            if node.get("type").and_then(|v| v.as_str()) != Some("table") {
                return Err(format!(
                    "“{}” is not a table (it is a {}).",
                    args.table_id,
                    node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
                ));
            }
            let table_type = node.get("tableType").and_then(|v| v.as_str()).unwrap_or("column");
            if table_type != "column" {
                let name = node.get("name").and_then(|v| v.as_str()).unwrap_or("");
                return Err(format!(
                    "only a Column table converts to Nested — “{name}” is a {} table.",
                    display_table_type(table_type)
                ));
            }
            if args.subgroups < 1 {
                return Err("needs at least 1 subgroup per group.".into());
            }
            if args.replicates_per_subgroup < 1 {
                return Err("needs at least 1 replicate per subgroup.".into());
            }
            self.run_table_job(
                &id,
                "convert-to-nested",
                serde_json::json!({
                    "table_id": args.table_id,
                    "subgroups": args.subgroups,
                    "replicates_per_subgroup": args.replicates_per_subgroup,
                    "subgroup_labels": args.subgroup_labels,
                }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_convert_to_nested", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_convert_to_nested", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Convert an imported Prism nested table back to a Nested table (seq
    /// 305): the Column table's "Group_1" subcolumns regroup into their
    /// groups — the stem becomes the group, the numeric suffix the
    /// subgroup, the rows the replicates. Only a Column table converts, and
    /// only one shaped like an imported nested table (a plain Column table
    /// converts with titer_convert_to_nested instead, which treats each
    /// dataset as its own group).
    #[tool(
        name = "titer_convert_nested_import",
        description = "Convert an imported Prism nested table back to a Nested table: the Column table's \"Group_1\" subcolumns regroup into their groups — the stem becomes the group, the numeric suffix the subgroup, the rows the replicates. Only a Column table converts, and only one shaped like an imported nested table (a plain Column table converts with titer_convert_to_nested instead, which treats each dataset as its own group).",
        annotations(
            title = "Convert Imported Nested Table",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn convert_nested_import(
        &self,
        Parameters(args): Parameters<ConvertNestedImportArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({
            "project_id": args.project_id,
            "table_id": args.table_id,
        });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let snap = self.state.snapshot_for_node(&id, snap, &args.table_id).await;
            let node = find_node(&snap, &args.table_id).ok_or_else(|| {
                format!("No table with id “{}” in project {id}. Ask titer_list_tables for the ids.", args.table_id)
            })?;
            if node.get("type").and_then(|v| v.as_str()) != Some("table") {
                return Err(format!(
                    "“{}” is not a table (it is a {}).",
                    args.table_id,
                    node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
                ));
            }
            let table_type = node.get("tableType").and_then(|v| v.as_str()).unwrap_or("column");
            if table_type != "column" {
                let name = node.get("name").and_then(|v| v.as_str()).unwrap_or("");
                return Err(format!(
                    "only a Column table converts to Nested — “{name}” is a {} table.",
                    display_table_type(table_type)
                ));
            }
            self.run_table_job(
                &id,
                "convert-nested-import",
                serde_json::json!({
                    "table_id": args.table_id,
                }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_convert_nested_import", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_convert_nested_import", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Rename any node: a table, analysis, graph, figure or info sheet.
    #[tool(
        name = "titer_rename_node",
        description = "Rename any node: a table, analysis, graph, figure or info sheet.",
        annotations(
            title = "Rename node",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn rename_node(
        &self,
        Parameters(args): Parameters<RenameNodeArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id, "name": args.name });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let snap = self.state.snapshot_for_node(&id, snap, &args.node_id).await;
            if find_node(&snap, &args.node_id).is_none() {
                return Err(format!(
                    "No node with id “{}” in project {id}. Ask titer_list_projects for the ids.",
                    args.node_id
                ));
            }
            if args.name.trim().is_empty() {
                return Err("The new name must not be empty.".into());
            }
            self.run_table_job(&id, "rename-node", serde_json::json!({ "node_id": args.node_id, "name": args.name }))
                .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_rename_node", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_rename_node", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Delete a node. The first call (without confirm) only warns what
    /// goes with it and changes nothing; repeat with confirm true to
    /// delete. The last table is refused — a project is never empty.
    #[tool(
        name = "titer_delete_node",
        description = "Delete a node. The first call (without confirm) returns needs_confirm with a warning naming what goes with it and changes nothing; repeat with confirm true to delete. The last table is refused — a project is never empty.",
        annotations(
            title = "Delete node",
            read_only_hint = false,
            destructive_hint = true,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn delete_node(
        &self,
        Parameters(args): Parameters<DeleteNodeArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "node_id": args.node_id, "confirm": args.confirm });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let warning = delete_warning(&snap, &args.node_id)?;
            if !args.confirm {
                return Ok(serde_json::json!({
                    "project_id": id,
                    "node_id": args.node_id,
                    "needs_confirm": true,
                    "warning": warning,
                }));
            }
            self.run_table_job(&id, "delete-node", serde_json::json!({ "node_id": args.node_id })).await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_delete_node", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_delete_node", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Reorder the project root, or one table's children (its analyses
    /// and graphs). `order` must list exactly the current children.
    #[tool(
        name = "titer_reorder_nodes",
        description = "Reorder the project root (omit parent_id), or one table's children (its analyses and graphs). order must list exactly the current children, in the new order.",
        annotations(
            title = "Reorder nodes",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = true,
            open_world_hint = false
        )
    )]
    async fn reorder_nodes(
        &self,
        Parameters(args): Parameters<ReorderNodesArgs>,
    ) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id, "parent_id": args.parent_id, "order": args.order.len() });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            reorder_check(&snap, args.parent_id.as_deref(), &args.order)?;
            self.run_table_job(
                &id,
                "reorder-nodes",
                serde_json::json!({ "parent_id": args.parent_id, "order": args.order }),
            )
            .await
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_reorder_nodes", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_reorder_nodes", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Undo the last change, returning the label of what was undone
    /// ("Rename", "Paste", …) — null when there is nothing to undo.
    #[tool(
        name = "titer_undo",
        description = "Undo the last change. Returns the label of what was undone (null when there is nothing to undo) and whether a redo is now possible.",
        annotations(
            title = "Undo",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn undo(&self, Parameters(args): Parameters<ProjectArgs>) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let done = self.run_table_job(&id, "undo", serde_json::json!({})).await?;
            // Issue 33: an undo can restore or rewrite any table, so
            // every non-frozen analysis goes stale together.
            self.state.invalidate_all_results(&id);
            Ok(done)
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_undo", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_undo", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

    /// Redo the last undone change, returning the label of what was
    /// redone — null when there is nothing to redo.
    #[tool(
        name = "titer_redo",
        description = "Redo the last undone change. Returns the label of what was redone (null when there is nothing to redo) and whether an undo is now possible.",
        annotations(
            title = "Redo",
            read_only_hint = false,
            destructive_hint = false,
            idempotent_hint = false,
            open_world_hint = false
        )
    )]
    async fn redo(&self, Parameters(args): Parameters<ProjectArgs>) -> Result<Json<serde_json::Value>, String> {
        let snapshots = self.state.snapshots();
        let last = self.state.lock().last_published.clone();
        let log_args = serde_json::json!({ "project_id": args.project_id });
        let outcome: Result<serde_json::Value, String> = async {
            let (id, _snap) = McpState::pick_snapshot(&snapshots, &last, args.project_id.as_deref())?;
            let done = self.run_table_job(&id, "redo", serde_json::json!({})).await?;
            // Issue 33: a redo can restore or rewrite any table, so
            // every non-frozen analysis goes stale together.
            self.state.invalidate_all_results(&id);
            Ok(done)
        }
        .await;
        match outcome {
            Ok(out) => {
                self.state.log_call("titer_redo", log_args, true, None);
                Ok(Json(out))
            }
            Err(e) => {
                self.state.log_call("titer_redo", log_args, false, Some(&e));
                Err(e)
            }
        }
    }

}
