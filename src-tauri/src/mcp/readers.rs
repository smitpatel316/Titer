use super::*;
use std::collections::{HashMap, HashSet};

// ── Snapshot readers (pure: unit-tested below) ───────────────────────────

/// A job as `titer_list_jobs` shows it: status and ids, never the args
/// (they can hold whole tables). `analysis_type` comes from the job's
/// `created` map when the creating tool recorded it there.
pub(super) fn job_summary(job: &Job) -> serde_json::Value {
    let mut out = serde_json::json!({
        "job_id": job.job_id,
        "status": job.status,
        "project_id": job.project_id,
        "action": job.action,
        "analysis_id": job.analysis_id,
        "created_ts": job.created_ts,
        "started_ts": job.started_ts,
    });
    if let Some(analysis_type) = job.created.get("analysis_type").and_then(|v| v.as_str()) {
        out["analysis_type"] = serde_json::Value::String(analysis_type.to_string());
    }
    out
}

pub(super) fn nodes_of(snapshot: &serde_json::Value) -> &serde_json::Map<String, serde_json::Value> {
    static EMPTY: std::sync::OnceLock<serde_json::Map<String, serde_json::Value>> = std::sync::OnceLock::new();
    snapshot.get("nodes").and_then(|n| n.as_object()).unwrap_or_else(|| EMPTY.get_or_init(serde_json::Map::new))
}

pub(super) fn find_node<'a>(snapshot: &'a serde_json::Value, id: &str) -> Option<&'a serde_json::Value> {
    nodes_of(snapshot).get(id)
}

pub(super) fn node_name(node: &serde_json::Value) -> &str {
    node.get("name").and_then(|v| v.as_str()).unwrap_or("")
}

/// Whether an analysis node carries a saved result (Issue 33): a
/// present, non-null `cachedResult` — what a `.hlx` file, a frozen or
/// orphaned analysis, or a clone brings with it.
pub(super) fn has_cached_result(node: &serde_json::Value) -> bool {
    node.get("cachedResult").is_some_and(|v| !v.is_null())
}

/// The ids of the non-frozen analyses whose saved result goes stale when
/// `table_id`'s data changes (Issue 33): the table's own child analyses,
/// plus the child analyses of every table computed from it
/// (`transform.from`, transitively — a Transform's values change with
/// its source). Frozen analyses keep their result by design; orphaned
/// ones (no parent) are untouched.
pub(super) fn analyses_staled_by_table(snapshot: &serde_json::Value, table_id: &str) -> Vec<String> {
    let mut affected: HashSet<&str> = HashSet::new();
    affected.insert(table_id);
    // Transitive closure over the tables computed from the edited one.
    loop {
        let mut grew = false;
        for (id, node) in nodes_of(snapshot) {
            if node.get("type").and_then(|v| v.as_str()) != Some("table") {
                continue;
            }
            let from = node.get("transform").and_then(|t| t.get("from")).and_then(|v| v.as_str());
            if from.is_some_and(|f| affected.contains(f)) && affected.insert(id.as_str()) {
                grew = true;
            }
        }
        if !grew {
            break;
        }
    }
    nodes_of(snapshot)
        .iter()
        .filter_map(|(id, node)| {
            if node.get("type").and_then(|v| v.as_str()) != Some("analysis") {
                return None;
            }
            if node.get("frozen").and_then(|v| v.as_bool()).unwrap_or(false) {
                return None;
            }
            let parent = node.get("parentId").and_then(|v| v.as_str())?;
            if !affected.contains(parent) {
                return None;
            }
            Some(id.clone())
        })
        .collect()
}

/// The ids of the analyses whose saved `cachedResult` the new snapshot no
/// longer carries (Issue 33): the frontend clears it when the analysis's
/// table changes (`updateTable`), so the loss is the edit. A node that
/// vanished counts too — its result is unreachable either way.
pub(super) fn dropped_cached_results(old: &serde_json::Value, new: &serde_json::Value) -> Vec<String> {
    nodes_of(old)
        .iter()
        .filter_map(|(id, node)| {
            if node.get("type").and_then(|v| v.as_str()) != Some("analysis") {
                return None;
            }
            if !has_cached_result(node) {
                return None;
            }
            let gone = match find_node(new, id) {
                None => true,
                Some(n) => !has_cached_result(n),
            };
            gone.then(|| id.clone())
        })
        .collect()
}

/// The session results a table-data change between two snapshots stales
/// (Issue 33): an analysis that errored never gains a `cachedResult`
/// (errors are published to the session map only, never cached — see
/// `mcp-dispatch.ts`, which skips `cacheAnalysisResult` for error
/// outcomes), so a later table edit leaves its `{ error }` outcome in
/// the session map while `titer_read_results` keeps serving it. A table
/// whose `data` changed — or vanished — stales the non-frozen child
/// analyses named by the pre-edit snapshot (a data edit never changes a
/// child's parent or frozen flag), including the children of tables
/// computed from it. Metadata-only edits count: `xFormat`,
/// `xConversion`, `variableTypes` and `levelOrder` all live inside
/// `data`, so a changed conversion stales the old numbers too. An
/// unchanged table stales nothing — a publish after a run keeps its
/// outcome.
pub(super) fn stale_results_from_table_edits(old: &serde_json::Value, new: &serde_json::Value) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for (id, node) in nodes_of(old) {
        if node.get("type").and_then(|v| v.as_str()) != Some("table") {
            continue;
        }
        let changed = match find_node(new, id) {
            None => true,
            Some(n) => n.get("data") != node.get("data"),
        };
        if changed {
            out.extend(analyses_staled_by_table(old, id));
        }
    }
    out.sort();
    out.dedup();
    out
}

/// The session results a publish drops (Issue 33): every result whose
/// saved `cachedResult` the new snapshot no longer carries — the frontend
/// cleared it when the analysis's table changed — plus every result a
/// table-data change between the two snapshots staled (see
/// `stale_results_from_table_edits`): an errored analysis never gains a
/// `cachedResult`, so only the data diff catches its stale `{ error }`.
pub(super) fn results_dropped_by_publish(old: &serde_json::Value, new: &serde_json::Value) -> Vec<String> {
    let mut out = dropped_cached_results(old, new);
    out.extend(stale_results_from_table_edits(old, new));
    out.sort();
    out.dedup();
    out
}

