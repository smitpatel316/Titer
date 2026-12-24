use crate::diag::diag_eprintln;
use std::{
    collections::{HashMap, HashSet},
    sync::Mutex,
};
use tauri::{
    async_runtime::{channel, Sender},
    AppHandle, Emitter, State, WebviewWindow,
};

// ── R engine ─────────────────────────────────────────────────────────────

/// An R result: a named numeric vector (non-finite values as null), or R's error.
pub(crate) type RResult = Result<HashMap<String, Option<f64>>, String>;

/// One binary Float64 vector travelling with an evaluation
/// (src/stats/binary-vectors.ts): the code references it by content
/// hash through the `.__titer_bin__` reader, and the engine window
/// verifies and writes it resident in the webR filesystem before
/// evaluating. The shell only carries it — it never interprets it.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub(crate) struct BinVector {
    pub(crate) hash: String,
    pub(crate) n: u64,
    /// Base64 of the little-endian Float64 bytes (`n * 8` bytes).
    pub(crate) data: String,
}

/// The app's one R engine runs in the hidden "engine" window (src/engine.ts).
/// Project windows send it R code (`eval_r`); each request waits here, by id, for
/// the engine's `r_result`. A request made before the engine listens, or lost when
/// its page reloads (Tauri reloads a page whose process macOS ended), is sent
/// again when the engine says it is ready.
#[derive(Default)]
pub(crate) struct REngine(Mutex<Requests>);

impl REngine {
    fn lock(&self) -> std::sync::MutexGuard<'_, Requests> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// One waiting request: the R code, any binary vector payloads
/// travelling with it, the label of the window that asked for it, and
/// the sender its `eval_r` waits on.
pub(crate) type WaitingRequest = (String, Option<Vec<BinVector>>, String, Sender<RResult>);

#[derive(Default)]
pub(crate) struct Requests {
    pub(crate) ready: bool,
    pub(crate) next_id: u64,
    /// Waiting requests, by id: the R code, any binary vector payloads
    /// travelling with it, the label of the window that asked for it,
    /// and the sender its `eval_r` waits on. The owner is what lets a
    /// cancel drop only the cancelling window's requests (FL-F14)
    /// instead of every window's.
    pub(crate) waiting: HashMap<u64, WaitingRequest>,
    /// Ids already sent to the current engine incarnation: a request
    /// emitted directly by `eval_r` (or re-sent by `r_ready`) is in here
    /// until its result arrives (`r_result`) or it is dropped
    /// (`cancel_r`), so a second `r_ready` for the same incarnation never
    /// sends it again (CC-m6). `r_starting` clears it: a new engine page
    /// has none of these evaluations, so every waiting request must be
    /// sent to it again.
    pub(crate) sent: HashSet<u64>,
}

impl Requests {
    /// The engine window (re)started and is about to listen for requests:
    /// it is not ready for direct sends until it says so (`r_ready`), and
    /// a new page has none of the current incarnation's evaluations, so
    /// every waiting request must be sent to it again (CC-m6).
    pub(crate) fn mark_starting(&mut self) {
        self.ready = false;
        self.sent.clear();
    }

