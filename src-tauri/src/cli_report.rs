//! Headless CLI full-project Markdown report (`titer report <project> [-o <path>]`).
//!
//! Reads a `.hlx` project or `.pzt` template in sidebar order (plus any
//! unreferenced nodes sorted by id) and emits a structured Markdown report
//! covering inventory, info sheets, data tables, cached analysis results, and
//! floating notes without launching the GUI or booting webR.

use crate::cli::{
    check_duplicate_node_ids, check_project_extension, project_and_nodes, read_project_file,
};
use crate::cli_results::{
    cached_result_plausible, format_json_value, md_cell, normalized_cached_error,
    MALFORMED_CACHED_RESULT,
};
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::path::Path;

fn plural(count: usize, singular: &str, plural_form: &str) -> String {
    format!("{count} {}", if count == 1 { singular } else { plural_form })
}

fn non_empty_trimmed(val: Option<&Value>) -> Option<&str> {
    val.and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

fn ordered_nodes<'a>(
    project: &Map<String, Value>,
    nodes: &'a Map<String, Value>,
) -> Vec<(&'a str, &'a Value)> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let child_order = project.get("childOrder").and_then(Value::as_object);

    if let Some(root_order) = project.get("rootOrder").and_then(Value::as_array) {
        for root_id in root_order.iter().filter_map(Value::as_str) {
            if let Some((key, node)) = nodes.get_key_value(root_id) {
                if seen.insert(key.as_str()) {
                    out.push((key.as_str(), node));
                }
            }
            if let Some(children) = child_order
                .and_then(|co| co.get(root_id))
                .and_then(Value::as_array)
            {
                for cid in children.iter().filter_map(Value::as_str) {
                    if let Some((key, node)) = nodes.get_key_value(cid) {
                        if seen.insert(key.as_str()) {
                            out.push((key.as_str(), node));
                        }
                    }
                }
            }
        }
    }

    let mut rest: Vec<(&str, &Value)> = nodes
        .iter()
        .filter(|(id, _)| !seen.contains(id.as_str()))
        .map(|(id, node)| (id.as_str(), node))
        .collect();
    rest.sort_by_key(|(id, _)| *id);
    out.extend(rest);
    out
}

fn node_name<'a>(id: &'a str, node: &'a Value) -> &'a str {
    node.get("name").and_then(Value::as_str).unwrap_or(id)
}

fn node_type(node: &Value) -> &str {
    node.get("type").and_then(Value::as_str).unwrap_or("")
}

fn md_table(headers: &[&str], rows: &[Vec<String>]) -> String {
    let mut lines = vec![
        format!(
            "| {} |",
            headers
                .iter()
                .map(|h| md_cell(h))
                .collect::<Vec<_>>()
                .join(" | ")
        ),
        format!(
            "| {} |",
            headers.iter().map(|_| "---").collect::<Vec<_>>().join(" | ")
        ),
    ];
    for row in rows {
        lines.push(format!(
            "| {} |",
            row.iter()
                .map(|cell| md_cell(cell))
                .collect::<Vec<_>>()
                .join(" | ")
        ));
    }
    lines.join("\n")
}

