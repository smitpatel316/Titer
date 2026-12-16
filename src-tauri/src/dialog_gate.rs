// The process-wide dialog gate (seq 750, round 13).
//
// PR #223 serialized native dialogs behind render/export spans in
// each window's JS (src/lib/dialog-gate.ts) — but that gate is
// per-webview: every project window (and the hidden engine window) is
// its own JS context with its own DialogGate instance, so a dialog in
// window B still presented while window A was mid-export. The crash
// reproduced twice under 2.6.1 with the same signature: main thread
// SIGSEGV in didCommitLayerTree while a tokio worker sat parked in
// tauri_plugin_dialog's MessageDialogResult::recv.
//
// This state is the process-wide twin: one busy count and one dialog
// slot for the whole process, shared by every window.
// - JS render spans register begin/end (dialog_gate_begin/end), so a
//   span in ANY window blocks dialog presentation in EVERY window.
// - Message dialogs present inside the gate (dialog_message): the
//   busy check, the slot grant and blocking_show_with_result happen
//   in one Rust command, so there is no IPC gap between grant and
//   presentation for a new span to slip into.
// - File panels the JS side still shows through the plugin
//   (save/open) acquire/release the slot around the plugin call via
//   dialog_gate_acquire/release (src/native.ts), and Rust's own
//   pickers (choose_* in main.rs) queue through the same FIFO: their
//   presentation is deferred while any window is busy or a dialog is
//   showing, and the slot frees when the pick callback fires.
// - A destroyed window is forgotten (forget_window from the
//   WindowEvent::Destroyed handler): its busy spans end, its queued
//   dialogs/pickers drop, and a slot it held frees — a window closed
//   mid-export or mid-dialog cannot wedge every other window.
// Every transition logs `[titer/dialog] xwindow …` to stderr, the
// process-wide continuation of the JS gate's trace (seq 788 class).

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult};
use tokio::sync::Notify;

/// Presents one queued Rust file picker. Called with no gate lock
/// held, from whatever context freed the slot (a sync command runs on
/// the main thread; the plugin's pick_file itself dispatches the
/// panel to the main thread either way).
type Presenter = Box<dyn FnOnce() + Send + 'static>;

enum Queued {
    /// A JS dialog waiting for the slot via dialog_gate_acquire (or
    /// dialog_message). Granted by acquire's own wait loop.
    Js { id: u64, window: String, label: String },
    /// A Rust file picker waiting to be presented. `id` is minted at
    /// enqueue time so the pick callback can release by id (sweep 131
    /// Low #8), never by a (window, label) pair a second same-label
    /// dialog could also match.
    Picker { id: u64, window: String, label: String, present: Presenter },
}

struct Showing {
    id: u64,
    window: String,
    label: String,
}

struct Inner {
    /// Render/export spans in flight, per window label.
    busy: HashMap<String, u64>,
    showing: Option<Showing>,
    queue: VecDeque<Queued>,
    /// Windows forgotten (destroyed) since their last gate call. A
    /// `begin_wait` parked while its window is destroyed must not
    /// register a busy span for a dead window when the showing dialog
    /// finally clears — that span would never end and would wedge
    /// every later dialog. Cleared when the label makes a fresh gate
    /// call (a recreated window reusing the label).
    forgotten: HashSet<String>,
}

pub(crate) struct DialogGateState {
    inner: Mutex<Inner>,
    notify: Notify,
    next_id: AtomicU64,
}

impl Default for DialogGateState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(Inner { busy: HashMap::new(), showing: None, queue: VecDeque::new(), forgotten: HashSet::new() }),
            notify: Notify::new(),
            next_id: AtomicU64::new(1),
        }
    }
}

fn total_busy(inner: &Inner) -> u64 {
    inner.busy.values().sum()
}

impl DialogGateState {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        // A poisoned gate must not wedge every dialog in the process:
        // recover the state and keep gating.
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn fresh_id(&self) -> u64 {
        self.next_id.fetch_add(1, Ordering::Relaxed)
    }

