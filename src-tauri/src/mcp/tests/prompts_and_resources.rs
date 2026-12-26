use super::*;

#[tokio::test]
async fn mcp_smoke_prompts_and_resources_over_http() {
    let state = job_state();
    let allowlist_dir = allowlist_scratch_dir("prompts-res", &["read"]);
    state.lock().dir = Some(allowlist_dir);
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

    let (init, session) = mcp_post(
        &client,
        &url,
        None,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": { "protocolVersion": "2025-11-25", "capabilities": {},
                            "clientInfo": { "name": "prompts-res-smoke", "version": "0" } } }),
    )
    .await;
    assert!(init["result"]["capabilities"]["prompts"].is_object());
    assert!(init["result"]["capabilities"]["resources"].is_object());
    let session = session.expect("session id");
    let _ = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
    )
    .await;

    // prompts/list
    let (plist, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 2, "method": "prompts/list", "params": {} }),
    )
    .await;
    let pnames: Vec<&str> = plist["result"]["prompts"]
        .as_array()
        .expect("prompts array")
        .iter()
        .filter_map(|p| p["name"].as_str())
        .collect();
    assert_eq!(pnames.len(), 5);
    assert!(pnames.contains(&"analyze-dose-response"));
    assert!(pnames.contains(&"prepare-nature-figure"));

    // prompts/get (valid + unknown)
    let (pget, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 3, "method": "prompts/get",
                "params": { "name": "analyze-dose-response", "arguments": { "table_name": "IC50 Plate" } } }),
    )
    .await;
    let msg = pget["result"]["messages"][0]["content"]["text"].as_str().expect("prompt text");
    assert!(msg.contains("IC50 Plate"));

    let (pbad, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 4, "method": "prompts/get",
                "params": { "name": "no-such-prompt" } }),
    )
    .await;
    assert!(pbad["error"].is_object());

    // resources/list
    let (rlist, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 5, "method": "resources/list", "params": {} }),
    )
    .await;
    let uris: Vec<&str> = rlist["result"]["resources"]
        .as_array()
        .expect("resources array")
        .iter()
        .filter_map(|r| r["uri"].as_str())
        .collect();
    assert_eq!(uris.len(), 3);
    assert!(uris.contains(&"titer://app/capabilities"));
    assert!(uris.contains(&"titer://app/citation"));
    assert!(uris.contains(&"titer://projects/list"));

    // resources/read (citation + capabilities + projects + unknown)
    let (rcite, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 6, "method": "resources/read",
                "params": { "uri": "titer://app/citation" } }),
    )
    .await;
    let cite_text = rcite["result"]["contents"][0]["text"].as_str().expect("citation text");
    assert!(cite_text.contains("10.5281/zenodo.24569160"));
    assert!(cite_text.contains("@software{"));

    let (rcap, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 7, "method": "resources/read",
                "params": { "uri": "titer://app/capabilities" } }),
    )
    .await;
    let cap_text = rcap["result"]["contents"][0]["text"].as_str().expect("cap text");
    assert!(cap_text.contains("\"allowlistEnforced\": true"));

    let (rproj, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 8, "method": "resources/read",
                "params": { "uri": "titer://projects/list" } }),
    )
    .await;
    let proj_text = rproj["result"]["contents"][0]["text"].as_str().expect("projects text");
    // Sweep 175 C2: resources never expose filesystem paths.
    assert!(!proj_text.contains("file_path"), "projects resource leaked file_path: {proj_text}");

    let (rbad, _) = mcp_post(
        &client,
        &url,
        Some(&session),
        json!({ "jsonrpc": "2.0", "id": 9, "method": "resources/read",
                "params": { "uri": "titer://unknown/secret" } }),
    )
    .await;
    assert!(rbad["error"].is_object());

    cancel.cancel();
    server.abort();
}
