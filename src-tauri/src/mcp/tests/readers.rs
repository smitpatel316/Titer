use super::*;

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


#[test]
fn table_summary_reports_original_release_only_for_linked_tables() {
    let mut snap = snapshot();
    let summary = |snap: &serde_json::Value| table_summary("project-1", snap, "t1", false, 100).expect("summary");
    assert!(summary(&snap).get("release_source").is_none());
    snap["nodes"]["t1"]["releaseSource"] = json!({
        "pluginId": "example.results", "origin": "https://example.invalid",
        "labId": "lab-1", "runId": "run-2", "packageId": "pkg-3",
        "version": 3, "csvSha256": "a".repeat(64), "tableSha256": "b".repeat(64),
        "extra": "ignored",
    });
    let result = summary(&snap);
    let source = &result["release_source"];
    assert_eq!(source["packageId"], "pkg-3");
    assert_eq!(source["version"], 3);
    assert_eq!(source.as_object().unwrap().len(), 7);
    assert!(source.get("extra").is_none());
    assert!(result.get("values").is_none());
}

#[test]
fn undo_notice_reaches_discovery_payloads() {
    // Low #175: the publish undo notice rides both discovery
    // projections; absent/null/empty leaves the payload unchanged.
    let mut snap = two_table_snapshot();
    snap["undoNotice"] = json!("History was shortened to 50 steps.");
    let mut snapshots = HashMap::new();
    snapshots.insert("project-1".to_string(), snap);
    let listed = project_listing(&snapshots);
    assert_eq!(listed["projects"][0]["undo_notice"], "History was shortened to 50 steps.", "{listed}");
    let summed = project_summary(&snapshots);
    assert_eq!(summed["projects"][0]["undo_notice"], "History was shortened to 50 steps.", "{summed}");

    let mut plain = HashMap::new();
    plain.insert("project-1".to_string(), two_table_snapshot());
    let listed = project_listing(&plain);
    assert!(listed["projects"][0].get("undo_notice").is_none(), "{listed}");
}

#[test]
fn activity_line_truncation_stays_valid_json() {
    // Low #174: a long JSONL entry cut at 4,000 chars must still parse.
    let line = json!({ "tool": "titer_run_analysis", "error": "e".repeat(9000), "ok": false }).to_string();
    assert!(line.chars().count() > 4000);
    let out = truncate_activity_line(&line);
    assert!(out.chars().count() <= 4000, "{} chars", out.chars().count());
    let parsed: serde_json::Value = serde_json::from_str(&out).expect("valid JSON");
    assert_eq!(parsed["tool"], "titer_run_analysis", "{out}");
    // Short and non-JSON lines pass through the plain behaviour.
    assert_eq!(truncate_activity_line("short"), "short");
    let plain = "x".repeat(5000);
    assert!(truncate_activity_line(&plain).starts_with("xxxx"));
}

#[test]
fn list_tables_many_tables_follow_root_order_at_scale() {
    // L6 stress: 1000 tables whose rootOrder reverses name/insertion
    // order, plus one table missing from rootOrder. At this scale
    // the #117 payload cap keeps only the head of the rootOrder
    // listing and says so (truncated + total_tables), never
    // silently; the missing-from-rootOrder placement is pinned at
    // small scale above, where the cap does not cut it away.
    let n = 1000usize;
    let mut nodes = serde_json::Map::new();
    for i in 0..n {
        nodes.insert(
            format!("t{i}"),
            json!({"id": format!("t{i}"), "type": "table", "name": format!("Table {i:04}"), "parentId": null, "tableType": "column", "data": {"columns": ["", "A"], "rows": []}}),
        );
    }
    nodes.insert(
        "late".to_string(),
        json!({"id": "late", "type": "table", "name": "Aardvark", "parentId": null, "tableType": "column", "data": {"columns": ["", "A"], "rows": []}}),
    );
    let root: Vec<serde_json::Value> = (0..n).rev().map(|i| json!(format!("t{i}"))).collect();
    let snap = json!({"nodes": nodes, "rootOrder": root, "childOrder": {}, "activeNodeId": "t0"});
    let out = list_tables("project-1", &snap);
    let ids: Vec<&str> = out["tables"].as_array().unwrap().iter().map(|t| t["id"].as_str().unwrap()).collect();
    assert_eq!(out["total_tables"], n + 1, "{out}");
    assert_eq!(out["truncated"], true, "the cap must announce itself: {out}");
    assert_eq!(ids.len(), 100, "{out}");
    assert_eq!(ids[0], "t999");
    assert_eq!(ids[99], "t900", "the kept head follows rootOrder exactly: {out}");
}

