use super::*;
use rmcp::{handler::server::wrapper::Parameters, schemars};
use serde_json::json;

fn snapshot() -> serde_json::Value {
    json!({
        "filePath": "/tmp/Dose.hlx",
        "revision": 7,
        "nodes": {
            "t1": {
                "id": "t1", "type": "table", "name": "Dose-response", "parentId": null,
                "tableType": "xy",
                "data": {
                    "columns": ["", "Dose [nM]", "Response A", "Response B"],
                    "rows": [
                        ["1", "0.1", "12", "11"],
                        ["2", "1", "45", ""],
                        ["3", "10", "88", "91"],
                        ["4", "100", "97", "excluded?"],
                    ],
                    "excluded": ["3,3"],
                    "notes": "ELISA plate 3",
                }
            },
            "a1": {
                "id": "a1", "type": "analysis", "name": "Dose-response fit",
                "parentId": "t1", "analysisType": "dose-response-4pl"
            },
            "g1": {
                "id": "g1", "type": "graph", "name": "Curve", "parentId": "t1",
                "graphType": "xy-scatter",
                "graphOptions": { "title": "Dose-response", "xLabel": "Dose", "yLabel": "Response", "regAnalysisId": "a1" }
            },
            "f1": {
                "id": "f1", "type": "figure", "name": "Dose figure", "parentId": null,
                "panels": [
                    { "graphId": "g1", "graphName": "Curve", "label": "A", "title": "", "row": 0, "col": 0, "rowSpan": 1, "colSpan": 1 }
                ],
                "grid": { "rows": 1, "cols": 1 },
                "figureTitle": "Dose-response figure"
            },
            "i1": {
                "id": "i1", "type": "info", "name": "Plate info", "parentId": null,
                "info": {
                    "constants": [{ "id": "c1", "name": "Dose", "value": "10 nM" }],
                    "notes": "Plate 3 notes",
                    "linkedTableId": "t1"
                }
            }
        },
        "rootOrder": ["t1"],
        "childOrder": { "t1": ["a1", "g1"] },
        "activeNodeId": "t1",
    })
}

#[test]
fn table_summary_ranges_skip_excluded_and_non_numeric() {
    let snap = snapshot();
    let out = table_summary("project-1", &snap, "t1", false, 100).expect("summary");
    assert_eq!(out["table_type"], "XY");
    assert_eq!(out["rows"], 4);
    // Dose [nM]: 0.1, 1, 10, 100.
    let dose = &out["columns"][0];
    assert_eq!(dose["role"], "X");
    assert_eq!(dose["unit_hint"], "nM");
    assert_eq!(dose["numeric_values"], 4);
    assert_eq!(dose["range"]["min"], 0.1);
    assert_eq!(dose["range"]["max"], 100.0);
    // Response B: 11, (missing), 91, "excluded?" excluded — 2 numeric, 1 missing.
    // The excluded cell counts in excluded_cells only: excluded cells are
    // dropped from every count and range (contract §5), so it is NOT
    // also a non-numeric value. (Fixed 2026-11-14 in v3/mcp-integration:
    // the test asserted 1 here, contradicting the documented design;
    // the implementation was already correct.)
    let resp_b = &out["columns"][2];
    assert_eq!(resp_b["numeric_values"], 2);
    assert_eq!(resp_b["missing_values"], 1);
    assert_eq!(resp_b["non_numeric_values"], 0);
    assert_eq!(out["excluded_cells"], 1);
}

#[test]
fn table_summary_variable_types_on_multiple() {
    // Seq 331: a Multiple Variables table's columns carry their type
    // and whether it was set by hand; a column with no stored entry
    // reads null for both (a fresh table, or an older file). A
    // non-MV table carries neither key.
    let snap = json!({
        "filePath": "/tmp/MV.hlx",
        "revision": 1,
        "nodes": {
            "m1": {
                "id": "m1", "type": "table", "name": "Subjects", "parentId": null,
                "tableType": "multiple",
                "data": {
                    "columns": ["", "Sex", "Age", "ID"],
                    "rows": [
                        ["1", "Female", "34", "S001"],
                        ["2", "Male", "41", "S002"],
                        ["3", "female", "29", "S003"],
                    ],
                    "variableTypes": {
                        "Sex": { "type": "categorical", "manual": true },
                    },
                }
            },
        },
        "rootOrder": ["m1"],
        "childOrder": { "m1": [] },
        "activeNodeId": "m1",
    });
    let out = table_summary("project-1", &snap, "m1", false, 100).expect("summary");
    assert_eq!(out["table_type"], "Multiple variables");
    let sex = &out["columns"][0];
    assert_eq!(sex["variable_type"], "categorical");
    assert_eq!(sex["variable_type_manual"], true);
    // Age has no stored entry: null, not a guessed type.
    let age = &out["columns"][1];
    assert_eq!(age["variable_type"], serde_json::Value::Null);
    assert_eq!(age["variable_type_manual"], serde_json::Value::Null);
    // The XY fixture carries neither key.
    let xy = table_summary("project-1", &snapshot(), "t1", false, 100).expect("summary");
    assert!(xy["columns"][0].get("variable_type").is_none());
    assert!(xy["columns"][0].get("variable_type_manual").is_none());
}

#[test]
fn table_summary_level_order_on_multiple() {
    // Seq 340: a Multiple Variables column's levels in display order —
    // the stored order first, a new level appended in entry order.
    // Null when the column isn't categorical. A column nobody typed
    // yet reads its auto-detected order (an untyped text column's
    // levels in Entry order); a non-MV table carries no level_order key.
    let snap = json!({
        "filePath": "/tmp/MV.hlx",
        "revision": 1,
        "nodes": {
            "m1": {
                "id": "m1", "type": "table", "name": "Subjects", "parentId": null,
                "tableType": "multiple",
                "data": {
                    "columns": ["", "Sex", "Age", "ID"],
                    "rows": [
                        ["1", "Female", "34", "S001"],
                        ["2", "Male", "41", "S002"],
                        ["3", "female", "29", "S003"],
                    ],
                    "variableTypes": {
                        "Sex": { "type": "categorical", "manual": true },
                    },
                    // Stored as normalized keys; "female" shares the
                    // "Female" key, so the display spelling is the
                    // first-seen one.
                    "levelOrder": { "Sex": ["male", "female"] },
                }
            },
        },
        "rootOrder": ["m1"],
        "childOrder": { "m1": [] },
        "activeNodeId": "m1",
    });
    let out = table_summary("project-1", &snap, "m1", false, 100).expect("summary");
    // Stored order wins, in first-seen display spelling.
    assert_eq!(out["columns"][0]["level_order"], json!(["Male", "Female"]));
    // Age is numeric: no levels.
    assert_eq!(out["columns"][1]["level_order"], serde_json::Value::Null);
    // ID has no stored entry but is text: auto-detected categorical,
    // levels in Entry order.
    assert_eq!(out["columns"][2]["level_order"], json!(["S001", "S002", "S003"]));
    // The XY fixture carries no level_order key.
    let xy = table_summary("project-1", &snapshot(), "t1", false, 100).expect("summary");
    assert!(xy["columns"][0].get("level_order").is_none());
}

#[test]
fn table_summary_decimals_on_column() {
    // Seq 374: a data column's decimal places read back on
    // table_summary — the stored setting, or null when the column
    // shows full precision. Unlike variable_type / level_order, the
    // key is present on every table type: the setting lives on the
    // column, and the GUI/MCP only offer it where decimalsSupported
    // allows.
    let snap = json!({
        "filePath": "/tmp/Dec.hlx",
        "revision": 1,
        "nodes": {
            "c1": {
                "id": "c1", "type": "table", "name": "Dec", "parentId": null,
                "tableType": "column",
                "data": {
                    "columns": ["", "A", "B"],
                    "rows": [
                        ["r1", "1.23456", "2.5"],
                        ["r2", "3.14159", "4"],
                    ],
                    "decimals": { "A": 2 },
                }
            },
        },
        "rootOrder": ["c1"],
        "childOrder": { "c1": [] },
        "activeNodeId": "c1",
    });
    let out = table_summary("project-1", &snap, "c1", false, 100).expect("summary");
    assert_eq!(out["columns"][0]["decimals"], 2);
    // B has no stored entry: null, not a guessed value.
    assert_eq!(out["columns"][1]["decimals"], serde_json::Value::Null);
    // The XY fixture carries no decimals setting: null on its columns.
    let xy = table_summary("project-1", &snapshot(), "t1", false, 100).expect("summary");
    assert_eq!(xy["columns"][0]["decimals"], serde_json::Value::Null);
}

#[test]
fn table_summary_values_dump_caps_rows() {
    let snap = snapshot();
    let out = table_summary("project-1", &snap, "t1", true, 2).expect("summary");
    assert_eq!(out["values"]["rows_returned"], 2);
    assert_eq!(out["values"]["rows_total"], 4);
    // The excluded cell (row 3, col 3) reads as null in the dump.
    let out = table_summary("project-1", &snap, "t1", true, 100).expect("summary");
    assert_eq!(out["values"]["rows"][3]["cells"][3], serde_json::Value::Null);
}

#[test]
fn table_summary_rejects_a_non_table() {
    let snap = snapshot();
    let err = table_summary("project-1", &snap, "a1", false, 100).expect_err("an analysis is not a table");
    assert!(err.contains("not a table"), "{err}");
}

#[test]
fn table_summary_x_format_on_xy() {
    // Seq 332: an XY table's X format and conversion ride on the summary.
    let mut snap = snapshot();
    snap["nodes"]["t1"]["data"]["xFormat"] = serde_json::json!("date");
    snap["nodes"]["t1"]["data"]["xConversion"] =
        serde_json::json!({ "units": "weeks", "startDate": "2024-01-01", "dayFirst": true });
    let out = table_summary("project-1", &snap, "t1", false, 100).expect("summary");
    assert_eq!(out["x_format"], "date");
    assert_eq!(out["x_conversion"]["units"], "weeks");
    assert_eq!(out["x_conversion"]["startDate"], "2024-01-01");
    assert_eq!(out["x_conversion"]["dayFirst"], true);
    // A table with no format stored reads as numbers, with no conversion.
    let out = table_summary("project-1", &snapshot(), "t1", false, 100).expect("summary");
    assert_eq!(out["x_format"], "numbers");
    assert_eq!(out["x_conversion"], serde_json::Value::Null);
}

#[test]
fn read_results_reports_not_computed() {
    let snap = snapshot();
    let results = HashMap::new();
    let out = read_results("project-1", &snap, &results, "a1").expect("not_computed");
    assert_eq!(out["status"], "not_computed");
    assert_eq!(out["analysis_type"], "dose-response-4pl");
}

#[test]
fn read_results_returns_a_cached_outcome() {
    let snap = snapshot();
    let mut results = HashMap::new();
    results.insert(
        ("project-1".to_string(), "a1".to_string()),
        json!({ "testType": "dose-response-4pl", "stats": [], "groups": [], "notes": "EC50 = 3.2 nM" }),
    );
    let out = read_results("project-1", &snap, &results, "a1").expect("computed");
    assert_eq!(out["status"], "computed");
    assert_eq!(out["result"]["notes"], "EC50 = 3.2 nM");
}

#[test]
fn read_results_errors_on_an_unknown_analysis_id() {
    // BUG-16: an unknown id used to return a success envelope with
    // status "unknown_analysis"; it must be a tool error instead.
    let snap = snapshot();
    let results = HashMap::new();
    let err = read_results("project-1", &snap, &results, "nope").expect_err("unknown id is an error");
    assert!(err.contains("No analysis with id"), "{err}");
    assert!(err.contains("nope"), "{err}");
}

#[test]
fn read_results_errors_on_a_non_analysis_node() {
    // Same class as BUG-16: "t1" exists but is a table, not an analysis.
    let snap = snapshot();
    let results = HashMap::new();
    let err = read_results("project-1", &snap, &results, "t1").expect_err("a table is not an analysis");
    assert!(err.contains("not an analysis node"), "{err}");
}

#[test]
fn read_results_falls_back_to_cached_result() {
    // Issue 33: a frozen analysis opened from a file — or a clone,
    // whose `duplicateNode` copies `cachedResult` — never ran in
    // this session, so the session map has no entry; its saved
    // result is the answer, not `not_computed`.
    let mut snap = snapshot();
    snap["nodes"]["a1"]["cachedResult"] =
        json!({ "testType": "dose-response-4pl", "stats": [], "groups": [], "notes": "EC50 = 3.2 nM" });
    let results = HashMap::new();
    let out = read_results("project-1", &snap, &results, "a1").expect("computed from cache");
    assert_eq!(out["status"], "computed");
    assert_eq!(out["result"]["notes"], "EC50 = 3.2 nM");
}

#[test]
fn read_results_prefers_live_outcome_over_cached_result() {
    // The session's fresh run wins over the saved one: a table edit
    // followed by a re-run must read back the re-run, not the file's
    // older numbers.
    let mut snap = snapshot();
    snap["nodes"]["a1"]["cachedResult"] = json!({ "notes": "stale" });
    let mut results = HashMap::new();
    results.insert(
        ("project-1".to_string(), "a1".to_string()),
        json!({ "testType": "dose-response-4pl", "stats": [], "groups": [], "notes": "EC50 = 3.2 nM" }),
    );
    let out = read_results("project-1", &snap, &results, "a1").expect("computed");
    assert_eq!(out["status"], "computed");
    assert_eq!(out["result"]["notes"], "EC50 = 3.2 nM");
}

#[test]
fn read_results_cached_error_reads_as_error() {
    let mut snap = snapshot();
    snap["nodes"]["a1"]["cachedResult"] = json!({ "error": "The fit did not converge." });
    let out = read_results("project-1", &snap, &HashMap::new(), "a1").expect("error envelope");
    assert_eq!(out["status"], "error");
    assert_eq!(out["message"], "The fit did not converge.");
}

#[test]
fn analyses_staled_by_table_keeps_frozen_and_other_tables() {
    // Issue 33: editing t1 stales its live child a1 — not the frozen
    // child a2, not the child of the untouched table t2 — but it does
    // stale the child of the Transform computed from t1.
    let snap = json!({
        "nodes": {
            "t1": { "id": "t1", "type": "table", "name": "Dose", "parentId": null },
            "t2": { "id": "t2", "type": "table", "name": "Control", "parentId": null },
            "tx": { "id": "tx", "type": "table", "name": "% of control", "parentId": null, "transform": { "from": "t1" } },
            "a1": { "id": "a1", "type": "analysis", "name": "Fit", "parentId": "t1", "analysisType": "nonlinear-regression" },
            "a2": { "id": "a2", "type": "analysis", "name": "Frozen fit", "parentId": "t1", "analysisType": "nonlinear-regression", "frozen": true },
            "a3": { "id": "a3", "type": "analysis", "name": "Other", "parentId": "t2", "analysisType": "anova" },
            "a4": { "id": "a4", "type": "analysis", "name": "Transform fit", "parentId": "tx", "analysisType": "anova" },
            "a5": { "id": "a5", "type": "analysis", "name": "Orphan", "parentId": null, "orphaned": true, "analysisType": "anova" },
        }
    });
    let mut staled = analyses_staled_by_table(&snap, "t1");
    staled.sort();
    assert_eq!(staled, vec!["a1".to_string(), "a4".to_string()]);
}

#[test]
fn dropped_cached_results_spots_a_cleared_save() {
    // Issue 33: the publish after a table edit carries the analysis
    // without the `cachedResult` the previous publish had.
    let old = json!({ "nodes": {
        "a1": { "id": "a1", "type": "analysis", "cachedResult": { "notes": "EC50 = 3.2 nM" } },
        "a2": { "id": "a2", "type": "analysis", "cachedResult": { "notes": "kept" }, "frozen": true },
    }});
    let new = json!({ "nodes": {
        "a1": { "id": "a1", "type": "analysis" },
        "a2": { "id": "a2", "type": "analysis", "cachedResult": { "notes": "kept" }, "frozen": true },
    }});
    assert_eq!(dropped_cached_results(&old, &new), vec!["a1".to_string()]);
    // Nothing lost, nothing dropped — a run's publish included.
    let before = json!({ "nodes": {
        "a1": { "id": "a1", "type": "analysis" },
    }});
    let ran = json!({ "nodes": {
        "a1": { "id": "a1", "type": "analysis", "cachedResult": { "notes": "fresh" } },
    }});
    assert!(dropped_cached_results(&before, &ran).is_empty());
}

#[test]
fn publish_drops_stale_error_result_after_table_edit() {
    // Issue 33: an analysis that errored never gains a `cachedResult`
    // (errors are published to the session map only, never cached — see
    // `mcp-dispatch.ts`, which skips `cacheAnalysisResult` for error
    // outcomes), so a later table edit leaves its `{ error }` outcome
    // in the session map while `titer_read_results` keeps serving it.
    // The publish carrying the edited table data must drop it.
    let old = json!({ "nodes": {
        "t1": { "id": "t1", "type": "table", "name": "Dose", "data": { "rows": [["1"]] } },
        "a1": { "id": "a1", "type": "analysis", "name": "Fit", "parentId": "t1", "analysisType": "anova" },
        "a2": { "id": "a2", "type": "analysis", "name": "Frozen fit", "parentId": "t1", "analysisType": "anova", "frozen": true },
        "a3": { "id": "a3", "type": "analysis", "name": "Orphan", "parentId": null, "orphaned": true, "analysisType": "anova" },
    }});
    let edited = json!({ "nodes": {
        "t1": { "id": "t1", "type": "table", "name": "Dose", "data": { "rows": [["2"]] } },
        "a1": { "id": "a1", "type": "analysis", "name": "Fit", "parentId": "t1", "analysisType": "anova" },
        "a2": { "id": "a2", "type": "analysis", "name": "Frozen fit", "parentId": "t1", "analysisType": "anova", "frozen": true },
        "a3": { "id": "a3", "type": "analysis", "name": "Orphan", "parentId": null, "orphaned": true, "analysisType": "anova" },
    }});
    // Only the live child of the edited table goes: not the frozen
    // child, not the orphan.
    assert_eq!(results_dropped_by_publish(&old, &edited), vec!["a1".to_string()]);
    // Unchanged data stales nothing — a publish after a run keeps its outcome.
    assert!(results_dropped_by_publish(&old, &old).is_empty());
}

#[test]
fn utf8_charset_labels_mcp_response_types() {
    // BUG-18: rmcp's bare `text/event-stream` (no charset) makes
    // Latin-1-default clients mojibake every non-ASCII character.
    assert_eq!(
        utf8_charset("text/event-stream"),
        Some("text/event-stream; charset=utf-8".to_string())
    );
    assert_eq!(
        utf8_charset("application/json"),
        Some("application/json; charset=utf-8".to_string())
    );
    // Already labelled: leave alone (no double charset).
    assert_eq!(utf8_charset("text/event-stream; charset=utf-8"), None);
    assert_eq!(utf8_charset("application/json; charset=UTF-8"), None);
    // Non-textual types are not MCP responses: leave alone.
    assert_eq!(utf8_charset("text/html"), None);
    assert_eq!(utf8_charset("application/octet-stream"), None);
}

#[test]
fn read_graph_links_its_source_and_analysis() {
    let snap = snapshot();
    let out = read_graph("project-1", &snap, "g1").expect("graph");
    assert_eq!(out["source_table"]["name"], "Dose-response");
    assert_eq!(out["source_table"]["table_type"], "XY");
    assert_eq!(out["linked_analyses"][0]["analysis_id"], "a1");
    assert_eq!(out["linked_analyses"][0]["link"], "regAnalysisId");
}

#[test]
fn read_graph_lists_extra_source_tables() {
    // #48: a graph plotting a second table must say so — otherwise an
    // agent can build a multi-table graph and never read back what it
    // plots. Pre-fix FAIL pin: read_graph had no extra_source_tables key.
    let mut snap = two_table_snapshot();
    snap["nodes"]["g1"]["sourceTableIds"] = json!(["t2"]);
    let out = read_graph("project-1", &snap, "g1").expect("graph");
    assert_eq!(out["extra_source_tables"].as_array().map(|a| a.len()), Some(1), "{out}");
    assert_eq!(out["extra_source_tables"][0]["id"], "t2");
    assert_eq!(out["extra_source_tables"][0]["name"], "Second");
    assert_eq!(out["extra_source_tables"][0]["table_type"], "Column");
    // A single-table graph reports an empty list, not a missing key.
    let snap = two_table_snapshot();
    let out = read_graph("project-1", &snap, "g1").expect("graph");
    assert_eq!(out["extra_source_tables"].as_array().map(|a| a.len()), Some(0), "{out}");
}