/// Export a full Markdown report for a `.hlx` project or `.pzt` template.
pub fn export_project_report(path: &str) -> Result<String, String> {
    let _ = check_project_extension(path, "report")?;
    let (bytes, val) = read_project_file(path)?;
    check_duplicate_node_ids(path, &bytes)?;
    let (project, nodes) = project_and_nodes(path, &val)?;

    let ordered = ordered_nodes(project, nodes);
    let title = Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or(path);
    let mut sections = vec![format!("# {}", md_cell(title))];

    let tables: Vec<_> = ordered
        .iter()
        .copied()
        .filter(|(_, n)| node_type(n) == "table")
        .collect();
    let analyses: Vec<_> = ordered
        .iter()
        .copied()
        .filter(|(_, n)| node_type(n) == "analysis")
        .collect();
    let graphs_count = ordered.iter().filter(|(_, n)| node_type(n) == "graph").count();
    let figures_count = ordered
        .iter()
        .filter(|(_, n)| node_type(n) == "figure")
        .count();
    let infos: Vec<_> = ordered
        .iter()
        .copied()
        .filter(|(_, n)| node_type(n) == "info")
        .collect();
    let samples_count = ordered
        .iter()
        .filter(|(_, n)| node_type(n) == "sample")
        .count();

    let mut counts = vec![
        plural(tables.len(), "table", "tables"),
        plural(analyses.len(), "analysis", "analyses"),
        plural(graphs_count, "graph", "graphs"),
        plural(figures_count, "figure", "figures"),
        plural(infos.len(), "info sheet", "info sheets"),
    ];
    if samples_count > 0 {
        counts.push(plural(samples_count, "sample", "samples"));
    }
    sections.push(format!("**Inventory:** {}", counts.join(", ")));

    if ordered.is_empty() {
        sections.push("_Empty project._".to_string());
        return Ok(format!("{}\n", sections.join("\n\n")));
    }

    if !infos.is_empty() {
        let mut blocks = vec!["## Info Sheets".to_string()];
        for (id, node) in &infos {
            let mut parts = vec![format!("### {}", md_cell(node_name(id, node)))];
            let info = node.get("info").and_then(Value::as_object);
            let constants = info
                .and_then(|i| i.get("constants"))
                .and_then(Value::as_array);
            if let Some(list) = constants.filter(|l| !l.is_empty()) {
                let has_notes = list
                    .iter()
                    .any(|c| non_empty_trimmed(c.get("notes")).is_some());
                let headers: &[&str] = if has_notes {
                    &["Name", "Value", "Notes"]
                } else {
                    &["Name", "Value"]
                };
                let rows: Vec<Vec<String>> = list
                    .iter()
                    .map(|c| {
                        let name = c
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string();
                        let value = c
                            .get("value")
                            .map(format_json_value)
                            .unwrap_or_default();
                        if has_notes {
                            let notes = c
                                .get("notes")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            vec![name, value, notes]
                        } else {
                            vec![name, value]
                        }
                    })
                    .collect();
                parts.push(md_table(headers, &rows));
            }
            let info_notes = info.and_then(|i| non_empty_trimmed(i.get("notes")));
            if let Some(text) = info_notes {
                parts.push(text.to_string());
            }
            let sheet_notes = non_empty_trimmed(node.get("notes"));
            if let Some(text) = sheet_notes.filter(|t| Some(*t) != info_notes) {
                parts.push(format!("**Sheet Notes:** {text}"));
            }
            if parts.len() == 1 {
                parts.push("_Empty info sheet._".to_string());
            }
            blocks.push(parts.join("\n\n"));
        }
        sections.push(blocks.join("\n\n"));
    }

    if !tables.is_empty() {
        let mut blocks = vec!["## Data Tables".to_string()];
        for (id, node) in &tables {
            let mut parts = vec![format!("### {}", md_cell(node_name(id, node)))];
            let table_type = node
                .get("tableType")
                .and_then(Value::as_str)
                .unwrap_or("unknown");
            let data = node.get("data").and_then(Value::as_object);
            let cols = data
                .and_then(|d| d.get("columns"))
                .and_then(Value::as_array);
            let rows = data.and_then(|d| d.get("rows")).and_then(Value::as_array);
            let row_count = rows.map_or(0, Vec::len);
            let col_count = cols.map_or(0, Vec::len);
            let mut meta = vec![
                format!("Type: `{table_type}`"),
                format!("Dimensions: {row_count} × {col_count}"),
            ];
            if node.get("frozen").and_then(Value::as_bool).unwrap_or(false) {
                meta.push("Frozen".to_string());
            }
            parts.push(meta.join(" · "));
            if let Some(col_list) = cols.filter(|c| !c.is_empty()) {
                let names: Vec<String> = col_list
                    .iter()
                    .map(|c| md_cell(c.as_str().unwrap_or("")))
                    .collect();
                parts.push(format!("**Columns:** {}", names.join(", ")));
            }
            let data_notes = data.and_then(|d| non_empty_trimmed(d.get("notes")));
            if let Some(text) = data_notes {
                parts.push(format!("**Notes:** {text}"));
            }
            let sheet_notes = non_empty_trimmed(node.get("notes"));
            if let Some(text) = sheet_notes.filter(|t| Some(*t) != data_notes) {
                parts.push(format!("**Sheet Notes:** {text}"));
            }
            blocks.push(parts.join("\n\n"));
        }
        sections.push(blocks.join("\n\n"));
    }

    if !analyses.is_empty() {
        let mut blocks = vec!["## Analysis Results".to_string()];
        for (id, node) in &analyses {
            let name = md_cell(node_name(id, node));
            let mut parts = vec![format!("### {name} (`{id}`)")];
            let cached = node.get("cachedResult").filter(|v| !v.is_null());
            match cached {
                None => parts.push("Status: _not computed (no cached result stored)_".to_string()),
                Some(obj) => {
                    // Sweep 157: same plausibility bar as `results`
                    // (shared helper) — a stale/foreign/malformed cached
                    // result renders the malformed error status, never
                    // its stats. A stored error string still wins.
                    // (PR #463 adds a non-object branch here; this
                    // covers non-objects too — union by keeping one
                    // error-string branch + this plausibility branch.)
                    if let Some(err) = normalized_cached_error(obj) {
                        parts.push(format!("Status: **error** — {err}"));
                    } else if !cached_result_plausible(node, obj) {
                        parts.push(format!("Status: **error** — {MALFORMED_CACHED_RESULT}"));
                    } else {
                        if let Some(sub) = non_empty_trimmed(obj.get("subtitle")) {
                            parts.push(format!("_{}_", md_cell(sub)));
                        }
                        if let Some(summary) = non_empty_trimmed(obj.get("summary")) {
                            parts.push(format!("**Summary:** {summary}"));
                        }
                        if let Some(eq) = non_empty_trimmed(obj.get("equation")) {
                            parts.push(format!("**Equation:** `{eq}`"));
                        }
                        if let Some(arr) = obj.get("stats").and_then(Value::as_array) {
                            // Sweep 157: keep whitespace-label rows
                            // (md_cell renders the label as —) instead
                            // of silently dropping the stat.
                            let rows: Vec<Vec<String>> = arr
                                .iter()
                                .map(|row| {
                                    let label = row
                                        .get("label")
                                        .and_then(Value::as_str)
                                        .unwrap_or("");
                                    let value = row
                                        .get("value")
                                        .map(format_json_value)
                                        .unwrap_or_else(|| "—".to_string());
                                    vec![label.to_string(), value]
                                })
                                .collect();
                            if !rows.is_empty() {
                                parts.push(md_table(&["Metric", "Value"], &rows));
                            }
                        }
                        if let Some(notes) = non_empty_trimmed(obj.get("notes")) {
                            parts.push(format!("**Notes:** {notes}"));
                        }
                    }
                }
            }
            if let Some(sheet_notes) = non_empty_trimmed(node.get("notes")) {
                parts.push(format!("**Sheet Notes:** {sheet_notes}"));
            }
            blocks.push(parts.join("\n\n"));
        }
        sections.push(blocks.join("\n\n"));
    }

    let mut floating = Vec::new();
    for (id, node) in &ordered {
        if let Some(notes) = node.get("floatingNotes").and_then(Value::as_array) {
            for note in notes {
                let text = note
                    .get("text")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .replace(['\r', '\n'], " ");
                let trimmed = text.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let link = non_empty_trimmed(note.get("link"))
                    .map(|l| format!(" ({l})"))
                    .unwrap_or_default();
                floating.push(format!(
                    "- **{}:** {trimmed}{link}",
                    md_cell(node_name(id, node))
                ));
            }
        }
    }
    if !floating.is_empty() {
        let mut block = vec!["## Floating Notes".to_string(), String::new()];
        block.extend(floating);
        sections.push(block.join("\n"));
    }

    Ok(format!("{}\n", sections.join("\n\n")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn write_fixture(name: &str, contents: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("titer-cli-report-{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("temp dir");
        let path = dir.join("study.hlx");
        std::fs::write(&path, contents).expect("write fixture");
        path
    }

    #[test]
    fn generates_full_markdown_report_in_sidebar_order() {
        let fixture = serde_json::json!({
            "app": "titer",
            "project": {
                "rootOrder": ["i1", "t1", "g1"],
                "childOrder": { "t1": ["a1", "a2"] },
                "nodes": {
                    "i1": {
                        "id": "i1",
                        "type": "info",
                        "name": "Study Info",
                        "parentId": null,
                        "info": {
                            "constants": [
                                { "id": "c1", "name": "Operator", "value": "Smit", "notes": "Batch 1" }
                            ],
                            "notes": "Plate A run."
                        }
                    },
                    "t1": {
                        "id": "t1",
                        "type": "table",
                        "name": "Assay Data",
                        "parentId": null,
                        "tableType": "column",
                        "frozen": true,
                        "data": {
                            "columns": ["Title", "Ctrl", "Drug"],
                            "rows": [["R1", "10", "20"]],
                            "notes": "Normalized."
                        },
                        "floatingNotes": [
                            { "id": "fn1", "text": "Check outlier", "link": "https://example.org" }
                        ]
                    },
                    "a1": {
                        "id": "a1",
                        "type": "analysis",
                        "name": "T-test | Main",
                        "parentId": "t1",
                        "analysisType": "compare-two-groups",
                        "cachedResult": {
                            "testType": "compare-two-groups",
                            "groups": [],
                            "subtitle": "Unpaired t test",
                            "summary": "Drug differed from Ctrl.",
                            "equation": "diff = 4.5",
                            "stats": [{ "label": "t", "value": 3.25 }],
                            "notes": "Two-tailed"
                        }
                    },
                    "a2": {
                        "id": "a2",
                        "type": "analysis",
                        "name": "Pending ANOVA",
                        "parentId": "t1",
                        "analysisType": "anova"
                    },
                    "g1": {
                        "id": "g1",
                        "type": "graph",
                        "name": "Summary Graph",
                        "parentId": "t1",
                        "graphType": "mean-error"
                    },
                    "orphan": {
                        "id": "orphan",
                        "type": "analysis",
                        "name": "Failed Fit",
                        "parentId": null,
                        "cachedResult": { "error": "Singular gradient" }
                    }
                }
            }
        });
        let path = write_fixture("full", &fixture.to_string());
        let md = export_project_report(path.to_str().unwrap()).expect("report");

        assert!(md.starts_with("# study.hlx\n"));
        assert!(md.contains("**Inventory:** 1 table, 3 analyses, 1 graph, 0 figures, 1 info sheet"));
        assert!(md.contains("## Info Sheets") && md.contains("| Operator | Smit | Batch 1 |"));
        assert!(md.contains("Plate A run."));
        assert!(md.contains("## Data Tables") && md.contains("Type: `column` · Dimensions: 1 × 3 · Frozen"));
        assert!(md.contains("**Columns:** Title, Ctrl, Drug"));
        assert!(md.contains("### T-test \\| Main (`a1`)") && md.contains("| t | 3.25 |"));
        assert!(md.contains("_not computed (no cached result stored)_"));
        assert!(md.contains("**error** — Singular gradient"));
        let a1 = md.find("(`a1`)").unwrap();
        let a2 = md.find("(`a2`)").unwrap();
        let orphan = md.find("(`orphan`)").unwrap();
        assert!(a1 < a2 && a2 < orphan);
        assert!(md.contains("## Floating Notes") && md.contains("- **Assay Data:** Check outlier (https://example.org)"));

        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn handles_empty_project() {
        let fixture = serde_json::json!({
            "app": "titer",
            "project": {
                "rootOrder": [],
                "childOrder": {},
                "nodes": {}
            }
        });
        let path = write_fixture("empty", &fixture.to_string());
        let md = export_project_report(path.to_str().unwrap()).expect("empty report");

        assert!(md.starts_with("# study.hlx\n"));
        assert!(md.contains("**Inventory:** 0 tables, 0 analyses, 0 graphs, 0 figures, 0 info sheets"));
        assert!(md.contains("_Empty project._"));

        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn implausible_cached_result_renders_error_not_stats() {
        // Sweep 157: mismatched testType and missing groups must not
        // render stats (same bar as `results`); whitespace-label stat
        // rows are kept and render as —.
        let fixture = serde_json::json!({
            "app": "titer",
            "project": {
                "rootOrder": ["a1", "a2", "a3"],
                "childOrder": {},
                "nodes": {
                    "a1": { "id": "a1", "type": "analysis", "name": "Stale", "parentId": null,
                        "analysisType": "anova",
                        "cachedResult": { "testType": "compare-two-groups", "groups": [],
                            "stats": [{ "label": "F", "value": 9.9 }], "notes": "" } },
                    "a2": { "id": "a2", "type": "analysis", "name": "NoGroups", "parentId": null,
                        "analysisType": "anova",
                        "cachedResult": { "testType": "anova",
                            "stats": [{ "label": "F", "value": 8.8 }], "notes": "" } },
                    "a3": { "id": "a3", "type": "analysis", "name": "BlankLabel", "parentId": null,
                        "analysisType": "anova",
                        "cachedResult": { "testType": "anova", "groups": [],
                            "stats": [{ "label": "  ", "value": 1.5 }], "notes": "" } }
                }
            }
        });
        let path = write_fixture("implausible", &fixture.to_string());
        let md = export_project_report(path.to_str().unwrap()).expect("report");
        assert!(!md.contains("9.9"), "{md}");
        assert!(!md.contains("8.8"), "{md}");
        assert_eq!(md.matches("couldn't be read by this version").count(), 2, "{md}");
        assert!(md.contains("| — | 1.5 |"), "{md}");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn rejects_prism_extension() {
        let err = export_project_report("/tmp/sample.prism").unwrap_err();
        assert!(err.contains(".prism") || err.contains("Prism"));
    }
}