#[test]
fn search_include_content_finds_table_data_notes() {
    // Sweep 157: data.notes was the one note field deep search skipped.
    let snap = json!({
        "nodes": {
            "t1": {"id": "t1", "type": "table", "name": "Assay", "parentId": null,
                   "tableType": "column",
                   "data": {"columns": ["", "A"], "rows": [], "notes": "Zebra-normalized plate"}},
        },
        "rootOrder": ["t1"], "childOrder": {"t1": []}, "activeNodeId": "t1",
    });
    let (matches, total) = search_nodes_with_options(&snap, "zebra", None, true);
    assert_eq!(total, 1);
    assert_eq!(matches[0]["id"], "t1");
    assert_eq!(matches[0]["matched_in"], "table_notes");
    // Without include_content the note text stays unsearched.
    let (_, total) = search_nodes_with_options(&snap, "zebra", None, false);
    assert_eq!(total, 0);
}

#[test]
fn search_nodes_counts_past_the_cap_at_scale() {
    // L6 stress: 250 matching analyses. search_nodes returns at most
    // SEARCH_MAX_RESULTS entries but the total counts every match, so
    // a capped call is visible to the caller, never silent.
    let mut nodes = serde_json::Map::new();
    for i in 0..250 {
        nodes.insert(
            format!("a{i}"),
            json!({"id": format!("a{i}"), "type": "analysis", "name": format!("Fit {i}"), "parentId": "t0", "analysisType": "linear-regression"}),
        );
    }
    nodes.insert(
        "t0".to_string(),
        json!({"id": "t0", "type": "table", "name": "Data", "parentId": null, "tableType": "column", "data": {"columns": ["", "A"], "rows": []}}),
    );
    let snap = json!({"nodes": nodes, "rootOrder": ["t0"], "childOrder": {"t0": []}, "activeNodeId": "t0"});
    let (matches, total) = search_nodes(&snap, "fit", Some("analysis"));
    assert_eq!(total, 250);
    assert_eq!(matches.len(), SEARCH_MAX_RESULTS);
}

// ── stress/ai-mcp-scale pins ──────────────────────────────────────────
// Behavior pins, not timing: payload sizes and truncation flags are
// deterministic. On base (origin/main readers) the payloads below
// ship whole and carry no truncated/total markers, so these fail;
// two of them (`table_summary_at`, `job_read_payload`) name new fns
// and fail to compile on base instead — noted per test.

fn payload_bytes(v: &serde_json::Value) -> usize {
    serde_json::to_string(v).map(|s| s.len()).unwrap_or(0)
}

fn many_tables_snapshot(n: usize) -> serde_json::Value {
    let mut nodes = serde_json::Map::new();
    let mut order: Vec<serde_json::Value> = Vec::new();
    for i in 0..n {
        let id = format!("t{i}");
        order.push(json!(id));
        nodes.insert(
            id.clone(),
            json!({ "id": id, "type": "table", "name": format!("Table {i}"), "parentId": null,
                "tableType": "column", "data": { "columns": ["", "A"], "rows": [["1", "2"]] } }),
        );
    }
    json!({ "nodes": nodes, "rootOrder": order, "childOrder": { "t0": [] } })
}

#[test]
fn table_summary_values_report_truncation() {
    // Pre-fix FAIL pin: the values dump said rows_returned/rows_total
    // but never `truncated`, and there was no next page to ask for.
    let snap = snapshot();
    let out = table_summary("project-1", &snap, "t1", true, 2).expect("summary");
    assert_eq!(out["values"]["truncated"], true, "{out}");
    assert_eq!(out["values"]["rows_total"], 4);
    assert_eq!(out["values"]["rows_returned"], 2);
    assert_eq!(out["values"]["next_offset"], 2);
    // A dump that fits says so: truncated false, no next_offset.
    let out = table_summary("project-1", &snap, "t1", true, 100).expect("summary");
    assert_eq!(out["values"]["truncated"], false, "{out}");
    assert!(out["values"].get("next_offset").is_none(), "{out}");
}