#[test]
fn project_listing_includes_info_sheets() {
    // GAP-3 pre-fix FAIL pin: info nodes fell in the `_ => {}` arm of
    // project_listing, so titer_list_projects never showed them.
    let snap = snapshot();
    let mut snapshots = HashMap::new();
    snapshots.insert("project-1".to_string(), snap);
    let out = project_listing(&snapshots);
    let proj = &out["projects"][0];
    assert_eq!(proj["info_sheets"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(proj["info_sheets"][0]["id"], "i1");
    assert_eq!(proj["info_sheets"][0]["name"], "Plate info");
    assert_eq!(proj["figures"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(proj["figures"][0]["id"], "f1");
}

#[test]
fn list_tables_follows_root_order_not_name_order() {
    // BUG-13: list_tables sorted by name, so a reorder read back as a
    // no-op. "Dose-response" (t1) sorts before "Second" (t2) by name,
    // so a rootOrder of [t2, t1] discriminates the two orders.
    let mut snap = two_table_snapshot();
    snap["rootOrder"] = json!(["t2", "t1"]);
    let out = list_tables("project-1", &snap);
    let ids: Vec<&str> = out["tables"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, vec!["t2", "t1"], "{out}");
    // A table missing from rootOrder still appears, appended in name
    // order, instead of vanishing from the listing.
    snap["nodes"]["t3"] = json!({
        "id": "t3", "type": "table", "name": "Aardvark", "parentId": null, "tableType": "column",
        "data": { "columns": ["", "A"], "rows": [] }
    });
    let out = list_tables("project-1", &snap);
    let ids: Vec<&str> = out["tables"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, vec!["t2", "t1", "t3"], "{out}");
}

#[test]
fn project_listing_follows_root_and_child_order() {
    // BUG-13: project_listing sorted every bucket by name. The fixture's
    // rootOrder [t1, t2, f1] / childOrder [a1, g1] is reversed here so
    // name order (Dose-response, Figure 1, Second / Curve, Fit) cannot
    // pass by coincidence.
    let mut snap = two_table_snapshot();
    snap["rootOrder"] = json!(["f1", "t2", "t1"]);
    snap["childOrder"] = json!({ "t1": ["g1", "a1"], "t2": [] });
    let mut snapshots = HashMap::new();
    snapshots.insert("project-1".to_string(), snap);
    let out = project_listing(&snapshots);
    let proj = &out["projects"][0];
    // A nested fn, not a closure: a closure's elided output lifetime is
    // unrelated to its input's, so `|v: &Value| -> Vec<&str>` fails to
    // compile (lifetime may not live long enough).
    fn ids(v: &serde_json::Value) -> Vec<&str> {
        v.as_array().unwrap().iter().map(|e| e["id"].as_str().unwrap()).collect::<Vec<_>>()
    }
    assert_eq!(ids(&proj["tables"]), vec!["t2", "t1"], "{out}");
    assert_eq!(ids(&proj["figures"]), vec!["f1"], "{out}");
    assert_eq!(ids(&proj["graphs"]), vec!["g1"], "{out}");
    assert_eq!(ids(&proj["analyses"]), vec!["a1"], "{out}");
}

// ── 1.7.4 P0 tools ───────────────────────────────────────────────────

#[test]
fn analysis_params_schema_covers_all_types() {
    let schema = serde_json::from_str::<serde_json::Value>(ANALYSIS_PARAMS_SCHEMA_JSON)
        .expect("analysis-params-schema.json parses");
    let obj = schema.as_object().expect("schema is an object keyed by type");
    assert_eq!(obj.len(), ANALYSIS_TYPES.len(), "one schema entry per analysis type");
    for t in ANALYSIS_TYPES {
        let entry = obj.get(*t).unwrap_or_else(|| panic!("{t} has no schema entry"));
        assert!(!entry["label"].as_str().unwrap_or("").is_empty(), "{t} label");
        assert!(entry["min_columns"].as_u64().is_some(), "{t} min_columns");
        assert!(!entry["offered_on"].as_array().unwrap().is_empty(), "{t} offered_on");
        assert!(!entry["params"].as_array().unwrap().is_empty(), "{t} params");
        for p in entry["params"].as_array().unwrap() {
            assert!(!p["name"].as_str().unwrap_or("").is_empty(), "{t} param name");
            assert!(p["required"].as_bool().is_some(), "{t} param required flag");
        }
    }
    // Three-way ANOVA: the gate is in the schema, and its posthoc is
    // the full suite its runner accepts (seq 192: tukey through fdr,
    // types.ts THREE_WAY_POSTHOCS).
    let three = &obj["three-way-anova"];
    assert!(three["gates"][0].as_str().unwrap().contains("2 row bands"), "{three}");
    let posthoc = three["params"].as_array().unwrap().iter().find(|p| p["name"] == "posthoc").unwrap();
    assert_eq!(
        posthoc["enum"],
        json!(["none", "tukey", "bonferroni", "sidak", "holm-sidak", "lsd", "dunnett", "games-howell", "fdr"])
    );
    assert!(three["params"]
        .as_array()
        .unwrap()
        .iter()
        .any(|p| p["name"] == "posthocTerm" && p["required"] == false));
    // One-way ANOVA's posthoc is the ANOVA family (Dunn's is a
    // Kruskal-Wallis/Friedman value, never an ANOVA one).
    let anova_posthoc = obj["anova"]["params"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "posthoc")
        .unwrap();
    let anova_enum: Vec<&str> =
        anova_posthoc["enum"].as_array().unwrap().iter().filter_map(|v| v.as_str()).collect();
    assert!(anova_enum.contains(&"tukey") && anova_enum.contains(&"dunnett"));
    assert!(!anova_enum.contains(&"dunn"), "dunn is not an ANOVA posthoc: {anova_enum:?}");
    // Nonlinear regression needs a model (the run errors without one);
    // plot-function plots a user-defined equation too (seq 203
    // remainder: customEquation carries the equation).
    assert_eq!(obj["nonlinear-regression"]["params"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "model")
        .unwrap()["required"], true);
    let equation = obj["plot-function"]["params"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "equation")
        .unwrap();
    let eq_enum: Vec<&str> =
        equation["enum"].as_array().unwrap().iter().filter_map(|v| v.as_str()).collect();
    assert!(eq_enum.contains(&"gaussian") && eq_enum.contains(&"user-defined"));
    // The user-defined equation travels in customEquation (seq 203 remainder).
    assert!(obj["plot-function"]["params"]
        .as_array()
        .unwrap()
        .iter()
        .any(|p| p["name"] == "customEquation" && p["required"] == false));
    // Monte Carlo repeats: range + default from the runner.
    let repeats = obj["monte-carlo"]["params"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "repeats")
        .unwrap();
    assert_eq!(repeats["min"], 10);
    assert_eq!(repeats["max"], 10000);
    assert_eq!(repeats["default"], 1000);
    // Compare-two-groups tails default to two-sided.
    let tails = obj["compare-two-groups"]["params"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "tails")
        .unwrap();
    assert_eq!(tails["default"], "two-sided");
}

#[test]
fn search_nodes_finds_by_name_and_type() {
    let snap = snapshot();
    let (found, total) = search_nodes(&snap, "dose", None);
    // Table and analysis: the figure "Dose figure" matches by name
    // too, but search never returns figures — find them through
    // their graphs.
    assert_eq!(total, 2, "{found:?}");
    let ids: Vec<&str> = found.iter().map(|m| m["id"].as_str().unwrap()).collect();
    assert_eq!(ids, vec!["t1", "a1"], "table then analysis, in listing order");
    assert_eq!(found[1]["parent_id"], "t1");
    assert_eq!(found[1]["parent_name"], "Dose-response");
    // Case-insensitive, and the kind filter narrows to tables only.
    let (found, total) = search_nodes(&snap, "DOSE", Some("table"));
    assert_eq!(total, 1);
    assert_eq!(found[0]["id"], "t1");
    // An analysis also matches on its type, not just its name.
    let (_, total) = search_nodes(&snap, "dose-response-4pl", Some("analysis"));
    assert_eq!(total, 1);
    // A miss is empty, not an error.
    let (found, total) = search_nodes(&snap, "zzz-no-such-node", None);
    assert_eq!(total, 0);
    assert!(found.is_empty());
}

#[test]
fn project_summary_counts_match_listing() {
    let mut snapshots = HashMap::new();
    snapshots.insert("project-1".to_string(), snapshot());
    let out = project_summary(&snapshots);
    let proj = &out["projects"][0];
    assert_eq!(proj["counts"], json!({ "tables": 1, "analyses": 1, "graphs": 1, "figures": 1, "info_sheets": 1 }));
    assert_eq!(proj["tables"][0]["name"], "Dose-response");
    assert_eq!(proj["analyses"][0]["name"], "Dose-response fit");
    assert_eq!(proj["project_id"], "project-1");
    assert_eq!(proj["file_path"], "/tmp/Dose.hlx");
}

#[test]
fn await_window_defaults_30_and_refuses_out_of_range() {
    assert_eq!(TiterMcpServer::await_window(None).unwrap(), 30);
    assert_eq!(TiterMcpServer::await_window(Some(1)).unwrap(), 1);
    assert_eq!(TiterMcpServer::await_window(Some(120)).unwrap(), 120);
    assert!(TiterMcpServer::await_window(Some(0)).is_err());
    assert!(TiterMcpServer::await_window(Some(121)).is_err());
}

#[test]
fn read_figure_returns_panels_grid_and_title() {
    let snap = snapshot();
    let out = read_figure("project-1", &snap, "f1").expect("figure");
    assert_eq!(out["name"], "Dose figure");
    assert_eq!(out["title"], "Dose-response figure");
    assert_eq!(out["grid"]["rows"], 1);
    assert_eq!(out["grid"]["cols"], 1);
    assert_eq!(out["panels"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(out["panels"][0]["graph_id"], "g1");
    assert_eq!(out["panels"][0]["rect"]["row"], 0);
    assert_eq!(out["panels"][0]["rect"]["col"], 0);
    assert_eq!(out["panels"][0]["rect"]["row_span"], 1);
    assert_eq!(out["panels"][0]["rect"]["col_span"], 1);
}

#[test]
fn read_figure_rejects_a_non_figure_and_an_unknown_id() {
    let snap = snapshot();
    let err = read_figure("project-1", &snap, "t1").expect_err("a table is not a figure");
    assert!(err.contains("not a figure"), "{err}");
    let err = read_figure("project-1", &snap, "nope").expect_err("unknown figure");
    assert!(err.contains("No figure with id"), "{err}");
}

#[test]
fn read_info_sheet_returns_constants_notes_and_link() {
    let snap = snapshot();
    let out = read_info_sheet("project-1", &snap, "i1").expect("info sheet");
    assert_eq!(out["name"], "Plate info");
    assert_eq!(out["linked_table_id"], "t1");
    assert_eq!(out["info"]["notes"], "Plate 3 notes");
    assert_eq!(out["info"]["constants"][0]["name"], "Dose");
    assert_eq!(out["info"]["constants"][0]["value"], "10 nM");
}

#[test]
fn read_info_sheet_rejects_a_non_info_sheet_and_an_unknown_id() {
    let snap = snapshot();
    let err = read_info_sheet("project-1", &snap, "g1").expect_err("a graph is not an info sheet");
    assert!(err.contains("not an info sheet"), "{err}");
    let err = read_info_sheet("project-1", &snap, "nope").expect_err("unknown info sheet");
    assert!(err.contains("No info sheet with id"), "{err}");
}

#[test]
fn read_floating_notes_lists_one_or_all_sheets_and_errors_on_unknown() {
    let mut snap = snapshot();
    snap["nodes"]["g1"]["floatingNotes"] = json!([
        { "id": "n1", "text": "Check Hill slope", "color": "yellow", "x": 24, "y": 24 }
    ]);
    snap["nodes"]["t1"]["floatingNotes"] = json!([
        { "id": "n2", "text": "Replicate 3 outlier?", "color": "pink", "x": 48, "y": 32 }
    ]);

    let one = read_floating_notes("project-1", &snap, Some("g1")).expect("sheet notes");
    assert_eq!(one["node_id"], "g1");
    assert_eq!(one["node_type"], "graph");
    assert_eq!(one["notes"].as_array().unwrap().len(), 1);
    assert_eq!(one["notes"][0]["text"], "Check Hill slope");

    let empty = read_floating_notes("project-1", &snap, Some("i1")).expect("sheet without notes");
    assert_eq!(empty["notes"].as_array().unwrap().len(), 0);

    let all = read_floating_notes("project-1", &snap, None).expect("project notes");
    assert_eq!(all["total"], 2);
    assert_eq!(all["notes"][0]["node_id"], "g1");
    assert_eq!(all["notes"][1]["node_id"], "t1");

    let err = read_floating_notes("project-1", &snap, Some("nope")).expect_err("missing node");
    assert!(err.contains("No sheet with id"), "{err}");
}

#[test]
fn activity_lines_returns_the_last_n_lines_newest_last() {
    let dir = std::env::temp_dir().join(format!("titer-l1-activity-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("temp dir");
    let lines: Vec<String> = (0..5).map(|i| format!("{{\"line\":{i}}}")).collect();
    std::fs::write(dir.join(ACTIVITY_FILE), lines.join("\n") + "\n").expect("activity log");
    assert_eq!(activity_lines(&dir, 2), lines[3..].to_vec());
    assert_eq!(activity_lines(&dir, 50), lines);
    assert_eq!(activity_lines(&dir, 0), lines[4..].to_vec());
    let _ = std::fs::remove_dir_all(&dir);
    // A missing log reads as no lines.
    assert!(activity_lines(&dir, 50).is_empty());
}

#[test]
fn column_roles_follow_table_type() {
    let grouped = json!({ "groups": 2, "replicates": 3 });
    assert_eq!(column_role("grouped", 4, &grouped), "Group B · replicate 2");
    let nested = json!({ "groups": 2, "subgroups": 2, "replicates": 3 });
    assert_eq!(column_role("nested", 7, &nested), "Group B · subgroup 1 · replicate 2");
    assert_eq!(column_role("xy", 0, &json!({})), "X");
    assert_eq!(column_role("survival", 0, &json!({})), "Time");
    assert_eq!(column_role("parts-of-whole", 1, &json!({})), "Dataset 2");
    assert_eq!(display_table_type("parts-of-whole"), "Parts of Whole");
    // Seq 197: titer_create_table accepts the native type.
    assert!(TABLE_TYPES.contains(&"parts-of-whole"));
}

#[test]
fn unit_hint_reads_header_brackets() {
    assert_eq!(unit_hint("Dose [nM]").as_deref(), Some("nM"));
    assert_eq!(unit_hint("Response"), None);
    assert_eq!(unit_hint("Conc []"), None);
}

#[test]
fn tokens_equal_is_exact() {
    assert!(tokens_equal("abc", "abc"));
    assert!(!tokens_equal("abc", "abd"));
    assert!(!tokens_equal("abc", "abcd"));
}

// ── Project tools (L2) ───────────────────────────────────────────────

#[test]
fn project_path_format_accepts_the_five_extensions() {
    assert_eq!(project_path_format("/tmp/Dose.hlx").unwrap(), "hlx");
    assert_eq!(project_path_format("/tmp/Template.PZT").unwrap(), "pzt");
    assert_eq!(project_path_format("/tmp/Data.prism").unwrap(), "prism");
    assert_eq!(project_path_format("/tmp/Data.PZFX").unwrap(), "pzfx");
    assert_eq!(project_path_format("/tmp/Data.PZF").unwrap(), "pzf");
    let err = project_path_format("/tmp/notes.txt").expect_err("txt is not a project file");
    assert!(err.contains("not a project file"), "{err}");
    let err = project_path_format("/tmp/Dose").expect_err("no extension");
    assert!(err.contains("not a project file"), "{err}");
}

#[test]
fn project_path_format_refuses_urls() {
    for url in ["https://example.com/Dose.hlx", "http://localhost:8000/x.pzfx", "file:///tmp/Dose.hlx"] {
        let err = project_path_format(url).expect_err(&format!("{url} is not a local path"));
        assert!(err.contains("not a local file path"), "{err}");
    }
}

#[test]
fn snapshot_shows_loaded_file_needs_more_than_nodes() {
    let path = "/tmp/Demo.hlx";
    // The blank project a new window publishes before its file loads:
    // non-empty nodes ("Table 1") at revision 0 — NOT a load. This is
    // the shape a truncated `.hlx` used to open as, silently.
    let blank = json!({
        "filePath": null,
        "revision": 0,
        "nodes": { "t1": { "id": "t1", "type": "table", "name": "Table 1" } },
    });
    assert!(!snapshot_shows_loaded_file(&blank, path), "blank project is not a load");
    // The same nodes after a real load: revision bumped.
    let loaded = json!({
        "filePath": null,
        "revision": 1,
        "nodes": { "t1": { "id": "t1", "type": "table", "name": "Table 1" } },
    });
    assert!(!snapshot_shows_loaded_file(&loaded, path), "an untitled tab is not the requested file");
    assert!(snapshot_shows_loaded_file(&loaded, "/tmp/Template.pzt"), "templates open untitled");
    // The normal case: the snapshot names the file.
    let named = json!({ "filePath": path, "revision": 0, "nodes": {} });
    assert!(snapshot_shows_loaded_file(&named, path), "filePath names the file");
    // Empty and unrelated: nothing loaded.
    let empty = json!({ "filePath": null, "revision": 0, "nodes": {} });
    assert!(!snapshot_shows_loaded_file(&empty, path), "empty snapshot is not a load");
    let other = json!({ "filePath": "/tmp/Other.hlx", "revision": 3, "nodes": loaded["nodes"] });
    assert!(!snapshot_shows_loaded_file(&other, path), "another file is not this file");
}

#[test]
fn parse_save_format_accepts_three_and_names_them() {
    assert_eq!(parse_save_format("hlx").unwrap(), "hlx");
    assert_eq!(parse_save_format("PRISM").unwrap(), "prism");
    assert_eq!(parse_save_format("pzfx").unwrap(), "pzfx");
    let err = parse_save_format("txt").expect_err("txt is not a save format");
    assert!(err.contains("hlx"), "{err}");
    assert!(err.contains("prism"), "{err}");
    assert!(err.contains("pzfx"), "{err}");
}

#[test]
fn resolve_project_names_or_falls_back_to_front() {
    let state = job_state();
    assert_eq!(state.resolve_project(Some("project-1")).unwrap(), "project-1");
    let err = state.resolve_project(Some("project-9")).expect_err("closed window");
    assert!(err.contains("No open project"), "{err}");
    // Omitted with nothing published: a plain error, not a guess.
    let err = state.resolve_project(None).expect_err("nothing published");
    assert!(err.contains("No project is open"), "{err}");
    state.lock().last_published = Some("project-1".to_string());
    assert_eq!(state.resolve_project(None).unwrap(), "project-1");
}

/// Sweep-74 chat-tool-project-pin: `ChatToolRunner::call` only
/// inserted `project_id` when the model's arguments were a JSON
/// object; a non-object emission dispatched with no arguments, so
/// `resolve_project(None)` fell back to the most recently published
/// project — a different window's project in multi-window use.
/// Non-object arguments are now replaced by the pin alone, so the
/// call always answers for the chat window's project. Two projects
/// are open with project-2 published most recently, so an unpinned
/// call would list project-2's tables ("Placebo"); the pin must
/// list project-1's ("Dose") for both a string and a null emission.
#[tokio::test]
async fn chat_tool_runner_pins_non_object_arguments_to_the_window_project() {
    use crate::ai_chat_tools::ChatToolRunner;
    let state = McpState::default();
    state.seed_snapshot_for_test(
        "project-1",
        json!({
            "filePath": "/tmp/Dose.hlx",
            "revision": 1,
            "nodes": {
                "t1": {
                    "id": "t1", "type": "table", "name": "Dose", "parentId": null, "tableType": "xy",
                    "data": { "columns": ["", "Dose [nM]", "Response"], "rows": [["1", "0.1", "12"]] },
                },
            },
            "rootOrder": ["t1"],
            "childOrder": { "t1": [] },
            "activeNodeId": "t1",
        }),
    );
    state.seed_snapshot_for_test(
        "project-2",
        json!({
            "filePath": "/tmp/Placebo.hlx",
            "revision": 1,
            "nodes": {
                "t1": {
                    "id": "t1", "type": "table", "name": "Placebo", "parentId": null, "tableType": "xy",
                    "data": { "columns": ["", "Dose [nM]", "Response"], "rows": [["1", "0.1", "11"]] },
                },
            },
            "rootOrder": ["t1"],
            "childOrder": { "t1": [] },
            "activeNodeId": "t1",
        }),
    );
    state.lock().last_published = Some("project-2".to_string());
    let mut runner = ChatToolRunner::new(state);
    for args in [json!("not-an-object"), serde_json::Value::Null] {
        let (ok, text) = runner.call("titer_list_tables", args, "project-1").await;
        assert!(ok, "{text}");
        assert!(text.contains("Dose"), "{text}");
        assert!(!text.contains("Placebo"), "{text}");
    }
    runner.shutdown().await;
}

// ── Data-table tools (L3): pure helpers ─────────────────────────────

fn two_table_snapshot() -> serde_json::Value {
    json!({
        "nodes": {
            "t1": { "id": "t1", "type": "table", "name": "Dose-response", "parentId": null, "tableType": "xy",
                    "data": { "columns": ["", "Dose", "Response"], "rows": [["1", "0.1", "12"]] } },
            "t2": { "id": "t2", "type": "table", "name": "Second", "parentId": null, "tableType": "column",
                    "data": { "columns": ["", "A"], "rows": [] } },
            "a1": { "id": "a1", "type": "analysis", "name": "Fit", "parentId": "t1", "analysisType": "x" },
            "g1": { "id": "g1", "type": "graph", "name": "Curve", "parentId": "t1", "graphType": "xy-scatter",
                    "graphOptions": { "title": "", "xLabel": "", "yLabel": "" } },
            "f1": { "id": "f1", "type": "figure", "name": "Figure 1", "parentId": null,
                    "panels": [{ "graphId": "g1", "label": "A", "title": "", "row": 0, "col": 0, "rowSpan": 1, "colSpan": 1 }],
                    "grid": { "rows": 1, "cols": 1 } }
        },
        "rootOrder": ["t1", "t2", "f1"],
        "childOrder": { "t1": ["a1", "g1"], "t2": [] },
        "activeNodeId": "t1"
    })
}

#[test]
fn delete_warning_names_a_table_family() {
    let snap = two_table_snapshot();
    let warning = delete_warning(&snap, "t1").expect("warning");
    assert!(warning.contains("1 analysis and 1 graph"), "{warning}");
    assert!(warning.contains("orphaned results"), "{warning}");
    assert!(warning.contains("graphs are deleted"), "{warning}");
    assert_eq!(delete_warning(&snap, "t2").expect("warning"), "Delete table “Second”?");
}

#[test]
fn delete_warning_refuses_the_last_table() {
    let snap = snapshot(); // one table only
    let err = delete_warning(&snap, "t1").expect_err("last table");
    assert!(err.contains("last table"), "{err}");
    let err = delete_warning(&snap, "nope").expect_err("unknown node");
    assert!(err.contains("No node"), "{err}");
}

#[test]
fn delete_warning_names_a_graphs_figure() {
    let snap = two_table_snapshot();
    let warning = delete_warning(&snap, "g1").expect("warning");
    assert!(warning.contains("Figure 1"), "{warning}");
    assert!(warning.contains("missing-graph placeholder"), "{warning}");
    assert_eq!(delete_warning(&snap, "a1").expect("warning"), "Delete analysis “Fit”?");
    assert_eq!(delete_warning(&snap, "f1").expect("warning"), "Delete figure “Figure 1”?");
}

#[test]
fn reorder_check_needs_exactly_the_current_children() {
    let snap = two_table_snapshot();
    reorder_check(&snap, None, &["t1".to_string(), "t2".to_string(), "f1".to_string()]).expect("root exact");
    reorder_check(&snap, None, &["f1".to_string(), "t2".to_string(), "t1".to_string()]).expect("root reordered");
    let err = reorder_check(&snap, None, &["t1".to_string(), "t2".to_string()]).expect_err("missing figure");
    assert!(err.contains("missing f1"), "{err}");
    let err = reorder_check(&snap, None, &["t1".to_string(), "t2".to_string(), "f1".to_string(), "zz".to_string()])
        .expect_err("unknown id");
    assert!(err.contains("unknown zz"), "{err}");
    let err = reorder_check(&snap, None, &["t1".to_string(), "t1".to_string(), "f1".to_string()])
        .expect_err("doubled id");
    assert!(err.contains("twice"), "{err}");
    reorder_check(&snap, Some("t1"), &["g1".to_string(), "a1".to_string()]).expect("children reordered");
    let err = reorder_check(&snap, Some("a1"), &[]).expect_err("an analysis has no children");
    assert!(err.contains("Only a table"), "{err}");
    let err = reorder_check(&snap, Some("nope"), &[]).expect_err("unknown parent");
    assert!(err.contains("No node"), "{err}");
}

#[test]
fn validate_table_shape_accepts_and_refuses() {
    let cols = vec!["Title".to_string(), "A".to_string(), "B".to_string()];
    let rows = vec![vec![json!("r1"), json!(1.5), json!(null)], vec![json!("r2"), json!("2"), json!("3")]];
    validate_table_shape(&cols, &rows).expect("valid shape");
    // A short row pads with blanks; an empty row list is a table with no rows.
    validate_table_shape(&cols, &[]).expect("no rows");
    validate_table_shape(&cols, &[vec![json!("r1")]]).expect("short row");
    // Column 0 is the row-title column: it may be empty (Prism leaves
    // it unnamed) — any other column must be named.
    validate_table_shape(&["".to_string(), "A".to_string(), "B".to_string()], &rows)
        .expect("empty row-title column");
    let err = validate_table_shape(&["Title".to_string(), "".to_string(), "B".to_string()], &rows)
        .expect_err("empty non-title column");
    assert!(err.contains("Column 1 is empty"), "{err}");
    let err = validate_table_shape(&[], &rows).expect_err("empty columns");
    assert!(err.contains("non-empty"), "{err}");
    let err = validate_table_shape(&["Title".to_string(), "A".to_string(), "A".to_string()], &rows)
        .expect_err("duplicate columns");
    assert!(err.contains("Two columns are named"), "{err}");
    let err = validate_table_shape(&cols, &[vec![json!("a"), json!("b"), json!("c"), json!("d")]])
        .expect_err("row too wide");
    assert!(err.contains("only 3 columns"), "{err}");
    let err = validate_table_shape(&cols, &[vec![json!("a"), json!(true), json!(null)]]).expect_err("bool cell");
    assert!(err.contains("not a string"), "{err}");
}

// ── Job queue (L0) ───────────────────────────────────────────────────
// Pure state only — no server, no files (log_event is a no-op with no
// dir; enqueue emits nothing with no app handle remembered).

fn job_state() -> McpState {
    let state = McpState::default();
    state.lock().snapshots.insert(
        "project-1".to_string(),
        json!({
            "filePath": "/tmp/Dose.hlx",
            "revision": 1,
            "nodes": {
                "t1": {
                    "id": "t1", "type": "table", "name": "Dose", "parentId": null, "tableType": "xy",
                    "data": {
                        "columns": ["", "Dose [nM]", "Response"],
                        "rows": [["1", "0.1", "12"], ["2", "1", "45"], ["3", "10", "88"]],
                    }
                },
                "a1": {
                    "id": "a1", "type": "analysis", "name": "Dose-response fit",
                    "parentId": "t1", "analysisType": "nonlinear-regression"
                },
                "t2": {
                    "id": "t2", "type": "table", "name": "Control", "parentId": null, "tableType": "column",
                    "data": {
                        "columns": ["", "Control A", "Control B"],
                        "rows": [["1", "5", "6"], ["2", "7", "8"], ["3", "9", "10"]],
                    }
                },
                "g1": {
                    "id": "g1", "type": "graph", "name": "Dose graph",
                    "parentId": "t1", "graphType": "scatter"
                },
                "f1": {
                    "id": "f1", "type": "figure", "name": "Figure 1",
                    "parentId": null,
                    "panels": [{ "graphId": "g1", "row": 0, "col": 0 }]
                },
            },
        }),
    );
    state
}

#[test]
fn job_enqueue_assigns_ids_and_refuses_closed_windows() {
    let state = job_state();
    let job = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    assert_eq!(job.job_id, "job-1");
    assert_eq!(job.status, JobStatus::Queued);
    let job2 = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    assert_eq!(job2.job_id, "job-2");
    let err = state.enqueue_job("project-9", "noop", json!({}), json!({})).expect_err("closed window");
    assert!(err.contains("No open project"), "{err}");
}

#[test]
fn job_take_claims_once_only() {
    let state = job_state();
    state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state
        .enqueue_job("project-1", "run-analysis", json!({ "analysis_id": "a1" }), json!({ "analysis_id": "a1" }))
        .expect("enqueue");
    let taken = state.take_jobs("project-1");
    assert_eq!(taken.len(), 2);
    assert!(taken.iter().all(|j| j.status == JobStatus::Running));
    assert!(taken[0].started_ts.is_some());
    // The claim carries the args: the frontend executes from them.
    assert_eq!(taken[1].args, json!({ "analysis_id": "a1" }));
    // A second take — a re-mounted dispatcher, a repeated wake-up —
    // returns nothing: each job is dispatched once, ever (CC-m6).
    assert!(state.take_jobs("project-1").is_empty());
    // Another window's take never sees them either.
    assert!(state.take_jobs("project-2").is_empty());
}

#[test]
fn job_complete_stores_result_and_is_idempotent_after_terminal() {
    let state = job_state();
    let job = state
        .enqueue_job("project-1", "run-analysis", json!({ "analysis_id": "a1" }), json!({ "analysis_id": "a1" }))
        .expect("enqueue");
    state.take_jobs("project-1");
    let done = state
        .complete_job("project-1", &job.job_id, JobStatus::Done, Some(json!({ "ok": true })), None, None)
        .expect("complete");
    assert_eq!(done.status, JobStatus::Done);
    assert_eq!(done.result, Some(json!({ "ok": true })));
    assert!(done.finished_ts.is_some());
    // A late duplicate report can never resurrect or rewrite it.
    let again = state
        .complete_job("project-1", &job.job_id, JobStatus::Error, None, Some("late".into()), None)
        .expect("late complete");
    assert_eq!(again.status, JobStatus::Done);
    assert_eq!(again.result, Some(json!({ "ok": true })));
    assert_eq!(again.error, None);
    // Only the owning window may complete it.
    let err =
        state.complete_job("project-2", &job.job_id, JobStatus::Done, None, None, None).expect_err("other window");
    assert!(err.contains("belongs to project"), "{err}");
}

#[test]
fn job_cancel_queued_never_runs_and_done_reports_done() {
    let state = job_state();
    let queued = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    let (cancelled, sent) = state.cancel_job(&queued.job_id).expect("cancel");
    assert_eq!(cancelled.status, JobStatus::Cancelled);
    assert!(!sent, "a queued job was never dispatched: no cancel event");
    // A cancelled job is never taken: it never executes.
    assert!(state.take_jobs("project-1").is_empty());
    // Cancelling again reports the terminal status, not an error.
    let (again, _) = state.cancel_job(&queued.job_id).expect("re-cancel");
    assert_eq!(again.status, JobStatus::Cancelled);
    // A done job reports done instead of erroring.
    let done = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state.take_jobs("project-1");
    state.complete_job("project-1", &done.job_id, JobStatus::Done, None, None, None).expect("complete");
    let (reported, _) = state.cancel_job(&done.job_id).expect("cancel done");
    assert_eq!(reported.status, JobStatus::Done);
    // Unknown job: plain error.
    assert!(state.cancel_job("job-99").is_err());
    assert!(state.read_job("job-99").is_none());
}

#[test]
fn job_cancel_purges_the_cancelled_runs_session_result() {
    // state_q16_cancel_job: the frontend publishes the outcome
    // before it reports completion, so a cancel that lands after
    // the run executed but before the completion report must drop
    // the session entry — otherwise `titer_read_results` keeps
    // serving the computed result for a cancelled job. A done
    // job's cancel reports done and keeps its result.
    let state = job_state();
    let run = state
        .enqueue_job(
            "project-1",
            "run-analysis",
            json!({ "analysis_id": "a1" }),
            json!({ "analysis_id": "a1", "analysis_type": "anova" }),
        )
        .expect("enqueue");
    state.take_jobs("project-1");
    state.lock().results.insert(("project-1".to_string(), "a1".to_string()), json!({ "ok": true }));
    let (cancelled, _) = state.cancel_job(&run.job_id).expect("cancel");
    assert_eq!(cancelled.status, JobStatus::Cancelled);
    assert!(!state.lock().results.contains_key(&("project-1".to_string(), "a1".to_string())));
    // The fixture's a1 carries no cachedResult, so the read is
    // `not_computed` once the session entry is gone.
    let snap = state.snapshot_for("project-1").expect("fixture");
    let results = state.lock().results.clone();
    let read = read_results("project-1", &snap, &results, "a1").expect("read");
    assert_eq!(read.get("status").and_then(|v| v.as_str()), Some("not_computed"));
    // A done job's cancel reports done and keeps its result.
    let done = state
        .enqueue_job(
            "project-1",
            "run-analysis",
            json!({ "analysis_id": "a1" }),
            json!({ "analysis_id": "a1", "analysis_type": "anova" }),
        )
        .expect("enqueue");
    state.take_jobs("project-1");
    state.complete_job("project-1", &done.job_id, JobStatus::Done, None, None, None).expect("complete");
    state.lock().results.insert(("project-1".to_string(), "a1".to_string()), json!({ "ok": true }));
    let (reported, _) = state.cancel_job(&done.job_id).expect("cancel done");
    assert_eq!(reported.status, JobStatus::Done);
    assert!(state.lock().results.contains_key(&("project-1".to_string(), "a1".to_string())));
}

#[test]
fn job_tombstone_rearms_at_claim_not_enqueue() {
    // sweep-76: the tombstone a cancelled run leaves must survive
    // the re-enqueue and clear only when the fresh run is claimed
    // (`take_jobs`). Pre-fix FAIL: `enqueue_job` cleared it, so a
    // late `mcp_publish_result` from the cancelled run landing
    // after the re-enqueue but before the claim passed the
    // `:3128` check and was stored as the new run's result.
    // Post-fix PASS: the tombstone is still armed after the
    // enqueue, and only the claim re-arms publishing — and a
    // claimed-then-cancelled fresh run re-tombstones via
    // `cancel_job`, so its own late publish is dropped too.
    let state = job_state();
    let run = state
        .enqueue_job(
            "project-1",
            "run-analysis",
            json!({ "analysis_id": "a1" }),
            json!({ "analysis_id": "a1", "analysis_type": "anova" }),
        )
        .expect("enqueue");
    state.take_jobs("project-1");
    state.cancel_job(&run.job_id).expect("cancel");
    let key = ("project-1".to_string(), "a1".to_string());
    assert!(state.lock().cancelled_results.contains(&key), "cancel must tombstone the pair");
    // The re-enqueue must NOT re-arm publishing yet.
    let rerun = state
        .enqueue_job(
            "project-1",
            "run-analysis",
            json!({ "analysis_id": "a1" }),
            json!({ "analysis_id": "a1", "analysis_type": "anova" }),
        )
        .expect("re-enqueue");
    assert!(
        state.lock().cancelled_results.contains(&key),
        "the tombstone must survive the re-enqueue: a stale publish landing now is still dropped"
    );
    // Only the claim re-arms it.
    let taken = state.take_jobs("project-1");
    assert_eq!(taken.len(), 1, "only the fresh run is claimable");
    assert_eq!(taken[0].job_id, rerun.job_id);
    assert!(
        !state.lock().cancelled_results.contains(&key),
        "claiming the fresh run must re-arm publishing"
    );
    // And a claimed-then-cancelled fresh run re-tombstones.
    state.cancel_job(&rerun.job_id).expect("cancel rerun");
    assert!(state.lock().cancelled_results.contains(&key), "cancelling the claimed rerun must re-tombstone the pair");
    // sweep-77: claiming a NON-run job for the same analysis must
    // NOT re-arm publishing — only a run-analysis claim clears the
    // tombstone, mirroring `cancel_job`, which only tombstones
    // run-analysis jobs. Pre-fix FAIL: the freeze claim cleared it,
    // so a late `mcp_publish_result` from the cancelled run landing
    // after the claim passed the `:3150` check and was stored as
    // a1's result. Post-fix PASS: the tombstone survives the
    // freeze claim, and a fresh run claim afterwards still re-arms.
    let freeze = state
        .enqueue_job(
            "project-1",
            "freeze-analysis",
            json!({ "analysis_id": "a1", "frozen": true }),
            json!({ "analysis_id": "a1" }),
        )
        .expect("enqueue freeze");
    let taken = state.take_jobs("project-1");
    assert_eq!(taken.len(), 1, "only the freeze job is claimable");
    assert_eq!(taken[0].job_id, freeze.job_id);
    assert!(
        state.lock().cancelled_results.contains(&key),
        "claiming a freeze-analysis job must leave the tombstone armed"
    );
    // And a fresh run claim after the freeze still re-arms.
    let rerun2 = state
        .enqueue_job(
            "project-1",
            "run-analysis",
            json!({ "analysis_id": "a1" }),
            json!({ "analysis_id": "a1", "analysis_type": "anova" }),
        )
        .expect("re-enqueue 2");
    let taken = state.take_jobs("project-1");
    assert_eq!(taken.len(), 1, "only the fresh run is claimable");
    assert_eq!(taken[0].job_id, rerun2.job_id);
    assert!(
        !state.lock().cancelled_results.contains(&key),
        "claiming the fresh run must still re-arm publishing after a non-run claim"
    );
}

#[test]
fn job_close_window_cancels_live_jobs() {
    let state = job_state();
    let first = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state.take_jobs("project-1"); // first is now running
    let second = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state.drop_jobs_for_window("project-1");
    assert_eq!(state.read_job(&first.job_id).unwrap().status, JobStatus::Cancelled);
    assert_eq!(state.read_job(&second.job_id).unwrap().status, JobStatus::Cancelled);
    // Neither is takeable after the close.
    assert!(state.take_jobs("project-1").is_empty());
    assert!(state.list_jobs(Some("project-1")).iter().all(|j| j.status == JobStatus::Cancelled));
}

#[test]
fn drop_window_removes_snapshot_results_handle_and_jobs() {
    // BUG-22: the `Destroyed` handler's drop must clear everything
    // the server holds for the window — the snapshot the list
    // serves, its results, its remote handle, its live jobs, and
    // the `last_published` pointer when it pointed here.
    let state = job_state();
    state.lock().last_published = Some("project-1".to_string());
    state.lock().snapshots.insert("project-2".to_string(), json!({ "nodes": {} }));
    state.lock().results.insert(("project-1".to_string(), "a1".to_string()), json!({ "ok": true }));
    state.set_remote_handle(
        "project-1",
        RemoteHandle {
            provider: "box".into(),
            account_id: "a".into(),
            file_id: "f".into(),
            name: "Dose.hlx".into(),
            version: Some("1".into()),
        },
    );
    let live = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state.drop_window("project-1");
    assert!(!state.lock().snapshots.contains_key("project-1"));
    assert!(state.lock().snapshots.contains_key("project-2"));
    assert!(state.snapshot_for("project-1").is_none());
    assert!(state.lock().results.keys().all(|(w, _)| w != "project-1"));
    assert!(state.remote_handle_for("project-1").is_none());
    assert_eq!(state.read_job(&live.job_id).unwrap().status, JobStatus::Cancelled);
    assert_eq!(state.lock().last_published.as_deref(), Some("project-2"));
    // Idempotent: a second drop (frontend publish + Destroyed
    // handler racing) is a no-op, and the other window is untouched.
    state.drop_window("project-1");
    assert!(state.lock().snapshots.contains_key("project-2"));
    assert_eq!(state.lock().last_published.as_deref(), Some("project-2"));
}

#[test]
fn invalidate_results_for_table_drops_only_non_frozen_children() {
    // Issue 33: the write-table path — a table edit while the
    // analysis sheet is closed must not leave pre-edit numbers in
    // the session map.
    let state = job_state();
    let mut snap = state.snapshot_for("project-1").expect("fixture");
    snap["nodes"]["a2"] = json!({ "id": "a2", "type": "analysis", "name": "Frozen fit", "parentId": "t1", "analysisType": "anova", "frozen": true });
    state.lock().snapshots.insert("project-1".to_string(), snap);
    state.lock().results.insert(("project-1".to_string(), "a1".to_string()), json!({ "notes": "stale" }));
    state.lock().results.insert(("project-1".to_string(), "a2".to_string()), json!({ "notes": "frozen" }));
    // Editing the other table leaves t1's children alone.
    state.invalidate_results_for_table("project-1", "t2");
    assert!(state.lock().results.contains_key(&("project-1".to_string(), "a1".to_string())));
    assert!(state.lock().results.contains_key(&("project-1".to_string(), "a2".to_string())));
    // Editing t1 drops the live child's entry, never the frozen one.
    state.invalidate_results_for_table("project-1", "t1");
    assert!(!state.lock().results.contains_key(&("project-1".to_string(), "a1".to_string())));
    assert!(state.lock().results.contains_key(&("project-1".to_string(), "a2".to_string())));
}

#[test]
fn invalidate_all_results_keeps_frozen() {
    // Issue 33: the undo/redo/script path — any table may have
    // changed, so every non-frozen analysis goes stale together.
    let state = job_state();
    let mut snap = state.snapshot_for("project-1").expect("fixture");
    snap["nodes"]["a2"] = json!({ "id": "a2", "type": "analysis", "name": "Frozen fit", "parentId": "t1", "analysisType": "anova", "frozen": true });
    state.lock().snapshots.insert("project-1".to_string(), snap);
    state.lock().results.insert(("project-1".to_string(), "a1".to_string()), json!({ "notes": "stale" }));
    state.lock().results.insert(("project-1".to_string(), "a2".to_string()), json!({ "notes": "frozen" }));
    state.invalidate_all_results("project-1");
    assert!(!state.lock().results.contains_key(&("project-1".to_string(), "a1".to_string())));
    assert!(state.lock().results.contains_key(&("project-1".to_string(), "a2".to_string())));
}

#[test]
fn clear_window_restores_prior_last_published() {
    // Issue 47: a failed open/import's blank window published last,
    // hijacking the default — clearing it hands the default back to
    // the project that held it before.
    let state = job_state();
    state.lock().snapshots.insert("project-2".to_string(), json!({ "nodes": {} }));
    state.lock().last_published = Some("project-2".to_string());
    state.lock().prev_last_published = Some("project-1".to_string());
    state.lock().results.insert(("project-2".to_string(), "a1".to_string()), json!({ "ok": true }));
    state.clear_window("project-2");
    assert!(!state.lock().snapshots.contains_key("project-2"));
    assert!(state.lock().results.keys().all(|(w, _)| w != "project-2"));
    assert_eq!(state.lock().last_published.as_deref(), Some("project-1"));
    // Clearing a window that never held the default leaves it alone.
    state.lock().snapshots.insert("project-3".to_string(), json!({ "nodes": {} }));
    state.clear_window("project-3");
    assert_eq!(state.lock().last_published.as_deref(), Some("project-1"));
}

#[test]
fn job_list_filters_by_project_and_reads_back() {
    let state = job_state();
    state.lock().snapshots.insert("project-2".to_string(), json!({ "nodes": {} }));
    let a = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state.enqueue_job("project-2", "noop", json!({}), json!({})).expect("enqueue");
    assert_eq!(state.list_jobs(Some("project-1")).len(), 1);
    assert_eq!(state.list_jobs(Some("project-2")).len(), 1);
    assert_eq!(state.list_jobs(None).len(), 2);
    let read = state.read_job(&a.job_id).expect("read");
    assert_eq!(read.action, "noop");
    assert_eq!(read.status, JobStatus::Queued);
}

// ── Analyses (L4) ────────────────────────────────────────────────────

#[test]
fn validate_analysis_type_accepts_all_and_refuses_wizard_values() {
    assert_eq!(ANALYSIS_TYPES.len(), 61, "one entry per AnalysisType: {ANALYSIS_TYPES:?}");
    for t in [
        "descriptive-statistics",
        "anova",
        "kruskal-wallis",
        "mixed-effects",
        "nonlinear-regression",
        "binding-saturation",
        "hierarchical-clustering",
        "chi-square",
        "chi-square-gof",
        "binomial-test",
        "mcnemar",
        "cox-proportional-hazards",
        "p-value-stack",
        "one-sample-ks",
        "multifactor-anova",
    ] {
        assert!(validate_analysis_type(t).is_ok(), "{t}");
    }
    let err = validate_analysis_type("compare-many-groups").expect_err("wizard value");
    assert!(err.contains("anova"), "{err}");
    assert!(err.contains("friedman"), "{err}");
    let err = validate_analysis_type("interpolate").expect_err("wizard value");
    assert!(err.contains("nonlinear-regression"), "{err}");
    assert!(err.contains("interpolate"), "{err}");
    let err = validate_analysis_type("no-such-test").expect_err("unknown type");
    assert!(err.contains("Unknown analysis type"), "{err}");
    assert!(err.contains("anova"), "{err}");
}

#[test]
fn validate_cloud_provider_accepts_box_and_mock_only_in_test_builds() {
    assert!(validate_cloud_provider("box").is_ok(), "box");
    // The mock is the test provider: this test build accepts it, so
    // §6 can drive the nine cloud tools against the in-memory fake.
    // A production build refuses it (see the #[cfg(test)] arm).
    assert!(validate_cloud_provider("mock").is_ok(), "mock in test builds");
    let err = validate_cloud_provider("dropbox").expect_err("unknown provider");
    assert!(err.contains("only Box is live"), "{err}");
}

#[test]
fn job_created_carries_analysis_type_for_list_jobs() {
    let state = job_state();
    let job = state
        .enqueue_job(
            "project-1",
            "run-analysis",
            json!({ "analysis_id": "a1" }),
            json!({ "analysis_id": "a1", "analysis_type": "anova" }),
        )
        .expect("enqueue");
    assert_eq!(job.analysis_id.as_deref(), Some("a1"));
    assert_eq!(job_summary(&job)["analysis_type"], "anova");
}

#[test]
fn job_complete_merges_created_instead_of_replacing_it() {
    // The run-analysis completer reports only { analysis_id }; the
    // analysis_type recorded at enqueue must survive completion, or
    // titer_list_jobs stops showing it for a completed run.
    let state = job_state();
    let job = state
        .enqueue_job(
            "project-1",
            "run-analysis",
            json!({ "analysis_id": "a1" }),
            json!({ "analysis_id": "a1", "analysis_type": "anova" }),
        )
        .expect("enqueue");
    state.take_jobs("project-1");
    let done = state
        .complete_job(
            "project-1",
            &job.job_id,
            JobStatus::Done,
            Some(json!({ "ok": true })),
            None,
            Some(json!({ "analysis_id": "a1" })),
        )
        .expect("complete");
    assert_eq!(job_summary(&done)["analysis_type"], "anova");
    assert_eq!(done.created["analysis_id"], "a1");
}

#[test]
fn job_retention_read_then_briefly_then_gone() {
    let state = job_state();
    // A terminal job, read once: kept, then gone once its first read is
    // older than the retention window.
    let job = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state.take_jobs("project-1");
    state
        .complete_job("project-1", &job.job_id, JobStatus::Done, Some(json!({ "ok": true })), None, None)
        .expect("complete");
    assert!(state.read_job(&job.job_id).is_some(), "read once after completion");
    assert!(state.read_job(&job.job_id).is_some(), "still there for re-reads");
    {
        let mut inner = state.lock();
        inner.jobs_read_after_terminal.insert(job.job_id.clone(), now_ts() - JOB_RETAIN_AFTER_READ_SECS - 1);
    }
    assert!(state.read_job(&job.job_id).is_none(), "evicted after the retention window");
    // A terminal job never read lives longer (24 h), then goes too.
    let unread = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    state.take_jobs("project-1");
    state.complete_job("project-1", &unread.job_id, JobStatus::Done, None, None, None).expect("complete");
    {
        let mut inner = state.lock();
        inner.jobs.get_mut(&unread.job_id).unwrap().finished_ts = Some(now_ts() - JOB_RETAIN_UNREAD_SECS - 1);
    }
    assert!(state.read_job(&unread.job_id).is_none(), "evicted unread after 24 h");
    // A live job is never evicted by age, however old its creation is.
    let live = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    {
        let mut inner = state.lock();
        inner.jobs.get_mut(&live.job_id).unwrap().created_ts = now_ts() - JOB_RETAIN_UNREAD_SECS - 1;
    }
    assert_eq!(state.list_jobs(Some("project-1")).len(), 1);
    assert_eq!(state.list_jobs(Some("project-1"))[0].job_id, live.job_id);
}

// ── Live smoke: the real server, over real HTTP ──────────────────────
// The same router `mcp_set_enabled` serves (same auth, same tools),
// bound on a scratch port, driven by reqwest as an MCP client:
// initialize → tools/list → tools/call on the job plumbing and the L2
// project tools. The job under test is created with the same
// `enqueue_job` primitive L4's `titer_run_analysis` will call — L0
// deliberately ships no user-visible job-creation tool, so the create
// step lives here, in the test, not in tools/list. The L2 job tools are
// driven with a completer task standing in for the frontend dispatcher;
// the window-making tools fail plainly here (no Tauri app in-process),
// and the live app proves them end to end.

const SMOKE_TOKEN: &str = "test-token-l0-smoke";

/// One JSON-RPC round-trip over Streamable HTTP. rmcp answers JSON or
/// SSE; both are parsed to the JSON-RPC response. Returns the response
/// plus the session id the server set (if any).
async fn mcp_post(
    client: &reqwest::Client,
    url: &str,
    session: Option<&str>,
    body: serde_json::Value,
) -> (serde_json::Value, Option<String>) {
    let mut req = client
        .post(url)
        .header("Accept", "application/json, text/event-stream")
        .header("Content-Type", "application/json")
        .header("Authorization", format!("Bearer {SMOKE_TOKEN}"))
        .header("MCP-Protocol-Version", "2025-11-25")
        .json(&body);
    if let Some(session) = session {
        req = req.header("Mcp-Session-Id", session);
    }
    let resp = req.send().await.expect("mcp post");
    let new_session = resp.headers().get("mcp-session-id").and_then(|v| v.to_str().ok()).map(str::to_string);
    let is_sse = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .contains("text/event-stream");
    let text = resp.text().await.expect("mcp body");
    if is_sse {
        let data = text.lines().filter_map(|l| l.strip_prefix("data: ")).next_back().expect("sse data line");
        (serde_json::from_str(data).expect("sse json"), new_session)
    } else {
        (serde_json::from_str(&text).unwrap_or_else(|_| json!({ "raw": text })), new_session)
    }
}

fn tools_call(id: u64, name: &str, arguments: serde_json::Value) -> serde_json::Value {
    json!({ "jsonrpc": "2.0", "id": id, "method": "tools/call",
            "params": { "name": name, "arguments": arguments } })
}

/// The tool result's text payload, parsed as JSON.
fn call_text(resp: &serde_json::Value) -> serde_json::Value {
    let text = call_raw_text(resp);
    serde_json::from_str(text).expect("tool json")
}

/// The tool result's raw text payload (an error message, or JSON text).
fn call_raw_text(resp: &serde_json::Value) -> &str {
    resp["result"]["content"][0]["text"].as_str().expect("tool text")
}

#[tokio::test]
async fn mcp_smoke_job_plumbing_over_http() {
    let state = job_state();
    // The allowlist gates tools/list and tools/call (contract §12):
    // this test drives all 107 tools, so it enables every group first.
    // The default-allowlist behaviour is covered by
    // `mcp_smoke_allowlist_default_over_http` below.
    let allowlist_dir = allowlist_scratch_dir(
        "all",
        &ALLOWLIST_GROUPS.iter().map(|g| g.id).collect::<Vec<_>>(),
    );
    state.lock().dir = Some(allowlist_dir.clone());
    // The fixture project is the open, front project: the calls below
    // that omit project_id (create_table, delete_node) resolve to it.
    // A real publish would set this; the in-process server has no
    // frontend to do so, so without it those calls fail with
    // "No project is open" instead of the validation error under test.
    state.lock().last_published = Some("project-1".to_string());
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let job = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    let cancel = CancellationToken::new();
    let router = mcp_router(state.clone(), cancel.child_token());
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.expect("bind");
    let port = listener.local_addr().expect("addr").port();
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    let url = format!("http://127.0.0.1:{port}{MCP_PATH}");
    let client = reqwest::Client::new();

    let (init, session) = mcp_post(
        &client,
        &url,
        None,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": { "protocolVersion": "2025-11-25", "capabilities": {},
                            "clientInfo": { "name": "l0-smoke", "version": "0" } } }),
    )
    .await;
    assert_eq!(init["result"]["protocolVersion"], "2025-11-25");
    let session = session.expect("session id");
    let (notif, _) =
        mcp_post(&client, &url, Some(&session), json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }))
            .await;
    assert!(notif.get("result").is_none() || notif["result"].is_null(), "notification gets no result: {notif}");

    let (list, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {} }),
    )
    .await;
    let names: Vec<&str> =
        list["result"]["tools"].as_array().expect("tools").iter().filter_map(|t| t["name"].as_str()).collect();
    assert_eq!(
        names.len(),
        107,
        "seven read tools + five read-more tools + three discovery tools + seven project tools + four tab tools + twelve table tools + fifteen analysis tools (incl. three job tools) + twenty-seven graph/figure/info-sheet/drawing/floating-note/layout tools + seven export tools + nine cloud tools + two destructive tools + nine flow tools: {names:?}"
    );
    assert!(names.contains(&"titer_list_backups"), "titer_list_backups missing from tools/list: {names:?}");
    assert!(names.contains(&"titer_repoint_analysis"), "titer_repoint_analysis missing from tools/list: {names:?}");
    for name in ["titer_read_job", "titer_list_jobs", "titer_cancel_job"] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in ["titer_read_figure", "titer_read_info_sheet", "titer_read_activity", "titer_send_feedback"] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in [
        "titer_create_project",
        "titer_open_project",
        "titer_save_project",
        "titer_import_prism",
        "titer_import_data_file",
        "titer_import_fcs",
        "titer_apply_flow_compensation",
        "titer_transform_flow_parameter",
        "titer_flow_population_stats",
        "titer_create_flow_gate",
        "titer_list_flow_gates",
        "titer_apply_flow_gates",
        "titer_export_flow_workspace",
        "titer_export_flow_fcs",
        "titer_merge_project",
        "titer_close_project",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in [
        "titer_create_table",
        "titer_write_table",
        "titer_edit_table",
        "titer_convert_to_nested",
        "titer_convert_nested_import",
        "titer_freeze_table",
        "titer_duplicate_table_family",
        "titer_rename_node",
        "titer_delete_node",
        "titer_reorder_nodes",
        "titer_undo",
        "titer_redo",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in ["titer_run_analysis", "titer_rerun_analysis", "titer_freeze_analysis", "titer_clone_analysis"] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in ["titer_list_plugin_analyses", "titer_run_plugin_analysis"] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in [
        "titer_clone_figure",
        "titer_freeze_graph",
        "titer_freeze_figure",
        "titer_add_drawing_object",
        "titer_update_drawing_object",
        "titer_delete_drawing_object",
        "titer_arrange_drawing_objects",
        "titer_read_floating_notes",
        "titer_add_floating_note",
        "titer_update_floating_note",
        "titer_delete_floating_note",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in [
        "titer_list_layouts",
        "titer_save_layout",
        "titer_apply_layout",
        "titer_rename_layout",
        "titer_update_layout",
        "titer_delete_layout",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in ["titer_get_analysis_params", "titer_search", "titer_project_summary"] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in [
        "titer_cloud_status",
        "titer_cloud_list",
        "titer_cloud_download",
        "titer_cloud_upload",
        "titer_cloud_upload_new",
        "titer_cloud_create_folder",
        "titer_cloud_move",
        "titer_cloud_metadata",
        "titer_cloud_revisions",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in [
        "titer_build_graph",
        "titer_update_graph",
        "titer_clone_graph",
        "titer_unify_graphs",
        "titer_create_figure",
        "titer_update_figure",
        "titer_create_info_sheet",
        "titer_update_info_sheet",
        "titer_list_regenerable_graphs",
        "titer_regenerate_graphs",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    for name in [
        "titer_simulate_data",
        "titer_sample_size_power",
        "titer_recommend_tests",
        "titer_apply_method",
        "titer_apply_wand",
        "titer_run_script",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
    assert!(names.contains(&"titer_export_graph"), "titer_export_graph missing from tools/list: {names:?}");
    for name in [
        "titer_export_figure",
        "titer_export_office",
        "titer_export_table_data",
        "titer_export_all_graphs",
        "titer_copy_graph_image",
        "titer_copy_table",
    ] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }

    // create (via enqueue_job above) → read → list → cancel → read.
    let (read, _) =
        mcp_post(&client, &url, Some(&session), tools_call(3, "titer_read_job", json!({ "job_id": job.job_id })))
            .await;
    assert_eq!(call_text(&read)["status"], "queued");
    // Tool outputs never echo the args (they can hold whole tables).
    assert!(call_text(&read).get("args").is_none());
    let (listed, _) = mcp_post(&client, &url, Some(&session), tools_call(4, "titer_list_jobs", json!({}))).await;
    let jobs = call_text(&listed)["jobs"].as_array().expect("jobs").clone();
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0]["job_id"], job.job_id);
    let (cancelled, _) =
        mcp_post(&client, &url, Some(&session), tools_call(5, "titer_cancel_job", json!({ "job_id": job.job_id })))
            .await;
    assert_eq!(call_text(&cancelled)["status"], "cancelled");
    let (read2, _) =
        mcp_post(&client, &url, Some(&session), tools_call(6, "titer_read_job", json!({ "job_id": job.job_id })))
            .await;
    assert_eq!(call_text(&read2)["status"], "cancelled");

    // ── L2: the five project/document tools ──────────────────────────
    // The in-process server has no Tauri app, so the window-making tools
    // fail plainly there; the job tools are driven with a completer task
    // standing in for the frontend dispatcher (take + complete).

    // create: no app handle in-process → a plain error, not a panic.
    let (created, _) =
        mcp_post(&client, &url, Some(&session), tools_call(7, "titer_create_project", json!({}))).await;
    assert_eq!(created["result"]["isError"], true);
    assert!(
        call_raw_text(&created).contains("aren't available"),
        "create without an app: {}",
        call_raw_text(&created)
    );

    // save: the tool enqueues `save-project` and waits; the completer
    // stands in for the frontend dispatcher (take + complete with the
    // save's result), which the tool returns as its output.
    let saver = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in saver.take_jobs("project-1") {
            let _ = saver.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "file_path": "/tmp/Dose.hlx", "format": "hlx", "revision": 7, "write_report": null })),
                None,
                None,
            );
        }
    });
    let (saved, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(8, "titer_save_project", json!({ "project_id": "project-1" })),
    )
    .await;
    assert_eq!(call_text(&saved)["file_path"], "/tmp/Dose.hlx");
    assert_eq!(call_text(&saved)["format"], "hlx");
    assert_eq!(call_text(&saved)["revision"], 7);
    // The tool passes the job's result through: an .hlx save carries
    // no writer report (Mansi P0 #6 — write_report is null, not absent).
    assert!(call_text(&saved)["write_report"].is_null());

    // close, no `save`, on a dirty project: the job answers
    // needs_confirm, and the tool returns it — no window is touched.
    let closer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in closer.take_jobs("project-1") {
            let _ = closer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "closed": false, "needs_confirm": true, "warning": "unsaved changes" })),
                None,
                None,
            );
        }
    });
    let (close_asked, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(9, "titer_close_project", json!({ "project_id": "project-1" })),
    )
    .await;
    assert_eq!(call_text(&close_asked)["needs_confirm"], true);
    assert_eq!(call_text(&close_asked)["warning"], "unsaved changes");

    // open: a missing file fails before any window opens; a URL is refused.
    let (open_missing, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(10, "titer_open_project", json!({ "path": "/tmp/no-such-project.hlx" })),
    )
    .await;
    assert_eq!(open_missing["result"]["isError"], true);
    assert!(call_raw_text(&open_missing).contains("No file at"), "open missing: {}", call_raw_text(&open_missing));
    let (open_url, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(11, "titer_open_project", json!({ "path": "https://example.com/Dose.hlx" })),
    )
    .await;
    assert_eq!(open_url["result"]["isError"], true);
    assert!(call_raw_text(&open_url).contains("not a local file path"), "open url: {}", call_raw_text(&open_url));

    // import: a Titer file is not a Prism file. save: an unknown format
    // is refused before anything is enqueued, and so is a closed project.
    let (import_hlx, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(12, "titer_import_prism", json!({ "path": "/tmp/Dose.hlx" })),
    )
    .await;
    assert_eq!(import_hlx["result"]["isError"], true);
    assert!(call_raw_text(&import_hlx).contains("not a Prism file"), "import hlx: {}", call_raw_text(&import_hlx));

    // import-data-file (seq 155 MCP coverage): a Titer file is not a
    // data file, a URL is refused, and a missing file fails before
    // anything is enqueued.
    let (import_hlx_data, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(100, "titer_import_data_file", json!({ "path": "/tmp/Dose.hlx" })),
    )
    .await;
    assert_eq!(import_hlx_data["result"]["isError"], true);
    assert!(
        call_raw_text(&import_hlx_data).contains("not a data file"),
        "import-data-file hlx: {}",
        call_raw_text(&import_hlx_data)
    );
    let (import_url_data, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(101, "titer_import_data_file", json!({ "path": "https://example.com/Dose.csv" })),
    )
    .await;
    assert_eq!(import_url_data["result"]["isError"], true);
    assert!(
        call_raw_text(&import_url_data).contains("not a local file path"),
        "import-data-file url: {}",
        call_raw_text(&import_url_data)
    );
    let (import_missing_data, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(102, "titer_import_data_file", json!({ "path": "/tmp/no-such-dose.csv" })),
    )
    .await;
    assert_eq!(import_missing_data["result"]["isError"], true);
    assert!(
        call_raw_text(&import_missing_data).contains("No file at"),
        "import-data-file missing: {}",
        call_raw_text(&import_missing_data)
    );
    let (import_bad_name, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(103, "titer_import_data_file", json!({ "path": "/tmp/Dose.csv", "name": "  " })),
    )
    .await;
    assert_eq!(import_bad_name["result"]["isError"], true);
    assert!(
        call_raw_text(&import_bad_name).contains("must not be empty"),
        "import-data-file blank name: {}",
        call_raw_text(&import_bad_name)
    );
    // import-data-file round trip, with the frontend simulated in-test:
    // the completer stands in for the dispatcher (take + complete with
    // the import's result), which the tool returns as its output.
    let importer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in importer.take_jobs("project-1") {
            assert_eq!(job.action, "import-data-file");
            let _ = importer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "table_id": "table_abc", "name": "Dose 1", "table_type": "Column", "rows": 2, "data_columns": 2, "notes": ["The first row was read as column names."] })),
                None,
                None,
            );
        }
    });
    // The file must exist for the tool to enqueue the job — write a
    // small CSV in the scratch dir the test owns.
    std::fs::write("/tmp/titer-mcp-import-data.csv", "Sample,Control\nS1,1.5\nS2,1.7\n").expect("csv fixture");
    let (imported, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(104, "titer_import_data_file", json!({ "path": "/tmp/titer-mcp-import-data.csv" })),
    )
    .await;
    assert_eq!(call_text(&imported)["table_id"], "table_abc");
    assert_eq!(call_text(&imported)["name"], "Dose 1");
    assert_eq!(call_text(&imported)["rows"], 2);
    assert_eq!(call_text(&imported)["data_columns"], 2);
    let _ = std::fs::remove_file("/tmp/titer-mcp-import-data.csv");
    // import-fcs (seq 443): a missing file fails before anything is
    // enqueued; a blank name is refused; the round trip, with the
    // frontend simulated in-test, returns the import summary.
    let (import_fcs_missing, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(105, "titer_import_fcs", json!({ "path": "/tmp/no-such-sample.fcs" })),
    )
    .await;
    assert_eq!(import_fcs_missing["result"]["isError"], true);
    assert!(
        call_raw_text(&import_fcs_missing).contains("No file at"),
        "import-fcs missing: {}",
        call_raw_text(&import_fcs_missing)
    );
    std::fs::copy("../tests/testdata/fcs/f1c-f32-3.2.fcs", "/tmp/titer-mcp-import.fcs").expect("fcs fixture");
    let (import_fcs_bad_name, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(106, "titer_import_fcs", json!({ "path": "/tmp/titer-mcp-import.fcs", "name": "  " })),
    )
    .await;
    assert_eq!(import_fcs_bad_name["result"]["isError"], true);
    assert!(
        call_raw_text(&import_fcs_bad_name).contains("must not be empty"),
        "import-fcs blank name: {}",
        call_raw_text(&import_fcs_bad_name)
    );
    let importer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in importer.take_jobs("project-1") {
            assert_eq!(job.action, "import-fcs");
            let _ = importer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "sample_id": "fcs-f1c-f32-3-2", "name": "f1c-f32-3.2", "source_path": "/tmp/titer-mcp-import.fcs", "version": "FCS3.2", "event_count": 4, "parameters": ["FSC-A", "SSC-A"], "datasets": [{ "index": 0, "parameters": 2, "events": 4 }], "has_spillover": false, "normalisations": [], "warnings": [] })),
                None,
                None,
            );
        }
    });
    let (imported_fcs, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(107, "titer_import_fcs", json!({ "path": "/tmp/titer-mcp-import.fcs" })),
    )
    .await;
    assert_eq!(call_text(&imported_fcs)["sample_id"], "fcs-f1c-f32-3-2");
    assert_eq!(call_text(&imported_fcs)["event_count"], 4);
    assert_eq!(call_text(&imported_fcs)["version"], "FCS3.2");
    let _ = std::fs::remove_file("/tmp/titer-mcp-import.fcs");
    // import-fcs dataset (seq 426 slice 1): a $NEXTDATA file's second
    // dataset is requested by index; the job carries the dataset
    // through to the frontend, which imports it as its own sample.
    std::fs::copy("../tests/testdata/fcs/f1c-multi-dataset.fcs", "/tmp/titer-mcp-import-ds.fcs").expect("multi-dataset fixture");
    let importer_ds = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in importer_ds.take_jobs("project-1") {
            assert_eq!(job.action, "import-fcs");
            assert_eq!(job.args["dataset"], 1, "the import-fcs job must carry the requested dataset");
            let _ = importer_ds.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "sample_id": "fcs-f1c-multi-dataset-ds2", "name": "f1c-multi-dataset", "source_path": "/tmp/titer-mcp-import-ds.fcs", "version": "FCS3.0", "dataset": 1, "event_count": 3, "parameters": ["FSC-A", "SSC-A"], "datasets": [{ "index": 0, "parameters": 3, "events": 4 }, { "index": 1, "parameters": 2, "events": 3 }], "has_spillover": false, "normalisations": [], "warnings": [] })),
                None,
                None,
            );
        }
    });
    let (imported_ds, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(108, "titer_import_fcs", json!({ "path": "/tmp/titer-mcp-import-ds.fcs", "dataset": 1 })),
    )
    .await;
    assert_eq!(call_text(&imported_ds)["sample_id"], "fcs-f1c-multi-dataset-ds2");
    assert_eq!(call_text(&imported_ds)["dataset"], 1);
    assert_eq!(call_text(&imported_ds)["event_count"], 3);
    let _ = std::fs::remove_file("/tmp/titer-mcp-import-ds.fcs");
    // BUG-REPORT #125: `titer_import_fcs` refuses URLs outright — the
    // path is never fetched, never enqueued. Pre-fix FAIL: a URL falls
    // through to the generic "No file at" refusal.
    let (import_fcs_url, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(200, "titer_import_fcs", json!({ "path": "https://example.com/sample.fcs" })),
    )
    .await;
    assert_eq!(import_fcs_url["result"]["isError"], true);
    assert!(
        call_raw_text(&import_fcs_url).contains("not a local file path"),
        "import-fcs url: {}",
        call_raw_text(&import_fcs_url)
    );
    // apply-flow-compensation (seq 447): a blank sample id is refused;
    // an unknown source is refused; the round trip, with the frontend
    // simulated in-test, returns the apply summary.
    let (apply_blank_id, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(108, "titer_apply_flow_compensation", json!({ "sample_id": "  " })),
    )
    .await;
    assert_eq!(apply_blank_id["result"]["isError"], true);
    assert!(
        call_raw_text(&apply_blank_id).contains("must not be empty"),
        "apply blank sample id: {}",
        call_raw_text(&apply_blank_id)
    );
    let (apply_bad_source, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(109, "titer_apply_flow_compensation", json!({ "sample_id": "s1", "source": "nope" })),
    )
    .await;
    assert_eq!(apply_bad_source["result"]["isError"], true);
    assert!(
        call_raw_text(&apply_bad_source).contains("must be \"file\", \"csv\" or \"manual\""),
        "apply bad source: {}",
        call_raw_text(&apply_bad_source)
    );
    let applier = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in applier.take_jobs("project-1") {
            assert_eq!(job.action, "apply-flow-compensation");
            let _ = applier.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "sample_id": "spill", "fluorochromes": ["FL1-A", "FL2-A", "FL3-A"], "source": "file", "applied": true, "event_count": 4, "parameters_compensated": 3 })),
                None,
                None,
            );
        }
    });
    let (applied, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(110, "titer_apply_flow_compensation", json!({ "sample_id": "spill" })),
    )
    .await;
    assert_eq!(call_text(&applied)["sample_id"], "spill");
    assert_eq!(call_text(&applied)["applied"], true);
    assert_eq!(call_text(&applied)["parameters_compensated"], 3);
    // transform-flow-parameter (seq 448): a missing sample_id fails
    // in the schema (before anything is enqueued); params that are
    // not an object are refused; the round trip, with the frontend
    // simulated in-test, returns the before/after stats.
    let (transform_missing_id, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(114, "titer_transform_flow_parameter", json!({ "parameter": "FL1-A", "kind": "logicle" })),
    )
    .await;
    assert_eq!(transform_missing_id["result"]["isError"], true);
    assert!(
        call_raw_text(&transform_missing_id).contains("sample_id"),
        "transform missing sample_id: {}",
        call_raw_text(&transform_missing_id)
    );
    let (transform_bad_params, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            115,
            "titer_transform_flow_parameter",
            json!({ "sample_id": "fcs-f1c-f32-3-2", "parameter": "FL1-A", "kind": "logicle", "params": "logicle" }),
        ),
    )
    .await;
    assert_eq!(transform_bad_params["result"]["isError"], true);
    assert!(
        call_raw_text(&transform_bad_params).contains("must be an object"),
        "transform bad params: {}",
        call_raw_text(&transform_bad_params)
    );
    let transformer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in transformer.take_jobs("project-1") {
            assert_eq!(job.action, "transform-flow-parameter");
            let _ = transformer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "sample_id": "fcs-f1c-f32-3-2", "parameter": "FL1-A", "kind": "logicle", "params": { "T": 262144, "W": 0.5, "M": 4.5, "A": 0, "base": 10, "floor": 0 }, "event_count": 4, "before": { "name": "FL1-A", "count": 4, "min": 20.0, "max": 80.0, "mean": 50.0 }, "after": { "name": "FL1-A", "count": 4, "min": 0.13342976362744202, "max": 0.1953420268655396, "mean": 0.16498544569922063 } })),
                None,
                None,
            );
        }
    });
    // flow-population-stats (seq 449): a blank sample id and a blank
    // name are refused; the round trip, with the frontend simulated
    // in-test, returns the stats table id and per-population counts.
    let (pop_stats_bad_id, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(111, "titer_flow_population_stats", json!({ "sample_id": "  " })),
    )
    .await;
    assert_eq!(pop_stats_bad_id["result"]["isError"], true);
    assert!(
        call_raw_text(&pop_stats_bad_id).contains("must not be empty"),
        "population-stats blank sample id: {}",
        call_raw_text(&pop_stats_bad_id)
    );
    let (pop_stats_bad_name, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(112, "titer_flow_population_stats", json!({ "sample_id": "flow-fixture-1", "name": "  " })),
    )
    .await;
    assert_eq!(pop_stats_bad_name["result"]["isError"], true);
    assert!(
        call_raw_text(&pop_stats_bad_name).contains("must not be empty"),
        "population-stats blank name: {}",
        call_raw_text(&pop_stats_bad_name)
    );
    let (transformed, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            116,
            "titer_transform_flow_parameter",
            json!({ "sample_id": "fcs-f1c-f32-3-2", "parameter": "FL1-A", "kind": "logicle" }),
        ),
    )
    .await;
    assert_eq!(call_text(&transformed)["sample_id"], "fcs-f1c-f32-3-2");
    assert_eq!(call_text(&transformed)["parameter"], "FL1-A");
    assert_eq!(call_text(&transformed)["kind"], "logicle");
    assert_eq!(call_text(&transformed)["event_count"], 4);
    assert_eq!(call_text(&transformed)["before"]["max"], 80.0);
    assert_eq!(call_text(&transformed)["after"]["max"], 0.1953420268655396);
    // The completer is spawned immediately before its own call, like
    // every other round trip in this test: it used to be spawned
    // before the transform round trip above, whose own 300 ms wait
    // consumed the completer's single-shot window, so it fired before
    // the pop-stats job existed and the job was never completed.
    let stats_runner = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in stats_runner.take_jobs("project-1") {
            assert_eq!(job.action, "flow-population-stats");
            let _ = stats_runner.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "sample_id": "flow-fixture-1", "table_id": "stats-table-1", "name": "Fixture population stats", "populations": [{ "id": "root", "name": "All events", "count": 20000, "pct_parent": 100.0, "pct_grandparent": 100.0, "pct_total": 100.0 }, { "id": "cd4pos", "name": "CD4+", "count": 6000, "pct_parent": 30.0, "pct_grandparent": 30.0, "pct_total": 30.0 }], "rows": 2 })),
                None,
                None,
            );
        }
    });
    let (pop_stats, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(113, "titer_flow_population_stats", json!({ "sample_id": "flow-fixture-1" })),
    )
    .await;
    assert_eq!(call_text(&pop_stats)["table_id"], "stats-table-1");
    assert_eq!(call_text(&pop_stats)["rows"], 2);
    assert_eq!(call_text(&pop_stats)["populations"].as_array().map(|a| a.len()), Some(2));
    // export-flow-workspace (F3-wsp): a blank path is refused; the
    // round trip, with the frontend simulated in-test, returns the
    // written path and per-sample stats flags.
    let (wsp_bad_path, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(117, "titer_export_flow_workspace", json!({ "path": "  " })),
    )
    .await;
    assert_eq!(wsp_bad_path["result"]["isError"], true);
    assert!(
        call_raw_text(&wsp_bad_path).contains("must not be empty"),
        "export-flow-workspace blank path: {}",
        call_raw_text(&wsp_bad_path)
    );
    let wsp_runner = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in wsp_runner.take_jobs("project-1") {
            assert_eq!(job.action, "export-flow-workspace");
            let _ = wsp_runner.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "path": "/tmp/flow-pin.wsp", "group_name": "All Samples", "samples": [{ "sample_id": "flow-fixture-1", "name": "Fixture", "populations": 5, "stats_included": true }], "warnings": [], "bytes": 1234 })),
                None,
                None,
            );
        }
    });
    let (wsp, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            118,
            "titer_export_flow_workspace",
            json!({ "sample_ids": ["flow-fixture-1"], "path": "/tmp/flow-pin.wsp" }),
        ),
    )
    .await;
    assert_eq!(call_text(&wsp)["path"], "/tmp/flow-pin.wsp");
    assert_eq!(call_text(&wsp)["samples"].as_array().map(|a| a.len()), Some(1));
    assert_eq!(call_text(&wsp)["samples"][0]["stats_included"], true);
    // export-flow-fcs (seq 635): a blank path is refused; the round
    // trip, with the frontend simulated in-test, returns the written
    // path and the gated / total event counts.
    let (fcs_bad_path, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(119, "titer_export_flow_fcs", json!({ "sample_id": "flow-fixture-1", "path": "  " })),
    )
    .await;
    assert_eq!(fcs_bad_path["result"]["isError"], true);
    assert!(
        call_raw_text(&fcs_bad_path).contains("must not be empty"),
        "export-flow-fcs blank path: {}",
        call_raw_text(&fcs_bad_path)
    );
    let fcs_runner = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in fcs_runner.take_jobs("project-1") {
            assert_eq!(job.action, "export-flow-fcs");
            let _ = fcs_runner.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "sample_id": "flow-fixture-1", "population_id": "cd4-hi", "population_name": "CD4 hi", "event_count": 2, "total_events": 4, "parameters": ["FSC-A", "SSC-A", "CD4"], "spillover": "preserved", "path": "/tmp/flow-pin-cd4-hi.fcs", "bytes": 1234 })),
                None,
                None,
            );
        }
    });
    let (fcs, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            120,
            "titer_export_flow_fcs",
            json!({ "sample_id": "flow-fixture-1", "population_id": "cd4-hi", "path": "/tmp/flow-pin-cd4-hi.fcs" }),
        ),
    )
    .await;
    assert_eq!(call_text(&fcs)["path"], "/tmp/flow-pin-cd4-hi.fcs");
    assert_eq!(call_text(&fcs)["event_count"], 2);
    assert_eq!(call_text(&fcs)["total_events"], 4);
    assert_eq!(call_text(&fcs)["spillover"], "preserved");
    let (save_bad_format, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(13, "titer_save_project", json!({ "project_id": "project-1", "format": "txt" })),
    )
    .await;
    assert_eq!(save_bad_format["result"]["isError"], true);
    assert!(
        call_raw_text(&save_bad_format).contains("Unknown save format"),
        "save bad format: {}",
        call_raw_text(&save_bad_format)
    );
    let (save_gone, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(14, "titer_save_project", json!({ "project_id": "project-9" })),
    )
    .await;
    assert_eq!(save_gone["result"]["isError"], true);
    assert!(
        call_raw_text(&save_gone).contains("No open project"),
        "save closed project: {}",
        call_raw_text(&save_gone)
    );

    // merge: a missing file and a URL are refused before anything is
    // enqueued — the same guards as open, on the merge path.
    let (merge_missing, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(100, "titer_merge_project", json!({ "path": "/tmp/no-such-project.hlx" })),
    )
    .await;
    assert_eq!(merge_missing["result"]["isError"], true);
    assert!(call_raw_text(&merge_missing).contains("No file at"), "merge missing: {}", call_raw_text(&merge_missing));
    let (merge_url, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(101, "titer_merge_project", json!({ "path": "https://example.com/Dose.hlx" })),
    )
    .await;
    assert_eq!(merge_url["result"]["isError"], true);
    assert!(call_raw_text(&merge_url).contains("not a local file path"), "merge url: {}", call_raw_text(&merge_url));

    // ── L3: table-tool validation errors + a create round trip ──
    // L3 validation errors stay plain-language tool errors (isError),
    // never protocol errors.
    let (bad_type, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(15, "titer_create_table", json!({ "table_type": "nope" })),
    )
    .await;
    assert_eq!(bad_type["result"]["isError"], true);
    assert!(call_raw_text(&bad_type).contains("No table type"), "{}", bad_type);
    let (bad_node, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(16, "titer_delete_node", json!({ "node_id": "nope" })),
    )
    .await;
    assert_eq!(bad_node["result"]["isError"], true);
    assert!(call_raw_text(&bad_node).contains("No node"), "{}", bad_node);
    // A table tool's round trip, with the frontend simulated in-test:
    // the tools/call blocks awaiting completion; this test takes the
    // job (the dispatcher's claim path) and completes it, and the call
    // returns the completion's result — the same path the live
    // dispatcher drives, minus the Tauri event transport.
    let create_fut = {
        let client = client.clone();
        let url = url.clone();
        let session = session.clone();
        tokio::spawn(async move {
            mcp_post(&client, &url, Some(&session), tools_call(17, "titer_create_table", json!({ "table_type": "xy" })))
                .await
        })
    };
    let mut taken: Vec<Job> = Vec::new();
    for _ in 0..100 {
        taken = state.take_jobs("project-1");
        if !taken.is_empty() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert_eq!(taken.len(), 1, "one create-table job taken");
    assert_eq!(taken[0].action, "create-table");
    assert_eq!(taken[0].args["table_type"], "xy");
    let canned = json!({
        "project_id": "project-1", "table_id": "table_new", "name": "Table 1",
        "table_type": "XY", "rows": 0, "data_columns": 16,
    });
    state
        .complete_job(
            "project-1",
            &taken[0].job_id,
            JobStatus::Done,
            Some(canned.clone()),
            None,
            Some(json!({ "table_id": "table_new" })),
        )
        .expect("complete");
    let (created, _) = create_fut.await.expect("call task");
    assert_eq!(call_text(&created), canned);
    // The completion's `created` landed on the job for titer_read_job.
    let (read_created, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(18, "titer_read_job", json!({ "job_id": taken[0].job_id })),
    )
    .await;
    assert_eq!(call_text(&read_created)["status"], "done");
    assert_eq!(call_text(&read_created)["created"]["table_id"], "table_new");
    // ── L4: run-analysis + freeze-analysis ───────────────────────────
    // The completer stands in for the frontend dispatcher: it claims
    // each job and completes it the way the dispatcher would
    // (create-analysis with the new node's id, run-analysis with the
    // AnalysisResult, freeze-analysis with the frozen flag).

    // run: create first — the tool awaits the create job, so the
    // completer answers it, then the tool returns the run's job_id.
    let creator = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in creator.take_jobs("project-1") {
            if job.action != "create-analysis" {
                continue;
            }
            let _ = creator.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "analysis_id": "a9", "analysis_type": "anova", "table_id": "t1" })),
                None,
                Some(json!({ "analysis_id": "a9", "analysis_type": "anova" })),
            );
        }
    });
    let (run, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            19,
            "titer_run_analysis",
            json!({ "project_id": "project-1", "table_id": "t1", "analysis_type": "anova", "params": { "posthoc": "tukey" } }),
        ),
    )
    .await;
    let run_out = call_text(&run);
    assert_eq!(run_out["status"], "queued");
    assert_eq!(run_out["analysis_id"], "a9");
    assert_eq!(run_out["project_id"], "project-1");
    let run_job_id = run_out["job_id"].as_str().expect("job id").to_string();

    // The run job completes (the dispatcher publishes the result as it
    // does — here the publish is simulated by inserting the outcome the
    // way `mcp_publish_result` would — and the snapshot gains the new
    // node, as the frontend's snapshot publisher would report it).
    let outcome = json!({ "testType": "anova", "stats": [], "groups": [], "notes": "F = 4.2" });
    let runner = state.clone();
    let outcome_for_task = outcome.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in runner.take_jobs("project-1") {
            if job.action != "run-analysis" {
                continue;
            }
            let _ = runner.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(outcome_for_task.clone()),
                None,
                Some(json!({ "analysis_id": "a9" })),
            );
            runner.lock().results.insert(("project-1".to_string(), "a9".to_string()), outcome_for_task.clone());
        }
    });
    tokio::time::sleep(Duration::from_millis(800)).await;
    let (read_run, _) =
        mcp_post(&client, &url, Some(&session), tools_call(20, "titer_read_job", json!({ "job_id": run_job_id })))
            .await;
    assert_eq!(call_text(&read_run)["status"], "done");
    assert_eq!(call_text(&read_run)["result"]["notes"], "F = 4.2");
    // The completed run carries its analysis type in the job list, and
    // the published result is served by titer_read_results too.
    state.lock().snapshots.get_mut("project-1").and_then(|snap| {
        snap.get_mut("nodes").and_then(|n| n.as_object_mut()).map(|nodes| {
            nodes.insert(
                "a9".to_string(),
                json!({ "id": "a9", "type": "analysis", "name": "One-way ANOVA", "parentId": "t1", "analysisType": "anova" }),
            );
        })
    });
    let (listed2, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(21, "titer_list_jobs", json!({ "project_id": "project-1" })),
    )
    .await;
    let run_listed = call_text(&listed2)["jobs"]
        .as_array()
        .expect("jobs")
        .iter()
        .find(|j| j["job_id"] == run_job_id)
        .expect("run job listed")
        .clone();
    assert_eq!(run_listed["status"], "done");
    assert_eq!(run_listed["analysis_type"], "anova");
    let (results, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(22, "titer_read_results", json!({ "project_id": "project-1", "analysis_id": "a9" })),
    )
    .await;
    assert_eq!(call_text(&results)["status"], "computed");
    assert_eq!(call_text(&results)["result"]["notes"], "F = 4.2");

    // freeze: the completer answers the freeze-analysis job; the tool
    // returns the flag.
    let freezer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in freezer.take_jobs("project-1") {
            if job.action != "freeze-analysis" {
                continue;
            }
            let _ = freezer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "analysis_id": "a1", "frozen": true })),
                None,
                Some(json!({ "analysis_id": "a1" })),
            );
        }
    });
    let (frozen, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            23,
            "titer_freeze_analysis",
            json!({ "project_id": "project-1", "analysis_id": "a1", "frozen": true }),
        ),
    )
    .await;
    assert_eq!(call_text(&frozen)["frozen"], true);
    assert_eq!(call_text(&frozen)["analysis_id"], "a1");
    assert_eq!(call_text(&frozen)["project_id"], "project-1");

    // Rejections: a wizard value, an unknown type, a missing table, a
    // table that is not a table, non-object params, and freezing an
    // unknown analysis — all plain errors before anything is enqueued.
    let (wizard, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            24,
            "titer_run_analysis",
            json!({ "project_id": "project-1", "table_id": "t1", "analysis_type": "compare-many-groups" }),
        ),
    )
    .await;
    assert_eq!(wizard["result"]["isError"], true);
    assert!(call_raw_text(&wizard).contains("concrete type"), "wizard: {}", call_raw_text(&wizard));
    let (unknown, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            25,
            "titer_run_analysis",
            json!({ "project_id": "project-1", "table_id": "t1", "analysis_type": "no-such-test" }),
        ),
    )
    .await;
    assert_eq!(unknown["result"]["isError"], true);
    assert!(call_raw_text(&unknown).contains("Unknown analysis type"), "unknown type: {}", call_raw_text(&unknown));
    let (no_table, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            26,
            "titer_run_analysis",
            json!({ "project_id": "project-1", "table_id": "t9", "analysis_type": "anova" }),
        ),
    )
    .await;
    assert_eq!(no_table["result"]["isError"], true);
    assert!(call_raw_text(&no_table).contains("No node with id"), "no table: {}", call_raw_text(&no_table));
    let (not_table, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            27,
            "titer_run_analysis",
            json!({ "project_id": "project-1", "table_id": "a1", "analysis_type": "anova" }),
        ),
    )
    .await;
    assert_eq!(not_table["result"]["isError"], true);
    assert!(call_raw_text(&not_table).contains("not a table"), "not a table: {}", call_raw_text(&not_table));
    let (bad_params, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            28,
            "titer_run_analysis",
            json!({ "project_id": "project-1", "table_id": "t1", "analysis_type": "anova", "params": "tukey" }),
        ),
    )
    .await;
    assert_eq!(bad_params["result"]["isError"], true);
    assert!(call_raw_text(&bad_params).contains("must be an object"), "bad params: {}", call_raw_text(&bad_params));
    let (freeze_gone, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            29,
            "titer_freeze_analysis",
            json!({ "project_id": "project-1", "analysis_id": "a99", "frozen": true }),
        ),
    )
    .await;
    assert_eq!(freeze_gone["result"]["isError"], true);
    assert!(
        call_raw_text(&freeze_gone).contains("No node with id"),
        "freeze unknown: {}",
        call_raw_text(&freeze_gone)
    );

    // freeze-graph (seq 237): the completer answers the freeze-graph
    // job; the tool returns the flag. Freezing an unknown graph is a
    // plain error before anything is enqueued.
    let graph_freezer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in graph_freezer.take_jobs("project-1") {
            if job.action != "freeze-graph" {
                continue;
            }
            let _ = graph_freezer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "graph_id": "g1", "frozen": true })),
                None,
                Some(json!({ "graph_id": "g1" })),
            );
        }
    });
    let (graph_frozen, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            30,
            "titer_freeze_graph",
            json!({ "project_id": "project-1", "graph_id": "g1", "frozen": true }),
        ),
    )
    .await;
    assert_eq!(call_text(&graph_frozen)["frozen"], true);
    assert_eq!(call_text(&graph_frozen)["graph_id"], "g1");
    assert_eq!(call_text(&graph_frozen)["project_id"], "project-1");
    let (graph_gone, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            31,
            "titer_freeze_graph",
            json!({ "project_id": "project-1", "graph_id": "g9", "frozen": true }),
        ),
    )
    .await;
    assert_eq!(graph_gone["result"]["isError"], true);
    assert!(
        call_raw_text(&graph_gone).contains("No node with id"),
        "freeze-graph unknown: {}",
        call_raw_text(&graph_gone)
    );

    // A create job that fails (the frontend's param validation, e.g.)
    // surfaces its error as the tool's error — no run is enqueued.
    let failer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in failer.take_jobs("project-1") {
            if job.action != "create-analysis" {
                continue;
            }
            let _ = failer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Error,
                None,
                Some(
                    "Unknown parameter “bogus” for “anova”. “anova” takes: posthoc, equalSd, control, sets.".into(),
                ),
                None,
            );
        }
    });
    let (create_failed, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            30,
            "titer_run_analysis",
            json!({ "project_id": "project-1", "table_id": "t1", "analysis_type": "anova", "params": { "bogus": 1 } }),
        ),
    )
    .await;
    assert_eq!(create_failed["result"]["isError"], true);
    assert!(
        call_raw_text(&create_failed).contains("Unknown parameter"),
        "create failed: {}",
        call_raw_text(&create_failed)
    );
    // ── L5: analysis composites ──────────────────────────────────
    // Each tool's completer stands in for the frontend dispatcher and
    // answers its dispatch job with a canned result; the rejections
    // are Rust-side, before anything is enqueued.

    // simulate: the completer answers the simulate-data job; the tool
    // returns the new table.
    let simulator = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in simulator.take_jobs("project-1") {
            if job.action != "simulate-data" {
                continue;
            }
            let _ = simulator.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "table_id": "t5", "name": "Simulated data 1", "table_type": "Column", "rows": 20, "data_columns": 1 })),
                None,
                Some(json!({ "table_id": "t5" })),
            );
        }
    });
    let (simulated, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            31,
            "titer_simulate_data",
            json!({ "project_id": "project-1", "table_type": "column", "distribution": "gaussian", "n": 20, "datasets": 1, "seed": 42, "mean": 0, "sd": 1 }),
        ),
    )
    .await;
    assert_eq!(call_text(&simulated)["table_id"], "t5");
    assert_eq!(call_text(&simulated)["name"], "Simulated data 1");
    assert_eq!(call_text(&simulated)["rows"], 20);
    assert_eq!(call_text(&simulated)["data_columns"], 1);

    // Rejections: an unknown distribution, an unknown table type, and
    // a fractional n — all plain errors before anything is enqueued.
    let (bad_dist, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            32,
            "titer_simulate_data",
            json!({ "project_id": "project-1", "table_type": "column", "distribution": "weibull", "n": 20, "datasets": 1, "seed": 42 }),
        ),
    )
    .await;
    assert_eq!(bad_dist["result"]["isError"], true);
    assert!(
        call_raw_text(&bad_dist).contains("Unknown distribution"),
        "bad distribution: {}",
        call_raw_text(&bad_dist)
    );
    let (bad_type, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            33,
            "titer_simulate_data",
            json!({ "project_id": "project-1", "table_type": "survival", "distribution": "gaussian", "n": 20, "datasets": 1, "seed": 42 }),
        ),
    )
    .await;
    assert_eq!(bad_type["result"]["isError"], true);
    assert!(
        call_raw_text(&bad_type).contains("Unknown simulated table type"),
        "bad type: {}",
        call_raw_text(&bad_type)
    );
    let (frac_n, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            34,
            "titer_simulate_data",
            json!({ "project_id": "project-1", "table_type": "column", "distribution": "gaussian", "n": 20.5, "datasets": 1, "seed": 42 }),
        ),
    )
    .await;
    assert_eq!(frac_n["result"]["isError"], true);
    assert!(call_raw_text(&frac_n).contains("whole number"), "fractional n: {}", call_raw_text(&frac_n));

    // apply-method: the completer answers the apply-method job. The
    // method file itself is a temp .pzm on disk (Rust reads it).
    let method_path = std::env::temp_dir().join("titer-l5-smoke-method.pzm");
    std::fs::write(
        &method_path,
        "{\"app\":\"titer\",\"project\":{\"nodes\":{},\"rootOrder\":[],\"childOrder\":{}}}",
    )
    .expect("write smoke method");
    let applier = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in applier.take_jobs("project-1") {
            if job.action != "apply-method" {
                continue;
            }
            let _ = applier.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "table_id": "t1", "created": { "analyses": ["a5"], "graphs": ["g5"] }, "skipped": [], "dropped_links": [] })),
                None,
                Some(json!({ "table_id": "t1" })),
            );
        }
    });
    let (applied, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            35,
            "titer_apply_method",
            json!({ "project_id": "project-1", "table_id": "t1", "path": method_path.to_string_lossy() }),
        ),
    )
    .await;
    assert_eq!(call_text(&applied)["created"]["analyses"][0], "a5");
    assert_eq!(call_text(&applied)["created"]["graphs"][0], "g5");
    assert_eq!(call_text(&applied)["table_id"], "t1");
    let _ = std::fs::remove_file(&method_path);

    // Rejections: a non-.pzm path, a URL, and a missing file.
    let (not_pzm, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            36,
            "titer_apply_method",
            json!({ "project_id": "project-1", "table_id": "t1", "path": "/tmp/Dose.hlx" }),
        ),
    )
    .await;
    assert_eq!(not_pzm["result"]["isError"], true);
    assert!(call_raw_text(&not_pzm).contains("not a .pzm"), "not pzm: {}", call_raw_text(&not_pzm));
    let (method_url, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            37,
            "titer_apply_method",
            json!({ "project_id": "project-1", "table_id": "t1", "path": "https://example.com/Method.pzm" }),
        ),
    )
    .await;
    assert_eq!(method_url["result"]["isError"], true);
    assert!(
        call_raw_text(&method_url).contains("not a local file path"),
        "method url: {}",
        call_raw_text(&method_url)
    );
    let (method_gone, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            38,
            "titer_apply_method",
            json!({ "project_id": "project-1", "table_id": "t1", "path": "/tmp/no-such-method.pzm" }),
        ),
    )
    .await;
    assert_eq!(method_gone["result"]["isError"], true);
    assert!(call_raw_text(&method_gone).contains("No file at"), "method gone: {}", call_raw_text(&method_gone));

    // apply-wand: the completer answers the apply-wand job with the
    // created ids and the Wand report.
    let wander = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in wander.take_jobs("project-1") {
            if job.action != "apply-wand" {
                continue;
            }
            let _ = wander.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "table_id": "t2", "created": { "analyses": ["a6"], "graphs": ["g6"] }, "report": { "exampleName": "Dose", "created": [{ "tableId": "t2", "tableName": "Control", "analyses": 1, "graphs": 1, "notes": [] }], "skipped": [] } })),
                None,
                Some(json!({ "table_id": "t2" })),
            );
        }
    });
    let (wanded, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            39,
            "titer_apply_wand",
            json!({ "project_id": "project-1", "table_id": "t2", "example_table_id": "t1" }),
        ),
    )
    .await;
    assert_eq!(call_text(&wanded)["created"]["analyses"][0], "a6");
    assert_eq!(call_text(&wanded)["created"]["graphs"][0], "g6");
    assert_eq!(call_text(&wanded)["report"]["exampleName"], "Dose");
    assert_eq!(call_text(&wanded)["report"]["created"][0]["tableName"], "Control");

    // Rejection: an example table that isn't a table.
    let (wand_bad, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            40,
            "titer_apply_wand",
            json!({ "project_id": "project-1", "table_id": "t2", "example_table_id": "a1" }),
        ),
    )
    .await;
    assert_eq!(wand_bad["result"]["isError"], true);
    assert!(call_raw_text(&wand_bad).contains("not a table"), "wand bad example: {}", call_raw_text(&wand_bad));

    // run-script: the first call (no confirm) warns and changes
    // nothing; the confirmed call runs, and the completer answers it.
    let (unconfirmed, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            41,
            "titer_run_script",
            json!({ "project_id": "project-1", "script": "GoTo D, 1\nSetYReplicates 3" }),
        ),
    )
    .await;
    assert_eq!(call_text(&unconfirmed)["needs_confirm"], true);
    assert!(
        call_raw_text(&unconfirmed).contains("replaces the current project's content"),
        "script warning: {}",
        call_raw_text(&unconfirmed)
    );
    let scripter = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in scripter.take_jobs("project-1") {
            if job.action != "run-script" {
                continue;
            }
            let _ = scripter.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "replaced": true, "log": ["Line 1: GoTo D, 1"], "effects": [], "effects_executed": false })),
                None,
                None,
            );
        }
    });
    let (scripted, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            42,
            "titer_run_script",
            json!({ "project_id": "project-1", "script": "GoTo D, 1\nSetYReplicates 3", "confirm": true }),
        ),
    )
    .await;
    assert_eq!(call_text(&scripted)["replaced"], true);
    assert_eq!(call_text(&scripted)["effects_executed"], false);

    // Rejection: an empty script.
    let (empty_script, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(43, "titer_run_script", json!({ "project_id": "project-1", "script": "  ", "confirm": true })),
    )
    .await;
    assert_eq!(empty_script["result"]["isError"], true);
    assert!(call_raw_text(&empty_script).contains("empty"), "empty script: {}", call_raw_text(&empty_script));

    let resp = client
        .delete(&url)
        .header("Mcp-Session-Id", &session)
        .header("Authorization", format!("Bearer {SMOKE_TOKEN}"))
        .header("MCP-Protocol-Version", "2025-11-25")
        .header("Accept", "application/json, text/event-stream")
        .send()
        .await
        .expect("delete");
    assert!(resp.status().is_success(), "DELETE closes the session: {}", resp.status());
    cancel.cancel();
    server.abort();
    let _ = std::fs::remove_dir_all(&allowlist_dir);
}

