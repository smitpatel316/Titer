use super::*;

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
    // A known `mcp/` directory with no allowlist record yet (fresh
    // install): the default-on allowlist — every group except
    // destructive/export/cloud/project/feedback/flow (96 of 141
    // tools). The opt-in tools must not be advertised to a fresh
    // client. (An unknown directory fails closed instead — sweep
    // 163, pinned below.)
    let state = job_state();
    let fresh_dir = allowlist_scratch_dir("fresh-default", &["read"]);
    std::fs::remove_file(fresh_dir.join(ALLOWLIST_FILE)).expect("no record yet");
    state.lock().dir = Some(fresh_dir.clone());
    state.lock().last_published = Some("project-1".to_string());
    state.lock().token = Some(SMOKE_TOKEN.to_string());
    let (url, client, cancel, server) = mcp_allowlist_harness(state.clone()).await;
    let session = mcp_initialize(&client, &url).await;

    let names = mcp_list_tool_names(&client, &url, &session).await;
    assert_eq!(names.len(), 96, "default tools/list is the 96 default-on tools: {names:?}");
    for on in ["titer_list_tables", "titer_create_table", "titer_run_analysis", "titer_build_graph", "titer_get_preferences", "titer_list_tabs", "titer_list_ai_providers", "titer_list_templates", "titer_list_gallery", "titer_list_saved_scripts", "titer_manage_template_folders", "titer_duplicate_gallery_graphs", "titer_inspect_export_preflight", "titer_read_provenance"] {
        assert!(names.contains(&on.to_string()), "{on} on by default: {names:?}");
    }
    for off in ["titer_delete_node", "titer_run_script", "titer_save_saved_script", "titer_delete_saved_script", "titer_export_graph", "titer_cloud_list", "titer_open_project", "titer_send_feedback", "titer_set_feedback_sharing", "titer_save_as_template", "titer_import_fcs", "titer_relink_office_document", "titer_diff_project", "titer_inspect_office_document", "titer_preview_script", "titer_export_ro_crate", "titer_apply_selective_merge"] {
        assert!(!names.contains(&off.to_string()), "{off} opt-in, not advertised: {names:?}");
    }

    // A disallowed call is rejected server-side with a message naming
    // the tool and the toggle — not run, not "tool not found".
    for tool in ["titer_delete_node", "titer_run_script", "titer_save_saved_script", "titer_delete_saved_script"] {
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
    assert_eq!(names2.len(), 19, "thirteen reads + six destructive tools: {names2:?}");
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

    // The first session follows the toggle too — it now lists 18, and
    // the previously-rejected call passes the gate (seq 540: the
    // allowlist is live per request, not frozen per session).
    let names_again = mcp_list_tool_names(&client, &url, &session).await;
    assert_eq!(names_again.len(), 19, "existing session follows the toggle: {names_again:?}");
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
    let _ = std::fs::remove_dir_all(&fresh_dir);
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
    assert_eq!(all.len(), 141, "tool inventory changed — assign the new tool a group: {all:?}");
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
fn allowlist_default_is_default_on_except_opt_in_groups() {
    let groups: HashSet<String> = ALLOWLIST_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
    for off in ["destructive", "export", "cloud", "project", "feedback", "flow"] {
        assert!(!groups.contains(off), "{off} stays opt-in");
    }
    let tools = allowed_tools(&groups);
    assert_eq!(tools.len(), 96, "96 default-on tools: {tools:?}");
    assert!(tools.contains("titer_create_table"));
    assert!(!tools.contains("titer_delete_node"));
    // Every group is either default-on or named opt-in — no group
    // can drift into neither bucket silently.
    assert_eq!(groups.len() + 6, ALLOWLIST_GROUPS.len());
}

#[test]
fn allowlist_file_read_defaults_and_ignores_unknown_groups() {
    let dir = allowlist_scratch_dir("read", &["read"]);
    // Missing file: the default.
    std::fs::remove_file(dir.join(ALLOWLIST_FILE)).expect("remove record");
    assert_eq!(read_allowlist_groups(&dir), ALLOWLIST_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect::<HashSet<_>>());
    // Malformed JSON: fail closed — nothing enabled, never the
    // default-on set (a corrupt record must not widen access).
    std::fs::write(dir.join(ALLOWLIST_FILE), "not json").expect("garbage record");
    assert!(read_allowlist_groups(&dir).is_empty(), "malformed record fails closed");
    // A record without a groups array: also fail closed.
    std::fs::write(dir.join(ALLOWLIST_FILE), "{\"ts\":0}").expect("no-groups record");
    assert!(read_allowlist_groups(&dir).is_empty(), "no-groups record fails closed");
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
fn allowlist_unversioned_read_only_record_migrates_once_custom_preserved() {
    // Sweep 163: a pre-2.16 record has no version and the old
    // fresh-install default was exactly ["read"], so honouring it
    // exactly blocked the 96-tool default-on set forever. It
    // migrates once to the default-on set, stamped; a custom
    // unversioned set is preserved; after the migration, turning
    // back down to exactly ["read"] is an explicit choice and
    // stays. An unknown directory fails closed (no 96 tools).
    let dir = allowlist_scratch_dir("migrate-read", &["read"]);
    let default: HashSet<String> =
        ALLOWLIST_DEFAULT_GROUPS.iter().map(|g| g.to_string()).collect();
    let read_version = |dir: &std::path::Path| -> Option<u64> {
        serde_json::from_str::<serde_json::Value>(
            &std::fs::read_to_string(dir.join(ALLOWLIST_FILE)).expect("record"),
        )
        .expect("record json")
        .get("version")
        .and_then(|v| v.as_u64())
    };
    assert_eq!(read_allowlist_groups(&dir), default, "unversioned [read] migrates to default-on");
    assert_eq!(allowed_tools(&read_allowlist_groups(&dir)).len(), 96, "96 tools after migration");
    assert_eq!(read_version(&dir), Some(ALLOWLIST_VERSION), "migration stamps the version");
    assert_eq!(read_allowlist_groups(&dir), default, "migrated once, not per read");

    // Post-migration opt-out down to exactly ["read"]: respected.
    let read_only: HashSet<String> = ["read".to_string()].into_iter().collect();
    write_allowlist_file(&dir, &read_only).expect("opt-out write");
    assert_eq!(read_version(&dir), Some(ALLOWLIST_VERSION), "settings write stamps the version");
    assert_eq!(read_allowlist_groups(&dir), read_only, "versioned [read] honoured exactly");
    assert_eq!(read_allowlist_groups(&dir), read_only, "and stays honoured on re-read");

    // Custom unversioned record: preserved exactly, only stamped.
    let custom = serde_json::json!({ "groups": ["read", "export"], "ts": 0 });
    std::fs::write(dir.join(ALLOWLIST_FILE), serde_json::to_string(&custom).expect("record json"))
        .expect("custom record");
    let custom_groups: HashSet<String> =
        ["read".to_string(), "export".to_string()].into_iter().collect();
    assert_eq!(read_allowlist_groups(&dir), custom_groups, "custom record preserved");
    assert_eq!(read_version(&dir), Some(ALLOWLIST_VERSION), "custom record stamped");
    assert_eq!(read_allowlist_groups(&dir), custom_groups, "custom record stays preserved");

    // Explicit empty unversioned record: preserved, never widened.
    let empty = serde_json::json!({ "groups": [], "ts": 0 });
    std::fs::write(dir.join(ALLOWLIST_FILE), serde_json::to_string(&empty).expect("record json"))
        .expect("empty record");
    assert!(read_allowlist_groups(&dir).is_empty(), "explicit empty stays empty");

    // Unknown directory: fail closed, never the 93-tool default.
    let stateless = McpState::default();
    assert!(load_allowlist(&stateless).is_empty(), "no directory means no tools");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn allowlist_concurrent_writes_never_share_a_temp_or_tear_the_record() {
    // Sweep 163: the allowlist write used a pid-only temp path, so
    // concurrent saves in one process shared it and could rename
    // each other's bytes; it also never fsynced. The write now
    // goes through `write_private_record` (pid+nanos temp,
    // create_new, 0600, fsync). Pin the behaviour: many concurrent
    // writers all succeed, the surviving record is one writer's
    // exact set (never torn), and no temp file is left behind.
    let dir = allowlist_scratch_dir("concurrent-write", &["read"]);
    let sets: Vec<HashSet<String>> = (0..8)
        .map(|i| {
            let mut groups: HashSet<String> = ["read".to_string()].into_iter().collect();
            if i % 2 == 0 {
                groups.insert("export".to_string());
            }
            if i % 3 == 0 {
                groups.insert("cloud".to_string());
            }
            groups
        })
        .collect();
    let barrier = std::sync::Arc::new(std::sync::Barrier::new(sets.len()));
    let handles: Vec<_> = sets
        .iter()
        .map(|groups| {
            let dir = dir.clone();
            let groups = groups.clone();
            let barrier = barrier.clone();
            std::thread::spawn(move || {
                barrier.wait();
                for _ in 0..25 {
                    write_allowlist_file(&dir, &groups).expect("concurrent write");
                }
            })
        })
        .collect();
    for handle in handles {
        handle.join().expect("writer thread");
    }
    let surviving = read_allowlist_groups(&dir);
    assert!(sets.contains(&surviving), "surviving record is one writer's exact set: {surviving:?}");
    let leftovers: Vec<String> = std::fs::read_dir(&dir)
        .expect("read dir")
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .filter(|name| name.contains(".tmp"))
        .collect();
    assert!(leftovers.is_empty(), "no temp file left behind: {leftovers:?}");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(dir.join(ALLOWLIST_FILE))
            .expect("record metadata")
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600, "record stays private");
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn allowlist_migration_and_settings_save_share_the_record_lock() {
    // Sweep 167: the migration read rechecked the record bytes and
    // then wrote, with nothing excluding a Settings save landing
    // between the recheck and the write — the save was overwritten
    // by the migrated defaults. Read-migrate-write and the save now
    // share `ALLOWLIST_LOCK` plus its lockfile companion (the chat
    // record pattern). Pin both halves: the lockfile excludes a
    // second holder and releases on drop, and a migrating read
    // racing an explicit save always ends on the explicit choice,
    // whichever runs first.
    let dir = allowlist_scratch_dir("lock167", &["read"]);
    let lock_path = dir.join(format!("{ALLOWLIST_FILE}.lock"));
    let first = acquire_allowlist_file_lock(&dir, Duration::from_millis(50));
    assert!(first.held, "first holder takes the lockfile");
    assert!(lock_path.exists(), "lockfile present while held");
    let second = acquire_allowlist_file_lock(&dir, Duration::ZERO);
    assert!(!second.held, "second holder is excluded while the lock is held");
    drop(second);
    assert!(lock_path.exists(), "an unheld acquisition never removes another holder's lockfile");
    drop(first);
    assert!(!lock_path.exists(), "drop releases the lockfile");

    let read_only: HashSet<String> = ["read".to_string()].into_iter().collect();
    for _ in 0..50 {
        // Reset to the unversioned pre-2.16 record each round.
        std::fs::write(dir.join(ALLOWLIST_FILE), "{\"groups\":[\"read\"],\"ts\":0}")
            .expect("unversioned record");
        let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
        let reader = {
            let dir = dir.clone();
            let barrier = barrier.clone();
            std::thread::spawn(move || {
                barrier.wait();
                read_allowlist_groups(&dir)
            })
        };
        let writer = {
            let dir = dir.clone();
            let read_only = read_only.clone();
            std::thread::spawn(move || {
                barrier.wait();
                write_allowlist_file(&dir, &read_only).expect("settings save");
            })
        };
        let _ = reader.join().expect("reader thread");
        writer.join().expect("writer thread");
        assert_eq!(
            read_allowlist_groups(&dir),
            read_only,
            "the explicit save is never overwritten by the migration"
        );
        assert!(!lock_path.exists(), "read/save leave no lockfile behind");
    }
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
    assert_eq!(tools.len(), 141, "tool count changed — update this pin");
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


/// The allowlist for these groups, as `expected_antigravity_entry` takes it.
fn allowed_for(groups: &[&str]) -> HashSet<String> {
    allowed_tools(&groups.iter().map(|g| g.to_string()).collect())
}

#[test]
fn antigravity_entry_derives_enabled_tools_from_the_allowlist() {
    let bridge = std::path::Path::new("/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    // Read group only (the pre-2.16 default): exactly the twelve
    // read tools (twelve since office inspection joined) — no titer_send_feedback, because the server does
    // not advertise it either.
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read"]));
    assert_eq!(entry["command"], "/Applications/Titer.app/Contents/MacOS/titer-stdio-bridge");
    assert_eq!(
        entry["enabledTools"],
        json!([
            "titer_inspect_export_preflight",
            "titer_inspect_office_document",
            "titer_list_backups",
            "titer_list_gallery",
            "titer_list_plugin_analyses",
            "titer_list_projects",
            "titer_list_saved_scripts",
            "titer_list_tables",
            "titer_preview_script",
            "titer_read_graph",
            "titer_read_provenance",
            "titer_read_results",
            "titer_read_table_summary"
        ])
    );
    // read_more on: the entry gains exactly the read_more tools —
    // four: titer_send_feedback lives in its own `feedback`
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
    assert_eq!(tools.len(), 17, "thirteen read + four read-more: {tools:?}");
    // feedback group on: the entry gains the two feedback tools.
    let entry = expected_antigravity_entry(bridge, &allowed_for(&["read", "feedback"]));
    let tools: Vec<&str> = entry["enabledTools"]
        .as_array()
        .expect("enabledTools array")
        .iter()
        .filter_map(|v| v.as_str())
        .collect();
    assert!(tools.contains(&"titer_send_feedback"), "feedback is in the entry: {tools:?}");
    assert!(tools.contains(&"titer_set_feedback_sharing"), "feedback sharing is in the entry: {tools:?}");
    assert_eq!(tools.len(), 15, "thirteen read + two feedback: {tools:?}");
    // All groups on: Antigravity gets everything the server offers —
    // all 141 tools, including the destructive ones (seq 540: the
    // allowlist is the only gate; the entry must not narrow it).
    let all_groups: Vec<&str> = ALLOWLIST_GROUPS.iter().map(|g| g.id).collect();
    let entry = expected_antigravity_entry(bridge, &allowed_for(&all_groups));
    let tools: Vec<&str> = entry["enabledTools"]
        .as_array()
        .expect("enabledTools array")
        .iter()
        .filter_map(|v| v.as_str())
        .collect();
    assert_eq!(tools.len(), 141, "all groups on means all tools: {tools:?}");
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
    assert_eq!(entry["enabledTools"].as_array().expect("list").len(), 13);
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
            "titer_list_saved_scripts",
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
    // Seq 757: create must be able to carry the marks write carries, or
    // excluded points silently re-enter fits.
    assert!(schema_text.contains("\"excluded\""), "create-table schema omits excluded: {schema_text}");
    assert!(schema_text.contains("\"cell_backgrounds\""), "create-table schema omits cell_backgrounds: {schema_text}");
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

#[test]
fn allowlist_steady_state_read_takes_no_lock() {
    // Sweep 170: read_allowlist_groups runs on every tools/list and
    // tools/call; the mutex + lockfile exist only for the one-time
    // migration write. A versioned (steady-state) record reads
    // unlocked — no lockfile is created, and a stale lockfile left
    // by a crashed instance neither delays nor is disturbed by the
    // read. Only a record needing migration takes the locks.
    let dir = allowlist_scratch_dir("fastpath170", &["read"]);
    std::fs::write(
        dir.join(ALLOWLIST_FILE),
        format!("{{\"groups\":[\"read\"],\"ts\":0,\"version\":{ALLOWLIST_VERSION}}}"),
    )
    .expect("versioned record");
    let lock_path = dir.join(format!("{ALLOWLIST_FILE}.lock"));
    assert!(!lock_path.exists(), "no lockfile before the read");
    let groups = read_allowlist_groups(&dir);
    assert_eq!(groups, ["read".to_string()].into_iter().collect::<HashSet<_>>());
    assert!(!lock_path.exists(), "a steady-state read creates no lockfile");
    // A stale lockfile from a crashed instance: the read still
    // answers from the record and leaves the lockfile alone.
    std::fs::write(&lock_path, "stale-token").expect("stale lockfile");
    let groups = read_allowlist_groups(&dir);
    assert_eq!(groups, ["read".to_string()].into_iter().collect::<HashSet<_>>());
    assert_eq!(
        std::fs::read_to_string(&lock_path).expect("lockfile untouched"),
        "stale-token",
        "the fast path never steals or removes the lockfile"
    );
    let _ = std::fs::remove_dir_all(&dir);
}