#[test]
fn table_summary_offset_pages_values() {
    // New fn on head (compile-fail on base): offset selects the page,
    // next_offset continues it, and the summary stats still cover
    // every row.
    let snap = snapshot();
    let out = table_summary_at("project-1", &snap, "t1", true, 1, 2).expect("summary");
    assert_eq!(out["values"]["offset"], 2);
    assert_eq!(out["values"]["rows"][0]["row"], 2);
    assert_eq!(out["values"]["next_offset"], 3);
    assert_eq!(out["values"]["truncated"], true);
    assert_eq!(out["rows"], 4);
    // At/past the end: no rows, not truncated, offset clamped to total.
    let out = table_summary_at("project-1", &snap, "t1", true, 2, 999).expect("summary");
    assert_eq!(out["values"]["rows_returned"], 0);
    assert_eq!(out["values"]["offset"], 4);
    assert_eq!(out["values"]["truncated"], false);
}

#[test]
fn table_summary_values_respect_byte_budget_on_wide_table() {
    // Pre-fix FAIL pin: max_rows alone bounded height, not bytes —
    // 1000 rows × 100 data columns serialized to ~538 KB (bench).
    let data_cols = 300usize;
    let mut columns: Vec<serde_json::Value> = vec![json!("")];
    for c in 0..data_cols {
        columns.push(json!(format!("Col{}", c + 1)));
    }
    let row: Vec<serde_json::Value> = std::iter::once(json!("r0"))
        .chain((0..data_cols).map(|_| json!(1.5)))
        .collect();
    let rows: Vec<serde_json::Value> = (0..50).map(|_| serde_json::Value::Array(row.clone())).collect();
    let snap = json!({
        "nodes": { "t1": { "id": "t1", "type": "table", "name": "Wide", "parentId": null,
            "tableType": "column", "data": { "columns": columns, "rows": rows } } },
        "rootOrder": ["t1"], "childOrder": { "t1": [] },
    });
    let out = table_summary("project-1", &snap, "t1", true, 1000).expect("summary");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["values"]["truncated"], true);
    // The counts stay honest about what survived the cap, and the
    // cursor continues exactly where the returned rows end — the
    // already-budgeted values page is exempt from the backstop, so
    // its rows keep every cell (sweep 128).
    let rows = out["values"]["rows"].as_array().expect("rows");
    assert_eq!(out["values"]["rows_returned"].as_u64().unwrap_or(0) as usize, rows.len());
    assert_eq!(out["values"]["next_offset"].as_u64().unwrap_or(0) as usize, rows.len());
    assert!(rows.iter().all(|r| r["cells"].as_array().map(|c| c.len()) == Some(data_cols + 1)), "{out}");
    assert_eq!(
        out["values"]["cells_returned"].as_u64().unwrap_or(0) as usize,
        rows.len() * (data_cols + 1)
    );
}

#[test]
fn read_results_caps_huge_outcome_with_flag() {
    // Pre-fix FAIL pin: a per-row outcome shipped whole — 5000
    // residual rows ~470 KB here; 500k rows measured 63 MB / ~9 s.
    let mut snap = snapshot();
    let residuals: Vec<serde_json::Value> =
        (0..5000).map(|i| json!({ "observed": i, "fitted": 1.5, "residual": 0.25 })).collect();
    snap["nodes"]["a1"]["cachedResult"] = json!({
        "testType": "multiple-regression",
        "stats": [{ "label": "R²", "value": 0.99 }],
        "residuals": residuals,
        "notes": "done",
    });
    let out = read_results("project-1", &snap, &HashMap::new(), "a1").expect("computed");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["result"]["stats"][0]["label"], "R²");
    assert!(out["result"]["residuals"].as_array().map(|r| r.len()).unwrap_or(usize::MAX) <= 1000);
    // A small outcome is byte-identical: no truncated keys appear.
    let small = read_results("project-1", &snapshot(), &{
        let mut m = HashMap::new();
        m.insert(("project-1".to_string(), "a1".to_string()), json!({ "notes": "EC50 = 3.2 nM" }));
        m
    }, "a1").expect("computed");
    assert!(small.get("truncated").is_none(), "{small}");
}

