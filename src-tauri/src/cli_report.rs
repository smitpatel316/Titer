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

/// "**Name** (`id`)" for a node's parent sheet, _none_ when it has no
/// parent, the dangling id when the parent node is gone (sweep 157:
/// same-named sheets must stay distinguishable in the report).
/// An id inside backticks: a backtick or newline in a hand-edited id
/// must not break out of the code span.
fn code_id(id: &str) -> String {
    id.replace(['`', '\r', '\n'], "'")
}

fn parent_label(nodes: &Map<String, Value>, node: &Value) -> String {
    match node.get("parentId").and_then(Value::as_str) {
        Some(pid) => match nodes.get(pid) {
            Some(parent) => format!(
                "**{}** (`{}`)",
                md_cell(node_name(pid, parent)),
                code_id(pid)
            ),
            None => format!("`{}` (missing)", code_id(pid)),
        },
        None => "_none_".to_string(),
    }
}

/// Escape a note line's leading Markdown structure (#, >, -, …): the
/// user's text, not report structure (sweep 157).
fn escape_note_text(text: &str) -> String {
    // Parity with the TS report's escapeNoteText (sweep 158): headings,
    // quotes, lists (bulleted and numbered), fences, setext/thematic
    // lines, indented code and raw HTML are structure, not note text.
    text.lines()
        .map(|line| {
            let trimmed = line.trim_start();
            let lead = line.len() - trimmed.len();
            // Char-aware (sweep 158): `at` is a byte offset into
            // `trimmed`; slicing one byte panicked on a multibyte
            // first character (e.g. an indented "élan").
            let escape_at = |at: usize| {
                let ch_len = trimmed[at..].chars().next().map_or(0, char::len_utf8);
                format!(
                    "{}\\{}{}",
                    &line[..lead + at],
                    &trimmed[at..at + ch_len],
                    &trimmed[at + ch_len..]
                )
            };
            if line.starts_with("    ") || line.starts_with('\t') {
                // Dedent to three spaces (sweep 158, TS parity): four
                // spaces / a tab is a CommonMark indented code block,
                // and a backslash inside it stays literal. The dedented
                // remainder still needs its own structure escaped.
                if trimmed.is_empty() {
                    return line.to_string();
                }
                return format!("   {}", escape_note_text(trimmed));
            }
            // Thematic breaks (***/___/---, optionally spaced) and
            // GFM table lines are structure too (sweep 158).
            let thematic = {
                let mut chars = trimmed.chars().filter(|c| !c.is_whitespace());
                match chars.next() {
                    Some(c @ ('*' | '_' | '-')) => {
                        trimmed.matches(c).count() >= 3 && chars.all(|x| x == c)
                    }
                    _ => false,
                }
            };
            if thematic || trimmed.starts_with('|') {
                return escape_at(0);
            }
            match trimmed.chars().next() {
                Some('<') => escape_at(0),
                Some('#') => {
                    let hashes = trimmed.chars().take_while(|c| *c == '#').count();
                    if hashes <= 6
                        && trimmed[hashes..].chars().next().is_none_or(|c| c.is_whitespace())
                    {
                        escape_at(0)
                    } else {
                        line.to_string()
                    }
                }
                Some('>') => escape_at(0),
                Some(c @ ('-' | '+' | '*')) => {
                    let rest = &trimmed[1..];
                    if rest.is_empty()
                        || rest.starts_with(char::is_whitespace)
                        || (c == '-'
                            && trimmed.chars().all(|c| c == '-' || c.is_whitespace())
                            && trimmed.matches('-').count() >= 3)
                    {
                        escape_at(0)
                    } else {
                        line.to_string()
                    }
                }
                Some(c) if c.is_ascii_digit() => {
                    let digits = trimmed.chars().take_while(|c| c.is_ascii_digit()).count();
                    let rest = &trimmed[digits..];
                    if (rest.starts_with('.') || rest.starts_with(')'))
                        && rest[1..].starts_with(char::is_whitespace)
                    {
                        escape_at(digits)
                    } else {
                        line.to_string()
                    }
                }
                _ if trimmed.starts_with("```")
                    || trimmed.starts_with("~~~")
                    || (trimmed.len() >= 3
                        && trimmed.chars().all(|c| c == '=' || c.is_whitespace())) =>
                {
                    escape_at(0)
                }
                _ => line.to_string(),
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// A floating note's link, emitted safely (sweep 157): an autolink only
/// when URL-like with no spaces/parens; otherwise plain parenthesised
/// text with its parens escaped.
fn floating_link(link: Option<&str>) -> String {
    let Some(text) = link.map(str::trim).filter(|t| !t.is_empty()) else {
        return String::new();
    };
    // Sweep 158 parity: scheme match is case-insensitive, a backslash
    // breaks an autolink, and the plain branch escapes backslashes first.
    let lower = text.to_ascii_lowercase();
    let url_like = (lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("mailto:"))
        && !text
            .chars()
            .any(|c| c.is_whitespace() || "()<>\\".contains(c));
    if url_like {
        format!(" (<{text}>)")
    } else {
        // Plain text, not Markdown (sweep 158): escape emphasis,
        // code, link and HTML punctuation as well as parens.
        let mut escaped = String::new();
        for c in text.chars() {
            if "\\()*_`[]<>".contains(c) {
                escaped.push('\\');
            }
            escaped.push(c);
        }
        format!(" ({escaped})")
    }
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
    let graphs: Vec<_> = ordered
        .iter()
        .copied()
        .filter(|(_, n)| node_type(n) == "graph")
        .collect();
    let figures: Vec<_> = ordered
        .iter()
        .copied()
        .filter(|(_, n)| node_type(n) == "figure")
        .collect();
    let infos: Vec<_> = ordered
        .iter()
        .copied()
        .filter(|(_, n)| node_type(n) == "info")
        .collect();
    let samples: Vec<_> = ordered
        .iter()
        .copied()
        .filter(|(_, n)| node_type(n) == "sample")
        .collect();

    let mut counts = vec![
        plural(tables.len(), "table", "tables"),
        plural(analyses.len(), "analysis", "analyses"),
        plural(graphs.len(), "graph", "graphs"),
        plural(figures.len(), "figure", "figures"),
        plural(infos.len(), "info sheet", "info sheets"),
    ];
    if !samples.is_empty() {
        counts.push(plural(samples.len(), "sample", "samples"));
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
                parts.push(escape_note_text(text));
            }
            let sheet_notes = non_empty_trimmed(node.get("notes"));
            if let Some(text) = sheet_notes.filter(|t| Some(*t) != info_notes) {
                parts.push(format!("**Sheet Notes:** {}", escape_note_text(text)));
            }
            if parts.len() == 1 {
                parts.push("_Empty info sheet._".to_string());
            }
            blocks.push(parts.join("\n\n"));
        }
        sections.push(blocks.join("\n\n"));
    }

    if !tables.is_empty() {
        let mut blocks = vec![
            "## Data Tables".to_string(),
            "_Table cell values are not included in this report._".to_string(),
        ];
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
                format!("Type: `{}`", table_type.replace('`', "'")),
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
                parts.push(format!("**Notes:** {}", escape_note_text(text)));
            }
            let sheet_notes = non_empty_trimmed(node.get("notes"));
            if let Some(text) = sheet_notes.filter(|t| Some(*t) != data_notes) {
                parts.push(format!("**Sheet Notes:** {}", escape_note_text(text)));
            }
            blocks.push(parts.join("\n\n"));
        }
        sections.push(blocks.join("\n\n"));
    }

    if !analyses.is_empty() {
        let mut blocks = vec!["## Analysis Results".to_string()];
        for (id, node) in &analyses {
            let name = md_cell(node_name(id, node));
            // Parent table + analysis id on every block (sweep 157);
            // ids are backtick-sanitized like the heading.
            let safe_id = code_id(id);
            let mut parts = vec![
                format!("### {name} (`{safe_id}`)"),
                format!(
                    "Parent table: {} · Analysis ID: `{safe_id}`",
                    parent_label(nodes, node)
                ),
            ];
            let cached = node.get("cachedResult").filter(|v| !v.is_null());
            match cached {
                None => parts.push("Status: _not computed (no cached result stored)_".to_string()),
                Some(obj) => {
                    // Sweep 157: same plausibility bar as `results`
                    // (shared helper) — a stale/foreign/malformed or
                    // non-object cached result renders the malformed
                    // error status, never its stats. A stored error
                    // string still wins.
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
                            parts.push(format!("**Equation:** `{}`", eq.replace('`', "'")));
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
                            parts.push(format!("**Notes:** {}", escape_note_text(notes)));
                        }
                    }
                }
            }
            if let Some(sheet_notes) = non_empty_trimmed(node.get("notes")) {
                parts.push(format!(
                    "**Sheet Notes:** {}",
                    escape_note_text(sheet_notes)
                ));
            }
            blocks.push(parts.join("\n\n"));
        }
        sections.push(blocks.join("\n\n"));
    }

    // Graphs, figures and samples (sweep 157): counted in the inventory
    // before, now listed with type, parent and sheet notes like the rest.
    let sheet_section = |heading: &str,
                         list: &[(&str, &Value)],
                         meta_for: &dyn Fn(&Value) -> Vec<String>|
     -> String {
        let mut blocks = vec![heading.to_string()];
        for (id, node) in list {
            let mut meta = meta_for(node);
            meta.push(format!("Parent: {}", parent_label(nodes, node)));
            let mut parts = vec![
                format!("### {} (`{}`)", md_cell(node_name(id, node)), code_id(id)),
                meta.join(" · "),
            ];
            if let Some(sheet_notes) = non_empty_trimmed(node.get("notes")) {
                parts.push(format!("**Sheet Notes:** {}", escape_note_text(sheet_notes)));
            }
            blocks.push(parts.join("\n\n"));
        }
        blocks.join("\n\n")
    };
    if !graphs.is_empty() {
        sections.push(sheet_section("## Graphs", &graphs, &|node| {
            let mut meta = vec![format!(
                "Type: `{}`",
                code_id(
                    node.get("graphType")
                        .and_then(Value::as_str)
                        .unwrap_or("unknown"),
                )
            )];
            if let Some(extra) = node
                .get("sourceTableIds")
                .and_then(Value::as_array)
                .filter(|a| !a.is_empty())
            {
                let names: Vec<String> = extra
                    .iter()
                    .filter_map(Value::as_str)
                    .map(|tid| match nodes.get(tid) {
                        Some(t) => format!(
                            "**{}** (`{}`)",
                            md_cell(node_name(tid, t)),
                            code_id(tid)
                        ),
                        None => format!("`{}`", code_id(tid)),
                    })
                    .collect();
                // All-non-string ids yield no names (sweep 158):
                // never emit a dangling "Also plots:".
                if !names.is_empty() {
                    meta.push(format!("Also plots: {}", names.join(", ")));
                }
            }
            if node.get("frozen").and_then(Value::as_bool).unwrap_or(false) {
                meta.push("Frozen".to_string());
            }
            meta
        }));
    }
    if !figures.is_empty() {
        sections.push(sheet_section("## Figures", &figures, &|node| {
            let mut meta = vec![
                "Type: `figure`".to_string(),
                format!(
                    "Panels: {}",
                    node.get("panels")
                        .and_then(Value::as_array)
                        .map_or(0, Vec::len)
                ),
            ];
            if let Some(title) = non_empty_trimmed(node.get("figureTitle")) {
                meta.push(format!("Title: {}", md_cell(title)));
            }
            if node.get("frozen").and_then(Value::as_bool).unwrap_or(false) {
                meta.push("Frozen".to_string());
            }
            meta
        }));
    }
    if !samples.is_empty() {
        sections.push(sheet_section("## Samples", &samples, &|node| {
            let mut meta = vec!["Type: `sample`".to_string()];
            if let Some(sample) = node.get("flowSample").and_then(Value::as_object) {
                if let Some(path) = sample.get("sourcePath").and_then(Value::as_str) {
                    let kind = sample
                        .get("sourceKind")
                        .and_then(Value::as_str)
                        .unwrap_or("unknown");
                    meta.push(format!(
                        "Source: {} ({})",
                        md_cell(path),
                        md_cell(&code_id(kind))
                    ));
                }
                if let Some(events) = sample.get("eventCount").and_then(Value::as_u64) {
                    meta.push(format!("Events: {events}"));
                }
                if let Some(instrument) = non_empty_trimmed(sample.get("instrument")) {
                    meta.push(format!("Instrument: {}", md_cell(instrument)));
                }
            }
            meta
        }));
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
                let link = floating_link(note.get("link").and_then(Value::as_str));
                floating.push(format!(
                    "- **{}:** {}{link}",
                    md_cell(node_name(id, node)),
                    escape_note_text(trimmed)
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
        assert!(md.contains("## Floating Notes") && md.contains("- **Assay Data:** Check outlier (<https://example.org>)"));
        assert!(md.contains("## Graphs") && md.contains("### Summary Graph (`g1`)"));
        assert!(md.contains("Type: `mean-error` · Parent: **Assay Data** (`t1`)"));
        assert!(md.contains("Parent table: **Assay Data** (`t1`) · Analysis ID: `a1`"));
        assert!(md.contains("_Table cell values are not included in this report._"));

        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn lists_figures_samples_and_escapes_note_structure() {
        // Sweep 157: figures/samples were inventory-only; same-named
        // analyses need parent+id; note text must not become headings.
        let fixture = serde_json::json!({
            "app": "titer",
            "project": {
                "rootOrder": ["t1", "t2", "f1", "s1"],
                "childOrder": { "t1": ["a1"], "t2": ["a2"] },
                "nodes": {
                    "t1": { "id": "t1", "type": "table", "name": "Alpha", "parentId": null,
                            "tableType": "column",
                            "data": { "columns": ["Title", "A"], "rows": [["R1", "1"]] },
                            "floatingNotes": [
                                { "id": "fn1", "text": "# Not a heading", "link": "see fig (2) notes" }
                            ] },
                    "t2": { "id": "t2", "type": "table", "name": "Beta", "parentId": null,
                            "tableType": "column",
                            "data": { "columns": ["Title", "A"], "rows": [] } },
                    "a1": { "id": "a1", "type": "analysis", "name": "Fit", "parentId": "t1" },
                    "a2": { "id": "a2", "type": "analysis", "name": "Fit", "parentId": "t2" },
                    "f1": { "id": "f1", "type": "figure", "name": "Figure 1", "parentId": null,
                            "panels": [], "notes": "Figure note." },
                    "s1": { "id": "s1", "type": "sample", "name": "Sample A", "parentId": null,
                            "notes": "Sample note.",
                            "flowSample": { "sampleId": "s1", "sourcePath": "a.fcs",
                                            "sourceKind": "fcs", "name": "Sample A",
                                            "eventCount": 10000, "parameters": [] } }
                }
            }
        });
        let path = write_fixture("sections", &fixture.to_string());
        let md = export_project_report(path.to_str().unwrap()).expect("report");

        assert!(md.contains("## Figures") && md.contains("### Figure 1 (`f1`)"));
        assert!(md.contains("Type: `figure` · Panels: 0 · Parent: _none_"));
        assert!(md.contains("**Sheet Notes:** Figure note."));
        assert!(md.contains("## Samples") && md.contains("### Sample A (`s1`)"));
        assert!(md.contains("Source: a.fcs (fcs) · Events: 10000"));
        assert!(md.contains("**Sheet Notes:** Sample note."));
        assert!(md.contains("Parent table: **Alpha** (`t1`) · Analysis ID: `a1`"));
        assert!(md.contains("Parent table: **Beta** (`t2`) · Analysis ID: `a2`"));
        assert!(md.contains("\\# Not a heading"), "{md}");
        assert!(!md.contains("\n# Not a heading"), "{md}");
        assert!(md.contains("(see fig \\(2\\) notes)"), "{md}");
        assert!(!md.contains("<see fig"), "{md}");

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
    fn escapes_all_note_sections_and_multibyte_indent() {
        // Sweep 158: indented multibyte note lines panicked the CLI
        // (byte slice of a char); info/table/analysis notes were
        // unescaped; a dangling "Also plots:" and a raw sourceKind
        // broke their lines; floating notes stay one list item.
        assert_eq!(escape_note_text("    élan"), "   élan");
        assert_eq!(escape_note_text("\t— note"), "   — note");
        assert_eq!(escape_note_text("    # Head"), "   \\# Head");
        assert_eq!(escape_note_text("***"), "\\***");
        assert_eq!(escape_note_text("| a | b |"), "\\| a | b |");
        let fixture = serde_json::json!({
            "app": "titer",
            "project": {
                "rootOrder": ["i1", "t1", "g1", "s1"],
                "childOrder": { "t1": ["a1"] },
                "nodes": {
                    "i1": { "id": "i1", "type": "info", "name": "Info", "parentId": null,
                            "info": { "constants": [], "notes": "# InfoHead\n- info item" },
                            "notes": "intro\n# InfoSheet" },
                    "t1": { "id": "t1", "type": "table", "name": "Data", "parentId": null,
                            "tableType": "column",
                            "data": { "columns": ["A"], "rows": [],
                                      "notes": "intro\n# TableHead\n- table item" },
                            "notes": "intro\n    élan\n\t— note",
                            "floatingNotes": [
                                { "id": "fn1", "text": "line one\nline two" }
                            ] },
                    "a1": { "id": "a1", "type": "analysis", "name": "Fit", "parentId": "t1",
                            "analysisType": "compare-two-groups",
                            "cachedResult": { "testType": "compare-two-groups", "groups": [],
                                              "stats": [{ "label": "t", "value": 1.5 }],
                                              "notes": "intro\n# AnalysisHead" },
                            "notes": "intro\n- analysis sheet" },
                    "g1": { "id": "g1", "type": "graph", "name": "Graph", "parentId": "t1",
                            "graphType": "mean-error", "sourceTableIds": [123] },
                    "s1": { "id": "s1", "type": "sample", "name": "Sample", "parentId": null,
                            "flowSample": { "sampleId": "s1", "sourcePath": "a.fcs",
                                            "sourceKind": "fc\ns`x", "name": "Sample",
                                            "eventCount": 1, "parameters": [] } }
                }
            }
        });
        let path = write_fixture("escaping158", &fixture.to_string());
        let md = export_project_report(path.to_str().unwrap()).expect("report");
        for escaped in [
            "\\# InfoHead", "\\- info item", "\\# InfoSheet", "\\# TableHead",
            "\\- table item", "\\# AnalysisHead", "\\- analysis sheet",
            "   élan", "   — note",
        ] {
            assert!(md.contains(escaped), "missing {escaped:?} in {md}");
        }
        assert!(!md.contains("\n# InfoHead"), "{md}");
        assert!(!md.contains("\n# TableHead"), "{md}");
        assert!(md.contains("- **Data:** line one line two"), "{md}");
        assert!(!md.contains("\nline two"), "{md}");
        assert!(!md.contains("Also plots:"), "{md}");
        assert!(md.contains("Source: a.fcs (fc's'x)"), "{md}");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn rejects_prism_extension() {
        let err = export_project_report("/tmp/sample.prism").unwrap_err();
        assert!(err.contains(".prism") || err.contains("Prism"));
    }
}