/// The snapshot's saved order for `key` (`rootOrder`), as ids — the
/// project's own order, which the list tools must report (BUG-13: both
/// list tools sorted by name instead, so a reorder read back as a no-op).
pub(super) fn snapshot_order(snapshot: &serde_json::Value, key: &str) -> Vec<String> {
    snapshot
        .get(key)
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|v| v.as_str()).map(str::to_string).collect())
        .unwrap_or_default()
}

/// The snapshot's saved child order for one parent (`childOrder[parent]`),
/// as ids.
pub(super) fn snapshot_child_order(snapshot: &serde_json::Value, parent: &str) -> Vec<String> {
    snapshot
        .get("childOrder")
        .and_then(|c| c.get(parent))
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|v| v.as_str()).map(str::to_string).collect())
        .unwrap_or_default()
}

/// One node's entry in the project listing.
pub(super) fn listing_entry(nid: &str, node: &serde_json::Value) -> serde_json::Value {
    serde_json::json!({
        "id": nid,
        "name": node_name(node),
        "table_type": node.get("tableType").and_then(|v| v.as_str()),
        "analysis_type": node.get("analysisType").and_then(|v| v.as_str()),
        "plugin_analysis_id": node.get("pluginAnalysisId").and_then(|v| v.as_str()),
        "graph_type": node.get("graphType").and_then(|v| v.as_str()),
    })
}

/// Place one node into its bucket in the project listing, and record its
/// id in `placed` so the leftovers pass knows it was already emitted.
/// A free function (not a closure): the listing loop also reads `placed`
/// for the leftovers filter, which a capturing closure cannot do (E0502).
#[allow(clippy::too_many_arguments)]
pub(super) fn place_listing_entry(
    nodes: &serde_json::Map<String, serde_json::Value>,
    placed: &mut std::collections::HashSet<String>,
    nid: &str,
    tables: &mut Vec<serde_json::Value>,
    analyses: &mut Vec<serde_json::Value>,
    graphs: &mut Vec<serde_json::Value>,
    figures: &mut Vec<serde_json::Value>,
    info_sheets: &mut Vec<serde_json::Value>,
) {
    let Some(node) = nodes.get(nid) else { return };
    let entry = listing_entry(nid, node);
    match node.get("type").and_then(|v| v.as_str()).unwrap_or("") {
        "table" => tables.push(entry),
        "analysis" => analyses.push(entry),
        "graph" => graphs.push(entry),
        "figure" => figures.push(entry),
        "info" => info_sheets.push(entry),
        _ => return,
    }
    placed.insert(nid.to_string());
}

/// One project's nodes, bucketed by kind — the listing loop shared by
/// `titer_list_projects` and `titer_project_summary`. Tables, figures
/// and info sheets come in `rootOrder`; a table's analyses and graphs
/// come in its `childOrder`. A node missing from the order lists (a
/// snapshot that predates it, or a repair) still appears, appended in
/// name order, so nothing is ever dropped from the listing.
pub(super) type ProjectBuckets = (
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
    Vec<serde_json::Value>,
);

pub(super) fn project_buckets(snap: &serde_json::Value) -> ProjectBuckets {
    let nodes = nodes_of(snap);
    let mut tables = Vec::new();
    let mut analyses = Vec::new();
    let mut graphs = Vec::new();
    let mut figures = Vec::new();
    let mut info_sheets = Vec::new();
    let mut placed: std::collections::HashSet<String> = std::collections::HashSet::new();
    // Root nodes in rootOrder, then each root node's children in its
    // childOrder (tables first: a graph's parent is its table).
    let root_order = snapshot_order(snap, "rootOrder");
    for nid in &root_order {
        place_listing_entry(
            nodes,
            &mut placed,
            nid,
            &mut tables,
            &mut analyses,
            &mut graphs,
            &mut figures,
            &mut info_sheets,
        );
    }
    for nid in &root_order {
        for child in snapshot_child_order(snap, nid) {
            place_listing_entry(
                nodes,
                &mut placed,
                &child,
                &mut tables,
                &mut analyses,
                &mut graphs,
                &mut figures,
                &mut info_sheets,
            );
        }
    }
    // Leftovers, in name order (the old behaviour), so a node the order
    // lists missed still shows up instead of vanishing.
    let mut leftovers: Vec<(&String, &serde_json::Value)> =
        nodes.iter().filter(|(nid, _)| !placed.contains(*nid)).collect();
    leftovers.sort_by_key(|(_, n)| node_name(n));
    for (nid, _) in leftovers {
        place_listing_entry(
            nodes,
            &mut placed,
            nid,
            &mut tables,
            &mut analyses,
            &mut graphs,
            &mut figures,
            &mut info_sheets,
        );
    }
    (tables, analyses, graphs, figures, info_sheets)
}

/// The projects open in Titer, with every node's id, name and kind — the
/// discovery call the other tools build on.
pub(super) fn project_listing(snapshots: &HashMap<String, serde_json::Value>) -> serde_json::Value {
    let mut ids: Vec<&String> = snapshots.keys().collect();
    ids.sort();
    let mut projects = Vec::new();
    for id in ids {
        let snap = &snapshots[id];
        let (tables, analyses, graphs, figures, info_sheets) = project_buckets(snap);
        projects.push(serde_json::json!({
            "project_id": id,
            "file_path": snap.get("filePath").and_then(|v| v.as_str()),
            "revision": snap.get("revision").and_then(|v| v.as_u64()),
            "tables": tables,
            "analyses": analyses,
            "graphs": graphs,
            "figures": figures,
            "info_sheets": info_sheets,
        }));
    }
    serde_json::json!({
        "projects": projects,
        "note": "project_id is the window label (project-1, …); omit it in other tools to use the front project.",
    })
}

/// The most search matches one call returns; the answer says how many
/// there were in total, so a capped call is visible, not silent.
pub(super) const SEARCH_MAX_RESULTS: usize = 100;