#[test]
fn project_listing_caps_many_objects_with_totals() {
    // Pre-fix FAIL pin: 2000 tables listed whole (~242 KB, bench);
    // counts now describe the whole project even when arrays are cut.
    let snap = many_tables_snapshot(2000);
    let mut snapshots = HashMap::new();
    snapshots.insert("project-1".to_string(), snap);
    let out = project_listing(&snapshots);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    let proj = &out["projects"][0];
    assert_eq!(proj["counts"]["tables"], 2000, "{out}");
    assert!(proj["tables"].as_array().map(|t| t.len()).unwrap_or(usize::MAX) < 2000);
}

#[test]
fn list_tables_caps_many_tables_with_total() {
    let snap = many_tables_snapshot(2000);
    let out = list_tables("project-1", &snap);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["total_tables"], 2000, "{out}");
    assert!(out["tables"].as_array().map(|t| t.len()).unwrap_or(usize::MAX) < 2000);
}

#[test]
fn read_floating_notes_caps_huge_note_list() {
    // Pre-fix FAIL pin: every note on the sheet, whole (~210 KB here).
    let notes: Vec<serde_json::Value> = (0..500)
        .map(|i| json!({ "id": format!("n{i}"), "text": "x".repeat(400), "color": "yellow" }))
        .collect();
    let snap = json!({ "nodes": { "t1": { "id": "t1", "type": "table", "name": "T", "floatingNotes": notes } } });
    let out = read_floating_notes("project-1", &snap, Some("t1")).expect("notes");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
}

#[test]
fn job_read_payload_caps_result_and_drops_args() {
    // New fn on head (compile-fail on base): titer_read_job used to
    // return the job's full result verbatim, args aside.
    let residuals: Vec<serde_json::Value> =
        (0..5000).map(|i| json!({ "observed": i, "residual": 0.25 })).collect();
    let job = Job {
        job_id: "job-1".to_string(),
        project_id: "project-1".to_string(),
        action: "run-analysis".to_string(),
        args: json!({ "rows": ["whole-table-worth"] }),
        status: JobStatus::Done,
        analysis_id: Some("a1".to_string()),
        created: serde_json::Value::Null,
        result: Some(json!({ "stats": [{ "label": "R²" }], "residuals": residuals })),
        error: None,
        created_ts: 1,
        started_ts: None,
        finished_ts: None,
    };
    let out = job_read_payload(&job);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert!(out.get("args").is_none(), "{out}");
    assert_eq!(out["result"]["stats"][0]["label"], "R²");
}

// ── sweep 128 pins: the cap bounds every read, honestly ──────────────

#[test]
fn rough_len_counts_serialized_length_exactly() {
    // Pre-fix FAIL pin: numbers counted a flat 24 (~6x over) and
    // strings 2x (control chars serialize 6x, so a 20k control-char
    // string counted ~40k and shipped ~120k whole).
    let v = json!({ "a": [1, 1.5, 1000000, true, false, null, "x\ny\"z\\", "\u{1}\u{1f}", "é"], "b": {} });
    assert_eq!(rough_len(&v), payload_bytes(&v));
    let mut big = json!({ "note": "\u{1}".repeat(20000) });
    assert_eq!(rough_len(&big), payload_bytes(&big));
    assert!(cap_tool_payload(&mut big));
    assert!(payload_bytes(&big) <= 64 * 1024, "payload {} bytes", payload_bytes(&big));
    assert_eq!(big["truncated"], true, "{big}");
}