    /// One render/export span began in `window`, registered at once.
    /// The command path uses `begin_wait`; this immediate form is the
    /// shared tail of it (and what the unit tests drive).
    pub(crate) fn begin(&self, window: &str, label: &str) {
        let mut inner = self.lock();
        inner.forgotten.remove(window);
        *inner.busy.entry(window.to_string()).or_insert(0) += 1;
        eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}, busy={})", total_busy(&inner));
    }

    /// Begin a render/export span, waiting while a dialog is SHOWING
    /// in another window (sweep 131 boundary): registering busy at
    /// once let the render start under an already-presented sheet —
    /// the seq 750 overlap from the other direction. The wait is for
    /// showing only, not for the queue: a queued dialog has not
    /// presented, and registering busy simply delays its grant until
    /// this span ends (the acquire loop already refuses to grant
    /// while busy), so no overlap is created by jumping it.
    ///
    /// Exemptions, both anti-deadlock and both logged:
    /// - The showing dialog belongs to THIS window: a render span
    ///   nested in that dialog's own callback (the slot releases only
    ///   after the show resolves) would wait on itself forever. The
    ///   pickers release before emitting/opening and `runDialog`
    ///   releases before resolving, so this is a belt-and-braces path,
    ///   not the normal one.
    /// - A span is already in flight (`busy > 0`): the overlap, if
    ///   any, already exists, and the showing dialog may be waiting
    ///   on that work; parking a nested span behind it can deadlock
    ///   where registering cannot make the crash class worse.
    ///   A window destroyed while parked registers nothing (see
    ///   `forgotten`).
    pub(crate) async fn begin_wait(&self, window: &str, label: &str, exempt: bool) {
        if exempt {
            // Nested in the showing dialog's own callback (TS marks
            // it): register at once, still counted busy so the next
            // dialog waits for this span.
            eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) exempt: nested in dialog; registering without waiting");
            self.begin(window, label);
            return;
        }
        {
            let mut inner = self.lock();
            inner.forgotten.remove(window);
        }
        loop {
            let notified = self.notify.notified();
            tokio::pin!(notified);
            let _ = notified.as_mut().enable();
            // Decide under the lock, act after dropping it: holding the
            // guard in a scope containing an await makes the future
            // !Send, which Tauri async commands reject.
            enum Decision { Gone, Register(Option<String>), Wait }
            let decision = {
                let inner = self.lock();
                if inner.forgotten.contains(window) {
                    Decision::Gone
                } else {
                    match &inner.showing {
                        None => Decision::Register(None),
                        Some(s) if s.window == window => Decision::Register(Some(format!(
                            "nested under its own showing dialog \"{}\"; registering without waiting", s.label))),
                        Some(s) if total_busy(&inner) > 0 => Decision::Register(Some(format!(
                            "while \"{}\" shows (window={}) but a span is already in flight; registering without waiting", s.label, s.window))),
                        Some(_) => Decision::Wait,
                    }
                }
            };
            match decision {
                Decision::Gone => {
                    eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) dropped: window gone while waiting");
                    return;
                }
                Decision::Wait => {
                    notified.await;
                    continue;
                }
                Decision::Register(note) => {
                    if let Some(note) = note {
                        eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) {note}");
                    }
                    // Re-check + increment atomically so a dialog
                    // cannot grant in the gap after the decision.
                    let registered = {
                        let mut inner = self.lock();
                        let clear = match &inner.showing {
                            None => true,
                            Some(s) => s.window == window || total_busy(&inner) > 0,
                        };
                        if clear && !inner.forgotten.contains(window) {
                            inner.forgotten.remove(window);
                            *inner.busy.entry(window.to_string()).or_insert(0) += 1;
                            eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}, busy={})", total_busy(&inner));
                            true
                        } else { false }
                    };
                    if registered { return; }
                    notified.await;
                    continue;
                }
            }
        }
    }

    /// One span ended in `window` (clamped + logged when unbalanced,
    /// so one bad caller cannot wedge the gate).
    pub(crate) fn end(&self, window: &str, label: &str) {
        {
            let mut inner = self.lock();
            match inner.busy.get_mut(window) {
                Some(n) if *n > 1 => *n -= 1,
                Some(_) => {
                    inner.busy.remove(window);
                }
                None => {
                    eprintln!(
                        "[titer/dialog] xwindow render end \"{label}\" (window={window}) without a matching begin; ignoring"
                    );
                    return;
                }
            }
            eprintln!(
                "[titer/dialog] xwindow render end \"{label}\" (window={window}, busy={}, queued={})",
                total_busy(&inner),
                inner.queue.len()
            );
        }
        self.pump();
        self.notify.notify_waiters();
    }

    /// Wait for the process dialog slot: no window busy, nothing
    /// showing, and this waiter at the head of the FIFO. Resolves with
    /// the showing id; rejects when the waiting window is forgotten
    /// (destroyed) first.
    async fn acquire(&self, window: &str, label: &str) -> Result<u64, String> {
        let id = self.fresh_id();
        {
            let mut inner = self.lock();
            inner.forgotten.remove(window);
            inner.queue.push_back(Queued::Js { id, window: window.to_string(), label: label.to_string() });
            eprintln!(
                "[titer/dialog] xwindow queued \"{label}\" (window={window}, busy={}, showing={}, queue={})",
                total_busy(&inner),
                inner
                    .showing
                    .as_ref()
                    .map(|s| format!("\"{}\" (window={})", s.label, s.window))
                    .unwrap_or_else(|| "none".to_string()),
                inner.queue.len()
            );
        }
        loop {
            let notified = self.notify.notified();
            tokio::pin!(notified);
            // Register interest before checking, so a grant between
            // the check and the await cannot be missed.
            let _ = notified.as_mut().enable();
            {
                let mut inner = self.lock();
                let is_head_js = matches!(inner.queue.front(), Some(Queued::Js { id: head, .. }) if *head == id);
                if is_head_js && inner.showing.is_none() && total_busy(&inner) == 0 {
                    inner.queue.pop_front();
                    inner.showing = Some(Showing { id, window: window.to_string(), label: label.to_string() });
                    eprintln!(
                        "[titer/dialog] xwindow granted \"{label}\" (window={window}, queue={})",
                        inner.queue.len()
                    );
                    return Ok(id);
                }
                let still_queued = inner.queue.iter().any(|q| matches!(q, Queued::Js { id: qid, .. } if *qid == id));
                if !still_queued {
                    eprintln!("[titer/dialog] xwindow refused \"{label}\" (window={window}: window gone while queued)");
                    return Err(format!("window {window} closed while \"{label}\" was queued"));
                }
            }
            notified.await;
        }
    }

    /// Free the slot held by `id` (dialog_message's own grant).
    fn release_id(&self, id: u64, window: &str, label: &str) {
        {
            let mut inner = self.lock();
            match &inner.showing {
                Some(s) if s.id == id => {
                    eprintln!(
                        "[titer/dialog] xwindow release \"{label}\" (window={window}, queued={})",
                        inner.queue.len()
                    );
                    inner.showing = None;
                }
                _ => {
                    eprintln!(
                        "[titer/dialog] xwindow release \"{label}\" (window={window}) without holding the slot; ignoring"
                    );
                    return;
                }
            }
        }
        self.pump();
        self.notify.notify_waiters();
    }

    /// Free the slot held by `window` + `label`. Legacy fallback for
    /// a JS caller that does not pass back the id `dialog_gate_acquire`
    /// returned (sweep 131 Low #8): window+label can match a LATER
    /// same-label dialog in the same window, so id-based release
    /// (`release_id`) is the path new callers take; this stays only
    /// so an older JS bundle cannot wedge the gate by releasing
    /// nothing.
    pub(crate) fn release(&self, window: &str, label: &str) {
        {
            let mut inner = self.lock();
            match &inner.showing {
                Some(s) if s.window == window && s.label == label => {
                    eprintln!(
                        "[titer/dialog] xwindow release \"{label}\" (window={window}, queued={})",
                        inner.queue.len()
                    );
                    inner.showing = None;
                }
                _ => {
                    eprintln!(
                        "[titer/dialog] xwindow release \"{label}\" (window={window}) without holding the slot; ignoring"
                    );
                    return;
                }
            }
        }
        self.pump();
        self.notify.notify_waiters();
    }

    /// A Rust picker's pick/cancel callback fired: its slot is done,
    /// released by the id minted at enqueue (sweep 131 Low #8) — a
    /// stale callback can never free a later same-label picker's slot.
    pub(crate) fn picker_done(&self, id: u64, window: &str, label: &str) {
        self.release_id(id, window, label);
    }

    /// Queue a Rust file picker behind the slot FIFO. Presents at
    /// once (from this call) when the slot is free and no window is
    /// busy; otherwise on the next end/release that frees it. The
    /// presenter is built by `make_presenter` with the picker's id,
    /// so its callback can release by id (sweep 131 Low #8). Returns
    /// the picker's id.
    pub(crate) fn enqueue_picker(
        &self,
        window: &str,
        label: &str,
        make_presenter: impl FnOnce(u64) -> Presenter,
    ) -> u64 {
        let id = self.fresh_id();
        let present = make_presenter(id);
        {
            let mut inner = self.lock();
            inner.forgotten.remove(window);
            inner.queue.push_back(Queued::Picker { id, window: window.to_string(), label: label.to_string(), present });
            eprintln!(
                "[titer/dialog] xwindow queued picker \"{label}\" (window={window}, busy={}, showing={}, queue={})",
                total_busy(&inner),
                inner
                    .showing
                    .as_ref()
                    .map(|s| format!("\"{}\" (window={})", s.label, s.window))
                    .unwrap_or_else(|| "none".to_string()),
                inner.queue.len()
            );
        }
        self.pump();
        self.notify.notify_waiters();
        id
    }

    /// Forget a destroyed window: end its busy spans, drop its queued
    /// dialogs and pickers, free a slot it held, then pump the next
    /// waiter. Called from the WindowEvent::Destroyed handler.
    pub(crate) fn forget_window(&self, window: &str) {
        {
            let mut inner = self.lock();
            inner.forgotten.insert(window.to_string());
            let busy = inner.busy.remove(window).unwrap_or(0);
            let mut noted = busy > 0;
            let mut kept = VecDeque::with_capacity(inner.queue.len());
            for queued in inner.queue.drain(..) {
                let owner = match &queued {
                    Queued::Js { window: w, .. } => w == window,
                    Queued::Picker { window: w, .. } => w == window,
                };
                if owner {
                    noted = true;
                    match &queued {
                        Queued::Js { label, .. } => {
                            eprintln!(
                                "[titer/dialog] xwindow forget queued \"{label}\" (window={window}: window gone)"
                            );
                        }
                        Queued::Picker { label, .. } => {
                            eprintln!(
                                "[titer/dialog] xwindow forget queued picker \"{label}\" (window={window}: window gone)"
                            );
                        }
                    }
                    // Dropping a queued picker drops its presenter:
                    // the panel simply never presents.
                } else {
                    kept.push_back(queued);
                }
            }
            inner.queue = kept;
            if let Some(s) = &inner.showing {
                if s.window == window {
                    eprintln!("[titer/dialog] xwindow forget showing \"{}\" (window={window}: window gone)", s.label);
                    inner.showing = None;
                    noted = true;
                }
            }
            if busy > 0 {
                eprintln!("[titer/dialog] xwindow forget busy={busy} (window={window}: window gone)");
            }
            if !noted {
                eprintln!("[titer/dialog] xwindow forget (window={window}: window gone)");
            }
        }
        // Sweep 131 Med #1: reuse pump() instead of popping the head
        // here. The old inline extraction popped the head whatever it
        // was and only presented it if it happened to be a Picker —
        // a queued JS dialog of a LIVE window at the head was popped
        // and dropped, so its acquire rejected as if its window had
        // closed. pump() peeks by matching: a Picker head presents, a
        // JS head stays queued and is woken to grant itself.
        self.pump();
        self.notify.notify_waiters();
    }

    /// Present the head-of-queue picker when the slot is free. JS
    /// waiters grant themselves in acquire's loop; pump's notify
    /// wakes the head one. The presenter runs with no lock held.
    fn pump(&self) {
        let presenter = {
            let mut inner = self.lock();
            if inner.showing.is_some() || total_busy(&inner) > 0 {
                return;
            }
            match inner.queue.pop_front() {
                Some(Queued::Picker { id, window, label, present }) => {
                    inner.showing = Some(Showing { id, window: window.clone(), label: label.clone() });
                    Some((window, label, present))
                }
                Some(front) => {
                    // A JS waiter at the head: put it back and wake
                    // it to grant itself.
                    inner.queue.push_front(front);
                    None
                }
                None => None,
            }
        };
        self.notify.notify_waiters();
        if let Some((window, label, present)) = presenter {
            eprintln!("[titer/dialog] xwindow show picker \"{label}\" (window={window})");
            present();
        }
    }
}