/// A scratch `mcp/` dir for one test (pid + tag: tests run in parallel
/// in one process), with an allowlist record enabling the given groups.
/// Removed at the end of the test.
fn allowlist_scratch_dir(tag: &str, groups: &[&str]) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("titer-mcp-allowlist-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("allowlist scratch dir");
    let record = serde_json::json!({ "groups": groups, "ts": 0 });
    std::fs::write(dir.join(ALLOWLIST_FILE), serde_json::to_string(&record).expect("allowlist json"))
        .expect("allowlist record");
    dir
}

/// The same initialize handshake the smoke test above uses, as one
/// call. Returns the session id.
async fn mcp_initialize(client: &reqwest::Client, url: &str) -> String {
    let (init, session) = mcp_post(
        client,
        url,
        None,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": { "protocolVersion": "2025-11-25", "capabilities": {},
                            "clientInfo": { "name": "allowlist-smoke", "version": "0" } } }),
    )
    .await;
    assert_eq!(init["result"]["protocolVersion"], "2025-11-25");
    let session = session.expect("session id");
    let (notif, _) =
        mcp_post(client, url, Some(&session), json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }))
            .await;
    assert!(notif.get("result").is_none() || notif["result"].is_null(), "notification gets no result: {notif}");
    session
}

/// The tool names one session's `tools/list` advertises.
async fn mcp_list_tool_names(client: &reqwest::Client, url: &str, session: &str) -> Vec<String> {
    let (list, _) = mcp_post(
        client,
        url,
        Some(session),
        json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {} }),
    )
    .await;
    list["result"]["tools"]
        .as_array()
        .expect("tools")
        .iter()
        .filter_map(|t| t["name"].as_str().map(str::to_string))
        .collect()
}

