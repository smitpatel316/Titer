use super::*;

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


#[tokio::test]
async fn mcp_smoke_job_plumbing_over_http() {
    let state = job_state();
    // The allowlist gates tools/list and tools/call (contract §12):
    // this test drives all 142 tools, so it enables every group first.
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
        142,
        "ten read tools + four read-more tools + four discovery tools + ten project tools + five tab tools + twenty table tools + nineteen analysis tools (incl. three job tools) + twenty-nine graph/figure/info-sheet/drawing/floating-note/layout tools (incl. the titer_create_graph alias) + nine export tools + nine cloud tools + seven destructive tools + nine flow tools + five settings tools + two feedback tools: {names:?}"
    );
    assert!(names.contains(&"titer_list_backups"), "titer_list_backups missing from tools/list: {names:?}");
    assert!(names.contains(&"titer_repoint_analysis"), "titer_repoint_analysis missing from tools/list: {names:?}");
    for name in ["titer_batch_run_analysis", "titer_run_workflow", "titer_draft_workflow"] {
        assert!(names.contains(&name), "{name} missing from tools/list: {names:?}");
    }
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
        "titer_create_graph",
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
        "titer_run_workbench_calculator",
        "titer_recommend_tests",
        "titer_apply_method",
        "titer_apply_wand",
        "titer_run_script",
        "titer_list_saved_scripts",
        "titer_save_saved_script",
        "titer_delete_saved_script",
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

    // A table reference is visible through the existing read-only tool,
    // with neither the data dump nor a new write capability.
    assert!(names.contains(&"titer_read_table_summary"));
    state.lock().snapshots.get_mut("project-1").unwrap()["nodes"]["t1"]["releaseSource"] = json!({
        "pluginId": "example.results", "origin": "https://example.invalid",
        "labId": "lab-1", "runId": "run-2", "packageId": "pkg-3",
        "version": 3, "csvSha256": "a".repeat(64), "tableSha256": "b".repeat(64)
    });
    let (summary, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(1200, "titer_read_table_summary", json!({ "project_id": "project-1", "table_id": "t1" })),
    )
    .await;
    assert_eq!(call_text(&summary)["release_source"]["packageId"], "pkg-3");
    assert!(call_text(&summary).get("values").is_none());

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
        tools_call(112, "titer_flow_population_stats", json!({ "sample_id": "  " })),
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
        tools_call(120, "titer_export_flow_workspace", json!({ "path": "  " })),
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

    // Saved scripts (seq 964 setScripts closure): list dispatches to
    // the frontend; save/delete ask first (needs_confirm, nothing
    // enqueued), then the confirmed calls enqueue their jobs.
    let script_lister = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in script_lister.take_jobs("project-1") {
            if job.action != "list-saved-scripts" {
                continue;
            }
            let _ = script_lister.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "scripts": [{ "id": "s1", "name": "On open", "text": "GoTo D, 1", "runOnOpen": true, "runOnClose": false }] })),
                None,
                None,
            );
        }
    });
    let (saved_list, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(44, "titer_list_saved_scripts", json!({ "project_id": "project-1" })),
    )
    .await;
    assert_eq!(call_text(&saved_list)["scripts"][0]["name"], "On open");
    assert_eq!(call_text(&saved_list)["scripts"][0]["runOnOpen"], true);

    let (save_unconfirmed, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            45,
            "titer_save_saved_script",
            json!({ "project_id": "project-1", "name": "Nightly", "text": "SetInfo 1", "run_on_close": true }),
        ),
    )
    .await;
    assert_eq!(call_text(&save_unconfirmed)["needs_confirm"], true);
    assert!(
        call_raw_text(&save_unconfirmed).contains("runs by itself"),
        "save warning names the hook consequence: {}",
        call_raw_text(&save_unconfirmed)
    );
    assert!(state.take_jobs("project-1").is_empty(), "unconfirmed save enqueues nothing");

    let script_saver = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in script_saver.take_jobs("project-1") {
            if job.action != "save-saved-script" {
                continue;
            }
            assert_eq!(job.args["name"], "Nightly");
            assert_eq!(job.args["run_on_close"], true);
            let _ = script_saver.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "script": { "id": "s9", "name": "Nightly", "text": "SetInfo 1", "runOnOpen": false, "runOnClose": true }, "created": true, "count": 2 })),
                None,
                None,
            );
        }
    });
    let (saved_script, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            46,
            "titer_save_saved_script",
            json!({ "project_id": "project-1", "name": "Nightly", "text": "SetInfo 1", "run_on_close": true, "confirm": true }),
        ),
    )
    .await;
    assert_eq!(call_text(&saved_script)["created"], true);
    assert_eq!(call_text(&saved_script)["script"]["id"], "s9");

    // Empty name/text refuse before the confirm warning.
    let (save_empty, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(47, "titer_save_saved_script", json!({ "project_id": "project-1", "name": " ", "text": "SetInfo 1" })),
    )
    .await;
    assert_eq!(save_empty["result"]["isError"], true);
    assert!(call_raw_text(&save_empty).contains("empty"), "empty name: {}", call_raw_text(&save_empty));

    let (delete_unconfirmed, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(48, "titer_delete_saved_script", json!({ "project_id": "project-1", "script_id": "s9" })),
    )
    .await;
    assert_eq!(call_text(&delete_unconfirmed)["needs_confirm"], true);
    assert!(state.take_jobs("project-1").is_empty(), "unconfirmed delete enqueues nothing");

    let script_deleter = state.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        for job in script_deleter.take_jobs("project-1") {
            if job.action != "delete-saved-script" {
                continue;
            }
            assert_eq!(job.args["script_id"], "s9");
            let _ = script_deleter.complete_job(
                "project-1",
                &job.job_id,
                JobStatus::Done,
                Some(json!({ "script_id": "s9", "name": "Nightly", "deleted": true, "count": 1 })),
                None,
                None,
            );
        }
    });
    let (deleted_script, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(
            49,
            "titer_delete_saved_script",
            json!({ "project_id": "project-1", "script_id": "s9", "confirm": true }),
        ),
    )
    .await;
    assert_eq!(call_text(&deleted_script)["deleted"], true);

    // Confirm binding (CodeRabbit #519): a confirmed repeat that omits
    // project_id refuses instead of re-resolving the front window.
    for (id, tool, args) in [
        (50, "titer_save_saved_script", json!({ "name": "Nightly", "text": "SetInfo 2", "confirm": true })),
        (51, "titer_delete_saved_script", json!({ "script_id": "s9", "confirm": true })),
    ] {
        let (resp, _) = mcp_post(&client, &url, Some(&session), tools_call(id, tool, args)).await;
        assert_eq!(resp["result"]["isError"], true, "{tool} confirm without project_id refuses");
        assert!(call_raw_text(&resp).contains("project_id"), "{tool}: {}", call_raw_text(&resp));
    }
    assert!(state.take_jobs("project-1").is_empty(), "unbound confirms enqueue nothing");

    // Job-recovery boundary (CodeRabbit #519): a saved-script job's
    // result (script text) reads only for its own project.
    let script_job = state
        .list_jobs(Some("project-1"))
        .into_iter()
        .find(|j| j.action == "list-saved-scripts")
        .expect("list-saved-scripts job retained");
    for (id, args) in [
        (52, json!({ "job_id": script_job.job_id })),
        (53, json!({ "job_id": script_job.job_id, "project_id": "project-2" })),
    ] {
        let (resp, _) = mcp_post(&client, &url, Some(&session), tools_call(id, "titer_read_job", args)).await;
        assert_eq!(resp["result"]["isError"], true, "saved-script job read outside its project refuses");
        assert!(!call_raw_text(&resp).contains("GoTo D, 1"), "no script text leaks: {}", call_raw_text(&resp));
    }
    let (resp, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(54, "titer_read_job", json!({ "job_id": script_job.job_id, "project_id": "project-1" })),
    )
    .await;
    assert!(call_raw_text(&resp).contains("GoTo D, 1"), "own project recovers the result: {}", call_raw_text(&resp));

    // Sweep 170: cancel honours project_id too — a saved-script job
    // cancels only for its own project, and a named project that
    // does not own an ordinary job refuses instead of cancelling
    // across projects. The job is terminal (done), so an allowed
    // cancel reports done rather than erroring.
    for (id, args) in [
        (55, json!({ "job_id": script_job.job_id })),
        (56, json!({ "job_id": script_job.job_id, "project_id": "project-2" })),
    ] {
        let (resp, _) = mcp_post(&client, &url, Some(&session), tools_call(id, "titer_cancel_job", args)).await;
        assert_eq!(resp["result"]["isError"], true, "saved-script cancel outside its project refuses");
    }
    let (resp, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(57, "titer_cancel_job", json!({ "job_id": script_job.job_id, "project_id": "project-1" })),
    )
    .await;
    assert_ne!(resp["result"]["isError"], true, "own project cancels (reports done): {}", call_raw_text(&resp));

    // Sweep 171: read honours project_id the same way — an ordinary
    // job read under a project that does not own it refuses, while
    // its own project (or no project_id) still reads it.
    let ordinary_job = state.enqueue_job("project-1", "noop", json!({}), json!({})).expect("enqueue");
    let (resp, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        tools_call(58, "titer_read_job", json!({ "job_id": ordinary_job.job_id, "project_id": "project-2" })),
    )
    .await;
    assert_eq!(resp["result"]["isError"], true, "ordinary job read outside its project refuses");
    for (id, args) in [
        (59, json!({ "job_id": ordinary_job.job_id, "project_id": "project-1" })),
        (60, json!({ "job_id": ordinary_job.job_id })),
    ] {
        let (resp, _) = mcp_post(&client, &url, Some(&session), tools_call(id, "titer_read_job", args)).await;
        assert_ne!(resp["result"]["isError"], true, "own/unbound read answers: {}", call_raw_text(&resp));
    }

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