/// A render/export span began in the calling window. Async: waits
/// while a dialog is showing in another window before registering
/// the span (see `begin_wait` for the exemptions), so `withRender`'s
/// awaited registration cannot start work under a presented sheet.
#[tauri::command]
pub(crate) async fn dialog_gate_begin(window: WebviewWindow, gate: State<'_, DialogGateState>, label: String, exempt: Option<bool>) -> Result<(), String> {
    gate.begin_wait(window.label(), &label, exempt.unwrap_or(false)).await;
    Ok(())
}

/// A render/export span ended in the calling window.
#[tauri::command]
pub(crate) fn dialog_gate_end(window: WebviewWindow, gate: State<'_, DialogGateState>, label: String, exempt: Option<bool>) {
    let _ = exempt; // symmetry with begin; the busy count is the state
    gate.end(window.label(), &label);
}

/// Take the process dialog slot for a JS-shown panel (the plugin's
/// file save/open panels, which still present through the plugin):
/// waits while any window is busy or another dialog is showing.
/// Returns the slot id; pass it back to `dialog_gate_release` so the
/// release names this grant, not merely a (window, label) pair a
/// later same-label dialog could also match (sweep 131 Low #8).
#[tauri::command]
pub(crate) async fn dialog_gate_acquire(
    window: WebviewWindow,
    gate: State<'_, DialogGateState>,
    label: String,
) -> Result<u64, String> {
    gate.acquire(window.label(), &label).await
}