    /// The waiting requests `r_ready` must (re-)send to the engine, in
    /// arrival (id) order. Marks them sent, so a second `r_ready` for the
    /// same incarnation re-sends nothing — an evaluation already running
    /// in the engine is never started a second time (CC-m6). A request
    /// sent directly by `eval_r` is already in `sent`, so it is skipped
    /// here.
    pub(crate) fn take_unsent(&mut self) -> Vec<(u64, String, Option<Vec<BinVector>>)> {
        let mut ids: Vec<u64> = self.waiting.keys().copied().collect();
        ids.sort_unstable();
        // CC-m6: skip ids already sent — `r_ready` re-emits everything in
        // `waiting`, including requests `eval_r` already sent directly and
        // which are executing in the engine. Without this filter each
        // `r_ready` started those requests a second time.
        ids.retain(|id| !self.sent.contains(id));
        for id in &ids {
            self.sent.insert(*id);
        }
        ids.into_iter()
            .map(|id| (id, self.waiting[&id].0.clone(), self.waiting[&id].1.clone()))
            .collect()
    }
}

#[tauri::command]
pub(crate) async fn eval_r(
    app: AppHandle,
    window: WebviewWindow,
    engine: State<'_, REngine>,
    code: String,
    vectors: Option<Vec<BinVector>>,
) -> RResult {
    let (sender, mut receiver) = channel(1);
    {
        let mut requests = engine.lock();
        requests.next_id += 1;
        let id = requests.next_id;
        if requests.ready {
            if let Err(e) = app.emit_to("engine", "r-eval", (id, &code, &vectors)) {
                diag_eprintln!("titer: failed to emit r-eval: {e}");
            }
            requests.sent.insert(id);
        }
        requests.waiting.insert(id, (code, vectors, window.label().to_string(), sender));
    }
    receiver.recv().await.unwrap_or_else(|| Err("R stopped unexpectedly.".into()))
}

#[tauri::command]
pub(crate) fn r_result(window: WebviewWindow, engine: State<REngine>, id: u64, values: Option<HashMap<String, Option<f64>>>, error: Option<String>) {
    // B-10: only the engine window may deliver a result — a project window
    // guessing a sequential id must not feed fabricated values to another
    // window's waiting `eval_r` (same caller check as `cancel_r`).
    if window.label() != "engine" {
        return;
    }
    let mut requests = engine.lock();
    if let Some((_, _, _, sender)) = requests.waiting.remove(&id) {
        requests.sent.remove(&id);
        let _ = sender.try_send(values.ok_or_else(|| error.unwrap_or_default()));
    }
}

/// Stop this window's own R work in the engine, from a project window (its
/// watchdog fired, or the user hit Cancel). Only the calling window's
/// waiting requests are dropped (FL-F14): clearing every window's used to
/// kill another window's in-flight install with "R stopped unexpectedly."
/// The engine is told which requests were dropped, so it can dequeue them
/// without touching R — and interrupts R only if the evaluation now running
/// is one of the dropped ones. From the engine window itself (its
/// stuck-engine recovery) the old behaviour stands: every waiting request
/// is dropped and the engine is told to interrupt, before the reload.
#[tauri::command]
pub(crate) fn cancel_r(app: AppHandle, window: WebviewWindow, engine: State<'_, REngine>) {
    let caller = window.label().to_string();
    if caller == "engine" {
        let mut requests = engine.lock();
        requests.waiting.clear();
        requests.sent.clear();
        // The engine is about to reload, so it is not ready for direct
        // sends any more (R3-03): a request arriving during the reload
        // must only be queued, and re-sent once by `r_ready` — with the
        // stale `true` it was emitted straight away and then re-sent,
        // reaching the engine twice.
        requests.ready = false;
        if let Err(e) = app.emit_to("engine", "r-interrupt", ()) {
            diag_eprintln!("titer: failed to emit r-interrupt: {e}");
        }
        return;
    }
    let dropped: Vec<u64> = {
        let mut requests = engine.lock();
        let mut dropped = Vec::new();
        requests.waiting.retain(|id, (_, _, owner, _)| {
            if *owner == caller {
                dropped.push(*id);
                false
            } else {
                true
            }
        });
        for id in &dropped {
            requests.sent.remove(id);
        }
        dropped
    };
    if !dropped.is_empty() {
        if let Err(e) = app.emit_to("engine", "r-cancel", dropped) {
            diag_eprintln!("titer: failed to emit r-cancel: {e}");
        }
    }
}

/// The engine window (re)started and is about to listen for requests: it is
/// not ready for direct sends until it says so (`r_ready`). Clears the flag
/// `cancel_r` already clears on the reload it triggers — this one covers a
/// reload the shell never saw coming (Tauri reloading a page whose process
/// macOS ended), so a request arriving between the new page's listeners
/// attaching and `r_ready` is queued once and re-sent once, never twice
/// (R3-03).
#[tauri::command]
pub(crate) fn r_starting(window: WebviewWindow, engine: State<REngine>) {
    // B-25: only the engine window may announce a restart — any other
    // window clearing the sent set makes the next `r_ready` re-run
    // already-running R code.
    if window.label() != "engine" {
        return;
    }
    let mut requests = engine.lock();
    // R3-03: the engine is not ready for direct sends until it says so
    // (r_ready) — clear the flag here so a request arriving mid-reload is
    // queued once and re-sent once, never twice. mark_starting() clears it
    // too (and the sent set); the explicit clear keeps the invariant
    // visible at this site, where the R3-03 pin reads it.
    requests.ready = false;
    requests.mark_starting();
}

#[tauri::command]
pub(crate) fn r_ready(app: AppHandle, window: WebviewWindow, engine: State<REngine>) {
    // B-25: only the engine window may announce readiness — any other
    // window doing so broadcasts `r-reset`, voiding every window's
    // installed-package state.
    if window.label() != "engine" {
        return;
    }
    let mut requests = engine.lock();
    requests.ready = true;
    // The engine window (re)started, so its R is fresh with an empty VFS:
    // every project window's installed-package state is void with it
    // (R3-02). Broadcast before re-sending the waiting requests, so no
    // window re-runs an analysis against the stale "ready" state and fails
    // with `there is no package called '…'`. Harmless on the first boot,
    // when no window has installed anything yet.
    if let Err(e) = app.emit("r-reset", ()) {
        diag_eprintln!("titer: failed to emit r-reset: {e}");
    }
    // Only the requests this engine incarnation has never seen: one
    // already sent directly by `eval_r` and executing in the engine is
    // not sent again (CC-m6) — a second `r_ready` for the same
    // incarnation re-sends nothing.
    for (id, code, vectors) in requests.take_unsent() {
        if let Err(e) = app.emit_to("engine", "r-eval", (id, &code, &vectors)) {
            diag_eprintln!("titer: failed to emit r-eval on r_ready: {e}");
        }
    }
}

