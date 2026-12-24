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
//   span in ANY window blocks dialog presentation in EVERY window —
//   and symmetrically a span parks behind a dialog showing in
//   another window or queued ahead of it (one FIFO sequence for
//   dialogs and spans, sweep 132), so new work never starts under
//   a presented sheet and a queued dialog cannot starve.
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

use crate::diag::diag_eprintln;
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

/// A render span parked in `begin_wait` (sweep 132): it arrived while
/// a dialog was showing in another window or queued ahead of it, so
/// it waits its FIFO turn instead of registering busy at once. `id`
/// comes from the same counter as dialog ids, so one sequence orders
/// dialogs and render spans against each other — the Rust twin of
/// `SharedProcessGate`'s seq/FIFO in src/lib/dialog-gate.ts.
struct QueuedRender {
    id: u64,
    window: String,
    label: String,
}

struct Inner {
    /// Render/export spans in flight, per window label.
    busy: HashMap<String, u64>,
    showing: Option<Showing>,
    queue: VecDeque<Queued>,
    /// Render spans parked behind a showing/queued dialog, in
    /// arrival order (sweep 132). A dialog may not grant ahead of a
    /// parked render with an earlier id that could register now.
    render_queue: VecDeque<QueuedRender>,
    /// Windows forgotten (destroyed) — a permanent tombstone for the
    /// label (sweep 132). A `begin_wait` parked while its window is
    /// destroyed must not register a busy span for a dead window when
    /// the showing dialog finally clears — that span would never end
    /// and would wedge every later dialog. The tombstone is NOT
    /// cleared by later gate calls: an async command invoked by the
    /// dying webview but first polled after Destroyed would clear it
    /// and register busy / queue a dialog for a window that will
    /// never end/release and never be forgotten again (Destroyed
    /// fires once). Labels are never reused in this codebase —
    /// project labels come from a monotonic counter (`reserve()` in
    /// main.rs) and `engine` is fixed — so if label reuse ever
    /// becomes real, clear the tombstone from an explicit
    /// window-creation hook, never from a gate call.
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
            inner: Mutex::new(Inner { busy: HashMap::new(), showing: None, queue: VecDeque::new(), render_queue: VecDeque::new(), forgotten: HashSet::new() }),
            notify: Notify::new(),
            next_id: AtomicU64::new(1),
        }
    }
}

fn total_busy(inner: &Inner) -> u64 {
    inner.busy.values().sum()
}

fn queued_id(queued: &Queued) -> u64 {
    match queued {
        Queued::Js { id, .. } | Queued::Picker { id, .. } => *id,
    }
}

/// A dialog queued ahead of sequence `seq` (sweep 132): a render
/// span arriving after it parks behind it, so a stream of new spans
/// in other windows cannot starve the dialog's grant forever.
fn queued_dialog_ahead(inner: &Inner, seq: u64) -> bool {
    inner.queue.iter().any(|q| queued_id(q) < seq)
}

/// A parked render ahead of sequence `seq` that could register as
/// soon as nothing shows (no dialog queued ahead of IT): a dialog
/// must not grant past it, or the FIFO order the JS
/// `SharedProcessGate` keeps would invert here. A parked render
/// blocked by an earlier queued dialog does not block in turn —
/// that dialog (or the queue head ahead of it) is what progresses
/// the queue, and blocking on the render as well could deadlock
/// the three against each other.
fn registerable_parked_render_ahead(inner: &Inner, seq: u64) -> bool {
    inner
        .render_queue
        .iter()
        .any(|r| r.id < seq && !queued_dialog_ahead(inner, r.id))
}

/// Removes a parked render's queue entry if its `begin_wait` future
/// is dropped while parked (webview destroyed, IPC cancelled), so a
/// stale entry cannot block later dialogs forever. Disarmed once
/// the span registers or is dropped as forgotten.
struct ParkedRenderGuard<'a> {
    gate: &'a DialogGateState,
    id: u64,
    armed: bool,
}