#[test]
fn table_summary_numeric_pages_do_not_skip_rows() {
    // Pre-fix FAIL pin: 2000 rows × 5 numeric columns fit the
    // values budget, but the old rough_len over-counted numbers
    // ~6x, the backstop cut the page to 100 rows, and next_offset
    // still said 1000 — rows 100..999 silently skipped.
    let rows: Vec<serde_json::Value> = (0..2000).map(|i| json!([i, 1, 2, 3, 4, 5])).collect();
    let snap = json!({
        "nodes": { "t1": { "id": "t1", "type": "table", "name": "Numeric", "parentId": null,
            "tableType": "column", "data": { "columns": ["", "A", "B", "C", "D", "E"], "rows": rows } } },
        "rootOrder": ["t1"], "childOrder": { "t1": [] },
    });
    let out = table_summary_at("project-1", &snap, "t1", true, 1000, 0).expect("summary");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert!(out.get("truncated").is_none(), "in-budget page must not be backstop-cut: {out}");
    assert_eq!(out["values"]["rows_returned"], 1000, "{out}");
    assert_eq!(out["values"]["next_offset"], 1000, "{out}");
    assert_eq!(out["values"]["rows"][999]["row"], 999, "{out}");
    let out = table_summary_at("project-1", &snap, "t1", true, 1000, 1000).expect("summary");
    assert_eq!(out["values"]["rows"][0]["row"], 1000, "{out}");
    assert_eq!(out["values"]["rows_returned"], 1000, "{out}");
    assert_eq!(out["values"]["truncated"], false, "{out}");
    assert!(out["values"].get("next_offset").is_none(), "{out}");
}

#[test]
fn table_summary_backstop_recomputes_cursor_and_cells() {
    // A first row too wide for the values budget always goes out,
    // so the page itself is over budget and the backstop cuts its
    // cells: cells_returned, next_offset and the note must describe
    // what survived, not what was built (sweep 128).
    for (n_rows, expect_next) in [(5usize, true), (1usize, false)] {
        let data_cols = 20000usize;
        let mut columns: Vec<serde_json::Value> = vec![json!("")];
        for c in 0..data_cols {
            columns.push(json!(format!("Col{}", c + 1)));
        }
        let row: Vec<serde_json::Value> = std::iter::once(json!("r0"))
            .chain((0..data_cols).map(|_| json!(1.5)))
            .collect();
        let rows: Vec<serde_json::Value> =
            (0..n_rows).map(|_| serde_json::Value::Array(row.clone())).collect();
        let snap = json!({
            "nodes": { "t1": { "id": "t1", "type": "table", "name": "Wide", "parentId": null,
                "tableType": "column", "data": { "columns": columns, "rows": rows } } },
            "rootOrder": ["t1"], "childOrder": { "t1": [] },
        });
        let out = table_summary("project-1", &snap, "t1", true, 1000).expect("summary");
        assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
        let kept = out["values"]["rows"].as_array().expect("rows");
        let cells: usize =
            kept.iter().map(|r| r["cells"].as_array().map(|c| c.len()).unwrap_or(0)).sum();
        assert_eq!(out["values"]["rows_returned"].as_u64().unwrap_or(0) as usize, kept.len());
        assert_eq!(out["values"]["cells_returned"].as_u64().unwrap_or(0) as usize, cells);
        assert!(cells < data_cols + 1, "cells were cut: {out}");
        assert_eq!(out["values"]["truncated"], true, "{out}");
        let note = out["values"]["truncation_note"].as_str().unwrap_or("");
        if expect_next {
            assert_eq!(out["values"]["next_offset"], kept.len(), "{out}");
            assert!(note.contains(&format!("offset={}", kept.len())), "{note}");
        } else {
            // Every row shown, only cells cut: no next page.
            assert!(out["values"].get("next_offset").is_none(), "{out}");
            assert!(note.contains("Every row"), "{note}");
        }
    }
}

#[test]
fn read_results_and_info_sheet_cap_object_heavy_payloads() {
    // Pre-fix FAIL pin: objects were never truncated, so a
    // 20,000-key outcome/info object shipped ~318 KiB whole.
    let mut map = serde_json::Map::new();
    for i in 0..20000 {
        map.insert(format!("k{i:05}"), json!(i));
    }
    let mut snap = snapshot();
    snap["nodes"]["a1"]["cachedResult"] = serde_json::Value::Object(map.clone());
    let out = read_results("project-1", &snap, &HashMap::new(), "a1").expect("computed");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert!(out["result"].as_object().map(|o| o.len()).unwrap_or(usize::MAX) <= 1000, "{out}");

    let mut snap = snapshot();
    snap["nodes"]["i1"]["info"] = serde_json::Value::Object(map);
    let out = read_info_sheet("project-1", &snap, "i1").expect("info");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert!(out["info"].as_object().map(|o| o.len()).unwrap_or(usize::MAX) <= 1000, "{out}");
}