/// Give the process dialog slot back, by the id `dialog_gate_acquire`
/// returned. `id` is optional only for JS bundles predating the id:
/// without it the release falls back to (window, label) matching.
#[tauri::command]
pub(crate) fn dialog_gate_release(
    window: WebviewWindow,
    gate: State<'_, DialogGateState>,
    label: String,
    id: Option<u64>,
) {
    match id {
        Some(id) => gate.release_id(id, window.label(), &label),
        None => gate.release(window.label(), &label),
    }
}

/// A native message dialog, presented inside the process gate: the
/// slot is acquired (no window busy, nothing showing, FIFO) and the
/// sheet presents via the same blocking_show_with_result the plugin's
/// message command uses — grant and presentation are one command, so
/// no span starting in another window can slip between them. Returns
/// the clicked button's label, exactly like the plugin's message().
#[tauri::command]
#[allow(clippy::too_many_arguments)] // IPC shape mirrors the plugin message command
pub(crate) async fn dialog_message(
    window: WebviewWindow,
    app: AppHandle,
    gate: State<'_, DialogGateState>,
    label: String,
    title: Option<String>,
    message: String,
    kind: Option<MessageDialogKind>,
    buttons: Option<MessageDialogButtons>,
) -> Result<MessageDialogResult, String> {
    let win = window.label().to_string();
    let id = gate.acquire(&win, &label).await?;
    let mut builder = app.dialog().message(message);
    if let Some(buttons) = buttons {
        builder = builder.buttons(buttons);
    }
    if let Some(title) = title {
        builder = builder.title(title);
    }
    builder = builder.parent(&window);
    if let Some(kind) = kind {
        builder = builder.kind(kind);
    }
    let result = builder.blocking_show_with_result();
    gate.release_id(id, &win, &label);
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
    use std::sync::Arc;

    #[test]
    fn picker_waits_for_busy_then_presents_on_end() {
        let gate = DialogGateState::default();
        gate.begin("project-1", "figure-svg");
        let presented = Arc::new(AtomicBool::new(false));
        let seen = presented.clone();
        gate.enqueue_picker("project-2", "choosePrismFile", move |_| Box::new(move || seen.store(true, AtomicOrdering::SeqCst)));
        assert!(!presented.load(AtomicOrdering::SeqCst), "picker presented over a busy span");
        gate.end("project-1", "figure-svg");
        assert!(presented.load(AtomicOrdering::SeqCst), "picker did not present after the span ended");
    }

    #[test]
    fn forget_window_frees_busy_and_drops_queued_picker() {
        let gate = DialogGateState::default();
        gate.begin("project-1", "figure-svg");
        let presented = Arc::new(AtomicBool::new(false));
        let seen = presented.clone();
        gate.enqueue_picker("project-1", "chooseDataFile", move |_| Box::new(move || seen.store(true, AtomicOrdering::SeqCst)));
        gate.forget_window("project-1");
        assert!(!presented.load(AtomicOrdering::SeqCst), "dead window's picker presented");
        assert_eq!(total_busy(&gate.lock()), 0, "dead window's busy span leaked");
    }

    #[test]
    fn forget_window_keeps_queued_js_head_for_survivor() {
        // Destroying an unrelated busy window must not drop a survivor
        // window's JS dialog queued at the head: forget_window's
        // picker extraction pops the head only to present a picker, so
        // a Js head goes back (mirroring pump()) — otherwise the
        // survivor's acquire loop refuses it as if its window closed.
        let gate = DialogGateState::default();
        gate.begin("project-1", "figure-svg");
        {
            let mut inner = gate.lock();
            inner.queue.push_back(Queued::Js { id: 99, window: "project-2".to_string(), label: "msg".to_string() });
        }
        gate.forget_window("project-1");
        let inner = gate.lock();
        assert!(
            inner.queue.iter().any(|q| matches!(q, Queued::Js { id: 99, .. })),
            "forget_window dropped the survivor's queued JS dialog"
        );
        assert!(inner.showing.is_none(), "JS head was granted by forget, not by its own acquire loop");
    }

    #[test]
    fn picker_done_releases_next_picker_fifo() {
        let gate = DialogGateState::default();
        let order = Arc::new(Mutex::new(Vec::new()));
        let mut ids = Vec::new();
        for (window, label) in [("project-1", "first"), ("project-2", "second")] {
            let order = order.clone();
            let label = label.to_string();
            let id = gate.enqueue_picker(window, &label.clone(), move |_| {
                Box::new(move || order.lock().unwrap().push(label.clone()))
            });
            ids.push(id);
        }
        {
            let shown = order.lock().unwrap().clone();
            assert_eq!(shown, vec!["first".to_string()], "second picker presented over the first");
        }
        // A stale/wrong id must not free the showing picker's slot.
        gate.picker_done(ids[1], "project-1", "first");
        assert_eq!(order.lock().unwrap().len(), 1, "wrong-id release freed the slot");
        gate.picker_done(ids[0], "project-1", "first");
        let shown = order.lock().unwrap().clone();
        assert_eq!(shown, vec!["first".to_string(), "second".to_string()]);
    }

    #[tokio::test]
    async fn forget_window_keeps_live_windows_queued_js_dialog() {
        // Sweep 131 Med #1: the head of the queue is a JS dialog of a
        // live window, blocked by another window's busy span. Forgetting
        // the busy window must wake it to grant itself, not pop/drop it.
        let gate = Arc::new(DialogGateState::default());
        gate.begin("project-1", "figure-svg");
        let waiter = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.acquire("project-2", "save").await })
        };
        tokio::task::yield_now().await;
        gate.forget_window("project-1");
        let granted = tokio::time::timeout(std::time::Duration::from_secs(5), waiter)
            .await
            .expect("queued JS dialog never granted after forget")
            .expect("waiter task panicked");
        assert!(granted.is_ok(), "live window's queued dialog was dropped: {granted:?}");
    }

    #[tokio::test]
    async fn begin_wait_parks_while_other_window_dialog_shows() {
        let gate = Arc::new(DialogGateState::default());
        let id = gate.acquire("project-1", "save").await.unwrap();
        let beginner = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.begin_wait("project-2", "figure-svg", false).await })
        };
        tokio::task::yield_now().await;
        assert_eq!(total_busy(&gate.lock()), 0, "span registered under a showing dialog");
        gate.release_id(id, "project-1", "save");
        tokio::time::timeout(std::time::Duration::from_secs(5), beginner)
            .await
            .expect("begin_wait never registered after release")
            .expect("beginner task panicked");
        assert_eq!(total_busy(&gate.lock()), 1);
    }

    #[tokio::test]
    async fn begin_wait_same_window_showing_is_exempt() {
        // Render nested in its own window's dialog callback: waiting
        // would deadlock (release happens after the show resolves).
        let gate = DialogGateState::default();
        let _id = gate.acquire("project-1", "save").await.unwrap();
        tokio::time::timeout(
            std::time::Duration::from_secs(5),
            gate.begin_wait("project-1", "figure-svg", false),
        )
        .await
        .expect("same-window begin_wait deadlocked");
        assert_eq!(total_busy(&gate.lock()), 1);
    }

    // ── Round 16 Lane E: cross-window / destroy-race pins ─────────────
    // The three tests above cover the happy FIFO paths. These pin the
    // survivor-window races around them: a release naming the wrong
    // window/label, a late release from a destroyed window arriving
    // after a survivor's picker presented, unbalanced end() calls, and
    // forgetting a window the gate never knew. (The forget_window
    // Js-head extraction race is owned by open PR #246 and deliberately
    // not duplicated here.)

    fn recorder(order: &Arc<Mutex<Vec<String>>>, label: &str) -> Presenter {
        let order = order.clone();
        let label = label.to_string();
        Box::new(move || order.lock().unwrap().push(label))
    }

    #[test]
    fn release_id_is_authoritative_and_window_label_release_is_matched() {
        // Sweep-131 by-id semantics (#253): picker_done releases by id
        // alone (window/label are log context), so the right id frees
        // the slot even when the named window differs — a stale
        // callback can never free with a wrong id. The legacy
        // window+label release matches the showing entry exactly.
        let gate = DialogGateState::default();
        let order = Arc::new(Mutex::new(Vec::new()));
        let first = gate.enqueue_picker("project-1", "first", |_| recorder(&order, "first"));
        let second = gate.enqueue_picker("project-2", "second", |_| recorder(&order, "second"));
        // Wrong id frees nothing.
        gate.picker_done(second, "project-1", "first");
        assert_eq!(
            order.lock().unwrap().clone(),
            vec!["first".to_string()],
            "wrong-id release presented the queued picker over the showing one"
        );
        // Right id frees even with a mismatched window name.
        gate.picker_done(first, "project-2", "first");
        assert_eq!(order.lock().unwrap().clone(), vec!["first".to_string(), "second".to_string()]);
        // Legacy release naming the queued window/label frees nothing
        // while second shows under project-2.
        gate.release("project-1", "second");
        assert_eq!(order.lock().unwrap().len(), 2, "mismatched legacy release presented over the showing picker");
        gate.picker_done(second, "project-2", "second");
        assert_eq!(order.lock().unwrap().len(), 2);
    }

    #[test]
    fn late_picker_done_from_destroyed_window_does_not_free_survivor() {
        let gate = DialogGateState::default();
        let order = Arc::new(Mutex::new(Vec::new()));
        let first = gate.enqueue_picker("project-1", "first", |_| recorder(&order, "first"));
        let second = gate.enqueue_picker("project-2", "second", |_| recorder(&order, "second"));
        let third = gate.enqueue_picker("project-3", "third", |_| recorder(&order, "third"));
        // Destroying the showing window frees the slot and the head
        // survivor picker presents from forget_window's own extraction.
        gate.forget_window("project-1");
        assert_eq!(order.lock().unwrap().clone(), vec!["first".to_string(), "second".to_string()]);
        // The destroyed window's pick callback now fires late; its
        // release must not free the survivor's showing slot.
        gate.picker_done(first, "project-1", "first");
        assert_eq!(
            order.lock().unwrap().clone(),
            vec!["first".to_string(), "second".to_string()],
            "late destroy-window release presented over the survivor"
        );
        gate.picker_done(second, "project-2", "second");
        assert_eq!(
            order.lock().unwrap().clone(),
            vec!["first".to_string(), "second".to_string(), "third".to_string()]
        );
    }

    #[test]
    fn unbalanced_and_double_end_do_not_present_over_showing() {
        let gate = DialogGateState::default();
        let order = Arc::new(Mutex::new(Vec::new()));
        let first = gate.enqueue_picker("project-1", "first", |_| recorder(&order, "first"));
        let second = gate.enqueue_picker("project-2", "second", |_| recorder(&order, "second"));
        // end() without a begin, and a second end() for a finished span,
        // are ignored — neither presents over the showing picker.
        gate.end("project-2", "never-began");
        gate.begin("project-2", "span");
        gate.end("project-2", "span");
        gate.end("project-2", "span");
        assert_eq!(total_busy(&gate.lock()), 0);
        assert_eq!(order.lock().unwrap().clone(), vec!["first".to_string()]);
        gate.picker_done(first, "project-1", "first");
        assert_eq!(order.lock().unwrap().clone(), vec!["first".to_string(), "second".to_string()]);
    }

    #[test]
    fn forget_unknown_window_leaves_other_windows_untouched() {
        let gate = DialogGateState::default();
        let order = Arc::new(Mutex::new(Vec::new()));
        gate.begin("project-1", "figure-svg");
        let survivor = gate.enqueue_picker("project-2", "survivor", |_| recorder(&order, "survivor"));
        gate.forget_window("project-9");
        assert_eq!(total_busy(&gate.lock()), 1, "forgetting an unknown window cleared a live span");
        assert!(order.lock().unwrap().is_empty(), "unknown-window forget presented over a busy span");
        gate.end("project-1", "figure-svg");
        assert_eq!(order.lock().unwrap().clone(), vec!["survivor".to_string()]);
    }

    #[test]
    fn forget_busy_window_is_idempotent_and_presents_survivor_once() {
        let gate = DialogGateState::default();
        let order = Arc::new(Mutex::new(Vec::new()));
        gate.begin("project-1", "export-pdf");
        let survivor = gate.enqueue_picker("project-2", "survivor", |_| recorder(&order, "survivor"));
        gate.forget_window("project-1");
        gate.forget_window("project-1");
        assert_eq!(
            order.lock().unwrap().clone(),
            vec!["survivor".to_string()],
            "double forget presented the survivor picker other than once"
        );
        assert_eq!(total_busy(&gate.lock()), 0);
        gate.picker_done(survivor, "project-2", "survivor");
    }

    async fn wait_until_queued(gate: &DialogGateState, window: &str) {
        for _ in 0..200 {
            {
                let inner = gate.lock();
                if inner.queue.iter().any(|q| matches!(q, Queued::Js { window: w, .. } if w == window)) {
                    return;
                }
            }
            tokio::time::sleep(std::time::Duration::from_millis(5)).await;
        }
        panic!("Js waiter for {window} never queued");
    }

    #[tokio::test]
    async fn acquire_grants_after_other_window_span_ends() {
        let gate = Arc::new(DialogGateState::default());
        gate.begin("project-1", "figure-svg");
        let waiting = gate.clone();
        let task = tokio::spawn(async move { waiting.acquire("project-2", "msg").await });
        wait_until_queued(&gate, "project-2").await;
        assert!(!task.is_finished(), "acquire granted over a busy span in another window");
        gate.end("project-1", "figure-svg");
        let id = tokio::time::timeout(std::time::Duration::from_secs(2), task)
            .await
            .expect("acquire never resolved after the span ended")
            .expect("acquire task panicked")
            .expect("acquire refused a live survivor window");
        gate.release_id(id, "project-2", "msg");
    }

    #[tokio::test]
    async fn acquire_refused_when_own_window_forgotten_while_queued() {
        let gate = Arc::new(DialogGateState::default());
        // A live busy span in project-1 keeps the gate shut while
        // project-2's waiter sits queued, so the forget below drops
        // exactly that waiter.
        gate.begin("project-1", "figure-svg");
        let waiting = gate.clone();
        let task = tokio::spawn(async move { waiting.acquire("project-2", "msg").await });
        wait_until_queued(&gate, "project-2").await;
        gate.forget_window("project-2");
        let err = tokio::time::timeout(std::time::Duration::from_secs(2), task)
            .await
            .expect("acquire never resolved after its window was forgotten")
            .expect("acquire task panicked")
            .expect_err("acquire granted a dialog for a destroyed window");
        assert!(err.contains("window project-2 closed while"), "unexpected refusal: {err}");
        gate.end("project-1", "figure-svg");
    }
}
