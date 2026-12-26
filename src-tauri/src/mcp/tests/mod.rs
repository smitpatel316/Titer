pub(super) use super::*;
pub(super) use rmcp::{handler::server::wrapper::Parameters, schemars};
pub(super) use serde_json::json;

mod allowlist_and_settings;
mod feedback_and_backup;
mod http_smoke;
mod prompts_and_resources;
mod readers;
mod tools_and_jobs;

pub(super) fn snapshot() -> serde_json::Value {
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

pub(super) fn two_table_snapshot() -> serde_json::Value {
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

pub(super) fn job_state() -> McpState {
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

pub(super) const SMOKE_TOKEN: &str = "test-token-l0-smoke";

/// One JSON-RPC round-trip over Streamable HTTP. rmcp answers JSON or
/// SSE; both are parsed to the JSON-RPC response. Returns the response
/// plus the session id the server set (if any).
pub(super) async fn mcp_post(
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

pub(super) fn tools_call(id: u64, name: &str, arguments: serde_json::Value) -> serde_json::Value {
    json!({ "jsonrpc": "2.0", "id": id, "method": "tools/call",
            "params": { "name": name, "arguments": arguments } })
}

/// The tool result's text payload, parsed as JSON.
pub(super) fn call_text(resp: &serde_json::Value) -> serde_json::Value {
    let text = call_raw_text(resp);
    serde_json::from_str(text).expect("tool json")
}

/// The tool result's raw text payload (an error message, or JSON text).
pub(super) fn call_raw_text(resp: &serde_json::Value) -> &str {
    resp["result"]["content"][0]["text"].as_str().expect("tool text")
}

/// A scratch `mcp/` dir for one test (pid + tag: tests run in parallel
/// in one process), with an allowlist record enabling the given groups.
/// Removed at the end of the test.
pub(super) fn allowlist_scratch_dir(tag: &str, groups: &[&str]) -> std::path::PathBuf {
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
pub(super) async fn mcp_initialize(client: &reqwest::Client, url: &str) -> String {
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
pub(super) async fn mcp_list_tool_names(client: &reqwest::Client, url: &str, session: &str) -> Vec<String> {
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
pub(super) async fn mcp_allowlist_harness(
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

/// A fresh scratch dir for one test (pid + name: tests run in parallel
/// in one process). Removed at the end of the test.
pub(super) fn feedback_test_dir(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("titer-feedback-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("feedback test dir");
    dir
}