#[test]
fn read_results_stub_fallback_bounds_deep_object_tree() {
    // No gentler pass shrinks a deep tree of small objects (2 keys
    // and a 100-char leaf each): the last pass leaves a stub
    // instead of passing the payload through whole (sweep 128).
    fn tree(depth: usize) -> serde_json::Value {
        if depth == 0 {
            json!("x".repeat(100))
        } else {
            json!({ "a": tree(depth - 1), "b": tree(depth - 1) })
        }
    }
    let mut snap = snapshot();
    snap["nodes"]["a1"]["cachedResult"] = tree(11);
    let out = read_results("project-1", &snap, &HashMap::new(), "a1").expect("computed");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["result"], json!({}), "{out}");
}

#[test]
fn read_graph_and_figure_cap_with_totals() {
    // Pre-fix FAIL pin: neither read was capped at all.
    let mut snap = two_table_snapshot();
    snap["nodes"]["g1"]["sourceTableIds"] =
        json!((0..2000).map(|i| format!("x{i}")).collect::<Vec<_>>());
    snap["nodes"]["g1"]["graphOptions"]["title"] = json!("t".repeat(5000));
    let out = read_graph("project-1", &snap, "g1").expect("graph");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["total_extra_source_tables"], 2000, "{out}");
    assert!(out["extra_source_tables"].as_array().map(|a| a.len()).unwrap_or(usize::MAX) < 2000);
    assert_eq!(out["total_linked_analyses"], 0, "{out}");
    assert_eq!(out["total_figures"], 1, "{out}");

    let mut snap = two_table_snapshot();
    snap["nodes"]["f1"]["panels"] = json!((0..5000)
        .map(|i| json!({ "graphId": "g1", "row": i, "col": 0, "rowSpan": 1, "colSpan": 1 }))
        .collect::<Vec<_>>());
    let out = read_figure("project-1", &snap, "f1").expect("figure");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["total_panels"], 5000, "{out}");
    assert!(out["panels"].as_array().map(|a| a.len()).unwrap_or(usize::MAX) < 5000);
}