/// Starts the real router on a scratch port, as the smoke test above
/// does. Returns the base URL, the client, and the shutdown pieces.
async fn mcp_allowlist_harness(
    state: McpState,
) -> (String, reqwest::Client, CancellationToken, tokio::task::JoinHandle<()>) {
    let cancel = CancellationToken::new();
    let router = mcp_router(state, cancel.child_token());
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.expect("bind");
    let port = listener.local_addr().expect("addr").port();
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    (format!("http://127.0.0.1:{port}{MCP_PATH}"), reqwest::Client::new(), cancel, server)
}

#[tokio::test]
async fn mcp_606_params_table_aware_and_import_table_type() {
    // seq 606 (LabForge defect 3): the params lookup blessed
    // linear-regression and the run refused it on a Column table.
    // The lookup now refuses for a table the analysis is not offered
    // on, and the import takes an explicit table_type. job_state's
    // fixture has t1 (xy) and t2 (column).
    let state = job_state();
    let allowlist_dir = allowlist_scratch_dir("606", &ALLOWLIST_GROUPS.iter().map(|g| g.id).collect::<Vec<_>>());
    state.lock().dir = Some(allowlist_dir.clone());
    state.lock().last_published = Some("project-1".to_string());
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let (url, client, cancel, server) = mcp_allowlist_harness(state.clone()).await;
    let session = mcp_initialize(&client, &url).await;

    // No table: the params come back for the type alone, as before.
    let (bare, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(10, "titer_get_analysis_params", json!({ "analysis_type": "linear-regression" })),
    )
    .await;
    assert_ne!(bare["result"]["isError"], true);
    assert!(
        call_text(&bare)["offered_on"].as_array().unwrap().iter().any(|t| t == "xy"),
        "bare params: {}",
        call_raw_text(&bare)
    );

    // The xy table: blessed, as before.
    let (on_xy, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            11,
            "titer_get_analysis_params",
            json!({ "analysis_type": "linear-regression", "table_id": "t1" }),
        ),
    )
    .await;
    assert_ne!(on_xy["result"]["isError"], true);

    // The column table: refused, naming what column tables offer.
    let (on_column, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            12,
            "titer_get_analysis_params",
            json!({ "analysis_type": "linear-regression", "table_id": "t2" }),
        ),
    )
    .await;
    assert_eq!(on_column["result"]["isError"], true);
    assert!(
        call_raw_text(&on_column).contains("not offered for column tables"),
        "params on column: {}",
        call_raw_text(&on_column)
    );
    assert!(
        call_raw_text(&on_column).contains("descriptive-statistics"),
        "params refusal names the offered list: {}",
        call_raw_text(&on_column)
    );

    // A missing table, and a node that is not a table, are plain errors.
    let (missing, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            13,
            "titer_get_analysis_params",
            json!({ "analysis_type": "linear-regression", "table_id": "nope" }),
        ),
    )
    .await;
    assert_eq!(missing["result"]["isError"], true);
    assert!(
        call_raw_text(&missing).contains("No node with id"),
        "params on missing table: {}",
        call_raw_text(&missing)
    );
    let (not_table, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            14,
            "titer_get_analysis_params",
            json!({ "analysis_type": "linear-regression", "table_id": "a1" }),
        ),
    )
    .await;
    assert_eq!(not_table["result"]["isError"], true);
    assert!(
        call_raw_text(&not_table).contains("is not a table"),
        "params on analysis node: {}",
        call_raw_text(&not_table)
    );

    // The import refuses an unknown table type before anything is enqueued.
    std::fs::write("/tmp/titer-mcp-606.csv", "Time (s),A1\n0,0.1\n60,0.2\n").expect("csv fixture");
    let (bad_type, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            15,
            "titer_import_data_file",
            json!({ "path": "/tmp/titer-mcp-606.csv", "table_type": "bogus" }),
        ),
    )
    .await;
    assert_eq!(bad_type["result"]["isError"], true);
    assert!(call_raw_text(&bad_type).contains("No table type"), "import bogus type: {}", call_raw_text(&bad_type));

    // An explicit table_type reaches the job's args.
    let importer = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in importer.take_jobs("project-1") {
            assert_eq!(job.action, "import-data-file");
            assert_eq!(job.args.get("table_type"), Some(&json!("xy")));
            let _ = importer.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "project_id": "project-1", "table_id": "table_606", "name": "Kinetic 1", "table_type": "XY", "rows": 2, "data_columns": 1, "notes": [] })),
                None,
                None,
            );
        }
    });
    let (imported, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(16, "titer_import_data_file", json!({ "path": "/tmp/titer-mcp-606.csv", "table_type": "xy" })),
    )
    .await;
    assert_eq!(call_text(&imported)["table_id"], "table_606");
    assert_eq!(call_text(&imported)["table_type"], "XY");
    let _ = std::fs::remove_file("/tmp/titer-mcp-606.csv");

    cancel.cancel();
    server.abort();
    let _ = std::fs::remove_dir_all(&allowlist_dir);
}

