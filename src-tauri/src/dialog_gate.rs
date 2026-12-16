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

use std::collections::{HashMap, VecDeque};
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
    /// A Rust file picker waiting to be presented.
    Picker { window: String, label: String, present: Presenter },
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
}

pub(crate) struct DialogGateState {
    inner: Mutex<Inner>,
    notify: Notify,
    next_id: AtomicU64,
}

impl Default for DialogGateState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(Inner { busy: HashMap::new(), showing: None, queue: VecDeque::new() }),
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

    /// One render/export span began in `window`.
    pub(crate) fn begin(&self, window: &str, label: &str) {
        let mut inner = self.lock();
        *inner.busy.entry(window.to_string()).or_insert(0) += 1;
        eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}, busy={})", total_busy(&inner));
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

    /// Free the slot held by `window` + `label` (the JS acquire
    /// round-trip, and a picker's callback). One name per window can
    /// be showing at a time — the JS gate serializes per window — so
    /// window+label identifies the holder.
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

    /// A Rust picker's pick/cancel callback fired: its slot is done.
    pub(crate) fn picker_done(&self, window: &str, label: &str) {
        self.release(window, label);
    }

    /// Queue a Rust file picker behind the slot FIFO. Presents at
    /// once (from this call) when the slot is free and no window is
    /// busy; otherwise on the next end/release that frees it.
    pub(crate) fn enqueue_picker(&self, window: &str, label: &str, present: Presenter) {
        {
            let mut inner = self.lock();
            inner.queue.push_back(Queued::Picker { window: window.to_string(), label: label.to_string(), present });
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
    }

    /// Forget a destroyed window: end its busy spans, drop its queued
    /// dialogs and pickers, free a slot it held, then pump the next
    /// waiter. Called from the WindowEvent::Destroyed handler.
    pub(crate) fn forget_window(&self, window: &str) {
        let mut presenter = None;
        {
            let mut inner = self.lock();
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
            // A picker at the head may now be presentable; extract it
            // here (lock held) and present after dropping, below. A JS
            // waiter at the head must go back untouched (mirroring
            // pump()): popping it here would silently drop a survivor
            // window's queued dialog, and its acquire loop would then
            // refuse it as "window … closed" for a window still alive.
            if inner.showing.is_none() && total_busy(&inner) == 0 {
                match inner.queue.pop_front() {
                    Some(Queued::Picker { window: w, label: l, present }) => {
                        let id = self.fresh_id();
                        inner.showing = Some(Showing { id, window: w.clone(), label: l.clone() });
                        presenter = Some((w, l, present));
                    }
                    Some(front) => inner.queue.push_front(front),
                    None => {}
                }
            }
        }
        self.notify.notify_waiters();
        if let Some((window, label, present)) = presenter {
            eprintln!("[titer/dialog] xwindow show picker \"{label}\" (window={window})");
            present();
        }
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
                Some(Queued::Picker { window, label, present }) => {
                    let id = self.fresh_id();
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

/// A render/export span began in the calling window.
#[tauri::command]
pub(crate) fn dialog_gate_begin(window: WebviewWindow, gate: State<'_, DialogGateState>, label: String) {
    gate.begin(window.label(), &label);
}

/// A render/export span ended in the calling window.
#[tauri::command]
pub(crate) fn dialog_gate_end(window: WebviewWindow, gate: State<'_, DialogGateState>, label: String) {
    gate.end(window.label(), &label);
}

/// Take the process dialog slot for a JS-shown panel (the plugin's
/// file save/open panels, which still present through the plugin):
/// waits while any window is busy or another dialog is showing.
#[tauri::command]
pub(crate) async fn dialog_gate_acquire(
    window: WebviewWindow,
    gate: State<'_, DialogGateState>,
    label: String,
) -> Result<(), String> {
    gate.acquire(window.label(), &label).await.map(|_| ())
}

/// Give the process dialog slot back.
#[tauri::command]
pub(crate) fn dialog_gate_release(window: WebviewWindow, gate: State<'_, DialogGateState>, label: String) {
    gate.release(window.label(), &label);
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
        gate.enqueue_picker("project-2", "choosePrismFile", Box::new(move || seen.store(true, AtomicOrdering::SeqCst)));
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
        gate.enqueue_picker("project-1", "chooseDataFile", Box::new(move || seen.store(true, AtomicOrdering::SeqCst)));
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
        for (window, label) in [("project-1", "first"), ("project-2", "second")] {
            let order = order.clone();
            let label = label.to_string();
            gate.enqueue_picker(window, &label.clone(), Box::new(move || order.lock().unwrap().push(label.clone())));
        }
        {
            let shown = order.lock().unwrap().clone();
            assert_eq!(shown, vec!["first".to_string()], "second picker presented over the first");
        }
        gate.picker_done("project-1", "first");
        let shown = order.lock().unwrap().clone();
        assert_eq!(shown, vec!["first".to_string(), "second".to_string()]);
    }
}