#[test]
fn search_jobs_activity_error_log_payloads_cap_with_totals() {
    // Pre-fix FAIL pin: none of these four reads had an aggregate
    // cap (search names/query, job count, activity lines, error
    // stacks were each unbounded in aggregate).
    let matches: Vec<serde_json::Value> = (0..100)
        .map(|i| json!({ "id": format!("a{i}"), "name": "n".repeat(2000), "kind": "analysis",
            "parent_id": "t0", "parent_name": "p".repeat(2000), "project_id": "project-1" }))
        .collect();
    let out = search_payload(&"q".repeat(5000), None, vec!["project-1".to_string()], matches, 250);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["total"], 250, "{out}");

    let jobs: Vec<Job> = (0..2000)
        .map(|i| Job {
            job_id: format!("job-{i}"),
            project_id: "project-1".to_string(),
            action: "run-analysis".to_string(),
            args: serde_json::Value::Null,
            status: JobStatus::Done,
            analysis_id: Some("a1".to_string()),
            created: serde_json::Value::Null,
            result: None,
            error: None,
            created_ts: i as u64,
            started_ts: None,
            finished_ts: None,
        })
        .collect();
    let out = jobs_payload(&jobs, 0);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["total_jobs"], 2000, "{out}");
    assert!(out["jobs"].as_array().map(|a| a.len()).unwrap_or(usize::MAX) < 2000);
    // Med #67: the omitted tail is reachable by paging — jobs_shown is
    // the post-cap count actually returned, so offset + jobs_shown
    // lands exactly on the first omitted job, and the last page holds
    // the newest job.
    let shown = out["jobs_shown"].as_u64().expect("jobs_shown") as usize;
    assert_eq!(shown, out["jobs"].as_array().unwrap().len(), "{out}");
    let page2 = jobs_payload(&jobs, shown);
    assert_eq!(page2["offset"], shown, "{page2}");
    assert_eq!(page2["jobs"][0]["job_id"], format!("job-{shown}"), "{page2}");
    let tail = jobs_payload(&jobs, 1999);
    assert_eq!(tail["jobs"].as_array().unwrap().len(), 1, "{tail}");
    assert_eq!(tail["jobs"][0]["job_id"], "job-1999", "{tail}");
    assert_eq!(tail["jobs_shown"], 1, "{tail}");
    assert_eq!(jobs_payload(&jobs, 5000)["jobs"].as_array().unwrap().len(), 0);

    // Activity keeps the newest end of the log tail, in stored order.
    let lines: Vec<String> =
        (0..500).map(|i| format!("line-{i:03}-{}", "x".repeat(400))).collect();
    let out = activity_payload(lines);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["total_lines"], 500, "{out}");
    let kept = out["lines"].as_array().expect("lines");
    assert!(kept.len() < 500, "{out}");
    // The kept lines are the newest contiguous suffix, in order
    // (CR on #229: whole-line drops, exact count is budget-derived).
    let first = kept.first().and_then(|l| l.as_str()).unwrap_or("");
    let first_idx: usize = first[5..8].parse().expect("line-NNN prefix");
    assert_eq!(first_idx, 500 - kept.len(), "{out}");
    assert!(kept.last().and_then(|l| l.as_str()).unwrap_or("").starts_with("line-499"), "{out}");

    // CR on #229: JSONL validity survives the AGGREGATE cap too, not
    // just the per-line cut — 100 long JSON entries, each pre-cut by
    // truncate_activity_line, must still parse after activity_payload.
    let json_lines: Vec<String> = (0..100)
        .map(|i| truncate_activity_line(&json!({ "i": i, "message": "m".repeat(5000) }).to_string()))
        .collect();
    let out = activity_payload(json_lines);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    let kept = out["lines"].as_array().expect("lines");
    assert!(!kept.is_empty(), "{out}");
    for line in kept {
        let text = line.as_str().expect("line text");
        serde_json::from_str::<serde_json::Value>(text)
            .unwrap_or_else(|e| panic!("kept line lost JSON validity ({e}): {text:.80}…"));
    }

    let entries: Vec<serde_json::Value> = (0..500)
        .map(|_| json!({ "message": "m".repeat(400), "stack": "s".repeat(400) }))
        .collect();
    let out = error_log_payload(entries, 5000);
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["total_entries"], 5000, "{out}");
    assert!(out["entries"].as_array().map(|a| a.len()).unwrap_or(usize::MAX) < 500);
}

#[test]
fn analysis_params_schema_advertises_runner_defaults() {
    // Pre-fix FAIL pin: multifactor/nested effectSizes and
    // multifactor fdrMethod/fdrQ carried no default, though the
    // runners treat omitted as true / bh / 5 (sweep 128).
    let default_of = |typ: &str, name: &str| {
        analysis_params_schema(typ)
            .and_then(|e| e.get("params").and_then(|p| p.as_array()).cloned())
            .and_then(|params| {
                params.iter().find(|p| p.get("name").and_then(|n| n.as_str()) == Some(name)).cloned()
            })
            .and_then(|p| p.get("default").cloned())
    };
    assert_eq!(default_of("multifactor-anova", "effectSizes"), Some(json!(true)));
    assert_eq!(default_of("nested-anova", "effectSizes"), Some(json!(true)));
    assert_eq!(default_of("multifactor-anova", "fdrMethod"), Some(json!("bh")));
    assert_eq!(default_of("multifactor-anova", "fdrQ"), Some(json!(5)));
}

// ── sweep 129 pins ───────────────────────────────────────────────────