#[tokio::test]
async fn mcp_smoke_allowlist_default_over_http() {
    // No `mcp/` directory at all: the default allowlist — exactly the
    // seven read-group tools, nothing else. This is the audit's §5
    // finding made into a test: the server must not advertise the
    // destructive tools (or `titer_run_script`) to a fresh client.
    let state = job_state();
    state.lock().last_published = Some("project-1".to_string());
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let (url, client, cancel, server) = mcp_allowlist_harness(state.clone()).await;
    let session = mcp_initialize(&client, &url).await;

    let names = mcp_list_tool_names(&client, &url, &session).await;
    assert_eq!(
        names,
        vec![
            "titer_list_backups",
            "titer_list_plugin_analyses",
            "titer_list_projects",
            "titer_list_tables",
            "titer_read_graph",
            "titer_read_results",
            "titer_read_table_summary",
        ],
        "default tools/list is exactly the seven read-group tools: {names:?}"
    );

    // A disallowed call is rejected server-side with a message naming
    // the tool and the toggle — not run, not "tool not found".
    for tool in ["titer_delete_node", "titer_run_script"] {
        let (resp, _) =
            mcp_post(&client, &url, Some(&session), tools_call(3, tool, json!({ "project_id": "project-1" })))
                .await;
        assert_eq!(resp["result"]["isError"], true, "{tool} must be rejected");
        let text = call_raw_text(&resp);
        assert!(text.contains(tool), "rejection names the tool: {text}");
        assert!(text.contains("not enabled"), "rejection says it is not enabled: {text}");
        assert!(text.contains("AI Connections"), "rejection points at the toggles: {text}");
    }

    // An allowed read still works through the same session.
    let (listed, _) =
        mcp_post(&client, &url, Some(&session), tools_call(4, "titer_list_projects", json!({}))).await;
    assert_eq!(listed["result"]["isError"], false, "allowed read must succeed");
    assert!(call_text(&listed)["projects"].is_array(), "list_projects shape: {}", call_raw_text(&listed));

    // Toggle the `destructive` group on: a NEW session picks the
    // change up — and so does the EXISTING session (seq 540):
    // `tools/list` and `tools/call` read the allowlist live on every
    // request, so no reconnect is needed for the server side to
    // follow a toggle.
    let dir = allowlist_scratch_dir("destructive", &["read", "destructive"]);
    state.lock().dir = Some(dir.clone());
    let session2 = mcp_initialize(&client, &url).await;
    let names2 = mcp_list_tool_names(&client, &url, &session2).await;
    assert_eq!(names2.len(), 9, "seven reads + two destructive tools: {names2:?}");
    assert!(names2.contains(&"titer_delete_node".to_string()), "delete appears: {names2:?}");
    assert!(names2.contains(&"titer_run_script".to_string()), "script appears: {names2:?}");

    // The same call that was rejected now reaches the tool itself: no
    // `node_id` was passed, so the tool fails on its own argument
    // validation — and the error must NOT be the allowlist rejection.
    let (resp, _) = mcp_post(
        &client,
        &url,
        Some(&session2),
        tools_call(3, "titer_delete_node", json!({ "project_id": "project-1" })),
    )
    .await;
    assert_eq!(resp["result"]["isError"], true, "delete without node_id must fail");
    assert!(
        !call_raw_text(&resp).contains("not enabled"),
        "delete now passes the gate: {}",
        call_raw_text(&resp)
    );

    // The first session follows the toggle too — it now lists 9, and
    // the previously-rejected call passes the gate (seq 540: the
    // allowlist is live per request, not frozen per session).
    let names_again = mcp_list_tool_names(&client, &url, &session).await;
    assert_eq!(names_again.len(), 9, "existing session follows the toggle: {names_again:?}");
    let (resp, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(3, "titer_delete_node", json!({ "project_id": "project-1" })),
    )
    .await;
    assert_eq!(resp["result"]["isError"], true, "delete without node_id must fail");
    assert!(
        !call_raw_text(&resp).contains("not enabled"),
        "delete now passes the gate on the old session too: {}",
        call_raw_text(&resp)
    );

    cancel.cancel();
    server.abort();
    let _ = std::fs::remove_dir_all(&dir);
}

