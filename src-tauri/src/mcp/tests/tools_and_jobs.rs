use super::*;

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
fn search_nodes_include_content_finds_info_constants_and_floating_notes() {
    let mut snap = snapshot();
    snap["nodes"]["t1"]["floatingNotes"] = json!([
        { "id": "fn1", "text": "Verify zebra control batch", "color": "yellow", "x": 10, "y": 20 }
    ]);
    // Default (include_content = false) does not search notes or info constants.
    let (default_dose, default_total) = search_nodes(&snap, "dose", None);
    assert_eq!(default_total, 2, "{default_dose:?}");
    assert!(default_dose[0].get("matched_in").is_none(), "default shape unchanged");
    assert_eq!(search_nodes(&snap, "10 nm", None).1, 0);
    assert_eq!(search_nodes(&snap, "zebra", None).1, 0);

    // include_content = true matches Info Sheet constant, Info Sheet notes, and floating notes.
    let (by_const, const_total) = search_nodes_with_options(&snap, "10 nm", None, true);
    assert_eq!(const_total, 1);
    assert_eq!(by_const[0]["id"], "i1");
    assert_eq!(by_const[0]["matched_in"], "info_constant");

    let (by_info_notes, info_notes_total) = search_nodes_with_options(&snap, "plate 3 notes", Some("info"), true);
    assert_eq!(info_notes_total, 1);
    assert_eq!(by_info_notes[0]["matched_in"], "info_notes");

    let (by_float, float_total) = search_nodes_with_options(&snap, "zebra", Some("table"), true);
    assert_eq!(float_total, 1);
    assert_eq!(by_float[0]["id"], "t1");
    assert_eq!(by_float[0]["matched_in"], "floating_note");

    // Kind filter still excludes non-matching kinds.
    assert_eq!(search_nodes_with_options(&snap, "zebra", Some("info"), true).1, 0);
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
    assert_eq!(out["panels"][0]["kind"], "graph");
    assert_eq!(out["panels"][0]["analysis_id"], serde_json::Value::Null);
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
fn withdraw_result_drops_only_the_exact_outcome() {
    // Sweep 129 M3: a publish that turned stale/frozen during its
    // await is withdrawn — but only the exact outcome, so a fresher
    // publish from another run is never withdrawn by a stale job,
    // and no tombstone blocks the next legitimate publish.
    let state = job_state();
    let key = ("project-1".to_string(), "a1".to_string());
    state.lock().results.insert(key.clone(), json!({ "fp": 1 }));
    state.withdraw_result("project-1", "a1", &json!({ "fp": 2 }));
    assert!(state.lock().results.contains_key(&key), "a different outcome stands");
    state.withdraw_result("project-1", "a1", &json!({ "fp": 1 }));
    assert!(!state.lock().results.contains_key(&key), "the exact outcome is withdrawn");
    assert!(
        !state.lock().cancelled_results.contains(&key),
        "withdraw leaves no tombstone"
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
    assert_eq!(ANALYSIS_TYPES.len(), 64, "one entry per AnalysisType: {ANALYSIS_TYPES:?}");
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

#[test]
fn update_figure_description_has_no_over_escaped_quotes() {
    // Pre-fix FAIL pin (sweep 129): the results-panel kind shipped
    // with a literal backslash-quote (three backslashes in source)
    // where every sibling kind has a plain quote, so clients saw
    // ({ kind: \"results\", analysisId }).
    let tools = TiterMcpServer::new(job_state()).tool_router.list_all();
    let desc_of = |name: &str| {
        tools
            .iter()
            .find(|t| t.name.as_ref() == name)
            .and_then(|t| t.description.as_deref())
            .unwrap_or("")
            .to_string()
    };
    let desc = desc_of("titer_update_figure");
    assert!(desc.contains("{ kind: \"results\", analysisId }"), "{desc}");
    assert!(desc.contains("{ kind: \"blank\" }"), "{desc}");
    assert!(!desc.contains("\\\""), "no literal backslash-quote: {desc}");
    // Sweep 129 stale-prose bundle: drafting dispatches as a job in a
    // project window, and its description must say a project must be
    // open (as titer_sample_size_power already did).
    let draft = desc_of("titer_draft_workflow");
    assert!(draft.contains("A project must be open"), "{draft}");
    // rm-anova lists "auto" in its own dfMethod enum now; the schema
    // description must not claim it is only listed under
    // mixed-effects.
    let schema = serde_json::from_str::<serde_json::Value>(ANALYSIS_PARAMS_SCHEMA_JSON)
        .expect("analysis-params-schema.json parses");
    let df = schema["rm-anova"]["params"]
        .as_array()
        .and_then(|params| params.iter().find(|p| p["name"] == "dfMethod"))
        .expect("rm-anova dfMethod");
    assert!(df["enum"].as_array().is_some_and(|e| e.iter().any(|v| v == "auto")), "{df}");
    let df_desc = df["description"].as_str().unwrap_or("");
    assert!(!df_desc.contains("listed in the mixed-effects"), "{df_desc}");
}

#[test]
fn rejection_log_args_never_carry_script_text() {
    // CodeRabbit #519: an allowlist rejection never reaches the
    // handler that replaces script text with its length, so the
    // rejection path applies the same minimization itself.
    let save = rejection_log_args(
        "titer_save_saved_script",
        json!({ "project_id": "project-1", "name": "Nightly", "text": "SetInfo 1", "confirm": true }),
    );
    assert!(save.get("text").is_none(), "no script text in the log args: {save}");
    assert_eq!(save["text_chars"], 9);
    // Sweep 173 D8: no other field values either — the script name
    // (and any arbitrary extra field) is a key only, never a value.
    assert!(save.get("name").is_none(), "no script name value in the log args: {save}");
    assert!(save.get("project_id").is_none(), "no project id value in the log args: {save}");
    assert!(!save.to_string().contains("Nightly"), "no name text at all: {save}");
    let keys = save["arg_keys"].as_array().expect("arg_keys list");
    assert!(keys.iter().any(|k| k == "name") && keys.iter().any(|k| k == "text"), "{save}");
    let run = rejection_log_args("titer_run_script", json!({ "script": "GoTo 1", "confirm": true }));
    assert!(run.get("script").is_none(), "no script text in the log args: {run}");
    assert_eq!(run["script_chars"], 6);
    let extra = rejection_log_args(
        "titer_run_script",
        json!({ "script": "GoTo 1", "details": "secret details", "name": "Nightly" }),
    );
    assert!(extra.get("details").is_none(), "no extra field value in the log args: {extra}");
    assert!(!extra.to_string().contains("secret"), "no extra field text at all: {extra}");
    // Sweep 171: other tools log argument keys only — a rejected
    // feedback call's summary/details and a rejected write-table's
    // rows are user content and never reach the log verbatim.
    let other = rejection_log_args("titer_delete_node", json!({ "node_id": "n1" }));
    assert_eq!(other["arg_keys"], json!(["node_id"]), "other tools log keys only: {other}");
    assert!(other.get("node_id").is_none(), "no arg values in the log args: {other}");
    let feedback = rejection_log_args(
        "titer_send_feedback",
        json!({ "summary": "secret summary", "details": "secret details" }),
    );
    assert!(feedback.get("summary").is_none(), "no feedback summary in the log args: {feedback}");
    assert!(feedback.get("details").is_none(), "no feedback details in the log args: {feedback}");
    assert!(!feedback.to_string().contains("secret"), "no feedback text at all: {feedback}");
    let keys = feedback["arg_keys"].as_array().expect("arg_keys list");
    assert!(keys.iter().any(|k| k == "summary") && keys.iter().any(|k| k == "details"), "{feedback}");
    let write = rejection_log_args(
        "titer_write_table",
        json!({ "table_id": "t1", "rows": [["secret cell"]] }),
    );
    assert!(write.get("rows").is_none(), "no write-table rows in the log args: {write}");
    assert!(!write.to_string().contains("secret cell"), "no cell text at all: {write}");
    assert_eq!(
        rejection_log_args("titer_delete_node", json!(["secret"])),
        json!({}),
        "non-object args log nothing"
    );
    // Sweep 170: a non-string text/script (object/array carrying
    // the script) is removed too, never logged verbatim.
    let obj = rejection_log_args(
        "titer_save_saved_script",
        json!({ "name": "Nightly", "text": { "body": "SetInfo 1" } }),
    );
    assert!(obj.get("text").is_none(), "object text removed: {obj}");
    assert!(obj["text_chars"].is_null(), "no count for a non-string: {obj}");
    let arr = rejection_log_args("titer_run_script", json!({ "script": ["GoTo 1"] }));
    assert!(arr.get("script").is_none(), "array script removed: {arr}");
}

#[test]
fn peek_job_does_not_start_the_retention_clock() {
    // Sweep 170: the saved-script boundary peeks before refusing a
    // cross-project read/cancel; peeking a terminal job must not
    // mark it read (that starts retention eviction), while the
    // allowed read_job still does.
    let state = job_state();
    let job = state.enqueue_job("project-1", "list-saved-scripts", json!({}), json!({})).expect("enqueue");
    state.take_jobs("project-1");
    state
        .complete_job("project-1", &job.job_id, JobStatus::Done, Some(json!({ "scripts": [] })), None, None)
        .expect("complete");
    assert!(state.peek_job(&job.job_id).is_some(), "peek sees the job");
    assert!(
        !state.lock().jobs_read_after_terminal.contains_key(&job.job_id),
        "peek does not mark the job read"
    );
    assert!(state.read_job(&job.job_id).is_some(), "read sees the job");
    assert!(
        state.lock().jobs_read_after_terminal.contains_key(&job.job_id),
        "the allowed read marks it read"
    );
}