#[test]
fn draft_workflow_payload_caps_file_and_issues_with_total() {
    // Pre-fix FAIL pin: titer_draft_workflow was the one read-only
    // tool returning its job result whole — a huge serialised `file`
    // or thousands of `issues` landed in model context uncapped
    // (new fn on head; the tool now routes through it).
    let issues: Vec<serde_json::Value> = (0..5000)
        .map(|i| json!({ "path": format!("steps[{i}]"), "message": "m".repeat(200) }))
        .collect();
    let out = draft_workflow_payload(json!({
        "project_id": "project-1", "valid": false, "workflow_id": "w1", "issues": issues,
    }));
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["valid"], false, "{out}");
    assert_eq!(out["total_issues"], 5000, "{out}");
    assert!(out["issues"].as_array().map(|a| a.len()).unwrap_or(usize::MAX) < 5000, "{out}");

    let out = draft_workflow_payload(json!({
        "project_id": "project-1", "valid": true, "workflow_id": "w1", "name": "Big",
        "file": "x".repeat(200_000),
    }));
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    // Sweep 131 Low #14: a truncated answer must not keep valid:true.
    assert_eq!(out["valid"], false, "{out}");
    assert!(out["file"].as_str().unwrap_or("").ends_with("…[truncated]"), "{out}");

    // Under the cap the answer is whole: no truncated flag, file and
    // issues intact, total_issues still honest.
    let out = draft_workflow_payload(json!({
        "project_id": "project-1", "valid": true, "workflow_id": "w1", "name": "Small",
        "file": "{\"id\":\"w1\"}",
    }));
    assert!(out.get("truncated").is_none(), "{out}");
    assert_eq!(out["valid"], true, "uncapped verdict stands: {out}");
    assert_eq!(out["file"], "{\"id\":\"w1\"}", "{out}");
    let out = draft_workflow_payload(json!({
        "project_id": "project-1", "valid": false, "workflow_id": null,
        "issues": [{ "path": "steps[0]", "message": "bad" }],
    }));
    assert!(out.get("truncated").is_none(), "{out}");
    assert_eq!(out["total_issues"], 1, "{out}");
    assert_eq!(out["issues"].as_array().map(|a| a.len()), Some(1), "{out}");
}

#[test]
fn table_summary_string_only_cell_cut_marks_values_truncated() {
    // Pre-fix FAIL pin: one row, one >64 KiB string cell — the
    // backstop cut the string but row/cell counts were unchanged, so
    // `values.truncated` stayed false while the root said truncated.
    let snap = json!({
        "nodes": { "t1": { "id": "t1", "type": "table", "name": "Notes", "parentId": null,
            "tableType": "column",
            "data": { "columns": ["", "A"], "rows": [["r0", "x".repeat(200_000)]] } } },
        "rootOrder": ["t1"], "childOrder": { "t1": [] },
    });
    let out = table_summary("project-1", &snap, "t1", true, 1000).expect("summary");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["values"]["truncated"], true, "{out}");
    assert_eq!(out["values"]["rows_returned"], 1, "{out}");
    assert!(out["values"].get("next_offset").is_none(), "{out}");
    let note = out["values"]["truncation_note"].as_str().unwrap_or("");
    assert!(note.contains("Every row"), "{note}");
    let cell = out["values"]["rows"][0]["cells"][1].as_str().unwrap_or("");
    assert!(cell.ends_with("…[truncated]"), "cell cut marker: {} chars", cell.chars().count());
}

#[test]
fn table_summary_envelope_cut_leaves_whole_values_page_untruncated() {
    // The watched-cut verdict is values-specific: when only the
    // column summaries are cut and the (exempt) values page is whole,
    // `values.truncated` must stay false.
    let data_cols = 5000usize;
    let mut columns: Vec<serde_json::Value> = vec![json!("")];
    for c in 0..data_cols {
        columns.push(json!(format!("Col{}", c + 1)));
    }
    let row: Vec<serde_json::Value> =
        std::iter::once(json!("r0")).chain((0..data_cols).map(|_| json!(1.5))).collect();
    let snap = json!({
        "nodes": { "t1": { "id": "t1", "type": "table", "name": "Wide", "parentId": null,
            "tableType": "column", "data": { "columns": columns, "rows": [row] } } },
        "rootOrder": ["t1"], "childOrder": { "t1": [] },
    });
    let out = table_summary("project-1", &snap, "t1", true, 1000).expect("summary");
    assert!(payload_bytes(&out) <= 64 * 1024, "payload {} bytes", payload_bytes(&out));
    assert_eq!(out["truncated"], true, "{out}");
    assert_eq!(out["values"]["truncated"], false, "{out}");
    assert_eq!(out["values"]["rows_returned"], 1, "{out}");
    assert_eq!(out["values"]["cells_returned"], data_cols + 1, "{out}");
}