/// Seq 540: toggling a group notifies live sessions. A client with an
/// open GET (SSE) stream receives `notifications/tools/list_changed`
/// after the allowlist file is rewritten and the registered sessions
/// are notified — no reconnect needed to learn the list changed.
/// (Whether a given client ACTS on it is the client's business;
/// Antigravity's handling is verified live, not here.)
#[tokio::test]
async fn mcp_allowlist_change_notifies_live_session() {
    let state = job_state();
    let dir = allowlist_scratch_dir("notify", &["read"]);
    state.lock().dir = Some(dir.clone());
    state.lock().last_published = Some("project-1".to_string());
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let (url, client, cancel, server) = mcp_allowlist_harness(state.clone()).await;
    let session = mcp_initialize(&client, &url).await;

    // Open the SSE stream first, like a spec-compliant client: the
    // notification travels on it.
    let mut stream = client
        .get(&url)
        .header("Accept", "text/event-stream")
        .header("Authorization", format!("Bearer {SMOKE_TOKEN}"))
        .header("MCP-Protocol-Version", "2025-11-25")
        .header("Mcp-Session-Id", &session)
        .send()
        .await
        .expect("sse get");
    assert!(stream.status().is_success(), "GET stream opens: {}", stream.status());

    // Toggle read_more on the way mcp_set_allowlist does: rewrite the
    // file, then notify the registered sessions.
    let groups: HashSet<String> = ["read", "read_more"].iter().map(|g| g.to_string()).collect();
    write_allowlist_file(&dir, &groups).expect("allowlist write");
    state.notify_tool_list_changed();

    // Read SSE chunks until the list_changed notification arrives.
    let found = tokio::time::timeout(Duration::from_secs(10), async {
        let mut buf = String::new();
        loop {
            match stream.chunk().await {
                Ok(Some(bytes)) => {
                    buf.push_str(&String::from_utf8_lossy(&bytes));
                    if buf.contains("notifications/tools/list_changed") {
                        break true;
                    }
                }
                Err(e) => panic!("sse read failed: {e}"),
                Ok(None) => break false,
            }
        }
    })
    .await;
    assert!(
        found.expect("timed out waiting for list_changed"),
        "no list_changed notification arrived on the SSE stream"
    );

    cancel.cancel();
    server.abort();
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn allowlist_groups_cover_all_tools_once() {
    // The inventory pin: every tool in exactly one group, 102 total.
    // A lane that adds a tool must assign it a group here, or this
    // fails — an ungrouped tool would otherwise be silently hidden.
    // The count alone did not catch that (four tools shipped ungrouped
    // while this still said 52), so the router cross-check below is
    // the part that actually catches it.
    let mut all: Vec<&str> = ALLOWLIST_GROUPS.iter().flat_map(|g| g.tools.iter().copied()).collect();
    all.sort_unstable();
    assert_eq!(all.len(), 107, "tool inventory changed — assign the new tool a group: {all:?}");
    let mut deduped = all.clone();
    deduped.dedup();
    assert_eq!(deduped, all, "a tool is in two groups: {all:?}");
    assert!(all.iter().all(|t| t.starts_with("titer_")), "all tools are titer_*");
    // Every tool the router advertises must be in exactly one group.
    // Four 1.7.4 tools once sat ungrouped — defined, routable, but
    // never advertised or callable — while the count pin stayed green.
    let listed = TiterMcpServer::new(job_state()).tool_router.list_all();
    let mut routed: Vec<String> = listed.iter().map(|t| t.name.to_string()).collect();
    routed.sort_unstable();
    let grouped: Vec<String> = all.iter().map(|t| t.to_string()).collect();
    assert_eq!(routed, grouped, "router tools and allowlist groups disagree — an ungrouped tool is silently hidden");
}

#[tokio::test]
async fn chat_spike_can_call_the_read_only_tool_router_in_process() {
    let (transport, _peer_io) = tokio::io::duplex(4096);
    let running = rmcp::service::serve_directly::<RoleServer, _, _, _, _>(
        TiterMcpServer::new(job_state()),
        transport,
        None,
    );
    let request = CallToolRequestParams::new("titer_list_projects");
    let context = rmcp::service::RequestContext::new(
        NumberOrString::Number(1),
        running.peer().clone(),
    );
    let server = running.service();
    let result = server
        .tool_router
        .call(ToolCallContext::new(server, request, context))
        .await
        .expect("the read-only tool is available in process");
    let CallToolResponse::Complete(result) = result else {
        panic!("the read-only tool must return a complete result");
    };
    let payload = serde_json::to_string(&result).expect("serializable tool result");
    assert!(payload.contains("project-1"), "{payload}");
    assert!(payload.contains("Dose-response fit"), "{payload}");
    running.cancel().await.expect("stop the in-memory service");
}

#[test]
fn allowlist_default_is_the_seven_read_tools() {
    let groups: HashSet<String> = ALLOWLIST_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
    let tools = allowed_tools(&groups);
    let mut names: Vec<&str> = tools.iter().map(String::as_str).collect();
    names.sort_unstable();
    assert_eq!(
        names,
        vec![
            "titer_list_backups",
            "titer_list_plugin_analyses",
            "titer_list_projects",
            "titer_list_tables",
            "titer_read_graph",
            "titer_read_results",
            "titer_read_table_summary",
        ]
    );
}

#[test]
fn allowlist_file_read_defaults_and_ignores_unknown_groups() {
    let dir = allowlist_scratch_dir("read", &["read"]);
    // Missing file: the default.
    std::fs::remove_file(dir.join(ALLOWLIST_FILE)).expect("remove record");
    assert_eq!(read_allowlist_groups(&dir), ["read".to_string()].into_iter().collect::<HashSet<_>>());
    // Malformed JSON: the default, not an error.
    std::fs::write(dir.join(ALLOWLIST_FILE), "not json").expect("garbage record");
    assert_eq!(read_allowlist_groups(&dir), ["read".to_string()].into_iter().collect::<HashSet<_>>());
    // Unknown group ids are dropped; known ones kept.
    let record = serde_json::json!({ "groups": ["read", "no-such-group", "export"], "ts": 0 });
    std::fs::write(dir.join(ALLOWLIST_FILE), serde_json::to_string(&record).expect("record json"))
        .expect("record");
    let groups = read_allowlist_groups(&dir);
    assert!(groups.contains("read") && groups.contains("export"), "known groups kept: {groups:?}");
    assert!(!groups.contains("no-such-group"), "unknown group dropped: {groups:?}");
    // An explicit empty list means nothing — honoured, not defaulted.
    let record = serde_json::json!({ "groups": [], "ts": 0 });
    std::fs::write(dir.join(ALLOWLIST_FILE), serde_json::to_string(&record).expect("record json"))
        .expect("record");
    assert!(read_allowlist_groups(&dir).is_empty(), "empty groups means none");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn allowlist_rejection_names_tool_group_and_toggle() {
    let message = allowlist_rejection("titer_delete_node");
    assert!(message.contains("titer_delete_node"), "names the tool: {message}");
    assert!(message.contains("Destructive actions"), "names the group: {message}");
    assert!(message.contains("Settings → AI Connections"), "points at the toggle: {message}");
}

#[tokio::test]
async fn window_create_timeout_fires_on_a_stalled_main_thread() {
    // seq 312: a window build that never answers (the macOS main
    // thread stalled) used to park the tokio worker for ever — the
    // tool call hung to the client's 120 s timeout. The bounded
    // path must answer with a plain error inside the timeout, and
    // the awaiting task must be free (not parked) afterwards.
    // The stand-in stall sleeps 5 s, not for ever: a never-returning
    // blocking task would also hang this test's runtime shutdown
    // (dropping a tokio runtime waits for the blocking pool).
    let start = std::time::Instant::now();
    let result: Result<String, String> = run_window_create(
        || {
            std::thread::sleep(Duration::from_secs(5));
            Ok("never".to_string())
        },
        Duration::from_millis(50),
    )
    .await;
    let elapsed = start.elapsed();
    let err = result.expect_err("a stalled window build must error, not hang");
    assert!(err.contains("did not open within"), "names the stall: {err}");
    assert!(elapsed < Duration::from_secs(5), "answered inside the timeout: {elapsed:?}");
}

#[tokio::test]
async fn window_create_fast_op_passes_through() {
    let result: Result<String, String> =
        run_window_create(|| Ok("project-1".to_string()), Duration::from_secs(5)).await;
    assert_eq!(result.expect("fast window build must pass"), "project-1");
}

#[test]
fn window_create_timeout_fits_under_the_client_timeout() {
    // The worst-case import (create + snapshot + job) and open
    // (create + outcome) must both answer inside the suite's 120 s
    // client timeout — a bound that doesn't fit is no bound at all.
    assert!(WINDOW_CREATE_TIMEOUT < Duration::from_secs(120), "create bound: {WINDOW_CREATE_TIMEOUT:?}");
    assert!(
        WINDOW_CREATE_TIMEOUT + Duration::from_secs(10) + Duration::from_secs(60) < Duration::from_secs(120),
        "worst-case import: {:?}",
        WINDOW_CREATE_TIMEOUT + Duration::from_secs(10) + Duration::from_secs(60)
    );
    assert!(
        WINDOW_CREATE_TIMEOUT + Duration::from_secs(60) < Duration::from_secs(120),
        "worst-case open: {:?}",
        WINDOW_CREATE_TIMEOUT + Duration::from_secs(60)
    );
}

#[test]
fn all_tools_output_schema_is_typed_object() {
    // Inspector 2.13.0 drops tools whose outputSchema lacks `type`
    // (rmcp emits a bare `{"$schema": ...}` for `Json<Value>` returns),
    // so `tools/list` prints `{"tools": []}`. `TiterMcpServer::new`
    // stamps `type: "object"` on every route's output schema; this pins
    // that (and the tool count) at the choke point.
    let server = TiterMcpServer::new(job_state());
    let tools = server.tool_router.list_all();
    assert_eq!(tools.len(), 107, "tool count changed — update this pin");
    for t in &tools {
        let schema = t
            .output_schema
            .as_ref()
            .unwrap_or_else(|| panic!("{} has no outputSchema", t.name));
        assert_eq!(
            schema.get("type"),
            Some(&json!("object")),
            "tool {}",
            t.name
        );
    }
}

// ── Automatic backup (seq 226) ───────────────────────────────────────
#[tokio::test]
async fn list_backups_reads_the_app_data_store_not_the_mcp_dir() {
    // The Tauri commands in main.rs write backups to <app_data>/backups;
    // state.dir() is <app_data>/mcp. The tool must step up one level —
    // listing the mcp directory itself would always come back empty.
    // Pre-fix this test fails (0 backups listed).
    let app_data = std::env::temp_dir().join(format!("titer-backup-mcp-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&app_data);
    std::fs::create_dir_all(app_data.join("mcp")).expect("mcp dir");
    crate::backup::write_backup(
        &app_data,
        "file:/Research/Dose.hlx",
        "Dose.hlx",
        Some("/Research/Dose.hlx"),
        b"{\"project\": true}",
    )
    .expect("write backup");
    let state = job_state();
    state.lock().dir = Some(app_data.join("mcp"));
    let server = TiterMcpServer::new(state);
    let out = server.list_backups(Parameters(BackupListArgs {})).await.expect("list backups");
    let backups = out.0["backups"].as_array().expect("backups array");
    assert_eq!(backups.len(), 1, "the written backup should be listed: {backups:?}");
    assert_eq!(backups[0]["display_name"], "Dose.hlx");
    let _ = std::fs::remove_dir_all(&app_data);
}

#[test]
fn scrub_error_text_strips_user_paths_but_keeps_relative_ones() {
    // macOS / Linux home paths and any absolute path become [path];
    // relative source paths survive — they name app code, not the user.
    assert_eq!(
        scrub_error_text("Cannot read /Users/smitpatel316/Documents/foo.prism: boom"),
        "Cannot read [path]: boom"
    );
    assert_eq!(scrub_error_text("ENOENT /home/smit/work/data.csv"), "ENOENT [path]");
    assert_eq!(
        scrub_error_text("TypeError: x is not a function at src/lib/foo.ts:12:3"),
        "TypeError: x is not a function at src/lib/foo.ts:12:3"
    );
    // A Windows home path: the token skip must start past the drive
    // letter's colon, or it stops there and leaks `\\Users\\smit\\...`
    // (the `:line` suffix still survives).
    assert_eq!(
        scrub_error_text("failed at C:\\Users\\smit\\AppData\\x.js:1"),
        "failed at [path]:1"
    );
    assert!(!scrub_error_text("at /Users/smitpatel316/x.ts").contains("smitpatel316"));
}

// ── Feedback sharing (server mode, seq 276) ─────────────────────────
// The consent gate + POST live here, against a loopback mock server —
// never the live endpoint. The mock mirrors the broker mock in
// cloud_box.rs (same read-headers / read-body / canned-reply shape).

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};

/// One feedback entry, as `send_feedback` builds it.
fn feedback_entry() -> serde_json::Value {
    json!({
        "feedback_id": "fb-test-1",
        "ts": 1_700_000_000,
        "kind": "missing-feature",
        "summary": "No dark mode for graphs",
        "details": "Tried the graph options; expected a dark-mode toggle.",
        "context": { "app_version": "1.7.1", "os": "linux" },
    })
}

/// A fresh scratch dir for one test (pid + name: tests run in parallel
/// in one process). Removed at the end of the test.
fn feedback_test_dir(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("titer-feedback-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("feedback test dir");
    dir
}

/// Writes a consent record the way the app does
/// (`{"sharing": …, "ts": …}`).
fn write_consent_record(dir: &std::path::Path, sharing: bool) {
    std::fs::write(
        dir.join(FEEDBACK_CONSENT_FILE),
        serde_json::to_string(&json!({ "sharing": sharing, "ts": 1 })).expect("consent json"),
    )
    .expect("consent record");
}

/// A loopback port nothing listens on (bind, take the port, drop it).
fn dead_port() -> u16 {
    let listener = TcpListener::bind(("127.0.0.1", 0)).expect("probe bind");
    let port = listener.local_addr().expect("probe addr").port();
    drop(listener);
    port
}

type RecordedPosts = Arc<Mutex<Vec<(String, String)>>>;
type StallingGate = Arc<(Mutex<bool>, std::sync::Condvar)>;

/// Starts a mock feedback server on an ephemeral loopback port, in a
/// detached thread: every request gets the same status + JSON payload.
/// Returns the full endpoint URL (base + `/api/v1/feedback`) and the
/// requests it saw (`(method path, body)`).
fn start_mock_feedback_server(status: u16, payload: &str) -> (String, RecordedPosts) {
    let listener = TcpListener::bind(("127.0.0.1", 0)).expect("mock feedback bind");
    let port = listener.local_addr().expect("mock feedback addr").port();
    let seen: Arc<Mutex<Vec<(String, String)>>> = Arc::new(Mutex::new(Vec::new()));
    let seen_for_thread = Arc::clone(&seen);
    let payload = payload.to_string();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let mut reader = BufReader::new(stream.try_clone().expect("mock feedback clone"));
            let mut request_line = String::new();
            if reader.read_line(&mut request_line).is_err() {
                continue;
            }
            let mut content_length = 0usize;
            loop {
                let mut line = String::new();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => {
                        if line == "\r\n" {
                            break;
                        }
                        if let Some((k, v)) = line.split_once(':') {
                            if k.trim().eq_ignore_ascii_case("content-length") {
                                content_length = v.trim().parse().unwrap_or(0);
                            }
                        }
                    }
                }
            }
            let mut body = vec![0u8; content_length];
            if content_length > 0 {
                let _ = reader.read_exact(&mut body);
            }
            let body_text = String::from_utf8_lossy(&body).into_owned();
            let parts: Vec<&str> = request_line.split_whitespace().collect();
            let (method, path) = (parts.first().copied().unwrap_or(""), parts.get(1).copied().unwrap_or(""));
            seen_for_thread
                .lock()
                .expect("mock feedback seen lock")
                .push((format!("{method} {path}"), body_text));
            let response = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                payload.len(),
                payload
            );
            let _ = stream.write_all(response.as_bytes());
        }
    });
    (format!("http://127.0.0.1:{port}/api/v1/feedback"), seen)
}