/// Nodes whose name matches `query` (case-insensitive substring; an
/// analysis or graph also matches on its type, so "anova" finds a
/// "One-way ANOVA" node whatever it is named), in listing order
/// (tables, analyses, graphs, info sheets). Figures are not searched:
/// a figure is a container for graphs, found through its graphs.
/// Returns the matches (at most `SEARCH_MAX_RESULTS`) and the total
/// match count.
pub(super) fn search_nodes(snapshot: &serde_json::Value, query: &str, kind: Option<&str>) -> (Vec<serde_json::Value>, usize) {
    let nodes = nodes_of(snapshot);
    let (tables, analyses, graphs, _figures, info_sheets) = project_buckets(snapshot);
    let q = query.to_lowercase();
    let mut matches = Vec::new();
    let mut total = 0;
    for bucket in [tables, analyses, graphs, info_sheets] {
        for entry in bucket {
            let Some(id) = entry.get("id").and_then(|v| v.as_str()) else { continue };
            let Some(node) = nodes.get(id) else { continue };
            let node_kind = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
            if let Some(want) = kind {
                if node_kind != want {
                    continue;
                }
            }
            let name = node_name(node);
            let discriminator = node
                .get("analysisType")
                .or_else(|| node.get("graphType"))
                .or_else(|| node.get("tableType"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if !name.to_lowercase().contains(&q) && !discriminator.to_lowercase().contains(&q) {
                continue;
            }
            total += 1;
            if matches.len() < SEARCH_MAX_RESULTS {
                let parent_id = node.get("parentId").and_then(|v| v.as_str());
                let parent_name = parent_id.and_then(|pid| nodes.get(pid)).map(node_name);
                matches.push(serde_json::json!({
                    "id": id,
                    "name": name,
                    "kind": node_kind,
                    "parent_id": parent_id,
                    "parent_name": parent_name,
                }));
            }
        }
    }
    (matches, total)
}

/// The same discovery, as a compact digest: per project, counts plus the
/// names + ids (and kind) of every node — no per-node detail beyond that.
/// The cheap first call: the counts say whether a project is worth
/// opening up, and the ids are what the read tools take, so a client
/// that only needs ids never pays for a second listing.
pub(super) fn project_summary(snapshots: &HashMap<String, serde_json::Value>) -> serde_json::Value {
    let mut ids: Vec<&String> = snapshots.keys().collect();
    ids.sort();
    let mut projects = Vec::new();
    for id in ids {
        let snap = &snapshots[id];
        let (tables, analyses, graphs, figures, info_sheets) = project_buckets(snap);
        projects.push(serde_json::json!({
            "project_id": id,
            "file_path": snap.get("filePath").and_then(|v| v.as_str()),
            "revision": snap.get("revision").and_then(|v| v.as_u64()),
            "counts": {
                "tables": tables.len(),
                "analyses": analyses.len(),
                "graphs": graphs.len(),
                "figures": figures.len(),
                "info_sheets": info_sheets.len(),
            },
            "tables": tables,
            "analyses": analyses,
            "graphs": graphs,
            "figures": figures,
            "info_sheets": info_sheets,
        }));
    }
    serde_json::json!({
        "projects": projects,
        "note": "project_id is the window label (project-1, …); omit it in other tools to use the front project.",
    })
}

pub(super) fn list_tables(project_id: &str, snapshot: &serde_json::Value) -> serde_json::Value {
    let mut tables = Vec::new();
    let mut entries: Vec<(&String, &serde_json::Value)> =
        nodes_of(snapshot).iter().filter(|(_, n)| n.get("type").and_then(|v| v.as_str()) == Some("table")).collect();
    // Tables in rootOrder — the project's own order, as reordered — not
    // name order (BUG-13: this sorted by name, so a reorder read back as
    // a no-op). A table missing from rootOrder (a snapshot that predates
    // it, or a repair) is appended in name order so nothing disappears.
    let root_order = snapshot_order(snapshot, "rootOrder");
    let rank = |id: &str| root_order.iter().position(|o| o == id).unwrap_or(usize::MAX);
    entries.sort_by(|(a_id, a), (b_id, b)| rank(a_id).cmp(&rank(b_id)).then_with(|| node_name(a).cmp(node_name(b))));
    for (id, node) in entries {
        let data = node.get("data");
        let rows = data.and_then(|d| d.get("rows")).and_then(|r| r.as_array()).map(|r| r.len()).unwrap_or(0);
        let cols = data
            .and_then(|d| d.get("columns"))
            .and_then(|c| c.as_array())
            .map(|c| c.len().saturating_sub(1))
            .unwrap_or(0);
        tables.push(serde_json::json!({
            "id": id,
            "name": node_name(node),
            "table_type": display_table_type(node.get("tableType").and_then(|v| v.as_str()).unwrap_or("")),
            "rows": rows,
            "data_columns": cols,
        }));
    }
    serde_json::json!({ "project_id": project_id, "tables": tables })
}

/// A column's role, from the table type and its place — the store records
/// no explicit roles, so the shape is the role (roadmap §2).
pub(super) fn column_role(table_type: &str, data_col: usize, data: &serde_json::Value) -> String {
    let usize_or =
        |key: &str, fallback: usize| data.get(key).and_then(|v| v.as_u64()).map(|v| v as usize).unwrap_or(fallback);
    // Group letters (A, B, …) only reach Z; past that, the group number.
    let group_name = |g: usize| {
        if g < 26 {
            format!("{}", (b'A' + g as u8) as char)
        } else {
            format!("{}", g + 1)
        }
    };
    match table_type {
        "xy" => {
            if data_col == 0 {
                "X".to_string()
            } else {
                format!("Y (replicate {})", data_col)
            }
        }
        "survival" => {
            if data_col == 0 {
                "Time".to_string()
            } else {
                format!("Event codes (group {})", data_col)
            }
        }
        "column" => format!("Dataset {}", data_col + 1),
        "grouped" => {
            let replicates = usize_or("replicates", 1).max(1);
            let group = data_col / replicates;
            let rep = data_col % replicates;
            format!("Group {} · replicate {}", group_name(group), rep + 1)
        }
        "nested" => {
            let replicates = usize_or("replicates", 1).max(1);
            let subgroups = usize_or("subgroups", 1).max(1);
            let per_group = subgroups * replicates;
            let group = data_col / per_group;
            let within = data_col % per_group;
            format!(
                "Group {} · subgroup {} · replicate {}",
                group_name(group),
                within / replicates + 1,
                within % replicates + 1
            )
        }
        "multiple" => format!("Variable {}", data_col + 1),
        "contingency" => format!("Category {}", data_col + 1),
        "parts-of-whole" => format!("Dataset {}", data_col + 1),
        _ => format!("Column {}", data_col + 1),
    }
}

/// A unit hint from a header like "Dose [nM]": the text in the last
/// brackets. Titer records no units field, so this is a hint, said as one.
pub(super) fn unit_hint(header: &str) -> Option<String> {
    let open = header.rfind('[')?;
    let close = header[open..].find(']')?;
    let unit = header[open + 1..open + close].trim();
    if unit.is_empty() {
        None
    } else {
        Some(unit.to_string())
    }
}

/// A cell as a number, when it is one: JSON numbers, or strings that parse.
pub(super) fn cell_number(cell: &serde_json::Value) -> Option<f64> {
    match cell {
        serde_json::Value::Number(n) => n.as_f64(),
        serde_json::Value::String(s) => {
            let s = s.trim();
            if s.is_empty() {
                None
            } else {
                s.parse::<f64>().ok().filter(|v| v.is_finite())
            }
        }
        _ => None,
    }
}

/// A Multiple Variables column's categorical levels in display order (seq
/// 340): the stored order first, new levels appended in entry order.
/// Null when the column isn't categorical. The stored type wins when the
/// table carries one; else the panel's auto-detect (all numbers →
/// continuous, more than 10 distinct values → label, other text →
/// categorical). Excluded rows still hold levels, so they count here.
pub(super) fn level_order_summary(
    data: &serde_json::Value,
    header: &str,
    grid_col: usize,
    rows: &[Vec<serde_json::Value>],
) -> serde_json::Value {
    let stored_type = data
        .get("variableTypes")
        .and_then(|v| v.get(header))
        .and_then(|v| v.get("type"))
        .and_then(|t| t.as_str());
    // Entry order: first-seen spelling per case-insensitive key.
    let mut seen: Vec<(String, String)> = Vec::new();
    for row in rows {
        let Some(cell) = row.get(grid_col) else { continue };
        let Some(s) = cell.as_str() else { continue };
        let t = s.trim();
        if t.is_empty() {
            continue;
        }
        let key = t.to_lowercase();
        if !seen.iter().any(|(k, _)| *k == key) {
            seen.push((key, t.to_string()));
        }
    }
    let is_categorical = match stored_type {
        Some(t) => t == "categorical",
        None => {
            // Auto-detect: no values → continuous; all numbers →
            // continuous; more than 10 distinct values → label. A comma
            // decimal counts as a number, as the panel's detector does.
            if seen.is_empty() {
                false
            } else {
                let all_numeric = rows.iter().all(|row| {
                    let Some(cell) = row.get(grid_col) else {
                        return true;
                    };
                    if cell_number(cell).is_some() {
                        return true;
                    }
                    let Some(s) = cell.as_str() else {
                        return true;
                    };
                    let t = s.trim();
                    if t.is_empty() {
                        return true;
                    }
                    let body = t.strip_prefix(['+', '-']).unwrap_or(t);
                    let mut parts = body.split(',');
                    matches!((parts.next(), parts.next(), parts.next()), (Some(a), Some(b), None)
                        if !a.is_empty() && !b.is_empty() && a.bytes().all(|c| c.is_ascii_digit()) && b.bytes().all(|c| c.is_ascii_digit()))
                });
                !all_numeric && seen.len() <= 10
            }
        }
    };
    if !is_categorical {
        return serde_json::Value::Null;
    }
    let stored: Vec<String> = data
        .get("levelOrder")
        .and_then(|v| v.get(header))
        .and_then(|v| v.as_array())
        .map(|a| a.iter().filter_map(|v| v.as_str().map(|s| s.to_string())).collect())
        .unwrap_or_default();
    let mut ordered: Vec<String> = Vec::new();
    for k in &stored {
        if seen.iter().any(|(key, _)| key == k) && !ordered.contains(k) {
            ordered.push(k.clone());
        }
    }
    for (k, _) in &seen {
        if !ordered.contains(k) {
            ordered.push(k.clone());
        }
    }
    let display = |k: &str| {
        seen.iter()
            .find(|(key, _)| key == k)
            .map(|(_, d)| d.clone())
            .unwrap_or_default()
    };
    serde_json::json!(ordered.iter().map(|k| display(k)).collect::<Vec<_>>())
}

pub(super) fn table_summary(
    project_id: &str,
    snapshot: &serde_json::Value,
    table_id: &str,
    include_values: bool,
    max_rows: usize,
) -> Result<serde_json::Value, String> {
    let node = find_node(snapshot, table_id).ok_or_else(|| {
        format!("No table with id “{table_id}” in project {project_id}. Ask titer_list_tables for the ids.")
    })?;
    if node.get("type").and_then(|v| v.as_str()) != Some("table") {
        return Err(format!(
            "“{table_id}” is not a table (it is a {}).",
            node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
        ));
    }
    let table_type = node.get("tableType").and_then(|v| v.as_str()).unwrap_or("column");
    let data = node.get("data").cloned().unwrap_or(serde_json::Value::Null);
    let columns: Vec<String> = data
        .get("columns")
        .and_then(|c| c.as_array())
        .map(|cs| cs.iter().map(|v| v.as_str().unwrap_or("").to_string()).collect())
        .unwrap_or_default();
    let rows: Vec<Vec<serde_json::Value>> = data
        .get("rows")
        .and_then(|r| r.as_array())
        .map(|rs| rs.iter().map(|row| row.as_array().cloned().unwrap_or_default()).collect())
        .unwrap_or_default();
    // Excluded cells ("row,col" in full-grid coords) stay in the table but
    // are dropped from every analysis and graph — and from these ranges.
    let mut excluded: HashSet<(usize, usize)> = HashSet::new();
    if let Some(list) = data.get("excluded").and_then(|e| e.as_array()) {
        for key in list.iter().filter_map(|v| v.as_str()) {
            if let Some((r, c)) = key.split_once(',') {
                if let (Ok(r), Ok(c)) = (r.parse::<usize>(), c.parse::<usize>()) {
                    excluded.insert((r, c));
                }
            }
        }
    }
    let mut column_summaries = Vec::new();
    // Column 0 holds the row titles; the data columns start at 1.
    for (data_col, header) in columns.iter().skip(1).enumerate() {
        let grid_col = data_col + 1;
        let mut numeric = 0usize;
        let mut missing = 0usize;
        let mut non_numeric = 0usize;
        let mut min = f64::INFINITY;
        let mut max = f64::NEG_INFINITY;
        let mut sum = 0f64;
        for (r, row) in rows.iter().enumerate() {
            if excluded.contains(&(r, grid_col)) {
                continue;
            }
            let Some(cell) = row.get(grid_col) else {
                missing += 1;
                continue;
            };
            if cell.is_null() || (cell.as_str() == Some("")) {
                missing += 1;
            } else if let Some(v) = cell_number(cell) {
                numeric += 1;
                if v < min {
                    min = v;
                }
                if v > max {
                    max = v;
                }
                sum += v;
            } else {
                non_numeric += 1;
            }
        }
        let range = if numeric > 0 {
            serde_json::json!({ "min": min, "max": max, "mean": sum / numeric as f64 })
        } else {
            serde_json::Value::Null
        };
        let mut summary = serde_json::json!({
            "name": header,
            "role": column_role(table_type, data_col, &data),
            "unit_hint": unit_hint(header),
            "numeric_values": numeric,
            "missing_values": missing,
            "non_numeric_values": non_numeric,
            "range": range,
        });
        // Multiple Variables tables only (seq 331): the column's type and
        // whether it was set by hand. Both keys are present with null when
        // the table carries no entry for the column (a fresh table, or an
        // older file) — null is not a type.
        if table_type == "multiple" {
            let (vtype, manual) = data
                .get("variableTypes")
                .and_then(|v| v.get(header.as_str()))
                .map(|v| {
                    (
                        v.get("type").and_then(|t| t.as_str()).map(|s| s.to_string()),
                        v.get("manual").and_then(|m| m.as_bool()),
                    )
                })
                .unwrap_or((None, None));
            summary["variable_type"] = serde_json::json!(vtype);
            summary["variable_type_manual"] = serde_json::json!(manual);
            // The column's levels in display order (seq 340): the stored
            // order first, a new level appended in entry order. Null when
            // the column isn't categorical. Unlike variable_type above,
            // which stays null for a column nobody typed yet, this reads
            // the auto-detected type when there is no stored entry — the
            // panel shows an untyped text column's levels in Entry order.
            summary["level_order"] = level_order_summary(&data, header, grid_col, &rows);
        }
        // The column's decimal places (seq 374): the stored setting, or
        // null when the column shows full precision. Present on every data
        // column — the setting lives on the column, and the GUI/MCP only
        // offer it where decimalsSupported allows.
        summary["decimals"] = serde_json::json!(
            data.get("decimals")
                .and_then(|d| d.get(header.as_str()))
                .and_then(|v| v.as_i64())
        );
        column_summaries.push(summary);
    }
    let mut out = serde_json::json!({
        "project_id": project_id,
        "table_id": table_id,
        "name": node_name(node),
        "table_type": display_table_type(table_type),
        "rows": rows.len(),
        "data_columns": columns.len().saturating_sub(1),
        "columns": column_summaries,
        "excluded_cells": excluded.len(),
        "units_note": "Titer tables record no units field; unit_hint is parsed from header brackets (e.g. [nM]) where present.",
        "notes": data.get("notes").and_then(|v| v.as_str()),
    });
    // A project records the original import, never a claim that the
    // current cells are still approved. Keep this read-only and bounded.
    if let Some(source) = node.get("releaseSource").and_then(|v| v.as_object()) {
        let mut reference = serde_json::Map::new();
        for key in ["pluginId", "origin", "labId", "runId", "packageId", "csvSha256"] {
            if let Some(text) = source.get(key).and_then(|v| v.as_str()).filter(|s| !s.is_empty() && s.len() <= 256) {
                reference.insert(key.into(), serde_json::json!(text));
            }
        }
        if let Some(version) = source.get("version").and_then(|v| v.as_u64()).filter(|v| *v > 0) {
            if reference.len() == 6 {
                reference.insert("version".into(), serde_json::json!(version));
                out["release_source"] = serde_json::Value::Object(reference);
            }
        }
    }
    if table_type == "grouped" || table_type == "nested" {
        out["structure"] = serde_json::json!({
            "groups": data.get("groups").and_then(|v| v.as_u64()),
            "replicates": data.get("replicates").and_then(|v| v.as_u64()),
            "subgroups": data.get("subgroups").and_then(|v| v.as_u64()),
            "row_groups": data.get("rowGroups"),
        });
    }
    // An XY table's X format (seq 332): what the X column holds and how it
    // converts to numbers. The stored conversion is reported as stored —
    // a numbers table keeps its last conversion, dormant, so switching back
    // to dates restores it.
    if table_type == "xy" {
        out["x_format"] = serde_json::json!(data.get("xFormat").and_then(|v| v.as_str()).unwrap_or("numbers"));
        out["x_conversion"] = data.get("xConversion").cloned().unwrap_or(serde_json::Value::Null);
    }
    if include_values {
        let capped = max_rows.clamp(1, HARD_MAX_ROWS);
        let mut values = Vec::new();
        for (r, row) in rows.iter().take(capped).enumerate() {
            let cells: Vec<serde_json::Value> = row
                .iter()
                .enumerate()
                .map(|(c, cell)| if excluded.contains(&(r, c)) { serde_json::Value::Null } else { cell.clone() })
                .collect();
            values.push(serde_json::json!({ "row": r, "cells": cells }));
        }
        out["values"] = serde_json::json!({
            "rows_returned": values.len(),
            "rows_total": rows.len(),
            "capped_at": capped,
            "excluded_cells_shown_as_null": true,
            "rows": values,
        });
    }
    Ok(out)
}

/// One analysis outcome as the `titer_read_results` envelope: `computed`
/// with the outcome, or `error` with its message.
pub(super) fn result_envelope(
    project_id: &str,
    analysis_id: &str,
    name: &str,
    analysis_type: &str,
    outcome: &serde_json::Value,
) -> serde_json::Value {
    if let Some(error) = outcome.get("error").and_then(|v| v.as_str()) {
        serde_json::json!({
            "status": "error",
            "project_id": project_id,
            "analysis_id": analysis_id,
            "name": name,
            "analysis_type": analysis_type,
            "message": error,
        })
    } else {
        serde_json::json!({
            "status": "computed",
            "project_id": project_id,
            "analysis_id": analysis_id,
            "name": name,
            "analysis_type": analysis_type,
            "result": outcome,
        })
    }
}

/// Returns `Err` (a tool error) when the id names no analysis at all —
/// unknown id, or an id that belongs to a non-analysis node — so MCP
/// clients never mistake a failed lookup for a successful read. The
/// `not_computed` / `error` / `computed` outcomes stay success envelopes:
/// the analysis exists, only its result is pending, failed, or ready.
pub(super) fn read_results(
    project_id: &str,
    snapshot: &serde_json::Value,
    results: &HashMap<(String, String), serde_json::Value>,
    analysis_id: &str,
) -> Result<serde_json::Value, String> {
    let node = find_node(snapshot, analysis_id);
    let (name, analysis_type, cached) = match node {
        Some(n) if n.get("type").and_then(|v| v.as_str()) == Some("analysis") => (
            node_name(n).to_string(),
            n.get("analysisType").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            n.get("cachedResult").cloned(),
        ),
        Some(_) => {
            return Err(format!("“{analysis_id}” is not an analysis node. Ask titer_list_projects for the analysis ids."));
        }
        None => {
            return Err(format!("No analysis with id “{analysis_id}” in project {project_id}. Ask titer_list_projects for the ids."));
        }
    };
    Ok(match results.get(&(project_id.to_string(), analysis_id.to_string())) {
        Some(outcome) => result_envelope(project_id, analysis_id, &name, &analysis_type, outcome),
        // Issue 33: a frozen or orphaned analysis opened from a file, or
        // a clone (`duplicateNode` copies `cachedResult`), never ran in
        // this session — the session map has no entry — but its saved
        // result is the answer, not `not_computed`.
        None => match &cached {
            Some(cached) if !cached.is_null() => {
                result_envelope(project_id, analysis_id, &name, &analysis_type, cached)
            }
            _ => serde_json::json!({
                "status": "not_computed",
                "project_id": project_id,
                "analysis_id": analysis_id,
                "name": name,
                "analysis_type": analysis_type,
                "message": "This analysis has not been run in this Titer session yet, so there is no result to read. Open the analysis in Titer to run it, then ask again.",
            }),
        },
    })
}

pub(super) fn read_graph(project_id: &str, snapshot: &serde_json::Value, graph_id: &str) -> Result<serde_json::Value, String> {
    let node = find_node(snapshot, graph_id).ok_or_else(|| {
        format!("No graph with id “{graph_id}” in project {project_id}. Ask titer_list_projects for the ids.")
    })?;
    if node.get("type").and_then(|v| v.as_str()) != Some("graph") {
        return Err(format!(
            "“{graph_id}” is not a graph (it is a {}).",
            node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
        ));
    }
    let options = node.get("graphOptions").cloned().unwrap_or(serde_json::Value::Null);
    // The sibling analyses this graph draws from (significance brackets,
    // regression lines, forest-plot hazard ratios, …): every option whose
    // name ends in AnalysisId and holds a value.
    let mut linked_analyses = Vec::new();
    if let Some(opts) = options.as_object() {
        for (key, value) in opts {
            if key.ends_with("AnalysisId") {
                if let Some(id) = value.as_str() {
                    linked_analyses.push(serde_json::json!({
                        "link": key,
                        "analysis_id": id,
                        "analysis_name": find_node(snapshot, id).map(node_name),
                    }));
                }
            }
        }
    }
    let mut figures = Vec::new();
    for (id, n) in nodes_of(snapshot) {
        if n.get("type").and_then(|v| v.as_str()) != Some("figure") {
            continue;
        }
        let panels = n.get("panels").and_then(|p| p.as_array()).cloned().unwrap_or_default();
        if panels.iter().any(|p| p.get("graphId").and_then(|v| v.as_str()) == Some(graph_id)) {
            figures.push(serde_json::json!({ "id": id, "name": node_name(n) }));
        }
    }
    let (source_id, source_name, source_type) = match node.get("parentId").and_then(|v| v.as_str()) {
        Some(parent) => find_node(snapshot, parent).map_or((parent.to_string(), None, None), |n| {
            (
                parent.to_string(),
                Some(node_name(n).to_string()),
                n.get("tableType").and_then(|v| v.as_str()).map(display_table_type),
            )
        }),
        None => ("".to_string(), None, None),
    };
    // Extra source tables (#48): the tables beyond the primary this graph
    // also plots, in order. A dangling id still lists (name/type null),
    // so the caller sees the reference instead of silently losing it.
    let extra_source_tables: Vec<serde_json::Value> = node
        .get("sourceTableIds")
        .and_then(|v| v.as_array())
        .map(|ids| {
            ids.iter()
                .filter_map(|v| v.as_str())
                .map(|id| {
                    find_node(snapshot, id).map_or(
                        serde_json::json!({ "id": id, "name": null, "table_type": null }),
                        |n| {
                            serde_json::json!({
                                "id": id,
                                "name": node_name(n),
                                "table_type": n.get("tableType").and_then(|v| v.as_str()).map(display_table_type),
                            })
                        },
                    )
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(serde_json::json!({
        "project_id": project_id,
        "graph_id": graph_id,
        "name": node_name(node),
        "graph_type": node.get("graphType").and_then(|v| v.as_str()),
        "source_table": { "id": source_id, "name": source_name, "table_type": source_type },
        "extra_source_tables": extra_source_tables,
        "title": options.get("title").and_then(|v| v.as_str()).unwrap_or(""),
        "x_label": options.get("xLabel").and_then(|v| v.as_str()).unwrap_or(""),
        "y_label": options.get("yLabel").and_then(|v| v.as_str()).unwrap_or(""),
        "linked_analyses": linked_analyses,
        "figures": figures,
        "export_state": "Not recorded: the v1.0 project model keeps no export history, so whether this graph has been exported (and at what DPI) is unknown to this tool.",
    }))
}

/// A figure's layout: which graph sits in each grid cell, the grid
/// itself, and its title — the shape the stored figure node carries.
pub(super) fn read_figure(project_id: &str, snapshot: &serde_json::Value, figure_id: &str) -> Result<serde_json::Value, String> {
    let node = find_node(snapshot, figure_id).ok_or_else(|| {
        format!("No figure with id “{figure_id}” in project {project_id}. Ask titer_list_projects for the ids.")
    })?;
    if node.get("type").and_then(|v| v.as_str()) != Some("figure") {
        return Err(format!(
            "“{figure_id}” is not a figure (it is a {}).",
            node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
        ));
    }
    let panels: Vec<serde_json::Value> = node
        .get("panels")
        .and_then(|p| p.as_array())
        .map(|ps| {
            ps.iter()
                .map(|p| {
                    serde_json::json!({
                        "graph_id": p.get("graphId").and_then(|v| v.as_str()),
                        "rect": {
                            "row": p.get("row").and_then(|v| v.as_u64()).unwrap_or(0),
                            "col": p.get("col").and_then(|v| v.as_u64()).unwrap_or(0),
                            "row_span": p.get("rowSpan").and_then(|v| v.as_u64()).unwrap_or(1),
                            "col_span": p.get("colSpan").and_then(|v| v.as_u64()).unwrap_or(1),
                        },
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(serde_json::json!({
        "project_id": project_id,
        "figure_id": figure_id,
        "name": node_name(node),
        "panels": panels,
        "grid": node.get("grid"),
        "title": node.get("figureTitle").and_then(|v| v.as_str()).unwrap_or(""),
    }))
}

/// An info sheet's constants and notes, as stored, plus the table it is
/// linked to (null when it is project info, global to the project).
pub(super) fn read_info_sheet(
    project_id: &str,
    snapshot: &serde_json::Value,
    info_sheet_id: &str,
) -> Result<serde_json::Value, String> {
    let node = find_node(snapshot, info_sheet_id).ok_or_else(|| {
        format!("No info sheet with id “{info_sheet_id}” in project {project_id}. Ask titer_list_projects for the ids.")
    })?;
    if node.get("type").and_then(|v| v.as_str()) != Some("info") {
        return Err(format!(
            "“{info_sheet_id}” is not an info sheet (it is a {}).",
            node.get("type").and_then(|v| v.as_str()).unwrap_or("node")
        ));
    }
    let info = node.get("info").cloned().unwrap_or(serde_json::Value::Null);
    Ok(serde_json::json!({
        "project_id": project_id,
        "info_sheet_id": info_sheet_id,
        "name": node_name(node),
        "linked_table_id": info.get("linkedTableId").and_then(|v| v.as_str()),
        "info": info,
    }))
}

/// Read floating sticky notes on a single sheet (`node_id` given) or across
/// every sheet in the project (`node_id` omitted). Notes are on-screen
/// annotations never included in prints or exports.
pub(super) fn read_floating_notes(
    project_id: &str,
    snapshot: &serde_json::Value,
    node_id: Option<&str>,
) -> Result<serde_json::Value, String> {
    if let Some(id) = node_id {
        let node = find_node(snapshot, id).ok_or_else(|| {
            format!("No sheet with id “{id}” in project {project_id}. Ask titer_list_projects for the ids.")
        })?;
        let notes = node
            .get("floatingNotes")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        return Ok(serde_json::json!({
            "project_id": project_id,
            "node_id": id,
            "name": node_name(node),
            "node_type": node.get("type").and_then(|v| v.as_str()).unwrap_or("node"),
            "notes": notes,
        }));
    }

    let mut entries: Vec<serde_json::Value> = Vec::new();
    let mut ids: Vec<&str> = nodes_of(snapshot).keys().map(String::as_str).collect();
    ids.sort_unstable();
    for id in ids {
        let Some(node) = find_node(snapshot, id) else { continue };
        let Some(notes) = node.get("floatingNotes").and_then(|v| v.as_array()) else {
            continue;
        };
        if notes.is_empty() {
            continue;
        }
        let name = node_name(node);
        let node_type = node.get("type").and_then(|v| v.as_str()).unwrap_or("node");
        for note in notes {
            entries.push(serde_json::json!({
                "node_id": id,
                "node_name": name,
                "node_type": node_type,
                "id": note.get("id"),
                "text": note.get("text"),
                "color": note.get("color"),
                "x": note.get("x"),
                "y": note.get("y"),
            }));
        }
    }
    Ok(serde_json::json!({
        "project_id": project_id,
        "notes": entries,
        "total": entries.len(),
    }))
}

// ── Data-table tools (L3): pure helpers ──────────────────────────────────

/// The eight table types, as the tools spell them.
pub(super) const TABLE_TYPES: &[&str] = &["column", "xy", "grouped", "nested", "multiple", "contingency", "survival", "parts-of-whole"];

/// Columns + rows as a tool passes them: a non-empty column list of unique
/// strings — column 0 is the row-title column and may be empty (Prism
/// leaves it unnamed; the app's own fixtures and file loader carry "" there),
/// every other column must be named — rows of arrays no wider than the
/// columns, cells null / string / number. The frontend dispatcher
/// re-validates against the table type (grouped/nested shape) — this is the
/// fast fail before enqueueing.
pub(super) fn validate_table_shape(columns: &[String], rows: &[Vec<serde_json::Value>]) -> Result<(), String> {
    if columns.is_empty() {
        return Err("columns must be a non-empty array of strings (column 0 is the row-title column).".into());
    }
    for (i, c) in columns.iter().enumerate() {
        if i > 0 && c.is_empty() {
            return Err(format!("Column {i} is empty — only column 0 (the row-title column) may be empty."));
        }
    }
    let mut seen = HashSet::new();
    for c in columns {
        if !seen.insert(c) {
            return Err(format!("Two columns are named “{c}” — column names must be unique."));
        }
    }
    for (r, row) in rows.iter().enumerate() {
        if row.len() > columns.len() {
            return Err(format!("Row {r} has {} cells but only {} columns.", row.len(), columns.len()));
        }
        for (c, cell) in row.iter().enumerate() {
            match cell {
                serde_json::Value::Null | serde_json::Value::String(_) | serde_json::Value::Number(_) => {}
                _ => {
                    return Err(format!(
                        "Cell at row {r}, column {c} is not a string, a number or null."
                    ));
                }
            }
        }
    }
    Ok(())
}

/// What `titer_delete_node` warns before deleting — and whether it refuses.
/// The warning names what goes with the node: a table's analyses are kept
/// as orphaned results while its graphs are deleted; a graph in a figure
/// leaves a missing-graph placeholder there. The last table is refused
/// outright: a project is never empty.
pub(super) fn delete_warning(snapshot: &serde_json::Value, node_id: &str) -> Result<String, String> {
    let node = find_node(snapshot, node_id).ok_or_else(|| {
        format!("No node with id “{node_id}” in this project. Ask titer_list_projects for the ids.")
    })?;
    let kind = node.get("type").and_then(|v| v.as_str()).unwrap_or("node");
    let name = node_name(node);
    if kind == "table" {
        let tables = nodes_of(snapshot)
            .values()
            .filter(|n| n.get("type").and_then(|v| v.as_str()) == Some("table"))
            .count();
        if tables <= 1 {
            return Err(format!(
                "Table “{name}” is the last table in the project. A project always has at least one table, so it can't be deleted."
            ));
        }
        let children: Vec<&str> = snapshot
            .get("childOrder")
            .and_then(|c| c.get(node_id))
            .and_then(|c| c.as_array())
            .map(|arr| arr.iter().filter_map(|v| v.as_str()).collect())
            .unwrap_or_default();
        let mut analyses = 0;
        let mut graphs = 0;
        for child in children {
            match find_node(snapshot, child).and_then(|n| n.get("type")).and_then(|v| v.as_str()) {
                Some("analysis") => analyses += 1,
                Some("graph") => graphs += 1,
                _ => {}
            }
        }
        if analyses == 0 && graphs == 0 {
            return Ok(format!("Delete table “{name}”?"));
        }
        let mut parts = Vec::new();
        if analyses > 0 {
            parts.push(format!("{} {}", analyses, if analyses == 1 { "analysis" } else { "analyses" }));
        }
        if graphs > 0 {
            parts.push(format!("{} {}", graphs, if graphs == 1 { "graph" } else { "graphs" }));
        }
        return Ok(format!(
            "Delete table “{name}” and its {}? Its analyses are kept as orphaned results, and its graphs are deleted.",
            parts.join(" and ")
        ));
    }
    if kind == "graph" {
        let mut figures = Vec::new();
        for (_id, n) in nodes_of(snapshot) {
            if n.get("type").and_then(|v| v.as_str()) != Some("figure") {
                continue;
            }
            let panels = n.get("panels").and_then(|p| p.as_array()).cloned().unwrap_or_default();
            if panels.iter().any(|p| p.get("graphId").and_then(|v| v.as_str()) == Some(node_id)) {
                figures.push(node_name(n).to_string());
            }
        }
        let mut warning = format!("Delete graph “{name}”?");
        if !figures.is_empty() {
            warning += &format!(
                " It also appears in figure “{}” — the figure will show a missing-graph placeholder.",
                figures.join("”, “")
            );
        }
        return Ok(warning);
    }
    let kind_name = match kind {
        "analysis" => "analysis",
        "figure" => "figure",
        "info" => "info sheet",
        other => other,
    };
    Ok(format!("Delete {kind_name} “{name}”?"))
}

/// `order` must list exactly the current children — same ids, any order —
/// of the project root (`parent_id` omitted) or of one table's children.
/// Names the gap (missing / unknown / doubled ids) instead of silently
/// dropping or inventing children.
pub(super) fn reorder_check(
    snapshot: &serde_json::Value,
    parent_id: Option<&str>,
    order: &[String],
) -> Result<(), String> {
    let (current, what): (Vec<String>, String) = match parent_id {
        None => (
            snapshot
                .get("rootOrder")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|v| v.as_str()).map(str::to_string).collect())
                .unwrap_or_default(),
            "the project's root items".to_string(),
        ),
        Some(pid) => {
            let parent = find_node(snapshot, pid).ok_or_else(|| {
                format!("No node with id “{pid}” in this project. Ask titer_list_projects for the ids.")
            })?;
            if parent.get("type").and_then(|v| v.as_str()) != Some("table") {
                return Err(format!(
                    "Only a table has children to reorder — “{pid}” is a {}.",
                    parent.get("type").and_then(|v| v.as_str()).unwrap_or("node")
                ));
            }
            (
                snapshot
                    .get("childOrder")
                    .and_then(|c| c.get(pid))
                    .and_then(|v| v.as_array())
                    .map(|arr| arr.iter().filter_map(|v| v.as_str()).map(str::to_string).collect())
                    .unwrap_or_default(),
                format!("the children of table “{}”", node_name(parent)),
            )
        }
    };
    // A doubled id is reported as doubled even when the order also omits
    // another id: the missing/extra check would otherwise mask it (the
    // reorder_check test pins "twice" for ["t1", "t1", "f1"], which also
    // omits "t2").
    if order.iter().collect::<HashSet<_>>().len() != order.len() {
        return Err("order lists an id twice — each child appears once.".into());
    }
    let missing: Vec<&String> = current.iter().filter(|id| !order.contains(id)).collect();
    let extra: Vec<&String> = order.iter().filter(|id| !current.contains(id)).collect();
    if !missing.is_empty() || !extra.is_empty() {
        let mut parts = Vec::new();
        if !missing.is_empty() {
            parts.push(format!("missing {}", missing.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", ")));
        }
        if !extra.is_empty() {
            parts.push(format!("unknown {}", extra.iter().map(|s| s.as_str()).collect::<Vec<_>>().join(", ")));
        }
        return Err(format!("order does not list exactly {what} ({} items): {}.", current.len(), parts.join("; ")));
    }
    Ok(())
}