impl Drop for ParkedRenderGuard<'_> {
    fn drop(&mut self) {
        if self.armed {
            {
                let mut inner = self.gate.lock();
                inner.render_queue.retain(|r| r.id != self.id);
            }
            self.gate.notify.notify_waiters();
        }
    }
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
    /// Test-only immediate form (sweep 133 comment fix): the command
    /// path uses `begin_wait`, which registers inline after its FIFO
    /// wait — this is not its shared tail, just what the unit tests
    /// drive to set up a busy span without parking.
    #[cfg(test)]
    pub(crate) fn begin(&self, window: &str, label: &str) {
        let mut inner = self.lock();
        if inner.forgotten.contains(window) {
            diag_eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) dropped: window forgotten");
            return;
        }
        *inner.busy.entry(window.to_string()).or_insert(0) += 1;
        diag_eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}, busy={})", total_busy(&inner));
    }

    /// Begin a render/export span, waiting its FIFO turn (sweep 132):
    /// the span parks while a dialog is SHOWING in another window or
    /// QUEUED ahead of it, exactly as the JS `SharedProcessGate`
    /// orders dialogs and render spans by one sequence. Registering
    /// busy at once let the render start under an already-presented
    /// sheet (the seq 750 overlap from the other direction), and
    /// jumping a queued dialog let a stream of spans in other
    /// windows starve its grant forever. A span arriving while only
    /// other spans run (no dialog showing or queued ahead) joins
    /// them at once — renders may overlap each other.
    ///
    /// The one exemption, anti-deadlock and logged: the showing
    /// dialog belongs to THIS window. A render span nested in that
    /// dialog's own callback would wait on itself forever (the slot
    /// releases only after the show resolves). The pickers release
    /// before emitting/opening and `runDialog` releases before
    /// resolving, so this is a belt-and-braces path, not the normal
    /// one.
    ///
    /// Two former exemptions are deliberately gone (sweep 132),
    /// because neither can deadlock by parking:
    /// - The TS `exempt` flag (nested in a dialog callback) when
    ///   ANOTHER window's dialog is showing: the flag is per-window
    ///   (`inDialogCallback`), but the callback runs after its own
    ///   dialog released the slot — another window may have granted
    ///   and presented since, and registering then is the seq 750
    ///   overlap under that window's sheet. If this window's own
    ///   dialog still held the slot, the same-window exemption above
    ///   applies; otherwise parking waits only on the other
    ///   window's user dismissing its dialog.
    /// - A span already in flight (`busy > 0`) while another
    ///   window's dialog shows: the showing dialog's release is
    ///   user-driven, not busy-driven, so a cross-window span
    ///   parking behind it cannot deadlock — it only stops new work
    ///   starting under the presented sheet. (The JS twin already
    ///   parks this span; Rust joining it was the asymmetry.)
    ///
    /// Parking behind a queued dialog is likewise safe: the queued
    /// dialog's grant waits on busy draining, and a parked span is
    /// not busy, so the dialog grants, presents, and releases, and
    /// only then does this span register. A window destroyed while
    /// parked registers nothing (see `forgotten`).
    pub(crate) async fn begin_wait(&self, window: &str, label: &str, exempt: bool) {
        // Mint + enqueue under one lock hold so id order is arrival
        // order against dialogs minting theirs the same way.
        let id = {
            let mut inner = self.lock();
            if inner.forgotten.contains(window) {
                diag_eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) dropped: window forgotten");
                return;
            }
            let id = self.fresh_id();
            inner.render_queue.push_back(QueuedRender {
                id,
                window: window.to_string(),
                label: label.to_string(),
            });
            id
        };
        let mut guard = ParkedRenderGuard { gate: self, id, armed: true };
        let mut logged_wait = false;
        loop {
            let notified = self.notify.notified();
            tokio::pin!(notified);
            let _ = notified.as_mut().enable();
            // Decide under the lock, act after dropping it: holding the
            // guard in a scope containing an await makes the future
            // !Send, which Tauri async commands reject.
            enum Decision { Gone, Register(Option<String>), Wait(String) }
            let decision = {
                let inner = self.lock();
                let still_parked = inner.render_queue.iter().any(|r| r.id == id);
                if inner.forgotten.contains(window) || !still_parked {
                    Decision::Gone
                } else {
                    match &inner.showing {
                        Some(s) if s.window == window => Decision::Register(Some(format!(
                            "nested under its own showing dialog \"{}\"; registering without waiting", s.label))),
                        Some(s) => Decision::Wait(format!(
                            "while \"{}\" shows (window={}){}; parking",
                            s.label,
                            s.window,
                            if exempt {
                                " despite the exempt flag: the callback's own dialog already released the slot"
                            } else if total_busy(&inner) > 0 {
                                " (a span in flight does not exempt a cross-window span)"
                            } else {
                                ""
                            }
                        )),
                        None if queued_dialog_ahead(&inner, id) => {
                            Decision::Wait("behind a queued dialog (FIFO); parking".to_string())
                        }
                        None => Decision::Register(
                            exempt.then(|| "exempt: nested in dialog; registering without waiting".to_string()),
                        ),
                    }
                }
            };
            match decision {
                Decision::Gone => {
                    {
                        let mut inner = self.lock();
                        inner.render_queue.retain(|r| r.id != id);
                    }
                    guard.armed = false;
                    diag_eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) dropped: window gone while waiting");
                    return;
                }
                Decision::Wait(why) => {
                    if !logged_wait {
                        logged_wait = true;
                        diag_eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) {why}");
                    }
                    notified.await;
                    continue;
                }
                Decision::Register(note) => {
                    if let Some(note) = note {
                        diag_eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}) {note}");
                    }
                    // Re-check + increment atomically so a dialog
                    // cannot grant in the gap after the decision.
                    let registered = {
                        let mut inner = self.lock();
                        let clear = match &inner.showing {
                            None => !queued_dialog_ahead(&inner, id),
                            Some(s) => s.window == window,
                        };
                        if clear && !inner.forgotten.contains(window) {
                            inner.render_queue.retain(|r| r.id != id);
                            *inner.busy.entry(window.to_string()).or_insert(0) += 1;
                            diag_eprintln!("[titer/dialog] xwindow render begin \"{label}\" (window={window}, busy={})", total_busy(&inner));
                            true
                        } else { false }
                    };
                    if registered {
                        guard.armed = false;
                        return;
                    }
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
                    diag_eprintln!(
                        "[titer/dialog] xwindow render end \"{label}\" (window={window}) without a matching begin; ignoring"
                    );
                    return;
                }
            }
            diag_eprintln!(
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
        // Mint + enqueue under one lock hold so id order is arrival
        // order against render spans minting theirs the same way.
        let id = {
            let mut inner = self.lock();
            if inner.forgotten.contains(window) {
                // Late IPC from a destroyed window (sweep 132): queue
                // nothing — a dead window's dialog at the FIFO head
                // would block every later dialog forever.
                diag_eprintln!("[titer/dialog] xwindow refused \"{label}\" (window={window}: window forgotten)");
                return Err(format!("window {window} closed before \"{label}\" was queued"));
            }
            let id = self.fresh_id();
            inner.queue.push_back(Queued::Js { id, window: window.to_string(), label: label.to_string() });
            diag_eprintln!(
                "[titer/dialog] xwindow queued \"{label}\" (window={window}, busy={}, showing={}, queue={})",
                total_busy(&inner),
                inner
                    .showing
                    .as_ref()
                    .map(|s| format!("\"{}\" (window={})", s.label, s.window))
                    .unwrap_or_else(|| "none".to_string()),
                inner.queue.len()
            );
            id
        };
        loop {
            let notified = self.notify.notified();
            tokio::pin!(notified);
            // Register interest before checking, so a grant between
            // the check and the await cannot be missed.
            let _ = notified.as_mut().enable();
            {
                let mut inner = self.lock();
                let is_head_js = matches!(inner.queue.front(), Some(Queued::Js { id: head, .. }) if *head == id);
                if is_head_js && inner.showing.is_none() && total_busy(&inner) == 0 && !registerable_parked_render_ahead(&inner, id) {
                    inner.queue.pop_front();
                    inner.showing = Some(Showing { id, window: window.to_string(), label: label.to_string() });
                    diag_eprintln!(
                        "[titer/dialog] xwindow granted \"{label}\" (window={window}, queue={})",
                        inner.queue.len()
                    );
                    return Ok(id);
                }
                let still_queued = inner.queue.iter().any(|q| matches!(q, Queued::Js { id: qid, .. } if *qid == id));
                if !still_queued {
                    diag_eprintln!("[titer/dialog] xwindow refused \"{label}\" (window={window}: window gone while queued)");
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
                    diag_eprintln!(
                        "[titer/dialog] xwindow release \"{label}\" (window={window}, queued={})",
                        inner.queue.len()
                    );
                    inner.showing = None;
                }
                _ => {
                    diag_eprintln!(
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
                    diag_eprintln!(
                        "[titer/dialog] xwindow release \"{label}\" (window={window}, queued={})",
                        inner.queue.len()
                    );
                    inner.showing = None;
                }
                _ => {
                    diag_eprintln!(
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
    ///
    /// Mint + presenter + enqueue happen under one lock hold
    /// (sweep 133 Low): minting outside the lock let a picker that
    /// arrived first (smaller id) enqueue BEHIND a `begin_wait` /
    /// `acquire` / picker that minted later but reached the lock
    /// first while `make_presenter` ran — a FIFO inversion against
    /// the id order the parked-render checks compare. The factory
    /// therefore runs under the lock: it must stay cheap and must
    /// never call back into the gate (every production factory
    /// only clones captures into the presenter closure).
    pub(crate) fn enqueue_picker(
        &self,
        window: &str,
        label: &str,
        make_presenter: impl FnOnce(u64) -> Presenter,
    ) -> u64 {
        let id = {
            let mut inner = self.lock();
            let id = self.fresh_id();
            if inner.forgotten.contains(window) {
                // Late call for a destroyed window (sweep 132): build
                // no presenter and queue nothing — its panel must
                // never present, and its slot would never release.
                diag_eprintln!("[titer/dialog] xwindow refused picker \"{label}\" (window={window}: window forgotten)");
                return id;
            }
            let present = make_presenter(id);
            inner.queue.push_back(Queued::Picker { id, window: window.to_string(), label: label.to_string(), present });
            diag_eprintln!(
                "[titer/dialog] xwindow queued picker \"{label}\" (window={window}, busy={}, showing={}, queue={})",
                total_busy(&inner),
                inner
                    .showing
                    .as_ref()
                    .map(|s| format!("\"{}\" (window={})", s.label, s.window))
                    .unwrap_or_else(|| "none".to_string()),
                inner.queue.len()
            );
            id
        };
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
                            diag_eprintln!(
                                "[titer/dialog] xwindow forget queued \"{label}\" (window={window}: window gone)"
                            );
                        }
                        Queued::Picker { label, .. } => {
                            diag_eprintln!(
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
            let mut kept_renders = VecDeque::with_capacity(inner.render_queue.len());
            for parked in inner.render_queue.drain(..) {
                if parked.window == window {
                    noted = true;
                    diag_eprintln!(
                        "[titer/dialog] xwindow forget queued render \"{}\" (window={window}: window gone)",
                        parked.label
                    );
                    // Its begin_wait wakes, sees the tombstone, and
                    // registers nothing.
                } else {
                    kept_renders.push_back(parked);
                }
            }
            inner.render_queue = kept_renders;
            if let Some(s) = &inner.showing {
                if s.window == window {
                    // The slot frees, but an in-flight blocking_show
                    // cannot be cancelled: its sheet may still be on
                    // screen under the next grant (seq 750, 002525).
                    diag_eprintln!("[titer/dialog] xwindow forget showing \"{}\" (window={window}: window gone; in-flight presentation cannot be cancelled and may still be on screen)", s.label);
                    inner.showing = None;
                    noted = true;
                }
            }
            if busy > 0 {
                diag_eprintln!("[titer/dialog] xwindow forget busy={busy} (window={window}: window gone)");
            }
            if !noted {
                diag_eprintln!("[titer/dialog] xwindow forget (window={window}: window gone)");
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
            // A parked render that arrived before the head picker
            // registers first (sweep 132 FIFO); its end() re-pumps.
            // The callers of pump() notify after it, so the render's
            // begin_wait wakes to register.
            if let Some(Queued::Picker { id, .. }) = inner.queue.front() {
                if registerable_parked_render_ahead(&inner, *id) {
                    return;
                }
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
            diag_eprintln!("[titer/dialog] xwindow show picker \"{label}\" (window={window})");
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
    // Physical-presentation bracket (seq 750 narrowing): `granted`
    // above marks the slot, these two lines mark the sheet itself,
    // so a crash log can prove whether a presentation was live —
    // or two overlapped — at the fault.
    diag_eprintln!("[titer/dialog] xwindow showing \"{label}\" (window={win}, id={id})");
    let result = builder.blocking_show_with_result();
    diag_eprintln!("[titer/dialog] xwindow shown \"{label}\" (window={win}, id={id})");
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

    async fn wait_until(mut cond: impl FnMut() -> bool) {
        for _ in 0..1_000 {
            if cond() {
                return;
            }
            tokio::task::yield_now().await;
        }
        panic!("condition never became true");
    }

    #[tokio::test]
    async fn exempt_begin_wait_parks_under_another_windows_dialog() {
        // Sweep 132 Med (Rust lane #1): the TS exempt flag is
        // per-window, but the callback runs after its own dialog
        // released the slot — another window's dialog may be showing
        // by then, and registering busy under its sheet is the
        // seq 750 overlap. Exempt parks cross-window, registers at
        // once when nothing shows or its own window's dialog does.
        let gate = Arc::new(DialogGateState::default());
        let id = gate.acquire("project-1", "save").await.unwrap();
        let beginner = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.begin_wait("project-2", "figure-svg", true).await })
        };
        wait_until(|| gate.lock().render_queue.len() == 1).await;
        assert_eq!(total_busy(&gate.lock()), 0, "exempt span registered under another window's dialog");
        gate.release_id(id, "project-1", "save");
        tokio::time::timeout(std::time::Duration::from_secs(5), beginner)
            .await
            .expect("exempt begin_wait never registered after release")
            .expect("beginner task panicked");
        assert_eq!(total_busy(&gate.lock()), 1);

        let gate = DialogGateState::default();
        tokio::time::timeout(
            std::time::Duration::from_secs(5),
            gate.begin_wait("project-1", "figure-svg", true),
        )
        .await
        .expect("exempt begin_wait with nothing showing parked");
        assert_eq!(total_busy(&gate.lock()), 1, "exempt span with nothing showing registers at once");
    }

    #[tokio::test]
    async fn busy_span_does_not_exempt_a_cross_window_render() {
        // Sweep 132 High (dialogs lane #1): busy > 0 while a dialog
        // shows used to let ANY window's render register under the
        // presented sheet. The showing dialog's release is
        // user-driven, so parking cannot deadlock; only the showing
        // window's own nested span is exempt.
        let gate = Arc::new(DialogGateState::default());
        let id = gate.acquire("project-1", "save").await.unwrap();
        gate.begin("project-1", "nested-export");
        assert_eq!(total_busy(&gate.lock()), 1);
        let beginner = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.begin_wait("project-2", "figure-svg", false).await })
        };
        wait_until(|| gate.lock().render_queue.len() == 1).await;
        assert_eq!(total_busy(&gate.lock()), 1, "cross-window span joined under a showing dialog");
        gate.release_id(id, "project-1", "save");
        tokio::time::timeout(std::time::Duration::from_secs(5), beginner)
            .await
            .expect("begin_wait never registered after release")
            .expect("beginner task panicked");
        assert_eq!(total_busy(&gate.lock()), 2);
    }

    #[tokio::test]
    async fn render_parks_behind_a_queued_dialog() {
        // Sweep 132 Med (dialogs lane #2): a render arriving after a
        // dialog queued must not jump it — a stream of such spans
        // starved the dialog's grant. The dialog grants first; the
        // span registers only after it releases.
        let gate = Arc::new(DialogGateState::default());
        gate.begin("project-1", "figure-svg");
        let dialog = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.acquire("project-2", "save").await })
        };
        wait_until(|| gate.lock().queue.len() == 1).await;
        let beginner = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.begin_wait("project-3", "figure-svg", false).await })
        };
        wait_until(|| gate.lock().render_queue.len() == 1).await;
        assert_eq!(total_busy(&gate.lock()), 1, "render jumped a queued dialog");
        gate.end("project-1", "figure-svg");
        let granted = tokio::time::timeout(std::time::Duration::from_secs(5), dialog)
            .await
            .expect("queued dialog never granted")
            .expect("dialog task panicked")
            .expect("queued dialog refused");
        assert_eq!(total_busy(&gate.lock()), 0, "render registered before the queued dialog released");
        gate.release_id(granted, "project-2", "save");
        tokio::time::timeout(std::time::Duration::from_secs(5), beginner)
            .await
            .expect("begin_wait never registered after the dialog released")
            .expect("beginner task panicked");
        assert_eq!(total_busy(&gate.lock()), 1);
    }

    #[tokio::test]
    async fn render_ahead_of_a_queued_dialog_registers_first() {
        // The FIFO cuts both ways: a span parked under a showing
        // dialog arrived before a later-queued dialog, so when the
        // showing dialog releases the span registers first and the
        // dialog waits for it to end.
        let gate = Arc::new(DialogGateState::default());
        let id = gate.acquire("project-1", "save").await.unwrap();
        let beginner = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.begin_wait("project-2", "figure-svg", false).await })
        };
        wait_until(|| gate.lock().render_queue.len() == 1).await;
        let dialog = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.acquire("project-3", "open").await })
        };
        wait_until(|| gate.lock().queue.len() == 1).await;
        gate.release_id(id, "project-1", "save");
        tokio::time::timeout(std::time::Duration::from_secs(5), beginner)
            .await
            .expect("parked render never registered after release")
            .expect("beginner task panicked");
        assert_eq!(total_busy(&gate.lock()), 1, "earlier parked render registers first");
        assert!(gate.lock().showing.is_none(), "later dialog granted ahead of the parked render");
        gate.end("project-2", "figure-svg");
        let granted = tokio::time::timeout(std::time::Duration::from_secs(5), dialog)
            .await
            .expect("queued dialog never granted after the render ended")
            .expect("dialog task panicked");
        assert!(granted.is_ok(), "queued dialog refused: {granted:?}");
    }

    #[tokio::test]
    async fn forgotten_window_late_calls_register_nothing() {
        // Sweep 132 Med (Rust lane #2): gate calls starting after
        // Destroyed must not clear the tombstone and register busy /
        // queue a dialog / queue a picker for a dead window — each
        // would wedge every later dialog. A survivor still grants.
        let gate = DialogGateState::default();
        gate.forget_window("project-1");
        let refused = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            gate.acquire("project-1", "save"),
        )
        .await
        .expect("forgotten acquire parked instead of refusing");
        assert!(refused.is_err(), "forgotten window's dialog queued");
        gate.begin_wait("project-1", "figure-svg", false).await;
        gate.begin_wait("project-1", "figure-svg", true).await;
        gate.begin("project-1", "figure-svg");
        assert_eq!(total_busy(&gate.lock()), 0, "forgotten window registered a busy span");
        let presented = Arc::new(AtomicBool::new(false));
        let seen = presented.clone();
        gate.enqueue_picker("project-1", "chooseDataFile", move |_| {
            Box::new(move || seen.store(true, AtomicOrdering::SeqCst))
        });
        assert!(!presented.load(AtomicOrdering::SeqCst), "forgotten window's picker presented");
        assert!(gate.lock().queue.is_empty(), "forgotten window queued a dialog or picker");
        let granted = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            gate.acquire("project-2", "save"),
        )
        .await
        .expect("survivor acquire never granted");
        assert!(granted.is_ok(), "survivor window refused: {granted:?}");
    }

    #[tokio::test]
    async fn forget_window_drops_a_parked_render() {
        // A span parked under another window's dialog whose window
        // is destroyed registers nothing when the dialog clears,
        // and does not block the next dialog.
        let gate = Arc::new(DialogGateState::default());
        let id = gate.acquire("project-1", "save").await.unwrap();
        let beginner = {
            let gate = gate.clone();
            tokio::spawn(async move { gate.begin_wait("project-2", "figure-svg", false).await })
        };
        wait_until(|| gate.lock().render_queue.len() == 1).await;
        gate.forget_window("project-2");
        tokio::time::timeout(std::time::Duration::from_secs(5), beginner)
            .await
            .expect("parked render never woke after forget")
            .expect("beginner task panicked");
        gate.release_id(id, "project-1", "save");
        assert_eq!(total_busy(&gate.lock()), 0, "dead window's parked span registered");
        let granted = tokio::time::timeout(
            std::time::Duration::from_secs(5),
            gate.acquire("project-3", "open"),
        )
        .await
        .expect("next dialog blocked by a dead parked render");
        assert!(granted.is_ok(), "next dialog refused: {granted:?}");
    }

    // ── Round 16 Lane E: cross-window / destroy-race pins ─────────────
    // The tests above cover the happy FIFO paths. The five tests
    // below pin the survivor-window races around them: a release
    // naming the wrong window/label, a late release from a destroyed
    // window arriving after a survivor's picker presented,
    // unbalanced end() calls, forgetting a window the gate never
    // knew, and double-forgetting a busy window. (Sweep 133 comment
    // fix: this header used to say "three tests above" and cite the
    // long-closed PR #246 for the forget_window Js-head race, which
    // `forget_window_keeps_queued_js_head_for_survivor` above now
    // covers directly.)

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
        let _second = gate.enqueue_picker("project-2", "second", |_| recorder(&order, "second"));
        let _third = gate.enqueue_picker("project-3", "third", |_| recorder(&order, "third"));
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
        gate.picker_done(_second, "project-2", "second");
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
        let _second = gate.enqueue_picker("project-2", "second", |_| recorder(&order, "second"));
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
        let _survivor = gate.enqueue_picker("project-2", "survivor", |_| recorder(&order, "survivor"));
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
        let _survivor = gate.enqueue_picker("project-2", "survivor", |_| recorder(&order, "survivor"));
        gate.forget_window("project-1");
        gate.forget_window("project-1");
        assert_eq!(
            order.lock().unwrap().clone(),
            vec!["survivor".to_string()],
            "double forget presented the survivor picker other than once"
        );
        assert_eq!(total_busy(&gate.lock()), 0);
        gate.picker_done(_survivor, "project-2", "survivor");
    }

    #[test]
    fn enqueue_picker_mints_and_enqueues_atomically_under_the_lock() {
        // Sweep 133 Low: enqueue_picker minted its id and ran the
        // presenter factory OUTSIDE the lock, so a competing picker
        // could mint a larger id and enqueue first while the factory
        // ran — queue order inverted against id order. While the
        // first factory runs (under the lock now), a competing
        // enqueue must block; afterwards ids and queue order agree.
        let gate = Arc::new(DialogGateState::default());
        gate.begin("project-1", "figure-svg");
        let order = Arc::new(Mutex::new(Vec::new()));
        let (tx, rx) = std::sync::mpsc::channel::<u64>();
        let rx = Arc::new(Mutex::new(rx));
        let handle_slot: Arc<Mutex<Option<std::thread::JoinHandle<()>>>> =
            Arc::new(Mutex::new(None));
        let first = {
            let factory_gate = gate.clone();
            let factory_order = order.clone();
            let handle_slot = handle_slot.clone();
            let factory_rx = rx.clone();
            gate.enqueue_picker("project-2", "first", move |_| {
                let competitor = {
                    let gate = factory_gate.clone();
                    let order = factory_order.clone();
                    std::thread::spawn(move || {
                        let second =
                            gate.enqueue_picker("project-3", "second", |_| recorder(&order, "second"));
                        let _ = tx.send(second);
                    })
                };
                *handle_slot.lock().unwrap() = Some(competitor);
                assert!(
                    factory_rx
                        .lock()
                        .unwrap()
                        .recv_timeout(std::time::Duration::from_millis(200))
                        .is_err(),
                    "competing picker minted/enqueued while the first factory ran (FIFO inversion)"
                );
                recorder(&factory_order, "first")
            })
        };
        let second = rx
            .lock()
            .unwrap()
            .recv_timeout(std::time::Duration::from_secs(5))
            .expect("competing picker never enqueued after the first");
        if let Some(handle) = handle_slot.lock().unwrap().take() {
            handle.join().expect("competitor thread panicked");
        }
        assert!(first < second, "the first picker keeps the smaller id");
        let queued: Vec<u64> = gate.lock().queue.iter().map(queued_id).collect();
        assert_eq!(queued, vec![first, second], "queue order matches id order");
        gate.end("project-1", "figure-svg");
        gate.picker_done(first, "project-2", "first");
        gate.picker_done(second, "project-3", "second");
        assert_eq!(
            order.lock().unwrap().clone(),
            vec!["first".to_string(), "second".to_string()],
            "pickers present in enqueue order"
        );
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