#[test]
fn feedback_consent_defaults_to_off_and_round_trips() {
    let dir = feedback_test_dir("consent");
    // No record: sharing is off (default-off, never a guess).
    assert!(!feedback_sharing_enabled(&dir));
    write_consent_record(&dir, true);
    assert!(feedback_sharing_enabled(&dir));
    write_consent_record(&dir, false);
    assert!(!feedback_sharing_enabled(&dir));
    // A malformed record reads as off, not an error — the prompt
    // shows again rather than the tool breaking.
    std::fs::write(dir.join(FEEDBACK_CONSENT_FILE), "not json").expect("garbage consent");
    assert!(!feedback_sharing_enabled(&dir));
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_says_disabled_and_posts_nothing_when_consent_off() {
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"fb-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("disabled");
    // No consent record at all: the answer must SAY sharing is
    // disabled, and the server must see nothing.
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["feedback_id"], "fb-test-1");
    assert_eq!(out["received"], true);
    assert_eq!(out["sent"], false);
    assert_eq!(out["sharing"], "disabled");
    assert!(
        out["note"].as_str().unwrap_or("").contains("sharing is off"),
        "note says sharing is off: {out}"
    );
    assert!(seen.lock().expect("seen lock").is_empty(), "no POST when consent is off");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_posts_entry_and_returns_issue_url_when_consent_on() {
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"fb-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("enabled");
    write_consent_record(&dir, true);
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["received"], true);
    assert_eq!(out["sent"], true);
    assert_eq!(out["issue_url"], "https://plane.example/issues/1");
    let seen = seen.lock().expect("seen lock");
    assert_eq!(seen.len(), 1, "exactly one POST");
    assert_eq!(seen[0].0, "POST /api/v1/feedback");
    let body: serde_json::Value = serde_json::from_str(&seen[0].1).expect("posted body is json");
    assert_eq!(body["feedback_id"], "fb-test-1");
    assert_eq!(body["summary"], "No dark mode for graphs");
    assert_eq!(body["kind"], "missing-feature");
    drop(seen);
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_still_received_when_server_unreachable() {
    let dir = feedback_test_dir("unreachable");
    write_consent_record(&dir, true);
    let url = format!("http://127.0.0.1:{}/api/v1/feedback", dead_port());
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["feedback_id"], "fb-test-1");
    assert_eq!(out["received"], true, "a dead server never fails the tool call");
    assert_eq!(out["sent"], false);
    assert_eq!(out["sharing"], "enabled");
    let error = out["error"].as_str().unwrap_or("");
    assert!(!error.is_empty(), "a plain-words error is reported: {out}");
    assert!(error.contains("saved on this Mac"), "error points at the local copy: {error}");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn feedback_share_reports_server_error_without_failing() {
    let (url, seen) = start_mock_feedback_server(500, r#"{"error":"plane down"}"#);
    let dir = feedback_test_dir("server-error");
    write_consent_record(&dir, true);
    let out = feedback_share_result(&dir, &url, &feedback_entry()).await;
    assert_eq!(out["received"], true);
    assert_eq!(out["sent"], false);
    assert_eq!(out["sharing"], "enabled");
    assert!(
        out["error"].as_str().unwrap_or("").contains("HTTP 500"),
        "error names the status: {out}"
    );
    assert_eq!(seen.lock().expect("seen lock").len(), 1);
    let _ = std::fs::remove_dir_all(&dir);
}

/// Writes an error-log consent record the way the app does
/// (`{"sharing": …, "ts": …}`).
fn write_error_consent_record(dir: &std::path::Path, sharing: bool) {
    std::fs::write(
        dir.join(ERROR_LOG_CONSENT_FILE),
        serde_json::to_string(&json!({ "sharing": sharing, "ts": 1 })).expect("error consent json"),
    )
    .expect("error consent record");
}

/// One unsent error-log entry, as the shell stores it.
fn error_entry(id: &str, error_type: &str, message: &str, ts: u64) -> ErrorLogEntry {
    ErrorLogEntry {
        error_id: id.to_string(),
        ts,
        kind: "uncaught-exception".to_string(),
        error_type: error_type.to_string(),
        message: message.to_string(),
        stack: String::new(),
        action: "test".to_string(),
        app_version: "1.0.0".to_string(),
        os: "linux".to_string(),
        sent: false,
        extended: None,
    }
}

#[tokio::test]
async fn error_report_sends_without_feedback_sharing() {
    // #70: error-report sharing is independent — with error sharing
    // on and feedback sharing OFF (no record at all), the entry
    // still POSTs. Pre-fix, try_send_error_entry delegated to
    // feedback_share_result, which refused and sent nothing.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-no-feedback-sharing");
    write_error_consent_record(&dir, true);
    assert!(!feedback_sharing_enabled(&dir), "no feedback consent record");
    let entry = error_entry("err-test-1", "TypeError", "x is not a function", now_ts());
    let outcome = try_send_error_entry(&dir, &url, &entry).await;
    assert_eq!(outcome, ErrorSendOutcome::Sent, "error report sends");
    let seen = seen.lock().expect("seen lock");
    assert_eq!(seen.len(), 1, "exactly one POST");
    assert_eq!(seen[0].0, "POST /api/v1/feedback");
    drop(seen);
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_report_stays_local_when_error_sharing_off() {
    // #70, the other direction: feedback sharing ON must not send
    // an error report when error-report sharing is off.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-sharing-off");
    write_error_consent_record(&dir, false);
    write_consent_record(&dir, true);
    let entry = error_entry("err-off-1", "TypeError", "x is not a function", now_ts());
    let outcome = try_send_error_entry(&dir, &url, &entry).await;
    assert_eq!(outcome, ErrorSendOutcome::Unsent);
    assert!(seen.lock().expect("seen lock").is_empty(), "no POST when error sharing is off");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_feedback_entry_excludes_extended_context() {
    // #144: the extended detail (user agent + location URL) is
    // local-only. The frontend sends it in the separate `extended`
    // field now, but an older frontend — or a hand-edited caller —
    // can still inline it in the message, so the remote payload must
    // strip it either way. Pre-fix, error_feedback_entry forwarded
    // the message verbatim and this payload carried the UA and URL.
    let mut entry = error_entry("err-ext-1", "TypeError", "boom", now_ts());
    entry.message =
        "boom\n[extended] Mozilla/5.0 TestAgent | https://example.com/private-doc".to_string();
    let payload = error_feedback_entry(&entry);
    let text = serde_json::to_string(&payload).expect("feedback entry json");
    assert!(!text.contains("Mozilla"), "no user agent in the remote payload: {text}");
    assert!(!text.contains("example.com"), "no location URL in the remote payload: {text}");
    assert!(text.contains("boom"), "the error itself still reaches the team");
}

#[tokio::test]
async fn error_report_dedup_ignores_extended_context() {
    // #144: two reports of the same error from different locations
    // must dedup — the varying URL used to defeat it. Pre-fix the
    // inline [extended] line made the messages differ, so both
    // POSTed; post-fix the dedup key ignores the extended line.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-extended-dedup");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    let mut e1 = error_entry("err-dedup-ext-1", "TypeError", "boom", ts);
    e1.message = "boom\n[extended] Mozilla/5.0 A | https://example.com/doc-a".to_string();
    let mut e2 = error_entry("err-dedup-ext-2", "TypeError", "boom", ts);
    e2.message = "boom\n[extended] Mozilla/5.0 B | https://example.com/doc-b".to_string();
    write_error_log_entries(&dir, &[e1, e2]).expect("write error log");
    let out = flush_error_log_entries(&dir, &url).await.expect("flush");
    assert_eq!(out["sent"], 1, "one POST for the same error at two locations");
    assert_eq!(out["duplicates"], 1, "the second location is a duplicate");
    assert_eq!(seen.lock().expect("seen lock").len(), 1, "exactly one POST");
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_report_flush_marks_duplicates_handled() {
    // #72: two identical unsent entries, then a third identical one
    // appended after the first flush — all three end up sent: true
    // with only one POST per distinct error, and the late duplicate
    // needs no POST either. Pre-fix, the duplicates stayed
    // sent: false forever and re-triggered the crash dialog on
    // every launch.
    let (url, seen) = start_mock_feedback_server(
        201,
        r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#,
    );
    let dir = feedback_test_dir("error-duplicates");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    write_error_log_entries(
        &dir,
        &[
            error_entry("err-dup-1", "TypeError", "x is not a function", ts),
            error_entry("err-dup-2", "TypeError", "x is not a function", ts),
            error_entry("err-other-1", "RangeError", "out of range", ts),
        ],
    )
    .expect("write error log");
    let out = flush_error_log_entries(&dir, &url).await.expect("flush");
    assert_eq!(out["flushed"], 3);
    assert_eq!(out["sent"], 2);
    assert_eq!(out["duplicates"], 1);
    assert_eq!(out["failed"], 0);
    assert_eq!(out["sharing"], "enabled");
    assert_eq!(seen.lock().expect("seen lock").len(), 2, "one POST per distinct error");
    assert!(
        error_log_entries(&dir).iter().all(|e| e.sent),
        "every entry handled after the flush"
    );
    // A third identical entry, appended later, is a duplicate of the
    // one already sent within the hour — handled, no second POST.
    let mut entries = error_log_entries(&dir);
    entries.push(error_entry("err-dup-3", "TypeError", "x is not a function", ts));
    write_error_log_entries(&dir, &entries).expect("append duplicate");
    let out = flush_error_log_entries(&dir, &url).await.expect("second flush");
    assert_eq!(out["flushed"], 1);
    assert_eq!(out["sent"], 0);
    assert_eq!(out["duplicates"], 1);
    assert_eq!(out["failed"], 0);
    assert_eq!(seen.lock().expect("seen lock").len(), 2, "no POST for the duplicate");
    assert!(
        error_log_entries(&dir).iter().all(|e| e.sent),
        "the late duplicate is handled too"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_report_flush_keeps_failed_entries_unsent() {
    // #72: a failed POST must NOT be marked handled — only sent and
    // deduplicated entries are; the entry stays sent: false so the
    // next launch retries it.
    let dir = feedback_test_dir("error-failed");
    write_error_consent_record(&dir, true);
    write_error_log_entries(&dir, &[error_entry("err-fail-1", "TypeError", "boom", now_ts())])
        .expect("write error log");
    let url = format!("http://127.0.0.1:{}/api/v1/feedback", dead_port());
    let out = flush_error_log_entries(&dir, &url).await.expect("flush");
    assert_eq!(out["flushed"], 1);
    assert_eq!(out["sent"], 0);
    assert_eq!(out["duplicates"], 0);
    assert_eq!(out["failed"], 1);
    let entries = error_log_entries(&dir);
    assert_eq!(entries.len(), 1);
    assert!(!entries[0].sent, "a failed send stays unsent for the next retry");
    let _ = std::fs::remove_dir_all(&dir);
}

/// A mock feedback server whose FIRST request stalls until the test
/// opens the gate, while later requests answer 201 immediately —
/// so a test can park a flush mid-POST (past its read, before its
/// write) and append from a second task in between. Each
/// connection is handled on its own thread, so the stalled first
/// request never blocks the second. Returns the endpoint URL, the
/// requests seen, and the gate: set the flag and notify to let the
/// first request complete.
fn start_stalling_mock_feedback_server() -> (String, RecordedPosts, StallingGate) {
    use std::sync::atomic::{AtomicBool, Ordering};
    let listener = TcpListener::bind(("127.0.0.1", 0)).expect("stalling mock bind");
    let port = listener.local_addr().expect("stalling mock addr").port();
    let seen: Arc<Mutex<Vec<(String, String)>>> = Arc::new(Mutex::new(Vec::new()));
    let gate: Arc<(Mutex<bool>, std::sync::Condvar)> =
        Arc::new((Mutex::new(false), std::sync::Condvar::new()));
    let first = Arc::new(AtomicBool::new(true));
    let payload = r#"{"feedback_id":"err-test-1","issue_id":"iss-1","issue_url":"https://plane.example/issues/1"}"#.to_string();
    let seen_for_server = Arc::clone(&seen);
    let gate_for_server = Arc::clone(&gate);
    std::thread::spawn(move || {
        let seen = seen_for_server;
        let gate = gate_for_server;
        for stream in listener.incoming() {
            let Ok(stream) = stream else { continue };
            let seen = Arc::clone(&seen);
            let gate = Arc::clone(&gate);
            let first = Arc::clone(&first);
            let payload = payload.clone();
            std::thread::spawn(move || {
                let mut stream = stream;
                let mut reader = BufReader::new(stream.try_clone().expect("stalling mock clone"));
                let mut request_line = String::new();
                if reader.read_line(&mut request_line).is_err() {
                    return;
                }
                let mut content_length = 0usize;
                loop {
                    let mut line = String::new();
                    match reader.read_line(&mut line) {
                        Ok(0) | Err(_) => return,
                        Ok(_) => {
                            if line == "\r\n" {
                                break;
                            }
                            if let Some((k, v)) = line.split_once(':') {
                                if k.trim().eq_ignore_ascii_case("content-length") {
                                    content_length = v.trim().parse().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                let mut body = vec![0u8; content_length];
                if content_length > 0 {
                    let _ = reader.read_exact(&mut body);
                }
                let body_text = String::from_utf8_lossy(&body).into_owned();
                let parts: Vec<&str> = request_line.split_whitespace().collect();
                let (method, path) =
                    (parts.first().copied().unwrap_or(""), parts.get(1).copied().unwrap_or(""));
                seen.lock()
                    .expect("stalling mock seen lock")
                    .push((format!("{method} {path}"), body_text));
                // Only the first request stalls: park it until the
                // test opens the gate, so the flush sits mid-POST.
                if first.swap(false, Ordering::SeqCst) {
                    let (lock, cvar) = &*gate;
                    let mut open = lock.lock().expect("stalling mock gate lock");
                    while !*open {
                        open = cvar.wait(open).expect("stalling mock gate wait");
                    }
                }
                let response = format!(
                    "HTTP/1.1 201\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    payload.len(),
                    payload
                );
                let _ = stream.write_all(response.as_bytes());
            });
        }
    });
    (format!("http://127.0.0.1:{port}/api/v1/feedback"), seen, gate)
}

/// Open a stalling mock's gate: the parked first request completes.
fn open_stall_gate(gate: &Arc<(Mutex<bool>, std::sync::Condvar)>) {
    let (lock, cvar) = &**gate;
    *lock.lock().expect("stall gate lock") = true;
    cvar.notify_all();
}

/// Poll until the mock has seen `n` requests (or panic: the flush
/// never reached its POST, so the race was never staged).
async fn wait_until_seen(seen: &Arc<Mutex<Vec<(String, String)>>>, n: usize) {
    for _ in 0..500 {
        if seen.lock().expect("seen lock").len() >= n {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
    panic!("mock never saw {n} requests — the flush never reached its POST");
}

#[tokio::test]
async fn error_log_append_during_flush_is_not_lost() {
    // #72 remainder: an error appended while a flush is in flight
    // (past its read, still POSTing) must survive the flush's final
    // rewrite. Pre-fix, mcp_log_error appended without the flush
    // lock, so the flush's stale snapshot wiped the new entry.
    let (url, seen, gate) = start_stalling_mock_feedback_server();
    let dir = feedback_test_dir("error-race-append");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    write_error_log_entries(&dir, &[error_entry("err-race-a", "TypeError", "seed boom", ts)])
        .expect("seed error log");
    // Park the flush mid-POST, then open the gate on a delay so
    // the flush can only finish after the append below.
    let flush_dir = dir.clone();
    let flush_url = url.clone();
    let flush = tokio::spawn(async move {
        flush_error_log_entries(&flush_dir, &flush_url).await.expect("flush")
    });
    wait_until_seen(&seen, 1).await;
    let gate_for_opener = Arc::clone(&gate);
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        open_stall_gate(&gate_for_opener);
    });
    // The append, through the exact path mcp_log_error uses.
    let mut late = error_entry("err-race-b", "RangeError", "late boom", ts);
    log_error_entry(&dir, &url, &mut late).await.expect("late log");
    let out = flush.await.expect("flush task");
    assert_eq!(out["sent"], 1, "the seeded entry still flushes: {out}");
    let entries = error_log_entries(&dir);
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-b"),
        "the entry appended during the flush survives it: {:?}",
        entries.iter().map(|e| e.error_id.clone()).collect::<Vec<_>>()
    );
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-a" && e.sent),
        "the seeded entry is marked sent: {:?}",
        entries.iter().map(|e| (e.error_id.clone(), e.sent)).collect::<Vec<_>>()
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn error_log_panic_append_during_flush_is_not_lost() {
    // #72 remainder, sync side: record_rust_panic appends from the
    // panic hook, which cannot await the tokio flush lock — so it
    // takes it with bounded try_lock retries instead. Same
    // park-the-flush setup; the append goes through the sync
    // helper the hook uses. Pre-fix, the hook appended unlocked
    // and the flush wiped it.
    let (url, seen, gate) = start_stalling_mock_feedback_server();
    let dir = feedback_test_dir("error-race-panic");
    write_error_consent_record(&dir, true);
    let ts = now_ts();
    write_error_log_entries(&dir, &[error_entry("err-race-p-a", "TypeError", "seed boom", ts)])
        .expect("seed error log");
    let flush_dir = dir.clone();
    let flush_url = url.clone();
    let flush = tokio::spawn(async move {
        flush_error_log_entries(&flush_dir, &flush_url).await.expect("flush")
    });
    wait_until_seen(&seen, 1).await;
    let gate_for_opener = Arc::clone(&gate);
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        open_stall_gate(&gate_for_opener);
    });
    let panic_dir = dir.clone();
    let late = error_entry("err-race-p-b", "panic", "late panic", ts);
    tokio::task::spawn_blocking(move || {
        append_error_log_entry_from_sync(&panic_dir, &late);
    })
    .await
    .expect("sync append task");
    let out = flush.await.expect("flush task");
    assert_eq!(out["sent"], 1, "the seeded entry still flushes: {out}");
    let entries = error_log_entries(&dir);
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-p-b"),
        "the panic entry appended during the flush survives it: {:?}",
        entries.iter().map(|e| e.error_id.clone()).collect::<Vec<_>>()
    );
    assert!(
        entries.iter().any(|e| e.error_id == "err-race-p-a" && e.sent),
        "the seeded entry is marked sent: {:?}",
        entries.iter().map(|e| (e.error_id.clone(), e.sent)).collect::<Vec<_>>()
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn ui_feedback_entry_shares_text_only() {
    // #76: the UI send keeps the dialog's promise — "Only the text
    // below is ever shared": app version + OS for triage, and
    // nothing else. No project file, no recent activity.
    let entry = new_ui_feedback_entry("bug", "Crash on save", "Clicked Save and it crashed.");
    let context = entry.get("context").expect("context");
    assert!(context.get("app_version").and_then(|v| v.as_str()).is_some());
    assert!(context.get("os").and_then(|v| v.as_str()).is_some());
    assert!(context.get("project_file").is_none(), "no project file in a UI-submitted entry");
    assert!(context.get("recent_activity").is_none(), "no recent activity in a UI-submitted entry");
    assert_eq!(
        context.as_object().map(|o| o.len()),
        Some(2),
        "context is exactly app_version + os"
    );
}

#[test]
fn feedback_server_url_prefers_env_override() {
    // Only this test touches TITER_FEEDBACK_URL; it restores it after.
    let prev = std::env::var("TITER_FEEDBACK_URL").ok();
    std::env::set_var("TITER_FEEDBACK_URL", "http://127.0.0.1:9/mock");
    assert_eq!(feedback_server_url(), "http://127.0.0.1:9/mock");
    match prev {
        Some(v) => std::env::set_var("TITER_FEEDBACK_URL", v),
        None => std::env::remove_var("TITER_FEEDBACK_URL"),
    }
    assert_eq!(feedback_server_url(), FEEDBACK_SERVER_URL.unwrap());
}

#[test]
fn opt_in_record_round_trips_and_defaults_to_off() {
    let dir = feedback_test_dir("opt-in");
    let path = dir.join(OPT_IN_FILE);
    // No record yet: a fresh install reads as off.
    assert!(!read_opt_in_file(&path), "missing record means never opted in");
    write_opt_in_file(&path, true).expect("write opt-in");
    assert!(read_opt_in_file(&path), "opting in persists");
    write_opt_in_file(&path, false).expect("write opt-out");
    assert!(!read_opt_in_file(&path), "opting out persists");
    // The record is a boolean only — no secret in it.
    let text = std::fs::read_to_string(&path).expect("opt-in text");
    assert!(text.contains("\"enabled\":false"), "record names the choice: {text}");
    assert!(!text.contains("token"), "record holds no token");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn opt_in_record_malformed_reads_as_off() {
    let dir = feedback_test_dir("opt-in-malformed");
    let path = dir.join(OPT_IN_FILE);
    for bad in ["", "not json", "{\"enabled\":\"yes\"}", "{\"other\":true}", "{}"] {
        std::fs::write(&path, bad).expect("bad record");
        assert!(!read_opt_in_file(&path), "malformed record reads as off: {bad}");
    }
    let _ = std::fs::remove_dir_all(&dir);
}

/// The allowlist for these groups, as `expected_antigravity_entry` takes it.
fn allowed_for(groups: &[&str]) -> HashSet<String> {
    allowed_tools(&groups.iter().map(|g| g.to_string()).collect())
}

#[test]
fn antigravity_entry_derives_enabled_tools_from_the_allowlist() {
    let bridge = std::path::Path::new("/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    // Default allowlist (read group only): exactly the seven read
    // tools — no titer_send_feedback, because the server does not
    // advertise it either.
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read"]));
    assert_eq!(entry["command"], "/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    assert_eq!(
        entry["enabledTools"],
        json!([
            "titer_list_backups",
            "titer_list_plugin_analyses",
            "titer_list_projects",
            "titer_list_tables",
            "titer_read_graph",
            "titer_read_results",
            "titer_read_table_summary"
        ])
    );
    // read_more on: the entry gains exactly the read_more tools —
    // four, not five: titer_send_feedback lives in its own `feedback`
    // group now (seq 540: the old hardcoded five-tool list forbade it
    // in Antigravity while the server advertised it — and it is not a
    // read tool: it writes feedback.jsonl and POSTs with sharing on).
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read", "read_more"]));
    let tools: Vec<&str> = entry["enabledTools"]
        .as_array()
        .expect("enabledTools array")
        .iter()
        .filter_map(|v| v.as_str())
        .collect();
    assert!(!tools.contains(&"titer_send_feedback"), "feedback is not a read tool: {tools:?}");
    assert_eq!(tools.len(), 11, "seven read + four read-more: {tools:?}");
    // feedback group on: the entry gains exactly titer_send_feedback.
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read", "feedback"]));
    let tools: Vec<&str> = entry["enabledTools"]
        .as_array()
        .expect("enabledTools array")
        .iter()
        .filter_map(|v| v.as_str())
        .collect();
    assert!(tools.contains(&"titer_send_feedback"), "feedback is in the entry: {tools:?}");
    assert_eq!(tools.len(), 8, "seven read + feedback: {tools:?}");
    // All groups on: Antigravity gets everything the server offers —
    // all 107 tools, including the destructive ones (seq 540: the
    // allowlist is the only gate; the entry must not narrow it).
    let all_groups: Vec<&str> = ALLOWLIST_GROUPS.iter().map(|g| g.id).collect();
    let entry = expected_antigravity_entry(bridge, &allowed_for(&all_groups));
    let tools: Vec<&str> = entry["enabledTools"]
        .as_array()
        .expect("enabledTools array")
        .iter()
        .filter_map(|v| v.as_str())
        .collect();
    assert_eq!(tools.len(), 107, "all tools on by default: {tools:?}");
    assert!(tools.contains(&"titer_delete_node"), "destructive tools included: {tools:?}");
    assert!(tools.contains(&"titer_run_script"), "destructive tools included: {tools:?}");
    assert!(tools.contains(&"titer_send_feedback"), "feedback included: {tools:?}");
    assert_eq!(entry["tools"]["titer_list_projects"]["eager"], true);
    assert_eq!(entry["timeoutSeconds"], 300);
    // Token safety: nothing secret in the entry — no headers, no
    // serverUrl, no env.
    assert!(entry.get("headers").is_none(), "no auth header in the entry");
    assert!(entry.get("serverUrl").is_none(), "stdio, not remote");
    assert!(entry.get("env").is_none(), "no env in the entry");
    assert!(
        !serde_json::to_string(&entry).unwrap().contains("Bearer"),
        "no bearer <redacted> in the entry"
    );
}

#[test]
fn antigravity_entry_omits_enabled_tools_when_asked() {
    // Seq 540: the omit shape (preferred once the live Mac check
    // confirms absent means "all") — no `enabledTools` key at all,
    // everything else identical.
    let bridge = std::path::Path::new("/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    let entry = expected_antigravity_entry_with(bridge, &allowed_for(&["read"]), true);
    assert_eq!(entry["command"], "/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    assert!(entry.get("enabledTools").is_none(), "omit means no key: {entry}");
    assert_eq!(entry["tools"]["titer_list_projects"]["eager"], true);
    assert_eq!(entry["timeoutSeconds"], 300);
    // And the shipped shape still carries the full derived list.
    let entry = expected_antigravity_entry_with(bridge, &allowed_for(&["read"]), false);
    assert_eq!(entry["enabledTools"].as_array().expect("list").len(), 7);
}

#[test]
fn antigravity_entry_needs_reapply_only_for_a_stale_titer_entry() {
    let bridge = std::path::Path::new("/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read", "read_more"]));
    // No titer entry at all (never connected): never create one.
    assert!(!antigravity_entry_needs_reapply(&json!({ "mcpServers": {} }), &entry, bridge));
    assert!(!antigravity_entry_needs_reapply(&json!({ "mcpServers": { "other": {} } }), &entry, bridge));
    // Already the current entry: nothing to do.
    assert!(!antigravity_entry_needs_reapply(
        &json!({ "mcpServers": { "titer": entry } }),
        &entry,
        bridge
    ));
    // The pre-seq-540 five-tool entry: stale, must be re-applied.
    let stale = json!({
        "command": "/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge",
        "enabledTools": [
            "titer_list_projects",
            "titer_list_tables",
            "titer_read_table_summary",
            "titer_read_results",
            "titer_read_graph"
        ],
        "tools": { "titer_list_projects": { "eager": true } },
        "timeoutSeconds": 300
    });
    assert!(antigravity_entry_needs_reapply(
        &json!({ "mcpServers": { "titer": stale } }),
        &entry,
        bridge
    ));
    // Issue 94: a remote "titer" entry (URL, no command) is the user's
    // configuration, not ours — it differs from the expected entry but
    // must never be re-applied. Pre-fix this assertion fails.
    let remote = json!({
        "url": "https://example.com/mcp",
        "headers": { "Authorization": "Bearer x" }
    });
    assert!(!antigravity_entry_needs_reapply(&json!({ "mcpServers": { "titer": remote } }), &entry, bridge));
    // Issue 94: a user-customized local entry (a different bridge) is
    // the user's configuration too — never re-applied. Pre-fix this
    // assertion fails.
    let custom = json!({
        "command": "/usr/local/bin/other-bridge",
        "tools": { "titer_list_projects": { "eager": true } },
        "timeoutSeconds": 300
    });
    assert!(!antigravity_entry_needs_reapply(&json!({ "mcpServers": { "titer": custom } }), &entry, bridge));
}

#[test]
fn get_info_advertises_tools_list_changed() {
    // Issue 93: compliant MCP clients ignore `notifications/tools/
    // list_changed` unless the initialize result advertises
    // `capabilities.tools.listChanged`. Pre-fix this test fails
    // (list_changed is None).
    let info = TiterMcpServer::new(job_state()).get_info();
    assert_eq!(
        info.capabilities.tools.as_ref().and_then(|t| t.list_changed),
        Some(true),
        "get_info must advertise tools.listChanged: {:?}",
        info.capabilities.tools
    );
}

#[tokio::test]
async fn disable_server_drops_registered_peers() {
    // Issue 93: `mcp_set_enabled(false)` left disconnected peer
    // handles in `inner.peers`, so a later re-enable could notify a
    // dead session. A live session registers its peer in `initialize`
    // (seq 540); disabling must drop it. Pre-fix this test fails
    // (the dead handle is still in `peers`).
    let state = job_state();
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let cancel = CancellationToken::new();
    let router = mcp_router(state.clone(), cancel.child_token());
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.expect("bind");
    let port = listener.local_addr().expect("addr").port();
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    let url = format!("http://127.0.0.1:{port}{MCP_PATH}");
    let client = reqwest::Client::new();
    let (_init, session) = mcp_post(
        &client,
        &url,
        None,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": { "protocolVersion": "2025-11-25", "capabilities": {},
                            "clientInfo": { "name": "br-93-94-pin", "version": "0" } } }),
    )
    .await;
    let _session = session.expect("session id");
    assert_eq!(state.lock().peers.len(), 1, "initialize registers the peer");
    let stopped = state.disable_server();
    assert!(stopped.is_none(), "no server was running in-process");
    assert!(state.lock().peers.is_empty(), "disable drops every registered peer");
    assert!(!state.lock().enabled, "disable marks the server off");
    server.abort();
}

#[test]
fn strip_jsonc_keeps_strings_and_drops_comments_and_trailing_commas() {
    // `//` inside a string is data; a real comment is not.
    let text = r#"{
        // a line comment
        "url": "http://127.0.0.1:18741/mcp", /* block */
        "tools": ["a", "b",],
    }"#;
    let parsed = parse_antigravity_config(text).expect("jsonc parses");
    assert_eq!(parsed["url"], "http://127.0.0.1:18741/mcp");
    assert_eq!(parsed["tools"], json!(["a", "b"]));
    // Strict JSON still parses (fast path, no stripping).
    assert!(parse_antigravity_config(r#"{"a": 1}"#).is_ok());
    // Garbage stays garbage — never silently "fixed" into a write.
    assert!(parse_antigravity_config("{nope").is_err());
    assert!(parse_antigravity_config("").is_err());
}

#[test]
fn antigravity_write_keeps_other_servers_and_backs_up() {
    let dir = feedback_test_dir("antigravity-write");
    let path = dir.join("mcp_config.json");
    let original = "{\n  \"mcpServers\": {\n    \"other\": { \"command\": \"other-bin\" }\n  }\n}\n";
    std::fs::write(&path, original).expect("original config");
    let bridge = std::path::Path::new("/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read"]));
    let current = read_antigravity_config(&path).expect("read").expect("present");
    write_antigravity_entry(&path, Some(current), &entry).expect("write");
    // Backup holds the original bytes.
    let backup = std::fs::read_to_string(dir.join("mcp_config.json.titer-bak")).expect("backup");
    assert_eq!(backup, original, "backup is byte-identical to the original");
    // The new file keeps the other server and adds titer.
    let back = read_antigravity_config(&path).expect("re-read").expect("present");
    assert_eq!(back["mcpServers"]["other"]["command"], "other-bin");
    assert_eq!(back["mcpServers"]["titer"], entry);
    // Re-reading now reports the entry as already connected.
    assert_eq!(
        back.get("mcpServers").and_then(|s| s.get("titer")),
        Some(&entry),
        "written entry matches the expected entry"
    );
    // No temp file left behind.
    assert!(
        std::fs::read_dir(&dir).expect("list").count() == 2,
        "only config + backup remain, no temp file"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn antigravity_write_refuses_a_broken_config_and_a_non_object() {
    let dir = feedback_test_dir("antigravity-broken");
    let path = dir.join("mcp_config.json");
    std::fs::write(&path, "{broken").expect("broken config");
    assert!(read_antigravity_config(&path).is_err(), "broken config is an error, not a wipe");
    let bridge = std::path::Path::new("/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read"]));
    // A top-level array is not a config object: refuse, leave the file alone.
    let before = std::fs::read_to_string(&path).expect("before");
    assert!(
        write_antigravity_entry(&path, Some(json!([1, 2])), &entry).is_err(),
        "non-object doc is refused"
    );
    assert_eq!(std::fs::read_to_string(&path).expect("after"), before, "file untouched");
    // A non-object mcpServers is refused the same way.
    assert!(
        write_antigravity_entry(&path, Some(json!({ "mcpServers": "nope" })), &entry).is_err(),
        "non-object mcpServers is refused"
    );
    assert_eq!(std::fs::read_to_string(&path).expect("after2"), before, "file still untouched");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn antigravity_write_creates_a_fresh_config() {
    let dir = feedback_test_dir("antigravity-fresh");
    let path = dir.join("mcp_config.json");
    let bridge = std::path::Path::new("/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read"]));
    assert!(read_antigravity_config(&path).expect("read").is_none(), "absent file reads as none");
    write_antigravity_entry(&path, None, &entry).expect("fresh write");
    let back = read_antigravity_config(&path).expect("re-read").expect("present");
    assert_eq!(back["mcpServers"]["titer"], entry);
    assert!(!dir.join("mcp_config.json.titer-bak").exists(), "no backup when there was no file");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn chatgpt_plugins_url_is_the_plugins_page() {
    // The open-ChatGPT command navigates to the Plugins page — the
    // page whose Add button opens "Connect to a custom MCP". It must
    // stay the /plugins page, not the docs or the marketing site.
    assert_eq!(CHATGPT_PLUGINS_URL, "https://chatgpt.com/plugins");
}

#[test]
fn arg_schemas_name_every_accepted_table_type_and_color_mode() {
    // B-48/B-49: the handlers accept parts-of-whole and monochrome,
    // so the generated input schemas must say so.
    let schema_text = serde_json::to_string(&schemars::schema_for!(CreateTableArgs)).expect("schema serializes");
    assert!(schema_text.contains("parts-of-whole"), "create-table schema omits parts-of-whole: {schema_text}");
    for args in [
        serde_json::to_string(&schemars::schema_for!(ExportGraphArgs)).expect("schema serializes"),
        serde_json::to_string(&schemars::schema_for!(ExportFigureArgs)).expect("schema serializes"),
        serde_json::to_string(&schemars::schema_for!(CopyGraphImageArgs)).expect("schema serializes"),
    ] {
        assert!(args.contains("monochrome"), "color_mode schema omits monochrome: {args}");
    }
}

#[test]
fn export_extension_is_appended_when_the_dot_is_not_a_real_extension() {
    // Issue 48: "Fig 1.2" has no real extension — its "2" is not one.
    assert_eq!(ensure_export_extension("/tmp/Fig 1.2", "png"), "/tmp/Fig 1.2.png");
    assert_eq!(ensure_export_extension("/tmp/Fig 1.2", "pdf"), "/tmp/Fig 1.2.pdf");
    // A dot in a Windows parent directory is not the file's extension.
    assert_eq!(
        ensure_export_extension("C:\\Users\\alice.smith\\Desktop\\plot", "png"),
        "C:\\Users\\alice.smith\\Desktop\\plot.png"
    );
    // Controls: the target extension (and its aliases) stay.
    assert_eq!(ensure_export_extension("/tmp/fig.png", "png"), "/tmp/fig.png");
    assert_eq!(ensure_export_extension("/tmp/figure.jpeg", "jpg"), "/tmp/figure.jpeg");
    assert_eq!(ensure_export_extension("/tmp/figure.tif", "tiff"), "/tmp/figure.tif");
    // A mismatched writable extension is corrected to the target, so
    // PNG bytes never land in a ".jpg"-named file (B-54).
    assert_eq!(ensure_export_extension("/tmp/figure.jpg", "png"), "/tmp/figure.png");
    assert_eq!(ensure_export_extension("/tmp/figure.docx", "png"), "/tmp/figure.png");
    assert_eq!(ensure_export_extension("/tmp/Talk.key", "key"), "/tmp/Talk.key");
    assert_eq!(ensure_export_extension("/tmp/fig", "png"), "/tmp/fig.png");
    assert_eq!(ensure_export_extension("/tmp/figure.", "png"), "/tmp/figure.png");
}

#[tokio::test]
async fn recommend_tests_validates_inputs_and_enqueues_job() {
    let state = job_state();
    let allowlist_dir = allowlist_scratch_dir("recommend-tests", &["analyses"]);
    state.lock().dir = Some(allowlist_dir.clone());
    state.lock().last_published = Some("project-1".to_string());
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let cancel = CancellationToken::new();
    let router = mcp_router(state.clone(), cancel.child_token());
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.expect("bind");
    let port = listener.local_addr().expect("addr").port();
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    let url = format!("http://127.0.0.1:{port}{MCP_PATH}");
    let client = reqwest::Client::new();

    let (_, session) = mcp_post(
        &client,
        &url,
        None,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": { "protocolVersion": "2025-11-25", "capabilities": {},
                            "clientInfo": { "name": "recommend-test", "version": "0" } } }),
    )
    .await;
    let session = session.expect("session");
    let _ = mcp_post(&client, &url, Some(&session), json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })).await;

    let (bad_goal, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(2, "titer_recommend_tests", json!({ "goal": "bogus-goal" })),
    )
    .await;
    assert_eq!(bad_goal["result"]["isError"], true);
    assert!(call_raw_text(&bad_goal).contains("Unknown guidance goal"));

    let (bad_table, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(3, "titer_recommend_tests", json!({ "goal": "compare", "table_id": "missing-table" })),
    )
    .await;
    assert_eq!(bad_table["result"]["isError"], true);
    assert!(call_raw_text(&bad_table).contains("No node with id"));

    let state_for_worker = state.clone();
    let worker = tokio::spawn(async move {
        for _ in 0..50 {
            let jobs = state_for_worker.take_jobs("project-1");
            if let Some(job) = jobs.into_iter().next() {
                assert_eq!(job.action, "recommend-tests");
                assert_eq!(job.args["table_id"], "t1");
                let _ = state_for_worker.complete_job(
                    "project-1",
                    &job.job_id,
                    JobStatus::Done,
                    Some(json!({
                        "answers": { "goal": "compare", "outcome": "continuous", "groups": 2 },
                        "table": { "id": "t1" },
                        "recommendations": [],
                        "follow_up_questions": []
                    })),
                    None,
                    None,
                );
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    });

    let (ok_resp, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            4,
            "titer_recommend_tests",
            json!({ "project_id": "project-1", "table_id": "t1", "goal": "compare", "outcome": "continuous", "groups": 2 }),
        ),
    )
    .await;
    worker.await.expect("worker");
    assert_ne!(ok_resp["result"]["isError"], true, "unexpected error: {ok_resp}");
    assert_eq!(call_text(&ok_resp)["table"]["id"], "t1");

    server.abort();
    let _ = std::fs::remove_dir_all(&allowlist_dir);
}

#[tokio::test]
async fn floating_note_tools_validate_and_dispatch_over_http() {
    let state = job_state();
    let allowlist_dir = allowlist_scratch_dir("floating-notes", &["read", "graphs"]);
    state.lock().dir = Some(allowlist_dir.clone());
    state.lock().last_published = Some("project-1".to_string());
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let cancel = CancellationToken::new();
    let router = mcp_router(state.clone(), cancel.child_token());
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.expect("bind");
    let port = listener.local_addr().expect("addr").port();
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, router).await;
    });
    let url = format!("http://127.0.0.1:{port}{MCP_PATH}");
    let client = reqwest::Client::new();

    let (_, session) = mcp_post(
        &client,
        &url,
        None,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": { "protocolVersion": "2025-11-25", "capabilities": {},
                            "clientInfo": { "name": "floating-notes-test", "version": "0" } } }),
    )
    .await;
    let session = session.expect("session");
    let _ = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
    )
    .await;

    let (bad_color, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            2,
            "titer_add_floating_note",
            json!({ "project_id": "project-1", "node_id": "t1", "text": "Hi", "color": "purple" }),
        ),
    )
    .await;
    assert_eq!(bad_color["result"]["isError"], true);
    assert!(call_raw_text(&bad_color).contains("Unknown floating note color"), "{bad_color}");

    let (empty_update, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            3,
            "titer_update_floating_note",
            json!({ "project_id": "project-1", "node_id": "t1", "note_id": "n1" }),
        ),
    )
    .await;
    assert_eq!(empty_update["result"]["isError"], true);
    assert!(call_raw_text(&empty_update).contains("at least one of"), "{empty_update}");

    let state_for_worker = state.clone();
    let worker = tokio::spawn(async move {
        for _ in 0..50 {
            let jobs = state_for_worker.take_jobs("project-1");
            if let Some(job) = jobs.into_iter().next() {
                assert_eq!(job.action, "add-floating-note");
                assert_eq!(job.args["node_id"], "t1");
                assert_eq!(job.args["text"], "Check replicate 3");
                let _ = state_for_worker.complete_job(
                    "project-1",
                    &job.job_id,
                    JobStatus::Done,
                    Some(json!({
                        "project_id": "project-1",
                        "node_id": "t1",
                        "note_id": "note_test1",
                        "note": { "id": "note_test1", "text": "Check replicate 3", "color": "green", "x": 24, "y": 24 }
                    })),
                    None,
                    Some(json!({ "note_id": "note_test1" })),
                );
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    });

    let (add_resp, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            4,
            "titer_add_floating_note",
            json!({ "project_id": "project-1", "node_id": "t1", "text": "Check replicate 3", "color": "green" }),
        ),
    )
    .await;
    worker.await.expect("worker");
    assert_ne!(add_resp["result"]["isError"], true, "unexpected error: {add_resp}");
    assert_eq!(call_text(&add_resp)["note_id"], "note_test1");

    server.abort();
    let _ = std::fs::remove_dir_all(&allowlist_dir);
}
