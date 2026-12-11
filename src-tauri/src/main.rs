// Titer's native shell: the project windows showing the web app (src/), a hidden
// window running R (src/engine.ts), and the few things a web page can't do on its
// own. See src/native.ts for the other side.
//
// macOS-only Objective-C calls live behind #[cfg(target_os = "macos")]; the
// Linux build (dev/test only — the Mac DMG stays the release) gets no-op or
// xdg-open equivalents so the same commands keep their signatures.
mod cloud;
mod cloud_box;
// FlowJo track, seq 440 (F0): FCS reading via the `flow-fcs` crate —
// see src/flow.rs. Test-only for now:
// the smoke test pins the ADOPT; Phase 1 owns the import surface.
mod flow;
// Automatic backup (Plane seq 226, 1.8.0): the separate-copy store — see
// backup.rs. The commands below are its frontend face.
mod backup;
// FlowJo track (seq 441, F1a): the columnar event store — see flow_store.rs.
mod flow_store;
// FlowJo track (seq 448, F2b): the display transforms — see flow_transform.rs.
mod flow_transform;
// FlowJo track (seq 450, F3): the gating engine — see flow_gating.rs.
mod flow_gating;
// FlowJo track (seq 635, 2.0.15): the FCS 3.1 export writer — see flow_export.rs.
mod flow_export;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
#[cfg(target_os = "macos")]
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
};
// OnceLock is only used by the macOS quit hook (ask_before_quitting_macos).
#[cfg(target_os = "macos")]
use std::sync::OnceLock;
use tauri::{
    async_runtime::{channel, Sender},
    ipc::{InvokeBody, Request},
    utils::config::WindowConfig,
    webview::NewWindowResponse,
    AppHandle, Emitter, LogicalPosition, Manager, RunEvent, State, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;

// In-app auto-update (v2, item 77): the download / verify / apply /
// relaunch half, plus the channel-manifest fetch the webview can't do
// (CORS — the channel host sends no Access-Control-Allow-Origin, P0 Nov
// 19 2026). The check half lives in the frontend (src/updates.ts).
mod updater;

// v3 Phase 1: the in-process MCP server (off by default; see mcp.rs).
mod mcp;

// Native transport for the read-only AI Chat panel.
mod ai;
mod ai_chat_threads;
mod ai_chat_tools;
mod ai_provider;

// The in-app terminal's pty (2.0.22, Batch 2): human-driven only — not an
// MCP tool, not callable from the AI chat.
mod terminal;

// The `titer` command tool (2.0.22, follow-up): the app binary's own CLI
// via the Tauri CLI plugin — `open` / `convert` / `export`, `--version` /
// `--help`. Human-driven only, like the terminal: no MCP tool, no AI-chat
// path. See src-tauri/src/cli.rs.
mod cli;

// Plane #677 (2.0.32): fail loudly when a GUI launch has no GUI session
// (e.g. launched directly over SSH) instead of running windowless — see
// src-tauri/src/session_gate.rs.
mod session_gate;

// ── Project windows ──────────────────────────────────────────────────────

/// A project file for a window to open once its page is ready. `untitled`: shown as a
/// new document, like the sample, so saving asks where.
#[derive(Serialize)]
struct Opening {
    path: String,
    untitled: bool,
}

/// What a project window holds, as its page last said.
struct Document {
    path: Option<String>,
    /// A fresh project nobody has touched: the next project opens in its place.
    blank: bool,
}

/// The project windows ("project-1", "project-2"…), one tab per project
/// (TITER-468). Opening a project brings its window forward if it is open
/// already, fills the front window if that one is blank, opens a new tab in
/// the front window if that one holds a project, or opens a new window.
/// Titer stays open without any, as Pages does: only quitting closes them
/// all and then ends (`quitting`).
#[derive(Default)]
struct Projects(Mutex<ProjectWindows>);

impl Projects {
    fn lock(&self) -> std::sync::MutexGuard<'_, ProjectWindows> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

#[derive(Default)]
struct ProjectWindows {
    count: u32,
    documents: HashMap<String, Document>,
    openings: HashMap<String, Opening>,
    /// Windows made by File ▸ New Project / New Window (seq 167 B1): the
    /// shell stamps the label at creation, and the window's page takes the
    /// stamp once on mount — a stamped window auto-shows Welcome like a
    /// first window. Only `new_project` stamps; a file open, a session
    /// restore, a Dock reopen, or an MCP window carries no stamp.
    new_project_windows: HashSet<String>,
    quitting: bool,
    /// A quit-driven close is in flight: the label of the project window that
    /// has been asked to close, while Titer waits for its answer. While set,
    /// a second quit (⌘Q twice, or the updater's `quit_app` racing the
    /// menu's quit hook) asks nothing more — the Destroyed handler advances
    /// the sequence. Cleared when that window is destroyed, or by
    /// `cancel_quit`.
    quit_closing: Option<String>,
    /// A close-all-driven close is in flight (seq 235, File ▸ Close All):
    /// like `quit_closing`, but the label of the project window that has
    /// been asked to close while Titer waits for its answer. Cleared when
    /// that window is destroyed, or by `cancel_quit`. Unlike a quit, Titer
    /// itself stays open when the last one goes.
    closing_all: bool,
    close_all_closing: Option<String>,
}

impl Opening {
    /// The project file, unless it opens as a new document.
    fn file(&self) -> Option<&String> {
        (!self.untitled).then_some(&self.path)
    }
}

impl ProjectWindows {
    /// Gives `opening` to the window `label`, taken from now on: a second project never
    /// lands in the same window, and the same file is found open at once.
    fn hold(&mut self, label: &str, opening: Opening) {
        let path = opening.file().cloned();
        self.documents.insert(label.into(), Document { path, blank: false });
        self.openings.insert(label.into(), opening);
    }

    /// A new window's label, and its project held at once: with the lock still held,
    /// no other opening (the Finder's, the last session's) can take the same file.
    fn reserve(&mut self, opening: Option<Opening>) -> String {
        self.count += 1;
        let label = format!("project-{}", self.count);
        if let Some(opening) = opening {
            self.hold(&label, opening);
        }
        label
    }
}

/// New windows cascade down and right from the front one, as in the Finder.
const CASCADE: f64 = 22.0;

fn is_project(label: &str) -> bool {
    label.starts_with("project-")
}

/// The project window in front, if any.
fn front_window(app: &AppHandle) -> Option<WebviewWindow> {
    let windows: Vec<_> = app.webview_windows().into_values().filter(|w| is_project(w.label())).collect();
    windows.iter().find(|w| w.is_focused().unwrap_or(false)).or(windows.first()).cloned()
}

/// Opens a project window; blank unless it has something to open.
fn new_window(app: &AppHandle, opening: Option<Opening>) -> tauri::Result<()> {
    let label = app.state::<Projects>().lock().reserve(opening);
    build_window(app, label)
}

/// Whether a project window may navigate to `url`: only Titer's own origin,
/// so a link in a text a file brought (a graph's title…) neither takes the
/// window elsewhere nor opens another. Extracted from the `on_navigation`
/// closure in `build_window` so it can be unit-tested.
///
/// The app serves itself from `tauri://localhost` on macOS/Linux and from
/// `http://tauri.localhost` on Windows/Android (wry's platform workaround;
/// Tauri docs, "Webview Runtime"). The allowlist must name both origins: the
/// old scheme-only check denied the Windows origin, so the initial navigation
/// never happened and the webview sat on about:blank — a black window with no
/// JS bridge. `useHttpsScheme` would serve it over https instead, so both
/// are allowed; the host match is exact, so lookalikes stay denied.
fn project_navigation_allowed(url: &tauri::Url) -> bool {
    url.scheme() == "tauri"
        || (matches!(url.scheme(), "http" | "https") && url.host_str() == Some("tauri.localhost"))
        || (cfg!(debug_assertions) && url.host_str() == Some("localhost"))
}

/// Builds the window `label` from the "project" template in tauri.conf.json.
fn build_window(app: &AppHandle, label: String) -> tauri::Result<()> {
    let template = app.config().app.windows.iter().find(|w| w.label == "project").expect("window template");
    let front = front_window(app);
    // The first window appears where the last one was; the others appear once cascaded.
    let config = WindowConfig { label, visible: front.is_none(), ..template.clone() };
    // A project window only ever shows Titer: a link in a text a file brought (a graph's
    // title…) neither takes the window elsewhere nor opens another.
    let mut builder = WebviewWindowBuilder::from_config(app, &config)?
        .on_navigation(project_navigation_allowed)
        .on_new_window(|_, _| NewWindowResponse::Deny);
    // The project window is transparent for macOS vibrancy (windowEffects
    // "sidebar" in tauri.conf.json), but Windows has no vibrancy backdrop:
    // a transparent window there shows the desktop through the page's
    // semi-transparent background — wry sets the WebView2 background to
    // (0,0,0,0) when transparent. Opaque on Windows only; macOS/Linux keep
    // the frosted look. (Tauri 2.12 WebviewWindowBuilder::transparent flips
    // both the window and the webview.)
    if cfg!(target_os = "windows") {
        builder = builder.transparent(false);
    }
    let window = builder.build()?;
    if let Some(front) = front {
        // A front window still being made (Titer launched by opening a file) can't say
        // where it is yet: the new one then keeps the remembered frame.
        if let (Ok(at), Ok(scale), Ok(size)) = (front.outer_position(), front.scale_factor(), front.inner_size()) {
            let at = at.to_logical::<f64>(scale);
            window.set_size(size)?;
            window.set_position(LogicalPosition::new(at.x + CASCADE, at.y + CASCADE))?;
        }
        window.show()?;
        window.set_focus()?;
    }
    Ok(())
}

/// A template (`.pzt`) opens as a new document (plan 38): the shell forgets
/// its file name, so the first Save prompts for one — Prism's rule, via the
/// existing untitled path, not a new one. A `.pzm` never opens as a project
/// (it applies to a table instead), so it is not untitled here.
fn opening_for(path: &str) -> Opening {
    let untitled = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .is_some_and(|ext| ext == "pzt");
    Opening { path: path.into(), untitled }
}

/// B-21: the identity key for already-open dedupe — the canonical path
/// (symlinks resolved), case-folded only on case-insensitive filesystems
/// (macOS APFS, Windows NTFS), so the same file reached through a
/// symlink or a case variant (`/link/x.hlx` vs `~/x.hlx`) is recognised
/// as one file, not opened twice. On Linux the fold is skipped: the
/// filesystem is case-sensitive, so folding would merge distinct files
/// that differ only by case (`Results.hlx` vs `results.hlx`) and the
/// second could never be opened while the first is.
/// A path that cannot be canonicalized (gone since) falls back to its
/// (folded, where applicable) spelling.
fn project_path_key(path: &str) -> String {
    match fs::canonicalize(path) {
        Ok(canonical) => fold_path_key(canonical.to_string_lossy().into_owned()),
        Err(_) => fold_path_key(path.to_string()),
    }
}

/// Case-fold a project identity key only where the filesystem is
/// case-insensitive; on Linux the spelling is kept as-is (sweep 105).
#[cfg(any(target_os = "macos", target_os = "windows"))]
fn fold_path_key(key: String) -> String {
    key.to_lowercase()
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn fold_path_key(key: String) -> String {
    key
}

/// Opens `opening` in the window `into` if that one is blank, in a new tab of
/// that window if it already holds a project (TITER-468), else as described on `Projects`.
/// Returns the window's label — the MCP server's `titer_open_project` needs it
/// (v1.6.0 L2); the UI callers ignore it.
fn open(app: &AppHandle, into: Option<String>, opening: Opening) -> tauri::Result<String> {
    let state = app.state::<Projects>();
    let mut projects = state.lock();
    let path = opening.file();
    let path_key = path.map(|p| project_path_key(p));
    if let Some((label, _)) = projects.documents.iter().find(|(_, d)| {
        path_key
            .as_deref()
            .is_some_and(|key| d.path.as_ref().is_some_and(|held| project_path_key(held) == key))
    }) {
        // Open already: its window comes forward, or, still being made, shows itself.
        let label = label.clone();
        return app
            .get_webview_window(&label)
            .map_or(Ok(label.clone()), |window| window.set_focus().map(|()| label.clone()));
    }
    let blank = |label: &String| is_project(label) && projects.documents.get(label).is_none_or(|d| d.blank);
    // TITER-468: a file aimed at a window that already holds a project opens
    // as a new tab in that window — the frontend's `open-in-tab` listener
    // loads it (or brings its tab forward when already open there). Only a
    // blank window still takes the file as its own opening. A window still
    // being made isn't in `documents` yet, so it keeps the opening path.
    if let Some(label) = into.clone().filter(|label| is_project(label) && projects.documents.contains_key(label)) {
        if !blank(&label) {
            drop(projects);
            app.emit_to(&label, "open-in-tab", &opening)?;
            if let Some(window) = app.get_webview_window(&label) {
                window.set_focus()?;
            }
            return Ok(label);
        }
    }
    let Some(label) = into.filter(blank) else {
        let label = projects.reserve(Some(opening));
        drop(projects);
        return build_window(app, label.clone()).map(|()| label);
    };
    projects.hold(&label, opening);
    drop(projects);
    app.emit_to(&label, "opening", ())?;
    Ok(label)
}

#[tauri::command]
fn take_opening(window: WebviewWindow, projects: State<Projects>) -> Option<Opening> {
    projects.lock().openings.remove(window.label())
}

/// Whether this window was made by File ▸ New Project / New Window (seq 167
/// B1): the stamp `new_project` held for it, taken once — a second take
/// answers false, and a window the shell never stamped answers false.
#[tauri::command]
fn take_new_project_window(window: WebviewWindow, projects: State<Projects>) -> bool {
    projects.lock().new_project_windows.remove(window.label())
}

/// The window's project file, its unsaved-changes dot (in the close button), and
/// whether it is blank.
#[tauri::command]
fn set_document(window: WebviewWindow, projects: State<Projects>, path: Option<String>, edited: bool, blank: bool) {
    // macOS only: the unsaved-changes dot in the close button. On Linux there is
    // no NSWindow, so this is just the state update below.
    #[cfg(target_os = "macos")]
    if let Ok(ns_window) = window.ns_window() {
        let ns_window = ns_window.cast::<AnyObject>();
        unsafe {
            let _: () = objc2::msg_send![ns_window, setDocumentEdited: edited];
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = edited; // no close-button dot on Linux; kept for the Mac signature
    let mut projects = projects.lock();
    if !projects.openings.contains_key(window.label()) {
        projects.documents.insert(window.label().into(), Document { path, blank });
    }
}

/// Why projects didn't open: a file that is gone (moved or deleted since), or a window
/// that couldn't be made.
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum OpenFailure {
    Gone { path: String },
    Failed { message: String },
}

#[tauri::command]
async fn open_projects(app: AppHandle, window: WebviewWindow, paths: Vec<String>) -> Result<(), OpenFailure> {
    if let Some(gone) = paths.iter().find(|path| !Path::new(path).is_file()) {
        return Err(OpenFailure::Gone { path: gone.clone() });
    }
    for path in paths {
        open(&app, Some(window.label().into()), opening_for(&path))
            .map_err(|e| OpenFailure::Failed { message: e.to_string() })?;
    }
    Ok(())
}

/// True the first time a window asks in this launch: only it checks for updates at launch,
/// as each window restored would otherwise ask the same at once.
#[tauri::command]
fn first_launch_check() -> bool {
    use std::sync::atomic::{AtomicBool, Ordering};
    static ASKED: AtomicBool = AtomicBool::new(false);
    !ASKED.swap(true, Ordering::Relaxed)
}

/// The sample project, which ships inside the app, opened as a new document.
#[tauri::command]
async fn open_sample(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let path = app.path().resource_dir().map_err(|e| e.to_string())?.join("Titer Sample.hlx");
    let opening = Opening { path: path.to_string_lossy().into_owned(), untitled: true };
    open(&app, Some(window.label().into()), opening).map(|_| ()).map_err(|e| e.to_string())
}

/// File ▸ New Project / New Window (seq 167 B1): a new window, stamped so
/// its page auto-shows Welcome — the new project routes through Welcome
/// exactly like a first window, instead of landing on a blank table
/// directly. Only this path stamps; a restore or Dock reopen makes an
/// unstamped window.
#[tauri::command]
async fn new_project(app: AppHandle) -> Result<(), String> {
    let label = {
        // Bind the state first: locking off the temporary drops it while
        // the guard still borrows it (E0716) — as `open` does.
        let state = app.state::<Projects>();
        let mut projects = state.lock();
        let label = projects.reserve(None);
        projects.new_project_windows.insert(label.clone());
        label
    };
    build_window(&app, label).map_err(|e| e.to_string())
}

/// File ▸ Open…: the Open panel, then the project opens as `open` decides.
/// A `.pzt` opens untitled (see `opening_for`).
#[tauri::command]
fn choose_project(app: AppHandle, window: WebviewWindow) {
    let into = window.label().to_string();
    app.dialog().file().set_title("Open Project").add_filter("Titer Project", &["hlx", "pzt"]).pick_file(move |file| {
        if let Some(path) = file.and_then(|file| file.into_path().ok()) {
            let _ = open(&app, Some(into), opening_for(&path.to_string_lossy()));
        }
    });
}

/// File ▸ Import Prism File…: the Open panel for a Prism file (`.pzfx`,
/// `.prism` or `.pzf`).
/// Non-blocking, like choose_project: blocking_pick_file parks the main
/// thread on a semaphore while the NSOpenPanel needs that same thread to
/// process clicks — deadlock, Titer (not responding), 0% CPU (confirmed
/// Nov 9 on macOS; the same bug froze the picker on Linux). pick_file's
/// callback fires when the user picks or cancels, and the page then reads
/// the file (read_prism_text) and imports it. The event carries the path,
/// or null on Cancel, so the page can unsubscribe either way.
#[tauri::command]
fn choose_prism_file(app: AppHandle, window: WebviewWindow, folder: Option<String>) {
    let label = window.label().to_string();
    let mut builder = app
        .dialog()
        .file()
        .set_title("Import Prism File")
        .add_filter("GraphPad Prism File", &["pzfx", "prism", "pzf"]);
    // The projects folder from Preferences (seq 225 remainder L14): the
    // panel starts there when one is set and still exists.
    if let Some(folder) = folder.filter(|f| !f.trim().is_empty() && std::path::Path::new(f).is_dir()) {
        builder = builder.set_directory(folder);
    }
    builder.pick_file(move |file| {
        let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
        let _ = app.emit_to(label.as_str(), "prism-file-picked", picked);
    });
}

/// File ▸ Import Data File…: the Open panel for a data file (`.csv`,
/// `.tsv`, `.txt`, `.dat`, `.prn` or `.xlsx`).
/// Non-blocking, like choose_prism_file (a blocking picker deadlocked the
/// app Nov 9): the event carries the path, or null on Cancel, so the page
/// can unsubscribe either way.
#[tauri::command]
fn choose_data_file(app: AppHandle, window: WebviewWindow, folder: Option<String>) {
    let label = window.label().to_string();
    let mut builder = app
        .dialog()
        .file()
        .set_title("Import Data File")
        .add_filter("Data File", &["csv", "tsv", "txt", "dat", "prn", "xlsx"]);
    // The imports folder from Preferences (seq 225 remainder L14): the
    // panel starts there when one is set and still exists.
    if let Some(folder) = folder.filter(|f| !f.trim().is_empty() && std::path::Path::new(f).is_dir()) {
        builder = builder.set_directory(folder);
    }
    builder.pick_file(move |file| {
        let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
        let _ = app.emit_to(label.as_str(), "data-file-picked", picked);
    });
}

/// The project windows, lowest label first ("project-2" before "project-10"),
/// as `save_session` orders them.
fn project_labels(app: &AppHandle) -> Vec<String> {
    let mut labels: Vec<_> = app
        .webview_windows()
        .keys()
        .filter(|l| is_project(l))
        .cloned()
        .collect();
    labels.sort_by_key(|l| l.trim_start_matches("project-").parse::<u32>().unwrap_or(0));
    labels
}

/// Asks ONE project window to close (the lowest label), as the next step of a
/// quit: that window asks about its unsaved changes, and only once it is
/// gone does the Destroyed handler ask the next one. Asking all of them at
/// once raced their native save dialogs — two attached as sheets, a third
/// came up standalone and dead to input (bugfix/quit-save-dialog). Returns
/// false when there is no window to close, or one is already being closed.
fn close_next_project_window(app: &AppHandle) -> bool {
    let Some(label) = project_labels(app).into_iter().next() else {
        return false;
    };
    let Some(window) = app.get_webview_window(&label) else {
        return false;
    };
    // Check and set under one lock: two quits at once must not both pass,
    // and a `cancel_quit` that landed after the quit was marked must stop
    // the sequence before another window is asked.
    let state = app.state::<Projects>();
    let mut projects = state.lock();
    if !projects.quitting || projects.quit_closing.is_some() {
        return false;
    }
    projects.quit_closing = Some(label);
    drop(projects);
    let _ = window.close();
    true
}

/// Asks ONE project window to close (the lowest label), as the next step of a
/// close-all: the same one-at-a-time rule as a quit (asking all of them at
/// once raced their native save dialogs — bugfix/quit-save-dialog).
/// Returns false when there is no window to close, one is already being
/// closed, or no close-all is in flight.
fn close_next_for_close_all(app: &AppHandle) -> bool {
    let Some(label) = project_labels(app).into_iter().next() else {
        return false;
    };
    let Some(window) = app.get_webview_window(&label) else {
        return false;
    };
    // Check and set under one lock, as the quit's version does: a `cancel_quit`
    // that landed after the close-all was marked must stop the sequence
    // before another window is asked.
    let state = app.state::<Projects>();
    let mut projects = state.lock();
    if !projects.closing_all || projects.close_all_closing.is_some() {
        return false;
    }
    projects.close_all_closing = Some(label);
    drop(projects);
    let _ = window.close();
    true
}

/// Analysis ▸ Apply Method…: the Open panel for a method file (`.pzm`).
/// Non-blocking, like choose_prism_file (a blocking picker deadlocked the
/// app Nov 9): the event carries the path, or null on Cancel, so the page
/// can unsubscribe either way.
#[tauri::command]
fn choose_method_file(app: AppHandle, window: WebviewWindow) {
    let label = window.label().to_string();
    app.dialog().file().set_title("Apply Method").add_filter("Titer Method File", &["pzm"]).pick_file(
        move |file| {
            let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
            let _ = app.emit_to(label.as_str(), "method-file-picked", picked);
        },
    );
}

/// File ▸ Merge…: the Open panel for a project file (`.hlx`, `.pzt`,
/// `.prism` or `.pzfx`) to merge into this project.
/// Non-blocking, like choose_prism_file (a blocking picker deadlocked the
/// app Nov 9): the event carries the path, or null on Cancel, so the page
/// can unsubscribe either way.
#[tauri::command]
fn choose_merge_file(app: AppHandle, window: WebviewWindow) {
    let label = window.label().to_string();
    app.dialog()
        .file()
        .set_title("Merge Project")
        .add_filter("Titer Project", &["hlx", "pzt"])
        .add_filter("GraphPad Prism File", &["pzfx", "prism"])
        .pick_file(move |file| {
            let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
            let _ = app.emit_to(label.as_str(), "merge-file-picked", picked);
        });
}

/// A window refused to close (its user chose Cancel): Titer doesn't quit after all.
/// The same cancel stops a close-all in flight, so the rest stay open.
#[tauri::command]
fn cancel_quit(projects: State<Projects>) {
    let was_quitting = {
        let mut projects = projects.lock();
        let was_quitting = projects.quitting;
        projects.quitting = false;
        projects.quit_closing = None;
        projects.closing_all = false;
        projects.close_all_closing = None;
        was_quitting
    };
    // Seq 692: a cancelled quit also disarms a staged update's swap
    // helper. The helper waits unbounded for this process (2.0.32, so
    // a slow save dialog never abandons the update), which without
    // this left it armed after Cancel — the next quit, hours or days
    // later, swapped the bundle and relaunched Titer unprompted.
    // Disarming removes the helper's still-wanted marker while the
    // app is still alive, so it no-ops when the process eventually
    // exits, and frees the slot for a later manual check to stage
    // the update again. Only a quit in flight disarms: cancelling an
    // ordinary window close (no quit underway) must not call off an
    // update whose quit has not been asked for yet.
    if was_quitting {
        updater::disarm_armed_update();
    }
}

/// Closes every project window through the normal flow (seq 235), as File ▸
/// Close All does: mark the close-all, close the project windows one at a
/// time (each asks about its unsaved changes), and Titer stays open once
/// the last one is gone. A window whose user cancels the close calls
/// `cancel_quit`, which clears the flag, so the rest stay open. A quit in
/// flight wins over a close-all.
#[tauri::command]
fn close_all(app: AppHandle) {
    {
        let state = app.state::<Projects>();
        let mut projects = state.lock();
        if projects.quitting {
            return;
        }
        projects.closing_all = true;
    }
    let _ = close_next_for_close_all(&app);
}

/// Quits through the normal flow, as the macOS quit hook does: mark the
/// quit, close the project windows one at a time (each asks about its
/// unsaved changes), and the run loop ends Titer once the last one is gone.
/// Used by the updater after staging a relaunch. A window whose user cancels
/// the quit calls `cancel_quit`, which clears the flag, so Titer stays.
/// A close-all in flight is abandoned first — the quit takes over the sequence.
#[tauri::command]
fn quit_app(app: AppHandle) {
    // B-23: save the session here too — this is every platform's quit
    // entry (the macOS quit hook also saves, same as before), so
    // Linux/Windows restore their open projects at the next launch
    // instead of always starting blank.
    save_session(&app);
    {
        let state = app.state::<Projects>();
        let mut projects = state.lock();
        projects.closing_all = false;
        projects.close_all_closing = None;
        projects.quitting = true;
    }
    if !close_next_project_window(&app) && project_labels(&app).is_empty() {
        app.exit(0);
    }
}

// ── Session ──────────────────────────────────────────────────────────────
// The project files still open when Titer quits, reopened at the next launch, each
// in its window (as Pages does). A project closed before quitting doesn't come back.

/// The open-projects session file, in Titer's data folder.
fn session_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("open-projects"))
}

/// B-45: the session format is length-prefixed — `<byte-len>:<path>`
/// repeated, no separators — so a path containing a newline (or a
/// colon) survives the round trip instead of being split in two at
/// restore. Paths are UTF-8 (they arrive as Rust `String`s), and the
/// length counts bytes, so the parser slices on byte boundaries.
fn encode_session_paths(paths: &[String]) -> String {
    let mut text = String::new();
    for path in paths {
        text.push_str(&path.len().to_string());
        text.push(':');
        text.push_str(path);
    }
    text
}

/// Parse `encode_session_paths` output. Returns None when the text is
/// not in that format (an older newline-joined session file, or a
/// truncated write), so the caller can fall back to the old lines.
fn decode_session_paths(text: &str) -> Option<Vec<String>> {
    let bytes = text.as_bytes();
    let mut paths = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let colon = bytes[at..].iter().position(|b| *b == b':')? + at;
        let len: usize = text[at..colon].parse().ok()?;
        let start = colon + 1;
        let end = start.checked_add(len)?;
        if end > bytes.len() {
            return None;
        }
        // Fallible slicing (B-45/F4): a corrupt length landing
        // mid-UTF-8-char must return None (malformed input), not panic.
        paths.push(text.get(start..end)?.to_string());
        at = end;
    }
    Some(paths)
}

/// The session's paths: the length-prefixed format above, with the
/// pre-B-45 newline-joined format (one path per line) still read for
/// sessions written by older builds.
fn session_paths(text: &str) -> Vec<String> {
    decode_session_paths(text)
        .unwrap_or_else(|| text.lines().map(str::to_string).collect())
}

// Called by the macOS quit hook and by `quit_app` (B-23: every platform's
// quit, so Linux/Windows restore the session too, not just macOS).
fn save_session(app: &AppHandle) {
    let text = {
        let state = app.state::<Projects>();
        let projects = state.lock();
        let mut open: Vec<_> = projects.documents.iter().filter_map(|(label, d)| Some((label, d.path.as_ref()?))).collect();
        // In the order they were opened: "project-2" before "project-10".
        open.sort_by_key(|(label, _)| label.trim_start_matches("project-").parse::<u32>().unwrap_or(0));
        let paths: Vec<String> = open.iter().map(|(_, path)| path.to_string()).collect();
        encode_session_paths(&paths)
    };
    if let Some(file) = session_file(app) {
        if let Some(parent) = file.parent() {
            if let Err(e) = fs::create_dir_all(parent) {
                eprintln!("titer: failed to create session directory: {e}");
            }
        }
        // B-45: atomic write (temp + rename + sync, via `write_atomically`)
        // so a crash/power loss mid-write never truncates the session.
        if let Err(e) = write_atomically(&file, text.as_bytes()) {
            eprintln!("titer: failed to save session: {e}");
        }
    }
}

/// The `.hlx` / `.pzt` project files from the command line (already
/// validated by the CLI plugin — see `cli::validate_open_path`): opens
/// them like the Finder's Opened event on macOS (which has no Linux twin
/// — the argv was silently ignored, Q-77). Before restore_session, so a
/// file the last session also held is opened once (`open` dedupes by
/// path) and no blank window is made when a file was given.
fn open_cli_files(app: &AppHandle, files: Vec<String>) {
    for path in files {
        let _ = open(app, None, opening_for(&path));
    }
}

/// Reopens the last session's projects that are still there, else a blank project. Like the
/// Finder's, each goes through `open`: a file already opened (Titer launched by opening it)
/// isn't opened twice. A project that can't be reopened never stops Titer.
fn restore_session(app: &AppHandle) {
    let text = session_file(app).and_then(|file| fs::read_to_string(file).ok()).unwrap_or_default();
    for path in session_paths(&text).into_iter().filter(|path| Path::new(path).is_file()) {
        let _ = open(app, None, opening_for(&path));
    }
    let opened = !app.state::<Projects>().lock().documents.is_empty();
    if !opened && front_window(app).is_none() {
        let _ = new_window(app, None);
    }
}

// ── Files ────────────────────────────────────────────────────────────────

/// Only the file types Titer actually reads or writes, so even a compromised
/// page can't touch anything else on disk.
fn check_extension(path: &str, allowed: &[&str]) -> Result<(), String> {
    let ext = Path::new(path).extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase);
    match ext {
        Some(ext) if allowed.contains(&ext.as_str()) => Ok(()),
        _ => Err(format!("Titer can't access {path}")),
    }
}

/// An AppleScript string literal: backslashes and quotes escaped, line
/// breaks flattened — a literal line break inside "..." is a syntax
/// error in AppleScript. The shell builds every AppleScript it runs from
/// a fixed template with values passed through here, so no IPC string
/// ever reaches osascript as code. Mirrors `appleScriptString` in
/// src/lib/office-export.ts.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn escape_applescript_string(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for ch in text.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\r' | '\n' => out.push(' '),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}

/// An AppleScript number: integers bare, fractions to two decimals —
/// never locale-formatted, never scientific. Mirrors
/// `appleScriptNumber` in src/lib/office-export.ts. Guarded (seq 539):
/// a non-finite or astronomically large value must never reach the
/// script as `inf`/`NaN` — `(value * 100.0).round()` overflows past
/// ~1.8e306 — and a tiny positive must not round to `0`, which would
/// divide by zero in the Keynote fit step. So the input is clamped
/// into the range the formatter renders exactly, and a positive value
/// that still rounds to zero renders as the smallest two-decimal size.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn applescript_number(value: f64) -> String {
    let value = if value.is_nan() { 0.0 } else { value.clamp(0.0, 1e5) };
    let mut rounded = (value * 100.0).round() / 100.0;
    if value > 0.0 && rounded == 0.0 {
        rounded = 0.01;
    }
    if rounded.fract() == 0.0 {
        format!("{}", rounded as i64)
    } else {
        format!("{rounded:.2}").trim_end_matches('0').to_string()
    }
}

/// An image size Keynote can actually lay out, in points (seq 539):
/// finite and within 1..=100000 pt. The old check — just `> 0.0` —
/// let 1e307 through, which overflowed `applescript_number` into
/// `set imgW to inf` (invalid AppleScript), and let 0.001 through,
/// which rounded to `0` (and divided by zero in the fit step).
/// `applescript_number` clamps as defence in depth, but the IPC gate
/// is here: a bad size is refused before any script is built.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn check_keynote_image_size(width_pt: f64, height_pt: f64) -> Result<(), String> {
    if !(width_pt.is_finite() && height_pt.is_finite()) {
        return Err("Send to Keynote needs a finite image size.".into());
    }
    if !(1.0..=1e5).contains(&width_pt) || !(1.0..=1e5).contains(&height_pt) {
        return Err("Send to Keynote needs an image size between 1 and 100000 points.".into());
    }
    Ok(())
}

/// The app's own temp dir, named for the bundle id: the only temp dir
/// the shell ever hands to osascript or deletes from (BUG-REPORT #1).
const APP_TEMP_DIR_NAME: &str = "net.smitpatel.helix";

/// The app's own temp dir: `$TMPDIR/net.smitpatel.helix/` — the only
/// temp dir the shell ever hands to osascript or deletes from. The
/// shared `$TMPDIR` holds every app's temp files, so confining the
/// clipboard/Keynote gate to it (as the old code did) let a compromised
/// page point those commands at — and delete — another app's `.png` or
/// `.pdf`. This dir is created on demand; it must be a real directory,
/// never a symlink — a planted symlink here would redirect every temp
/// file the app writes. Returns the canonical path.
fn app_temp_dir() -> Result<PathBuf, String> {
    let dir = std::env::temp_dir().join(APP_TEMP_DIR_NAME);
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    let meta = fs::symlink_metadata(&dir).map_err(|e| e.to_string())?;
    if !meta.is_dir() || meta.file_type().is_symlink() {
        return Err("Titer's temp dir is not a real directory".into());
    }
    dir.canonicalize().map_err(|e| e.to_string())
}

/// The app's temp dir path, for the page (`appTempDir` in
/// `src/native.ts`): the clipboard and Keynote helpers stage their
/// PNGs/PDFs here before handing them to the shell, so the shell's
/// gate (`canonicalize_in_temp_dir`) accepts them. Takes no arguments
/// and reveals nothing but a path under the OS temp dir.
#[tauri::command]
fn get_app_temp_dir() -> Result<String, String> {
    Ok(app_temp_dir()?.to_string_lossy().into_owned())
}

/// A path the shell may hand to osascript or delete: it must be a file
/// this app wrote to its own temp dir — a real file (never a symlink),
/// canonicalized and confined under `app_temp_dir()`, with one of the
/// given extensions. Anything else is refused, so a compromised page
/// can't point a clipboard or Keynote command at — or delete — an
/// arbitrary file on disk. The shared `$TMPDIR` holds every app's temp
/// files, so confining to it (as the old code did) let those commands
/// reach another app's `.png` or `.pdf`; and resolving symlinks let a
/// `.png` link to a file the app never wrote pass the extension check.
/// The extension is checked twice: once on the given path, and again
/// on the canonical path.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn canonicalize_in_temp_dir(path: &str, allowed: &[&str]) -> Result<PathBuf, String> {
    check_extension(path, allowed)?;
    // Refuse symlinks outright — never follow one to its target, even
    // when the target looks fine. A missing file surfaces as its I/O
    // error here (not a refusal): the caller tells "gone" apart from
    // "not allowed".
    let meta = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(format!("Titer can't access {path}"));
    }
    let app_dir = app_temp_dir()?;
    let canonical = Path::new(path).canonicalize().map_err(|e| e.to_string())?;
    if !canonical.starts_with(&app_dir) {
        return Err(format!("Titer can't access {path}"));
    }
    // Re-check the extension on the canonical path: the check above saw
    // the given name, not the resolved file.
    check_extension(&canonical.to_string_lossy(), allowed)?;
    Ok(canonical)
}

/// A file's text, with a leading UTF-8 BOM stripped (FF-F11): a BOM `.hlx`
/// used to fail JSON parsing as "damaged", and a non-UTF-8 file used to fail
/// `read_to_string` with the same bare I/O error as a missing file — so the
/// page misreported it as "gone" and dropped it from Open Recent. The error
/// says what went wrong instead: a missing file is "not found:", a file that
/// exists but isn't UTF-8 is "not UTF-8:" — the page tells them apart by the
/// prefix, and only a missing file leaves Open Recent.
//
// Sync helper: the `read_text` / `read_prism_text` commands below run it on
// a blocking-pool thread (seq 248), so the tests call this directly.
/// B-46: the canonical path for a read command, with the extension
/// allowlist checked on the GIVEN path and on the canonical
/// (symlink-resolved) target — a `.csv` link to a differently-extensioned
/// file must not slip past the allowlist just because its link name
/// looks right (mirrors `check_openable_file`). A missing file with a
/// good extension is "not found: <path>" (the page tells it apart from
/// a refusal); a missing file with a bad extension is the refusal, as
/// before.
fn canonical_checked_path(path: &str, allowed: &[&str]) -> Result<PathBuf, String> {
    match fs::canonicalize(path) {
        Ok(canonical) => {
            check_extension(path, allowed)?;
            check_extension(&canonical.to_string_lossy(), allowed)?;
            Ok(canonical)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            check_extension(path, allowed)?;
            Err(format!("not found: {path}"))
        }
        Err(e) => Err(e.to_string()),
    }
}

/// Decode UTF-16LE/BE bytes (a BOM marks the byte order; without one,
/// the second byte of each pair being NUL for printable ASCII is the
/// usual Excel/instrument shape, so LE is tried when the odd bytes are
/// mostly NUL). Unpaired surrogates become U+FFFD.
fn decode_utf16_fallback(bytes: &[u8]) -> String {
    let (body, little_endian) = if bytes.starts_with(&[0xff, 0xfe]) {
        (&bytes[2..], true)
    } else if bytes.starts_with(&[0xfe, 0xff]) {
        (&bytes[2..], false)
    } else if bytes.len() >= 2 && bytes.len().is_multiple_of(2) {
        let odd_nuls = bytes[1..].iter().step_by(2).filter(|b| **b == 0).count();
        let even_nuls = bytes[..].iter().step_by(2).filter(|b| **b == 0).count();
        // No BOM: LE when the high bytes are the NULs, BE when the low
        // bytes are. Anything else is not confidently UTF-16.
        let pairs = bytes.len() / 2;
        if odd_nuls * 2 > pairs && even_nuls == 0 {
            (bytes, true)
        } else if even_nuls * 2 > pairs && odd_nuls == 0 {
            (bytes, false)
        } else {
            (bytes, true)
        }
    } else {
        (bytes, true)
    };
    let units: Vec<u16> = body
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| if little_endian { u16::from_le_bytes([pair[0], pair[1]]) } else { u16::from_be_bytes([pair[0], pair[1]]) })
        .collect();
    char::decode_utf16(units).map(|r| r.unwrap_or(char::REPLACEMENT_CHARACTER)).collect()
}

/// B-22: decode data-file bytes — strict UTF-8 first (UTF-8 BOM
/// stripped), then UTF-16LE/BE (BOM or the no-BOM Excel shape), then
/// windows-1252 (the single-byte encoding Excel/instruments write for
/// µ, é, °…; the same fallback `src/lib/pzf.ts` uses). Bytes that are
/// UTF-8 never reach the fallbacks, so valid UTF-8 is unaffected.
fn decode_data_bytes(bytes: Vec<u8>) -> String {
    let bytes = match String::from_utf8(bytes) {
        Ok(text) => return text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned(),
        Err(err) => err.into_bytes(),
    };
    if bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]) || looks_like_utf16(&bytes) {
        return decode_utf16_fallback(&bytes);
    }
    bytes.iter().map(|&b| windows_1252_char(b)).collect()
}

/// Whether BOM-less bytes have the UTF-16 shape (even length, NUL high
/// bytes on one side of most pairs, printable lows on the other).
/// Sweep 105: the majority rule, matching `decode_utf16_fallback`'s own
/// no-BOM test — the old all-pairs strictness contradicted the decoder,
/// so its majority branch was unreachable and BOM-less UTF-16 with any
/// character above U+00FF (e.g. €, high byte 0x20) fell through to
/// windows-1252 as garbage with embedded NULs.
fn looks_like_utf16(bytes: &[u8]) -> bool {
    if bytes.len() < 4 || !bytes.len().is_multiple_of(2) {
        return false;
    }
    let pairs = bytes.len() / 2;
    let odd_nuls = bytes[1..].iter().step_by(2).filter(|b| **b == 0).count();
    let even_nuls = bytes.iter().step_by(2).filter(|b| **b == 0).count();
    (odd_nuls * 2 > pairs && even_nuls == 0) || (even_nuls * 2 > pairs && odd_nuls == 0)
}

/// One windows-1252 byte as a char: ASCII and Latin-1 identity, with
/// the 0x80–0x9F range mapped to its punctuation/printable code points
/// (the five undefined slots map to the C1 controls, as browsers do).
fn windows_1252_char(byte: u8) -> char {
    const HIGH: [char; 32] = [
        '\u{20ac}', '\u{0081}', '\u{201a}', '\u{0192}', '\u{201e}', '\u{2026}', '\u{2020}', '\u{2021}',
        '\u{02c6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{008d}', '\u{017d}', '\u{008f}',
        '\u{0090}', '\u{2018}', '\u{2019}', '\u{201c}', '\u{201d}', '\u{2022}', '\u{2013}', '\u{2014}',
        '\u{02dc}', '\u{2122}', '\u{0161}', '\u{203a}', '\u{0153}', '\u{009d}', '\u{017e}', '\u{0178}',
    ];
    if (0x80..0xa0).contains(&byte) {
        HIGH[(byte - 0x80) as usize]
    } else {
        byte as char
    }
}

fn read_text_with_bom(path: String, allowed: &[&str]) -> Result<String, String> {
    read_file_text(&path, allowed, false)
}

/// A data file's text (B-22): like `read_text_with_bom`, but a
/// non-UTF-8 data file (windows-1252, UTF-16) is decoded instead of
/// refused — project/Prism files keep the strict UTF-8 rule above.
fn read_data_text_with_bom(path: String, allowed: &[&str]) -> Result<String, String> {
    read_file_text(&path, allowed, true)
}

/// B-61 (F2): the read-stage cap — the same 64 MiB as `MAX_IMPORT_CHARS`
/// in `src/lib/tabular-import.ts`. That cap sits in the JS parser, after
/// the bytes are already in memory; the shell refuses oversized files
/// BEFORE allocating, so a multi-GB file is a clean error, not an OOM at
/// `fs::read`. Bytes, not chars: a 64 MiB byte file decodes to at most
/// 64 M chars, so nothing the JS parser would accept is refused here.
const MAX_READ_BYTES: u64 = 64 * 1024 * 1024;

/// Read a file's bytes, refusing anything over `MAX_READ_BYTES` before
/// allocating for it (B-61/F2). The length comes from the file's metadata,
/// so a multi-GB file is refused at `stat`; the read itself is also
/// bounded with `take`, so a file that grows between the stat and the
/// read can't OOM the shell either. The error mirrors the JS import cap's
/// wording (`MAX_IMPORT_CHARS` in `src/lib/tabular-import.ts`), so the
/// page reports an oversized file instead of the app dying. A missing
/// file stays "not found: <path>" (the page tells it apart from a
/// refusal — see `isGoneReadError` in `src/store/use-document.ts`).
fn read_capped_bytes(canonical: &Path, display: &str) -> Result<Vec<u8>, String> {
    use std::io::Read as _; // `take` below
    let file = fs::File::open(canonical).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            format!("not found: {display}")
        } else {
            e.to_string()
        }
    })?;
    let len = file.metadata().map_err(|e| e.to_string())?.len();
    if len > MAX_READ_BYTES {
        return Err(oversize_read_error());
    }
    // Bound the read itself: a file that grows after the stat above
    // still can't make this allocate past the cap (+1, to detect it).
    let mut capped = file.take(MAX_READ_BYTES + 1);
    let mut bytes = Vec::with_capacity(len as usize);
    std::io::Read::read_to_end(&mut capped, &mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_READ_BYTES {
        return Err(oversize_read_error());
    }
    Ok(bytes)
}

/// The oversize refusal, in the JS import cap's shape
/// (`MAX_IMPORT_CHARS` in `src/lib/tabular-import.ts`).
fn oversize_read_error() -> String {
    format!("This file is too large to read — over {MAX_READ_BYTES} bytes. Split it or trim it, then try again.")
}

/// Seq 702: a Prism-native project container's magic — a Prism 10+
/// project is a ZIP (the `.prism` reader's format), older Prism binary
/// files are OLE2 compound files. Titer's own `.pzt`/`.pzm` are JSON
/// text and never start with either.
pub(crate) fn is_prism_container(bytes: &[u8]) -> bool {
    const ZIP_MAGICS: [&[u8]; 3] = [b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08"];
    const OLE2_MAGIC: &[u8] = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1";
    ZIP_MAGICS.iter().any(|magic| bytes.starts_with(magic)) || bytes.starts_with(OLE2_MAGIC)
}

fn read_file_text(path: &str, allowed: &[&str], fallback_decode: bool) -> Result<String, String> {
    let canonical = canonical_checked_path(path, allowed)?;
    let bytes = read_capped_bytes(&canonical, path)?;
    if fallback_decode {
        return Ok(decode_data_bytes(bytes));
    }
    // Seq 702: a Prism-native `.pzt`/`.pzm` is binary, so it can never
    // reach the page as text to be explained there. Mark it by content
    // (the container magic, not the extension alone); the page turns
    // the marker into the clear message (`prismTemplateReadMessage` in
    // src/lib/template.ts).
    let ext = canonical
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if (ext == "pzt" || ext == "pzm") && is_prism_container(&bytes) {
        return Err(format!("prism-template: {path}"));
    }
    let text = String::from_utf8(bytes).map_err(|_| format!("not UTF-8: {path}"))?;
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned())
}

/// Reads a project file's text off the main thread (seq 248): a sync
/// command runs on macOS's main thread via the WKWebView URL-scheme
/// handler, and the first read of a file under ~/Documents (or
/// ~/Desktop, ~/Downloads) blocks in `open()` on a TCC consent prompt
/// until the user answers — parking the main thread and wedging the whole
/// app (no windows, no job claims, 0% CPU). `spawn_blocking` parks a
/// blocking-pool thread instead; the app stays responsive.
#[tauri::command]
async fn read_text(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || read_text_with_bom(path, &["hlx", "pzt", "pzm"]))
        .await
        .map_err(|e| e.to_string())?
}

/// A Prism `.pzfx` file's text, for import. Only `.pzfx` — project files
/// (`.hlx`, `.pzt`, `.pzm`) go through `read_text`. Async, like
/// `read_text` (seq 248): a TCC-blocked read must never park the main thread.
#[tauri::command]
async fn read_prism_text(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || read_text_with_bom(path, &["pzfx"]))
        .await
        .map_err(|e| e.to_string())?
}

/// A Prism `.prism` or `.pzf` file's bytes, for import — a `.prism` file is
/// a ZIP and a `.pzf` file is binary, so text won't do for either. Base64,
/// not a JSON number array: a 40 MB file would be a 40 M-number array the
/// webview would have to parse one number at a time.
/// Async, like `read_text` (seq 248): a TCC-blocked read must never park
/// the main thread.
#[tauri::command]
async fn read_prism_bytes(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let canonical = canonical_checked_path(&path, &["prism", "pzf"])?;
        read_capped_bytes(&canonical, &path).map(|bytes| BASE64.encode(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A data file's (`.csv`, `.tsv`, `.txt`, `.dat`, `.prn`) text, for import. Only those —
/// `.xlsx` goes through `read_data_bytes` (a ZIP, so text won't do), and
/// project files (`.hlx`, `.pzt`, `.pzm`) through `read_text`. Async, like
/// `read_text` (seq 248): a TCC-blocked read must never park the main thread.
#[tauri::command]
async fn read_data_text(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || read_data_text_with_bom(path, &["csv", "tsv", "txt", "dat", "prn"]))
        .await
        .map_err(|e| e.to_string())?
}

/// A data file's (`.xlsx`) bytes, for import. Base64, like
/// `read_prism_bytes`: a JSON number array would make the webview parse a
/// large file one number at a time. Async, like `read_text` (seq 248): a
/// TCC-blocked read must never park the main thread.
#[tauri::command]
async fn read_data_bytes(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        let canonical = canonical_checked_path(&path, &["xlsx"])?;
        read_capped_bytes(&canonical, &path).map(|bytes| BASE64.encode(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Extensions `write_file` may write: every format the app saves or
/// exports, including the table-export formats the MCP tools advertise
/// (csv/xlsx/txt/xml). A format missing here fails at the gate before its
/// writer runs (v1.6 BUG D: xlsx was missing, so every xlsx export failed).
const WRITE_FILE_EXTENSIONS: &[&str] = &[
    "hlx", "prism", "pzt", "pzm", "pzfx", "png", "jpg", "jpeg", "svg", "pdf", "tif", "tiff", "bmp", "eps", "csv", "txt", "xlsx",
    "xml", "docx", "pptx", "wsp", "fcs",
];

/// Writes the raw request body to the (URL-encoded) `path` header, atomically.
/// Async (seq 248): a save into ~/Documents, ~/Desktop or ~/Downloads can
/// block in `open()` on a macOS TCC consent prompt, which would park the
/// main thread if this were a sync command — so the write runs on a
/// blocking-pool thread. Only the header/body are read here (no I/O).
#[tauri::command]
async fn write_file(request: Request<'_>) -> Result<(), String> {
    let header = request.headers().get("path").and_then(|v| v.to_str().ok()).ok_or("missing path")?;
    let path = percent_encoding::percent_decode_str(header).decode_utf8().map_err(|e| e.to_string())?.into_owned();
    check_extension(&path, WRITE_FILE_EXTENSIONS)?;
    let InvokeBody::Raw(data) = request.body() else { return Err("expected raw bytes".into()) };
    let data = data.clone();
    tokio::task::spawn_blocking(move || write_atomically(Path::new(&path), &data))
        .await
        .map_err(|e| e.to_string())?
}

/// A temp file renamed over `path`, so a save is never left half-written: its bytes are
/// on the disk (`sync_all`, a full flush on macOS) before the name points at them, and the
/// parent directory is synced too, so the rename itself — not just the bytes — survives
/// a power cut. The temp name is unique per write (pid + counter): two concurrent saves
/// to the same path used to share one `<name>.tmp` file, and `File::create` truncates —
/// so an autosave racing a manual save could interleave bytes before the rename.
/// `pub(crate)`: the FCS export command (`flow_export.rs`) writes through it too, and
/// `backup` / `cloud` share the temp-name and dir-sync helpers below.
pub(crate) fn write_atomically(path: &Path, data: &[u8]) -> Result<(), String> {
    let tmp = unique_tmp_path(path);
    let write = || -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        std::io::Write::write_all(&mut file, data)?;
        file.sync_all()?;
        fs::rename(&tmp, path)?;
        sync_parent_dir(path);
        Ok(())
    };
    write().map_err(|e| {
        let _ = fs::remove_file(&tmp); // a failed save leaves nothing behind
        e.to_string()
    })
}

/// Counter for `unique_tmp_path`: process-wide, so no two atomic writes —
/// even on different threads — ever share a temp name.
static ATOMIC_WRITE_COUNTER: AtomicU64 = AtomicU64::new(0);

/// A temp path beside `path` that no other write can share: `<name>.tmp-<pid>-<n>`.
/// Same directory as the target, so the rename stays atomic; the pid + counter
/// suffix is what keeps concurrent writes to one path from truncating each
/// other's temp file (the old fixed `<name>.tmp` did exactly that).
pub(crate) fn unique_tmp_path(path: &Path) -> PathBuf {
    let n = ATOMIC_WRITE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    path.with_file_name(format!("{name}.tmp-{}-{n}", std::process::id()))
}

/// Best-effort fsync of the directory holding `path`: without it, the file
/// data is durable but the rename itself may not be, and a power cut right
/// after can leave the old name (or no name) in place. Unix only — opening
/// a directory to fsync it is not a thing on Windows, where the rename is
/// journaled instead. Never fails the caller: durability is best-effort
/// here, the write itself already succeeded.
pub(crate) fn sync_parent_dir(path: &Path) {
    #[cfg(unix)]
    if let Some(parent) = path.parent() {
        if let Ok(dir) = fs::File::open(parent) {
            let _ = dir.sync_all();
        }
    }
    #[cfg(not(unix))]
    let _ = path;
}

/// Moves a project file on disk: File ▸ Rename… (same folder) and Move To…
/// (a new folder) share it. The destination must not exist — a collision is
/// an error, never an overwrite — and the source must exist. The format
/// never changes with the name: the destination keeps the source's
/// extension. A cross-device move (another volume) falls back to copy +
/// delete, since rename(2) can't cross devices. Async, on the blocking
/// pool (same class as seq 248's `write_file`: a move into ~/Documents or
/// ~/Desktop can block on a macOS TCC consent prompt).
#[tauri::command]
async fn move_file(from: String, to: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || move_file_blocking(&from, &to))
        .await
        .map_err(|e| e.to_string())?
}

/// Lists the `.pzt` template files directly inside a folder (seq 167
/// remainder, M6): the Welcome dialog's shared-template gallery. Only the
/// folder itself — never its subfolders — and only `.pzt` files, in name
/// order. A missing or unreadable folder is an error, never a silent
/// empty gallery. Async, on the blocking pool (seq 248's class: a read
/// under ~/Documents or ~/Desktop can block on a macOS TCC consent prompt).
#[tauri::command]
async fn list_template_files(path: String) -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(move || {
        let mut files = Vec::new();
        let entries = fs::read_dir(&path).map_err(|e| e.to_string())?;
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            let file_type = entry.file_type().map_err(|e| e.to_string())?;
            if !file_type.is_file() {
                continue;
            }
            let file_path = entry.path();
            if file_path.extension().map(|ext| ext.eq_ignore_ascii_case("pzt")).unwrap_or(false) {
                files.push(file_path.to_string_lossy().into_owned());
            }
        }
        files.sort();
        Ok(files)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn move_file_blocking(from: &str, to: &str) -> Result<(), String> {
    // Gated like every other file command: only a file type Titer itself
    // reads or writes may move — the extension-equality check below then
    // keeps the format across the rename.
    check_extension(from, WRITE_FILE_EXTENSIONS)?;
    let from_path = Path::new(from);
    let to_path = Path::new(to);
    if !from_path.exists() {
        return Err("The file couldn't be found. It may have been moved or deleted.".into());
    }
    if to_path.exists() {
        if is_case_only_rename(from_path, to_path)? {
            return fs::rename(from_path, to_path).map_err(|e| e.to_string());
        }
        return Err(collision_error(to_path));
    }
    if !extensions_match(from_path, to_path) {
        return Err("The file keeps its extension — renaming never changes the format.".into());
    }
    // No-overwrite, decided by the kernel where possible: `hard_link`
    // fails with AlreadyExists when the destination exists instead of
    // overwriting it — `rename(2)` would clobber a file created after
    // the exists() check above, so the check alone can never hold the
    // "a collision is an error, never an overwrite" contract. Same
    // filesystem only; a cross-device link fails with CrossesDevices
    // and falls through to copy + delete below.
    match fs::hard_link(from_path, to_path) {
        Ok(()) => {
            // The file now exists at both paths; if removing the old
            // name fails, the new link goes away too (best effort) so a
            // failed move never leaves a duplicate behind.
            if let Err(e) = fs::remove_file(from_path) {
                let _ = fs::remove_file(to_path);
                return Err(e.to_string());
            }
            Ok(())
        }
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Err(collision_error(to_path)),
        Err(e) if e.kind() == std::io::ErrorKind::CrossesDevices => {
            move_file_cross_device(from_path, to_path)
        }
        Err(_) => {
            // Filesystems that refuse hard links outright (some network
            // / FAT volumes, or a hardened kernel's protected-hardlink
            // rule): fall back to rename after a fresh exists check.
            // The check-then-rename window is narrowed to this call,
            // but on Unix rename(2) still overwrites a destination
            // created inside it — std offers no no-replace rename, so
            // this is the best the platform gives here.
            if to_path.exists() {
                return Err(collision_error(to_path));
            }
            fs::rename(from_path, to_path).map_err(|e| e.to_string())
        }
    }
}

/// On a case-insensitive volume the requested spelling resolves to the
/// source, even though there is no separate destination directory entry.
fn is_case_only_rename(from: &Path, to: &Path) -> Result<bool, String> {
    let (Some(parent), Some(source), Some(destination)) =
        (from.parent(), from.file_name(), to.file_name())
    else {
        return Ok(false);
    };
    if to.parent() != Some(parent) || source == destination || !names_equal_folded(source, destination) {
        return Ok(false);
    }
    let directory = if parent.as_os_str().is_empty() { Path::new(".") } else { parent };
    let mut found_source = false;
    for entry in fs::read_dir(directory).map_err(|e| e.to_string())? {
        let name = entry.map_err(|e| e.to_string())?.file_name();
        // Exact match only: a distinct file spelled exactly like the
        // destination is still a real collision, even though a
        // differently-cased spelling of the source is not.
        if name == destination {
            return Ok(false);
        }
        // Folded: `from` may arrive spelled with different case than the
        // on-disk entry, and that must not defeat a legitimate rename.
        found_source |= names_equal_folded(&name, source);
    }
    Ok(found_source)
}

/// Case-insensitive file-name comparison with full Unicode folding:
/// `eq_ignore_ascii_case` is ASCII-only, so a non-ASCII case-only
/// rename (`café.hlx` → `CAFÉ.hlx`) was rejected as a collision on a
/// case-insensitive volume. `str::to_lowercase` folds per character
/// (`É` → `é`). Non-UTF-8 names fall back to ASCII-only folding — the
/// old `eq_ignore_ascii_case` behaviour — so an ASCII case-only rename
/// of a non-UTF-8 name (`caf\xe9.hlx` → `CAF\xe9.hlx`) still counts;
/// exact bytes would have regressed it to "already exists".
fn names_equal_folded(a: &OsStr, b: &OsStr) -> bool {
    match (a.to_str(), b.to_str()) {
        (Some(a), Some(b)) => a.to_lowercase() == b.to_lowercase(),
        _ => a.eq_ignore_ascii_case(b),
    }
}

/// The "name is taken" error for a move destination, shared by every
/// collision return so the wording stays identical.
fn collision_error(to_path: &Path) -> String {
    let name = to_path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    format!("A file named “{name}” already exists there. Choose a different name.")
}

/// Cross-device move: copy + delete, since rename(2) can't cross
/// devices. If the copy fails partway, or the delete of the source
/// fails, the copied destination is removed again (best effort) before
/// the error returns — otherwise the file exists at both paths while
/// the caller believes the move failed.
fn move_file_cross_device(from_path: &Path, to_path: &Path) -> Result<(), String> {
    // Fresh exists check, like the rename fallback above: a file created
    // at the destination after the top-level check would otherwise be
    // silently truncated by the copy — the exact outcome the hard_link
    // path was added to make impossible. The check-then-copy window is
    // narrowed to this call, but a destination created inside it still
    // races us — std offers no no-replace copy, so this is the best the
    // platform gives here.
    if to_path.exists() {
        return Err(collision_error(to_path));
    }
    if let Err(e) = fs::copy(from_path, to_path) {
        let _ = fs::remove_file(to_path);
        return Err(e.to_string());
    }
    if let Err(e) = fs::remove_file(from_path) {
        let _ = fs::remove_file(to_path);
        return Err(e.to_string());
    }
    Ok(())
}

/// The source and destination extensions, equal ignoring ASCII case:
/// `Data.HLX` → `Data.hlx` keeps the format, and `check_extension`
/// lowercases too, so the rename must not be stricter than the gate.
/// Non-UTF-8 names fall back to exact bytes.
fn extensions_match(from_path: &Path, to_path: &Path) -> bool {
    match (from_path.extension(), to_path.extension()) {
        (Some(a), Some(b)) => match (a.to_str(), b.to_str()) {
            (Some(a), Some(b)) => a.eq_ignore_ascii_case(b),
            _ => a == b,
        },
        (None, None) => true,
        _ => false,
    }
}

/// The AppleScript that makes the Keynote presentation: a new document,
/// its first slide carrying the title as a text item at the top and the
/// PNG centred below it at its physical size (fitted inside the slide,
/// never cropped), saved to `out_path`. The shell's own fixed template —
/// the same text `buildKeynoteScript` builds in
/// src/lib/office-export.ts, which the suite pins — with only the three
/// values interpolated, each through `escape_applescript_string`: the
/// webview passes data (paths, title, size), never a script, so no IPC
/// string ever reaches osascript as code. The slide size is read from the
/// document itself, so any theme — widescreen or 4:3 — lays out right.
/// Keynote stays open on the new presentation, as Prism leaves it: the
/// user continues there. No font styling is set — Keynote's default text
/// item — because the script dictionary's text styling was not verified
/// against a real Keynote in this lane; the Mac proof batch may add it.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn build_keynote_script(png_path: &str, out_path: &str, title: &str, width_pt: f64, height_pt: f64) -> String {
    let png = escape_applescript_string(png_path);
    let out = escape_applescript_string(out_path);
    let title = escape_applescript_string(title);
    let img_w = applescript_number(width_pt);
    let img_h = applescript_number(height_pt);
    [
        "tell application \"Keynote\"".to_string(),
        "\tactivate".to_string(),
        format!("\tset pngFile to POSIX file {png}"),
        format!("\tset outFile to POSIX file {out}"),
        "\tset doc to make new document".to_string(),
        "\tset slideW to width of doc".to_string(),
        "\tset slideH to height of doc".to_string(),
        "\tset mySlide to slide 1 of doc".to_string(),
        format!("\tset imgW to {img_w}"),
        format!("\tset imgH to {img_h}"),
        "\tset maxW to slideW - 72".to_string(),
        "\tset maxH to slideH - 108".to_string(),
        "\tif imgW > maxW then".to_string(),
        "\t\tset imgH to imgH * maxW / imgW".to_string(),
        "\t\tset imgW to maxW".to_string(),
        "\tend if".to_string(),
        "\tif imgH > maxH then".to_string(),
        "\t\tset imgW to imgW * maxH / imgH".to_string(),
        "\t\tset imgH to maxH".to_string(),
        "\tend if".to_string(),
        "\ttell mySlide".to_string(),
        format!("\t\tset titleBox to make new text item with properties {{object text: {title}}}"),
        "\t\tset position of titleBox to {36, 18}".to_string(),
        "\t\tset width of titleBox to slideW - 72".to_string(),
        "\t\tset height of titleBox to 36".to_string(),
        "\t\tset newImage to make new image with properties {file: pngFile}".to_string(),
        "\t\tset position of newImage to {(slideW - imgW) / 2, 72 + (maxH - imgH) / 2}".to_string(),
        "\t\tset width of newImage to imgW".to_string(),
        "\t\tset height of newImage to imgH".to_string(),
        "\tend tell".to_string(),
        "\tsave doc in outFile".to_string(),
        "end tell".to_string(),
    ]
    .join("\n")
}

/// The multi-image form of `build_keynote_script` (seq 217, Gallery
/// multi-select send): one slide per image, each with its title and its
/// PNG at its physical size, in order — and the TS
/// `buildKeynoteScriptMulti` (office-export.ts) builds the same text.
/// Like the single script, the multi-slide form is unverified on a real
/// Mac in this lane; the Mac proof batch owns the end-to-end check.
fn build_keynote_script_multi(images: &[(String, String, f64, f64)], out_path: &str) -> String {
    let out = escape_applescript_string(out_path);
    let mut lines: Vec<String> = vec![
        "tell application \"Keynote\"".to_string(),
        "\tactivate".to_string(),
        format!("\tset outFile to POSIX file {out}"),
        "\tset doc to make new document".to_string(),
        "\tset slideW to width of doc".to_string(),
        "\tset slideH to height of doc".to_string(),
        "\tset maxW to slideW - 72".to_string(),
        "\tset maxH to slideH - 108".to_string(),
    ];
    for (i, (png_path, title, width_pt, height_pt)) in images.iter().enumerate() {
        let n = i + 1;
        let png = escape_applescript_string(png_path);
        let title = escape_applescript_string(title);
        let img_w = applescript_number(*width_pt);
        let img_h = applescript_number(*height_pt);
        lines.push(format!("\tset pngFile{n} to POSIX file {png}"));
        lines.push(format!("\tset imgW to {img_w}"));
        lines.push(format!("\tset imgH to {img_h}"));
        lines.push("\tif imgW > maxW then".to_string());
        lines.push("\t\tset imgH to imgH * maxW / imgW".to_string());
        lines.push("\t\tset imgW to maxW".to_string());
        lines.push("\tend if".to_string());
        lines.push("\tif imgH > maxH then".to_string());
        lines.push("\t\tset imgW to imgW * maxH / imgH".to_string());
        lines.push("\t\tset imgH to maxH".to_string());
        lines.push("\tend if".to_string());
        if i == 0 {
            lines.push("\tset mySlide to slide 1 of doc".to_string());
        } else {
            lines.push("\tset mySlide to make new slide".to_string());
        }
        lines.push("\ttell mySlide".to_string());
        lines.push(format!(
            "\t\tset titleBox to make new text item with properties {{object text: {title}}}"
        ));
        lines.push("\t\tset position of titleBox to {36, 18}".to_string());
        lines.push("\t\tset width of titleBox to slideW - 72".to_string());
        lines.push("\t\tset height of titleBox to 36".to_string());
        lines.push(format!(
            "\t\tset newImage to make new image with properties {{file: pngFile{n}}}"
        ));
        lines.push("\t\tset position of newImage to {(slideW - imgW) / 2, 72 + (maxH - imgH) / 2}".to_string());
        lines.push("\t\tset width of newImage to imgW".to_string());
        lines.push("\t\tset height of newImage to imgH".to_string());
        lines.push("\tend tell".to_string());
    }
    lines.push("\tsave doc in outFile".to_string());
    lines.push("end tell".to_string());
    lines.join("\n")
}

/// One image for `send_images_to_keynote`: the temp PNG the page wrote,
/// the slide title, and the image's physical size in points.
#[derive(Debug, serde::Deserialize)]
struct KeynoteImage {
    #[serde(rename = "pngPath")]
    png_path: String,
    title: String,
    #[serde(rename = "widthPt")]
    width_pt: f64,
    #[serde(rename = "heightPt")]
    height_pt: f64,
}

/// Send several graphs to Keynote (seq 217, Gallery multi-select send):
/// the same shell-built AppleScript as `send_to_keynote`, but one slide
/// per image. Same guards: the page passes values, never a script
/// string; every PNG must be one this app wrote to its own temp dir;
/// macOS only.
#[tauri::command]
async fn send_images_to_keynote(images: Vec<KeynoteImage>, path: String) -> Result<String, String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (&images, &path);
        return Err("Send to Keynote needs macOS with Keynote installed — this build cannot drive Keynote.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || send_images_to_keynote_blocking(images, &path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
fn send_images_to_keynote_blocking(images: Vec<KeynoteImage>, path: &str) -> Result<String, String> {
    if images.is_empty() {
        return Err("Send to Keynote needs at least one graph.".to_string());
    }
    check_extension(path, &["key"])?;
    let mut staged: Vec<(String, String, f64, f64)> = Vec::with_capacity(images.len());
    let mut png_paths: Vec<std::path::PathBuf> = Vec::with_capacity(images.len());
    for image in &images {
        check_keynote_image_size(image.width_pt, image.height_pt)?;
        let png_path = canonicalize_in_temp_dir(&image.png_path, &["png"])?;
        png_paths.push(png_path.clone());
        staged.push((
            png_path.to_string_lossy().into_owned(),
            image.title.clone(),
            image.width_pt,
            image.height_pt,
        ));
    }
    let applescript = build_keynote_script_multi(&staged, path);
    let outcome = run_keynote_script(&applescript);
    for png_path in &png_paths {
        let _ = std::fs::remove_file(png_path);
    }
    outcome.map(|()| path.to_owned())
}
/// Send to Keynote (seq 217): the shell builds the AppleScript itself
/// from the values the page passes — the PNG's temp path, the .key
/// destination, the title, the image size in points — and runs it in
/// Keynote via `osascript`, so Keynote makes the presentation and saves
/// the real .key at `path`. The page never hands the shell a script
/// string: a compromised page could otherwise run arbitrary AppleScript
/// — including `do shell script` — in the shell's process. macOS only —
/// anywhere else this refuses outright, before touching anything (the
/// menu hides the item there, and the MCP tool refuses the target there
/// first). The script goes in a temp file, not an `osascript -e`
/// argument, so no shell quoting is involved; the temp script and the
/// temp PNG the page wrote are deleted once osascript finishes, whatever
/// it reports — but only after the PNG is proven to be this app's own
/// temp file (see `canonicalize_in_temp_dir`). Async, on the blocking
/// pool: osascript can take seconds while Keynote launches, and a save
/// into ~/Documents or ~/Desktop can block on a macOS TCC consent
/// prompt (same class as seq 248's `write_file`).
#[tauri::command]
async fn send_to_keynote(png_path: String, path: String, title: String, width_pt: f64, height_pt: f64) -> Result<String, String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (&png_path, &path, &title, &width_pt, &height_pt);
        return Err("Send to Keynote needs macOS with Keynote installed — this build cannot drive Keynote.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || send_to_keynote_blocking(&png_path, &path, &title, width_pt, height_pt))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
fn send_to_keynote_blocking(png_path: &str, path: &str, title: &str, width_pt: f64, height_pt: f64) -> Result<String, String> {
    // The PNG is one this app wrote to its own temp dir, and the .key
    // destination is a file Titer may write — both gated before anything
    // runs, so a compromised page can't point Keynote at, or delete, an
    // arbitrary file. The AppleScript is the shell's own fixed template
    // (`build_keynote_script`), never a string from the page.
    let png_path = canonicalize_in_temp_dir(png_path, &["png"])?;
    check_extension(path, &["key"])?;
    check_keynote_image_size(width_pt, height_pt)?;
    let applescript = build_keynote_script(&png_path.to_string_lossy(), path, title, width_pt, height_pt);
    let outcome = run_keynote_script(&applescript);
    let _ = std::fs::remove_file(&png_path);
    outcome.map(|()| path.to_owned())
}

/// B-47: a private temp file for a clipboard script — created with
/// `create_new` (never truncating a planted file) at mode 0600 on Unix,
/// like the Keynote path's `app_temp_dir` + `create_new` discipline, so
/// another local user on a shared /tmp can neither read the script
/// (it can carry full TSV/HTML) nor swap it before osascript runs it.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn create_private_temp_file(path: &Path) -> Result<fs::File, String> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path).map_err(|e| format!("Couldn't create the clipboard script: {e}"))
}

/// Wait for osascript's process status. A child it starts may keep inherited
/// descriptors open after osascript exits, so do not use Command::output()
/// (which also waits for stdout/stderr pipe EOF).
#[cfg(target_os = "macos")]
fn run_keynote_script(applescript: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    use std::process::{Command, Stdio};

    let dir = app_temp_dir()?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let script_path = dir.join(format!("titer-keynote-{stamp}.applescript"));
    let error_path = dir.join(format!("titer-keynote-{stamp}.stderr"));
    let mut script = fs::File::create_new(&script_path)
        .map_err(|error| format!("Couldn't create the Keynote script: {error}"))?;
    let outcome = (|| {
        script
            .write_all(applescript.as_bytes())
            .and_then(|()| script.sync_all())
            .map_err(|error| format!("Couldn't write the Keynote script: {error}"))?;
        drop(script);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the Keynote diagnostic file: {error}"))?;
        let status = Command::new("/usr/bin/osascript")
            .arg(&script_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status
            .map_err(|error| format!("Couldn't run osascript (is Keynote installed?): {error}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Keynote couldn't make the presentation ({status})."))
        } else {
            Err(format!("Keynote couldn't make the presentation: {detail}"))
        }
    })();
    let _ = fs::remove_file(&script_path);
    outcome
}

/// Copy a PNG to the system clipboard (seq 296): the MCP copy tool's
/// write. The webview's `navigator.clipboard.write` refuses without a
/// user gesture (NotAllowedError), and the MCP path has no gesture, so
/// the headless copy cannot go through the webview. Instead the PNG the
/// page wrote to a temp file goes on the pasteboard via osascript
/// (`set the clipboard to (read POSIX file ... as «class PNGf»)`),
/// the same temp-file-no-shell-quoting pattern as `send_to_keynote`.
/// macOS only — anywhere else this refuses outright, before touching
/// anything (the MCP copy is a Mac-side behaviour). The script goes in
/// a temp file, not an `osascript -e` argument, so no shell quoting is
/// involved; the temp script and the temp PNG are deleted once osascript
/// finishes, whatever it reports. Async, on the blocking pool: osascript
/// can block on a macOS TCC consent prompt (same class as seq 248's
/// `write_file`).
#[tauri::command]
async fn copy_png_to_clipboard(png_path: String) -> Result<(), String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = png_path;
        return Err("Copying a graph image to the clipboard needs macOS — this build cannot write the system clipboard.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || copy_png_to_clipboard_blocking(&png_path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
fn copy_png_to_clipboard_blocking(png_path: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    // The PNG is one this app wrote to its own temp dir
    // (canonicalize_in_temp_dir resolves symlinks and confines it under
    // temp_dir) — a compromised page can't point the clipboard at, or
    // delete, an arbitrary file. The path reaches the script only as an
    // escaped literal, never interpolated raw.
    let png_path = canonicalize_in_temp_dir(png_path, &["png"])?;
    let png_literal = escape_applescript_string(&png_path.to_string_lossy());
    let script = format!("set the clipboard to (read POSIX file {png_literal} as «class PNGf»)");
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = app_temp_dir()?;
    let script_path = dir.join(format!("titer-clipboard-{stamp}.applescript"));
    let error_path = dir.join(format!("titer-clipboard-{stamp}.stderr"));
    // Seq 553: wait for osascript's process status, not for its pipes
    // to close — see run_keynote_script. Command::output() waits for
    // stdout/stderr pipe EOF, which never comes while a child osascript
    // starts keeps an inherited descriptor open, so the invoke never
    // resolves and the copy job wedges "running" after osascript exits.
    let outcome = (|| -> Result<(), String> {
        let mut script_file = create_private_temp_file(&script_path)?;
        script_file
            .write_all(script.as_bytes())
            .and_then(|()| script_file.sync_all())
            .map_err(|e| format!("Couldn't write the clipboard script: {e}"))?;
        drop(script_file);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the clipboard diagnostic file: {error}"))?;
        let status = std::process::Command::new("osascript")
            .arg(&script_path)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status.map_err(|e| format!("Couldn't run osascript: {e}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Couldn't put the image on the clipboard ({status})."))
        } else {
            Err(format!("Couldn't put the image on the clipboard: {detail}"))
        }
    })();
    let _ = std::fs::remove_file(&script_path);
    let _ = std::fs::remove_file(&png_path);
    outcome
}

/// Copy a vector PDF plus its PNG fallback to the system clipboard
/// (seq 446, seq 457; BUG-REPORT #68/#75): the format panel's Copy button. The webview's
/// `ClipboardItem.supports("application/pdf")` is false on Mac WebKit
/// (proof batch #2 verified twice: the pasteboard holds PNG only, no
/// PDF, no error), so the web path can never write the PDF item — the
/// copy falls back to PNG-only "by design" and the vector PDF is lost.
/// The shell writes both flavours directly instead — but NOT with
/// AppleScript's `set the clipboard to {pdf, png}` (seq 457): that stores
/// ONE list item, and proof batch #3 showed Preview's "New from
/// Clipboard" disabled and TextEdit pasting nothing, even though the
/// bytes were on the board. The shell runs JavaScript for Automation
/// (`osascript -l JavaScript`) against NSPasteboard instead: a SINGLE
/// NSPasteboardItem carrying all three flavours — the PDF under
/// `com.adobe.pdf` (plus `public.pdf`) and the PNG under `public.png` —
/// written with `writeObjects($([item]))`, so an app that takes PDF
/// pastes the vector and one that doesn't pastes the bitmap. One item,
/// not one per flavour (BUG-REPORT #68): each NSPasteboardItem is a
/// distinct copied object, so the seq 457 two-item write pasted TWO
/// copies of the graph into multi-item apps (Keynote, Pages, Notes,
/// Mail, TextEdit, Word) and left single-item readers with no PNG
/// fallback on `pasteboardItems[0]`. macOS only
/// — anywhere else this refuses outright, before touching anything.
/// Same temp-file pattern as `copy_png_to_clipboard`: the script goes in
/// a temp file, not an `osascript -e` argument; the temp script and both
/// temp files are deleted once osascript finishes, whatever it reports.
/// Async, on the blocking pool: osascript can block on a macOS TCC
/// consent prompt.
#[tauri::command]
async fn copy_pdf_to_clipboard(pdf_path: String, png_path: String) -> Result<(), String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (pdf_path, png_path);
        return Err("Copying a vector PDF to the clipboard needs macOS — this build cannot write the system clipboard.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || copy_pdf_to_clipboard_blocking(&pdf_path, &png_path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
fn copy_pdf_to_clipboard_blocking(pdf_path: &str, png_path: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    // Both files are ones this app wrote to its own temp dir
    // (canonicalize_in_temp_dir resolves symlinks and confines them
    // under temp_dir) — a compromised page can't point the clipboard at,
    // or delete, arbitrary files. The paths reach the script only as
    // escaped literals, never interpolated raw.
    let pdf_path = canonicalize_in_temp_dir(pdf_path, &["pdf"])?;
    let png_path = canonicalize_in_temp_dir(png_path, &["png"])?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = app_temp_dir()?;
    let script_path = dir.join(format!("titer-clipboard-pdf-{stamp}.js"));
    let error_path = dir.join(format!("titer-clipboard-pdf-{stamp}.stderr"));
    // The canonicalized paths are JSON-escaped into the script, so a
    // stray quote or backslash in a temp path can never break out of the
    // string literal.
    let pdf_json = serde_json::to_string(&pdf_path.to_string_lossy())
        .map_err(|e| format!("Couldn't encode the PDF path: {e}"))?;
    let png_json = serde_json::to_string(&png_path.to_string_lossy())
        .map_err(|e| format!("Couldn't encode the PNG path: {e}"))?;
    // ONE pasteboard item (BUG-REPORT #68, superseding seq 457's two
    // items), via JavaScript for Automation: AppleScript's braced-list
    // form of `set the clipboard to` stores ONE list item, which no
    // consumer reads as PDF/PNG — and one NSPasteboardItem per flavour
    // is wrong the other way, because each item is a distinct copied
    // object and multi-item apps paste two copies. So all three
    // flavours live on a single item — the PDF under `com.adobe.pdf`
    // (plus the `public.pdf` alias some consumers ask for) and the PNG
    // under `public.png` — and `writeObjects($([item]))` puts that one
    // multi-flavour item on the board.
    // A failed read or write throws, so osascript exits non-zero and the
    // caller reports it instead of silently leaving a stale clipboard.
    // The read checks run BEFORE `pb.clearContents` (BUG-REPORT #75):
    // a nil NSData is a truthy JXA function proxy, so a `!pdfData`
    // truthiness test never fires and the old code cleared the user's
    // clipboard before throwing inside `setDataForType`. `isNil()` is
    // the real test.
    // JXA quirk (Mac proof batch #4, Nov 2026): zero-argument ObjC
    // methods must be read as bare properties — `pb.clearContents`,
    // `$.NSPasteboardItem.alloc.init` — never called with parens.
    // On this Mac's JXA, `pb.clearContents()` throws
    // `TypeError: Object is not a function`, so the whole native write
    // failed and the app silently fell back to PNG-only web copy.
    // Methods WITH arguments (`dataWithContentsOfFile`, `setDataForType`,
    // `writeObjects`) keep their parens. `isNil()` is the JXA bridge's
    // own nil test on the ObjC wrapper, not an ObjC method — it keeps
    // its parens too.
    let script = format!(
        "ObjC.import('AppKit');\n\
        var pdfData = $.NSData.dataWithContentsOfFile({pdf_json});\n\
        if (pdfData.isNil()) throw new Error('Could not read the PDF file for the clipboard');\n\
        var pngData = $.NSData.dataWithContentsOfFile({png_json});\n\
        if (pngData.isNil()) throw new Error('Could not read the PNG file for the clipboard');\n\
        var pb = $.NSPasteboard.generalPasteboard;\n\
        pb.clearContents;\n\
        var item = $.NSPasteboardItem.alloc.init;\n\
        item.setDataForType(pdfData, 'com.adobe.pdf');\n\
        item.setDataForType(pdfData, 'public.pdf');\n\
        item.setDataForType(pngData, 'public.png');\n\
        if (!pb.writeObjects($([item]))) throw new Error('Could not write the PDF and PNG to the clipboard');\n"
    );
    // Seq 553: wait for osascript's process status, not for its pipes
    // to close — see run_keynote_script. Command::output() waits for
    // stdout/stderr pipe EOF, which never comes while a child osascript
    // starts keeps an inherited descriptor open, so the invoke never
    // resolves and the graph copy hangs forever after osascript exits.
    let outcome = (|| -> Result<(), String> {
        let mut script_file = create_private_temp_file(&script_path)?;
        script_file
            .write_all(script.as_bytes())
            .and_then(|()| script_file.sync_all())
            .map_err(|e| format!("Couldn't write the clipboard script: {e}"))?;
        drop(script_file);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the clipboard diagnostic file: {error}"))?;
        let status = std::process::Command::new("osascript")
            .arg("-l")
            .arg("JavaScript")
            .arg(&script_path)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status.map_err(|e| format!("Couldn't run osascript: {e}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Couldn't put the PDF on the clipboard ({status})."))
        } else {
            Err(format!("Couldn't put the PDF on the clipboard: {detail}"))
        }
    })();
    let _ = std::fs::remove_file(&script_path);
    let _ = std::fs::remove_file(&pdf_path);
    let _ = std::fs::remove_file(&png_path);
    outcome
}

/// The JXA script that puts a table on the pasteboard (seq 430, Prism
/// E3.5): one NSPasteboardItem carrying the TSV text under
/// `public.utf8-plain-text` and the HTML table under `public.html`, so
/// Word and Excel paste a real table and plain-text consumers take the
/// TSV. Pure function (no pasteboard, no files) so the node-side tests
/// can pin it: both contents are JSON-escaped into the script, so a
/// quote, backslash or `<` in a cell value can never break out of the
/// string literal. The JXA quirks are the PDF copy's (Nov 2026):
/// zero-argument ObjC methods are bare properties (`pb.clearContents`,
/// `$.NSPasteboardItem.alloc.init` — never called with parens), methods
/// with arguments keep their parens (`setStringForType`, `writeObjects`).
// Only called from the macOS-only blocking writer below, so a Linux
// check would flag it dead — but the unit tests pin it on every
// platform, so it stays ungated with the lint silenced here.
#[allow(dead_code)]
fn table_clipboard_script(tsv: &str, html: &str) -> Result<String, String> {
    let tsv_json = serde_json::to_string(tsv).map_err(|e| format!("Couldn't encode the TSV text: {e}"))?;
    let html_json = serde_json::to_string(html).map_err(|e| format!("Couldn't encode the HTML table: {e}"))?;
    Ok(format!(
        "ObjC.import('AppKit');\n\
        var pb = $.NSPasteboard.generalPasteboard;\n\
        pb.clearContents;\n\
        var item = $.NSPasteboardItem.alloc.init;\n\
        item.setStringForType({tsv_json}, 'public.utf8-plain-text');\n\
        item.setStringForType({html_json}, 'public.html');\n\
        if (!pb.writeObjects($([item]))) throw new Error('Could not write the table to the clipboard');\n"
    ))
}

/// Copy a table to the system clipboard as a real table (seq 430, Prism
/// E3.5): the MCP copy-table tool's write. The webview's
/// `navigator.clipboard.write` refuses without a user gesture, and the
/// MCP path has none, so the shell writes both flavours directly —
/// the same temp-file pattern as `copy_pdf_to_clipboard`: the page
/// writes the TSV text and the HTML table to temp files, the shell
/// reads them into one JXA pasteboard item and deletes both temp files
/// and the script file once osascript finishes, whatever it reports.
/// macOS only — anywhere else this refuses outright, before touching
/// anything (the MCP copy is a Mac-side behaviour). Async, on the
/// blocking pool: osascript can block on a macOS TCC consent prompt.
#[tauri::command]
async fn copy_table_to_clipboard(tsv_path: String, html_path: String) -> Result<(), String> {
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (tsv_path, html_path);
        return Err("Copying a table to the clipboard needs macOS — this build cannot write the system clipboard.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(move || copy_table_to_clipboard_blocking(&tsv_path, &html_path))
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
fn copy_table_to_clipboard_blocking(tsv_path: &str, html_path: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    // Both files are ones this app wrote to its own temp dir
    // (canonicalize_in_temp_dir resolves symlinks and confines them
    // under temp_dir) — a compromised page can't point the clipboard at,
    // or delete, arbitrary files.
    let tsv_path = canonicalize_in_temp_dir(tsv_path, &["tsv"])?;
    let html_path = canonicalize_in_temp_dir(html_path, &["html"])?;
    let tsv = std::fs::read_to_string(&tsv_path).map_err(|e| format!("Couldn't read the TSV text for the clipboard: {e}"))?;
    let html = std::fs::read_to_string(&html_path).map_err(|e| format!("Couldn't read the HTML table for the clipboard: {e}"))?;
    let script = table_clipboard_script(&tsv, &html)?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = app_temp_dir()?;
    let script_path = dir.join(format!("titer-clipboard-table-{stamp}.js"));
    let error_path = dir.join(format!("titer-clipboard-table-{stamp}.stderr"));
    // Seq 553: wait for osascript's process status, not for its pipes
    // to close — see run_keynote_script. Command::output() waits for
    // stdout/stderr pipe EOF, which never comes while a child osascript
    // starts keeps an inherited descriptor open, so the invoke never
    // resolves and the copy job wedges "running" after osascript exits.
    let outcome = (|| -> Result<(), String> {
        let mut script_file = create_private_temp_file(&script_path)?;
        script_file
            .write_all(script.as_bytes())
            .and_then(|()| script_file.sync_all())
            .map_err(|e| format!("Couldn't write the clipboard script: {e}"))?;
        drop(script_file);
        let error_file = fs::File::create_new(&error_path)
            .map_err(|error| format!("Couldn't create the clipboard diagnostic file: {error}"))?;
        let status = std::process::Command::new("osascript")
            .arg("-l")
            .arg("JavaScript")
            .arg(&script_path)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(error_file)
            .status();
        let mut detail = Vec::new();
        if status.as_ref().is_ok_and(|status| !status.success()) {
            if let Ok(file) = fs::File::open(&error_path) {
                let _ = file.take(8 * 1024).read_to_end(&mut detail);
            }
        }
        let _ = fs::remove_file(&error_path);
        let status = status.map_err(|e| format!("Couldn't run osascript: {e}"))?;
        if status.success() {
            return Ok(());
        }
        let detail = String::from_utf8_lossy(&detail);
        let detail = detail.trim();
        if detail.is_empty() {
            Err(format!("Couldn't put the table on the clipboard ({status})."))
        } else {
            Err(format!("Couldn't put the table on the clipboard: {detail}"))
        }
    })();
    let _ = std::fs::remove_file(&script_path);
    let _ = std::fs::remove_file(&tsv_path);
    let _ = std::fs::remove_file(&html_path);
    outcome
}

/// The clipboard's text, HTML and internal-payload forms, for Paste Special
/// (seq 439, bug 129). `html` is the HTML-table flavour Excel writes (its
/// `x:num` attributes carry the full-precision values); `None` when the
/// clipboard holds no HTML. `cells` is Titer's own internal payload
/// (`application/x-titer-cells`, the copied cells exactly as stored, no
/// titles); `None` when the clipboard holds no Titer copy. All three `None`
/// means the clipboard holds none of them — nothing to paste.
#[derive(Serialize)]
struct ClipboardFormats {
    text: Option<String>,
    html: Option<String>,
    cells: Option<String>,
}

/// Read the clipboard's text, HTML and internal-payload forms (seq 439,
/// bug 129): the menu-bar entry
/// to Paste Special carries no page activation, so the webview's
/// `navigator.clipboard.read()` can never succeed from it — for real
/// users as well as synthetic input. The shell reads the pasteboard
/// directly instead, mirroring the seq 296 write workaround
/// (`copy_png_to_clipboard`): on macOS `pbpaste` gives the plain text and
/// `pbpaste -Prefer public.html` the HTML flavour. Seq 444: the flavour
/// must be asked for by its full UTI — `pbpaste -Prefer html` returns
/// PLAIN TEXT on macOS, so the old bare name left the html field holding
/// TSV and the many-digits option could never fire. Bug 129 adds the
/// third flavour: `pbpaste -Prefer application/x-titer-cells` fetches
/// Titer's own internal payload when the clipboard holds a Titer copy.
/// A flavour that isn't there is
/// `None`, not an error — only a clipboard with none of the three forms is
/// "nothing to paste", which the page reports as such. Async, on the
/// blocking pool: process spawn can block. macOS only — anywhere else
/// this refuses outright, before touching anything, and the page falls
/// back to the webview read.
#[tauri::command]
async fn read_clipboard_formats() -> Result<ClipboardFormats, String> {
    #[cfg(not(target_os = "macos"))]
    {
        return Err("Reading the clipboard this way needs macOS — this build cannot read the system clipboard.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        tokio::task::spawn_blocking(read_clipboard_formats_blocking)
            .await
            .map_err(|e| e.to_string())?
    }
}

#[cfg(target_os = "macos")]
fn read_clipboard_formats_blocking() -> Result<ClipboardFormats, String> {
    /// One pasteboard flavour via pbpaste; a flavour that isn't there
    /// (non-zero exit, or empty output) is None, not an error.
    fn flavour(args: &[&str]) -> Option<String> {
        let out = std::process::Command::new("pbpaste").args(args).output().ok()?;
        if !out.status.success() {
            return None;
        }
        let text = String::from_utf8_lossy(&out.stdout).into_owned();
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }
    Ok(ClipboardFormats {
        text: flavour(&[]),
        html: flavour(&["-Prefer", "public.html"]),
        // Bug 129: Titer's own internal payload, written by the grid's
        // onCopy alongside the text and HTML forms — the copied cells
        // exactly, so an in-app paste never mistakes a title header or
        // row-title column for data.
        cells: flavour(&["-Prefer", "application/x-titer-cells"]),
    })
}

// ── My Palettes ──────────────────────────────────────────────────────────
// The palettes made on this Mac, for every project and window: JSON in Titer's data
// folder, read and checked by the page (src/store/my-palettes.ts).

const PALETTES_FILE: &str = "palettes.json";

/// The file's text, empty before the first palette. Async (seq 248):
/// same class as `read_text` — no blocking disk I/O on the main thread,
/// even though this file lives in the app-data folder.
#[tauri::command]
async fn read_my_palettes(app: AppHandle) -> String {
    let Some(file) = app.path().app_data_dir().ok().map(|dir| dir.join(PALETTES_FILE)) else {
        return String::new();
    };
    tokio::task::spawn_blocking(move || fs::read_to_string(file).unwrap_or_default())
        .await
        .unwrap_or_default()
}

#[tauri::command]
async fn write_my_palettes(app: AppHandle, text: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        write_atomically(&dir.join(PALETTES_FILE), text.as_bytes())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ── Automatic backup (Plane seq 226, 1.8.0) ──────────────────────────────
// The commands behind src/lib/backup.ts + the frontend backup engine. All
// disk work runs on a blocking-pool thread (seq 248), like the palettes
// above; the store itself lives in backup.rs. Bytes cross as base64, like
// `read_prism_bytes`: a JSON number array would make the webview parse a
// large file one number at a time.

/// Writes (or overwrites) this project's backup snapshot.
#[tauri::command]
async fn backup_write(
    app: AppHandle,
    identity: String,
    display_name: String,
    source_path: Option<String>,
    base64: String,
) -> Result<backup::BackupEntry, String> {
    let bytes = BASE64.decode(base64).map_err(|e| e.to_string())?;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || {
        backup::write_backup(&dir, &identity, &display_name, source_path.as_deref(), &bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The backups on disk, newest first (stale and incomplete ones pruned).
#[tauri::command]
async fn backup_list(app: AppHandle) -> Result<Vec<backup::BackupEntry>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::list_backups(&dir)).await.map_err(|e| e.to_string())?
}

/// The backup for one project identity, if it has one within the keep.
#[tauri::command]
async fn backup_status(app: AppHandle, identity: String) -> Result<Option<backup::BackupEntry>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::backup_status(&dir, &identity))
        .await
        .map_err(|e| e.to_string())?
}

/// One backup's snapshot bytes, as base64, for restoring.
#[tauri::command]
async fn backup_read(app: AppHandle, key: String) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::read_backup(&dir, &key).map(|bytes| BASE64.encode(bytes)))
        .await
        .map_err(|e| e.to_string())?
}

/// Deletes a project's backup. Missing is fine.
#[tauri::command]
async fn backup_delete(app: AppHandle, key: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    tokio::task::spawn_blocking(move || backup::delete_backup(&dir, &key)).await.map_err(|e| e.to_string())?
}

// ── Cloud storage (v2 item 75, Box first) ─────────────────────────────────
// The commands behind src/lib/cloud.ts. All provider HTTP and all tokens live
// in Rust (cloud.rs / cloud_box.rs); the page only ever sees account identity,
// folder listings, and file bytes — never a token. See cloud.rs /
// cloud_box.rs for the design and the Box PKCE verdict.

/// The connected accounts, as the page sees them: identity only, never
/// tokens. Kept in Titer's data folder (`cloud-accounts.json`); the tokens
/// themselves live in the OS keychain, keyed by provider + account id.
fn cloud_registry_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("cloud-accounts.json"))
}

fn load_cloud_registry(app: &AppHandle) -> Vec<cloud::CloudAccount> {
    cloud_registry_file(app)
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save_cloud_registry(app: &AppHandle, accounts: &[cloud::CloudAccount]) -> Result<(), cloud::CloudError> {
    let Some(file) = cloud_registry_file(app) else {
        return Err(cloud::CloudError::provider("Couldn't find the app-data folder."));
    };
    let text = serde_json::to_string(accounts)
        .map_err(|e| cloud::CloudError::provider(format!("Couldn't record the cloud account: {e}")))?;
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|e| cloud::CloudError::provider(e.to_string()))?;
    }
    write_atomically(&file, text.as_bytes()).map_err(cloud::CloudError::provider)
}

/// "Always use my own Box app" (Settings → Connected Storage): a persisted
/// bool beside the registry (`cloud-settings.json`). When set, Box connects
/// skip the broker entirely and use the user's own app credentials — the
/// escape hatch for a tenant that hasn't enabled the shared Titer app.
/// Missing or unreadable file means "not set" (broker-first, as today).
fn cloud_settings_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join("cloud-settings.json"))
}

fn load_box_prefer_byo(app: &AppHandle) -> bool {
    cloud_settings_file(app)
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|v| v.get("boxPreferByo")?.as_bool())
        .unwrap_or(false)
}

fn save_box_prefer_byo(app: &AppHandle, prefer_byo: bool) -> Result<(), cloud::CloudError> {
    let Some(file) = cloud_settings_file(app) else {
        return Err(cloud::CloudError::provider("Couldn't find the app-data folder."));
    };
    let text = serde_json::to_string(&serde_json::json!({ "boxPreferByo": prefer_byo }))
        .map_err(|e| cloud::CloudError::provider(format!("Couldn't record the Box preference: {e}")))?;
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|e| cloud::CloudError::provider(e.to_string()))?;
    }
    write_atomically(&file, text.as_bytes()).map_err(cloud::CloudError::provider)
}

fn decode_base64(base64: &str) -> Result<Vec<u8>, cloud::CloudError> {
    BASE64.decode(base64).map_err(|_| cloud::CloudError::provider("That file's bytes couldn't be read."))
}

/// The provider client for one account: the real Box client, or the
/// in-memory mock (dev/QA only — the file layer, conflict dialog and offline
/// behaviour without network or real accounts).
/// The provider client for one `cloud_*` call. Box calls share ONE
/// client per account (see `cached_box_client` in cloud_box.rs): two
/// fresh clients racing a refresh each spend the same single-use refresh
/// token, and the loser used to delete the winner's fresh pair.
fn cloud_provider(
    app: &AppHandle,
    mock: &cloud::MockProvider,
    provider: &str,
    account_id: &str,
) -> Result<std::sync::Arc<dyn cloud::CloudProvider>, cloud::CloudError> {
    match provider {
        cloud::PROVIDER_MOCK => Ok(std::sync::Arc::new(mock.clone())),
        cloud::PROVIDER_BOX => {
            let accounts = load_cloud_registry(app);
            let account =
                accounts.iter().find(|a| a.provider == cloud::PROVIDER_BOX && a.id == account_id).ok_or_else(|| {
                    cloud::CloudError::NotAuthenticated { message: "That Box account isn't connected.".into() }
                })?;
            Ok(cloud_box::cached_box_client(&account.id, &account.login, &account.name)?)
        }
        _ => Err(cloud::CloudError::provider("Unknown cloud provider.")),
    }
}

/// What the Settings → Connected Storage page shows: the accounts, and
/// whether Box has credentials saved (BYO) or a broker to use. Booleans
/// only — no secrets cross the bridge, ever. `box_broker_reachable` is a
/// live probe (a short `/config` check): the broker can be configured but
/// down, and the page shows which path a connect would actually take.
/// `box_prefer_byo` is the persisted "Always use my own Box app" toggle.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct CloudStatus {
    accounts: Vec<cloud::CloudAccount>,
    box_has_credentials: bool,
    box_has_broker: bool,
    box_broker_reachable: bool,
    box_prefer_byo: bool,
}

#[tauri::command]
async fn cloud_status(app: AppHandle) -> CloudStatus {
    CloudStatus {
        accounts: load_cloud_registry(&app),
        box_has_credentials: matches!(cloud::load_byo_credentials("box"), Ok(Some(_))),
        box_has_broker: cloud_box::broker_configured(),
        box_broker_reachable: cloud_box::broker_available().await,
        box_prefer_byo: load_box_prefer_byo(&app),
    }
}

/// Sets the persisted "Always use my own Box app" preference for Box
/// sign-in (skips the Titer broker; see `load_box_prefer_byo`). Async
/// (seq 248): the preference file is written on a blocking-pool thread,
/// like every other file-IO command.
#[tauri::command]
async fn cloud_set_box_prefer_byo(app: AppHandle, prefer_byo: bool) -> Result<(), cloud::CloudError> {
    tokio::task::spawn_blocking(move || save_box_prefer_byo(&app, prefer_byo))
        .await
        .map_err(|e| cloud::CloudError::provider(e.to_string()))?
}

/// Saves the user's own Box app credentials (client id + secret) to the OS
/// keychain. They are validated at connect time, not here — Box is the one
/// that can say whether they work.
#[tauri::command]
fn cloud_save_box_credentials(client_id: String, client_secret: String) -> Result<(), cloud::CloudError> {
    let client_id = client_id.trim().to_string();
    let client_secret = client_secret.trim().to_string();
    if client_id.is_empty() || client_secret.is_empty() {
        return Err(cloud::CloudError::provider("A client ID and a client secret are both needed."));
    }
    if client_id == cloud_box::BOX_CLIENT_ID_PLACEHOLDER {
        return Err(cloud::CloudError::provider("That is the placeholder, not a real client ID."));
    }
    cloud::save_byo_credentials("box", &cloud::ByoCredentials { client_id, client_secret })
}

/// The Box connect flow (loopback + system browser + immediate exchange).
/// Records the account in the registry on success. The persisted "Always
/// use my own Box app" preference is consulted here, so the connect takes
/// the user's own app when they asked for it.
#[tauri::command]
async fn cloud_connect_box(app: AppHandle) -> Result<cloud::CloudAccount, cloud::CloudError> {
    let account = cloud_box::connect_box(load_box_prefer_byo(&app)).await?;
    // The connect saved a fresh pair to the keychain: drop any cached
    // client from before the reconnect, which still holds the old pair
    // in memory.
    cloud_box::drop_cached_box_client(&account.id);
    let mut accounts = load_cloud_registry(&app);
    accounts.retain(|a| !(a.provider == account.provider && a.id == account.id));
    accounts.push(account.clone());
    save_cloud_registry(&app, &accounts)?;
    Ok(account)
}

/// Disconnect: drops the account from the registry, then revokes
/// server-side best-effort and deletes the keychain entry. The old order
/// (provider client first, `?` on failure) left a permanent zombie
/// account whenever the tokens were already gone — a failed refresh had
/// deleted them, or Box had revoked them — because the early return ran
/// before the registry removal. The open document and its cache stay; the
/// next save fails with a clear error and the local-copy escape hatch.
/// `revoke()` deletes the local tokens even when the server-side
/// revocation fails, so the revoke error is returned (not swallowed), and
/// the user sees the "token may still be valid at Box" warning instead of
/// a "revoked and removed" claim that isn't true.
#[tauri::command]
async fn cloud_disconnect(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
) -> Result<(), cloud::CloudError> {
    // Build the client first (it needs the registry entry), but remove
    // the registry entry before ANY early return can skip it: a disconnect
    // must never leave a zombie account behind when there is nothing left
    // to revoke.
    let client = cloud_provider(&app, &mock, &provider, &account_id);
    let mut accounts = load_cloud_registry(&app);
    accounts.retain(|a| !(a.provider == provider && a.id == account_id));
    save_cloud_registry(&app, &accounts)?;
    cloud_box::drop_cached_box_client(&account_id);
    // Best-effort revoke: the account is already gone from the registry,
    // so "not authenticated" (tokens already deleted) is a clean
    // disconnect, not an error.
    match client {
        Ok(client) => client.revoke().await,
        Err(cloud::CloudError::NotAuthenticated { .. }) => Ok(()),
        Err(e) => Err(e),
    }
}

#[tauri::command]
async fn cloud_list(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    folder_id: String,
) -> Result<Vec<cloud::RemoteEntry>, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.list(&folder_id).await
}

/// Downloads a remote file AND writes the local cache copy (the app-data
/// dir, keyed by provider + file id) the open document edits from.
#[tauri::command]
async fn cloud_download(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
) -> Result<cloud::RemoteDownload, cloud::CloudError> {
    let downloaded = cloud_provider(&app, &mock, &provider, &account_id)?.download(&file_id).await?;
    let bytes = decode_base64(&downloaded.base64)?;
    let meta = cloud::CacheMeta::from(&downloaded);
    cloud::write_cache(&app, &provider, &file_id, &downloaded.name, &bytes, &meta)?;
    Ok(downloaded)
}

/// The cache copy of a remote file, for opening while offline. The version
/// comes from the cache sidecar (see `write_cache`): a legacy cache written
/// before the sidecar returns `version: None`, and a later save of it
/// conflicts rather than silently clobbering. Async (seq 248): the cache
/// read runs on a blocking-pool thread, like every other file-IO command.
#[tauri::command]
async fn cloud_read_cache(
    app: AppHandle,
    provider: String,
    file_id: String,
    name: String,
) -> Result<cloud::RemoteDownload, cloud::CloudError> {
    let cache_name = name.clone();
    let cached = tokio::task::spawn_blocking(move || cloud::read_cache(&app, &provider, &file_id, &cache_name))
        .await
        .map_err(|e| cloud::CloudError::provider(e.to_string()))?
        .ok_or_else(|| cloud::CloudError::NotFound {
            message: "No saved copy of that file is on this computer.".into(),
        })?;
    Ok(cloud::RemoteDownload {
        base64: BASE64.encode(&cached.bytes),
        name,
        version: cached.version,
        sha1: cached.sha1,
        modified_at: cached.modified_at,
    })
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn cloud_upload(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
    name: String,
    base64: String,
    expected_version: Option<String>,
    force: bool,
) -> Result<cloud::RemoteVersion, cloud::CloudError> {
    let bytes = decode_base64(&base64)?;
    let saved = cloud_provider(&app, &mock, &provider, &account_id)?
        .upload_version(&file_id, &bytes, expected_version.as_deref(), force)
        .await?;
    // The cache now holds what was just saved.
    let meta = cloud::CacheMeta::from(&saved);
    cloud::write_cache(&app, &provider, &file_id, &name, &bytes, &meta)?;
    Ok(saved)
}

#[tauri::command]
async fn cloud_upload_new(
    mock: tauri::State<'_, cloud::MockProvider>,
    app: AppHandle,
    provider: String,
    account_id: String,
    folder_id: String,
    name: String,
    base64: String,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    let bytes = decode_base64(&base64)?;
    cloud_provider(&app, &mock, &provider, &account_id)?.upload_new(&folder_id, &name, &bytes).await
}

#[tauri::command]
async fn cloud_create_folder(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    parent_id: String,
    name: String,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.create_folder(&parent_id, &name).await
}

#[tauri::command]
async fn cloud_move(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
    new_parent_id: String,
    is_folder: bool,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.move_item(&file_id, &new_parent_id, is_folder).await
}

#[tauri::command]
async fn cloud_metadata(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
) -> Result<cloud::RemoteEntry, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.get_metadata(&file_id).await
}

#[tauri::command]
async fn cloud_revisions(
    app: AppHandle,
    mock: tauri::State<'_, cloud::MockProvider>,
    provider: String,
    account_id: String,
    file_id: String,
) -> Result<Vec<cloud::RemoteVersion>, cloud::CloudError> {
    cloud_provider(&app, &mock, &provider, &account_id)?.list_revisions(&file_id).await
}

/// Dev/QA only: flips the mock provider offline (every operation fails as
/// if the network were gone) and back.
#[tauri::command]
fn cloud_mock_set_offline(mock: tauri::State<'_, cloud::MockProvider>, offline: bool) {
    mock.set_offline(offline);
}

/// Dev/QA only: empties the mock provider back to just the root folder.
#[tauri::command]
fn cloud_mock_reset(mock: tauri::State<'_, cloud::MockProvider>) {
    mock.reset();
}

/// Opens a URL in the system browser. Only provider authorize hosts are
/// allowed (see cloud.rs) — the page can never open an arbitrary URL.
#[tauri::command]
fn open_url(url: String) -> Result<(), cloud::CloudError> {
    cloud::open_browser_url(&url)
}

// ── macOS ────────────────────────────────────────────────────────────────
// The functions in this section are macOS-only (Objective-C via objc2). Each
// command keeps a non-macOS twin below it with the same signature so the page
// (src/native.ts) can call it on Linux too.

/// Hands Titer's recent projects (newest first) to macOS, which lists them in the
/// Dock icon's Open Recent menu. The system list is rebuilt to match File ▸ Open Recent.
#[cfg(target_os = "macos")]
#[tauri::command]
fn set_recent_documents(app: AppHandle, paths: Vec<String>) {
    let _ = app.run_on_main_thread(move || unsafe {
        let controller: *mut AnyObject =
            objc2::msg_send![objc2::class!(NSDocumentController), sharedDocumentController];
        let _: () = objc2::msg_send![controller, clearRecentDocuments: std::ptr::null_mut::<AnyObject>()];
        for path in paths.iter().rev() {
            let Ok(path) = std::ffi::CString::new(path.as_str()) else { continue };
            let text: *mut AnyObject = objc2::msg_send![objc2::class!(NSString), stringWithUTF8String: path.as_ptr()];
            let url: *mut AnyObject = objc2::msg_send![objc2::class!(NSURL), fileURLWithPath: text];
            let _: () = objc2::msg_send![controller, noteNewRecentDocumentURL: url];
        }
    });
}

/// The accent color chosen in System Settings ▸ Appearance, as `#RRGGBB`: what Titer
/// highlights with (selections, focus, buttons), as every Mac app does.
#[cfg(target_os = "macos")]
#[tauri::command]
fn accent_color() -> Option<String> {
    unsafe {
        let color: *mut AnyObject = objc2::msg_send![objc2::class!(NSColor), controlAccentColor];
        let space: *mut AnyObject = objc2::msg_send![objc2::class!(NSColorSpace), sRGBColorSpace];
        let rgb: *mut AnyObject = objc2::msg_send![color.as_ref()?, colorUsingColorSpace: space];
        let rgb = rgb.as_ref()?;
        let channel = |c: f64| (c.clamp(0.0, 1.0) * 255.0).round() as u8;
        let (r, g, b): (f64, f64, f64) = (
            objc2::msg_send![rgb, redComponent],
            objc2::msg_send![rgb, greenComponent],
            objc2::msg_send![rgb, blueComponent],
        );
        Some(format!("#{:02X}{:02X}{:02X}", channel(r), channel(g), channel(b)))
    }
}

/// The text on the clipboard, if it holds some: what a command of Titer's own reads (Paste
/// Column Names), which the web view could only do after asking, unlike a paste.
/// A `*const c_char` from AppKit as an owned String (BUG-REPORT #106):
/// -[NSString UTF8String] can return NULL (e.g. unpaired UTF-16
/// surrogates on the pasteboard); CStr::from_ptr on NULL is immediate UB,
/// so a NULL pointer bails out instead of being read.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn utf8_ptr_to_string(ptr: *const std::ffi::c_char) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    Some(unsafe { std::ffi::CStr::from_ptr(ptr) }.to_string_lossy().into_owned())
}

#[cfg(target_os = "macos")]
#[tauri::command]
fn clipboard_text() -> Option<String> {
    unsafe {
        let board: *mut AnyObject = objc2::msg_send![objc2::class!(NSPasteboard), generalPasteboard];
        let kind: *mut AnyObject =
            objc2::msg_send![objc2::class!(NSString), stringWithUTF8String: c"public.utf8-plain-text".as_ptr()];
        let text: *mut AnyObject = objc2::msg_send![board.as_ref()?, stringForType: kind];
        let utf8: *const std::ffi::c_char = objc2::msg_send![text.as_ref()?, UTF8String];
        utf8_ptr_to_string(utf8)
    }
}

/// Linux: no NSPasteboard here — the page's Paste Names reads nothing, like an
/// empty clipboard (the regular paste path still works).
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn clipboard_text() -> Option<String> {
    None
}

/// macOS's own spinning wheel over a project window while an analysis runs, centered
/// `at` (x, y in points from the window's top left); `None` takes it away.
/// (Upstream 1.0.9; macOS-only — the Linux twin below is a no-op, like accent_color.)
#[cfg(target_os = "macos")]
#[tauri::command]
fn set_spinner(window: WebviewWindow, at: Option<(f64, f64)>) {
    let _ = window.clone().run_on_main_thread(move || unsafe {
        let Ok(ns_window) = window.ns_window() else { return };
        let content: *mut AnyObject = objc2::msg_send![ns_window.cast::<AnyObject>(), contentView];
        if content.is_null() {
            return;
        }
        let views: *mut AnyObject = objc2::msg_send![content, subviews];
        let count: usize = objc2::msg_send![views, count];
        for i in 0..count {
            let view: *mut AnyObject = objc2::msg_send![views, objectAtIndex: i];
            let spinning: bool = objc2::msg_send![view, isKindOfClass: objc2::class!(NSProgressIndicator)];
            if spinning {
                let _: () = objc2::msg_send![view, removeFromSuperview];
            }
        }
        let Some((x, y)) = at else { return };
        let spinner: *mut AnyObject = objc2::msg_send![objc2::class!(NSProgressIndicator), new];
        let _: () = objc2::msg_send![spinner, setStyle: 1usize]; // NSProgressIndicatorStyleSpinning
        let _: () = objc2::msg_send![spinner, setTranslatesAutoresizingMaskIntoConstraints: false];
        let _: () = objc2::msg_send![content, addSubview: spinner];
        let _: () = objc2::msg_send![spinner, release]; // the window keeps it
        for (center, edge, offset) in [
            (objc2::sel!(centerXAnchor), objc2::sel!(leftAnchor), x),
            (objc2::sel!(centerYAnchor), objc2::sel!(topAnchor), y),
        ] {
            let center: *mut AnyObject = objc2::msg_send![spinner, performSelector: center];
            let edge: *mut AnyObject = objc2::msg_send![content, performSelector: edge];
            let placed: *mut AnyObject = objc2::msg_send![center, constraintEqualToAnchor: edge, constant: offset];
            let _: () = objc2::msg_send![placed, setActive: true];
        }
        let _: () = objc2::msg_send![spinner, startAnimation: std::ptr::null::<AnyObject>()];
    });
}

/// Titer's GitHub page, its releases, the user guide, the Prism guides, the
/// support pages, the Titer web site, or Buy Me a Coffee, in the default
/// browser: fixed addresses, so the page can't open anything else.
#[cfg(target_os = "macos")]
#[tauri::command]
fn open_link(link: String) {
    let url = match link.as_str() {
        "github" => c"https://github.com/smitpatel316/Titer",
        "guide" => c"https://github.com/smitpatel316/Titer",
        "releases" => c"https://github.com/smitpatel316/Titer/releases/latest",
        "releases-list" => c"https://github.com/smitpatel316/Titer/releases",
        "coffee" => c"https://www.buymeacoffee.com/smitpatel316",
        "curve-fitting" => c"https://www.graphpad.com/guides/prism/latest/curve-fitting/",
        "statistics" => c"https://www.graphpad.com/guides/prism/latest/statistics/",
        "support" => c"https://titer.smitpatel.net/support",
        "support-policies" => c"https://github.com/smitpatel316/Titer/blob/main/SUPPORT.md",
        "discussions" => c"https://github.com/smitpatel316/Titer/discussions",
        "site" => c"https://titer.smitpatel.net/",
        "chatgpt-mcp-guide" => c"https://developers.openai.com/plugins/deploy/connect-chatgpt",
        "ollama-setup" => c"https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features",
        "openai-api-key" => c"https://platform.openai.com/api-keys",
        "anthropic-api-key" => c"https://platform.claude.com/settings/keys",
        "gemini-api-key" => c"https://aistudio.google.com/api-keys",
        "muse-api-key" => c"https://dev.meta.ai/",
        "openrouter-api-key" => c"https://openrouter.ai/keys",
        "deepseek-api-key" => c"https://platform.deepseek.com/api_keys",
        "qwen-api-key" => c"https://bailian.console.aliyun.com/?tab=model#/api-key",
        "kimi-api-key" => c"https://platform.moonshot.ai/console/api-keys",
        "glm-api-key" => c"https://z.ai/manage-apikey/apikey-list",
        // Seq 279: the TCC recourse's Open Privacy Settings — System
        // Settings → Privacy & Security → Files and Folders, where the
        // user allows Titer access to Documents/Desktop/Downloads. A
        // fixed system pane, like every other address here.
        "macos-privacy-files-and-folders" => {
            c"x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders"
        }
        _ => return,
    };
    unsafe {
        let text: *mut AnyObject = objc2::msg_send![objc2::class!(NSString), stringWithUTF8String: url.as_ptr()];
        let url: *mut AnyObject = objc2::msg_send![objc2::class!(NSURL), URLWithString: text];
        let workspace: *mut AnyObject = objc2::msg_send![objc2::class!(NSWorkspace), sharedWorkspace];
        let _: bool = objc2::msg_send![workspace, openURL: url];
    }
}

/// The support mailbox (seq 453): `mailto:smit@muse.ai`, in the default
/// mail app, with the app version in the subject so a report can be
/// triaged without asking. The address is fixed — the only free text is
/// the version the app already knows.
#[cfg(target_os = "macos")]
#[tauri::command]
fn open_support_email() {
    let url = format!("mailto:smit@muse.ai?subject=Titer%20{}%20support", env!("CARGO_PKG_VERSION"));
    let Ok(text) = std::ffi::CString::new(url) else { return };
    unsafe {
        let text: *mut AnyObject = objc2::msg_send![objc2::class!(NSString), stringWithUTF8String: text.as_ptr()];
        let url: *mut AnyObject = objc2::msg_send![objc2::class!(NSURL), URLWithString: text];
        let workspace: *mut AnyObject = objc2::msg_send![objc2::class!(NSWorkspace), sharedWorkspace];
        let _: bool = objc2::msg_send![workspace, openURL: url];
    }
}

/// The guard every file opener shares (seq 451): the path must name an
/// existing file, so a moved or deleted source says so instead of opening
/// nothing (or, on Windows, a bare `start` window).
/// BUG-REPORT #98: the OS launcher must never receive an executable — a
/// compromised webview could hand it a `.command` / `.exe` / `.pkg`, and a
/// `.csv` symlink could point at one. So the data-file extension allowlist
/// is enforced on the given path AND on the canonical (symlink-resolved)
/// target.
fn check_openable_file(path: &str) -> Result<(), String> {
    if path.is_empty() {
        return Err("No file to open.".to_string());
    }
    if !std::path::Path::new(path).is_file() {
        return Err(format!("“{path}” couldn't be found — the file may have moved or been deleted."));
    }
    const OPENABLE: &[&str] = &["csv", "tsv", "txt", "dat", "prn", "xlsx"];
    check_extension(path, OPENABLE)?;
    let canonical = std::fs::canonicalize(path).map_err(|_| format!("Titer can't access {path}"))?;
    check_extension(&canonical.to_string_lossy(), OPENABLE)?;
    Ok(())
}

/// Reap a detached launcher child on its own thread: dropping a `Child`
/// without waiting leaves a zombie until Titer exits (BUG-REPORT #98).
fn reap_detached(child: std::process::Child) {
    std::thread::spawn(move || {
        let mut child = child;
        let _ = child.wait();
    });
}

/// Opens a file in its default app (seq 451): the Import dialog's
/// "Open File to Edit Data" (Source tab) and "Open File" (View tab) open
/// the file being imported, so the user can edit it in its own app and
/// re-import. `open` is the macOS launcher.
#[cfg(target_os = "macos")]
#[tauri::command]
fn open_file(path: String) -> Result<(), String> {
    check_openable_file(&path)?;
    // "--" keeps a relative path starting with "-" from being read as an
    // `open` flag (BUG-REPORT #98).
    let child = std::process::Command::new("open")
        .arg("--")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    reap_detached(child);
    Ok(())
}

/// Quitting (Titer ▸ Quit, the Dock, the app switcher, logout) asks the app delegate
/// `applicationShouldTerminate:`, which tao doesn't answer, so Titer would quit
/// without asking to save. This answers "not now" and closes the project windows
/// instead: each asks about its unsaved changes, and once the last one is closed
/// Titer ends (see `main`).
fn ask_before_quitting(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    ask_before_quitting_macos(app);
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

/// Quitting (Titer ▸ Quit, the Dock, the app switcher, logout) asks the app delegate
/// `applicationShouldTerminate:`, which tao doesn't answer, so Titer would quit
/// without asking to save. This answers "not now" and closes the project windows
/// instead: each asks about its unsaved changes, and once the last one is closed
/// Titer ends (see `main`).
#[cfg(target_os = "macos")]
fn ask_before_quitting_macos(app: &AppHandle) {
    static APP: OnceLock<AppHandle> = OnceLock::new();
    extern "C-unwind" fn should_terminate(_: &AnyObject, _: Sel, _: &AnyObject) -> usize {
        let Some(app) = APP.get() else { return 1 };
        save_session(app);
        let windows_exist = !project_labels(app).is_empty();
        if !windows_exist {
            return 1; // NSTerminateNow
        }
        // A close-all in flight is abandoned first — the quit takes over
        // the sequence (see `quit_app`).
        {
            let state = app.state::<Projects>();
            let mut projects = state.lock();
            projects.closing_all = false;
            projects.close_all_closing = None;
            projects.quitting = true;
        }
        // One window at a time: asking all of them at once raced their
        // native save dialogs (bugfix/quit-save-dialog). The Destroyed
        // handler asks the next one once this one is gone.
        let _ = close_next_project_window(app);
        0 // NSTerminateCancel
    }
    let _ = APP.set(app.clone());
    unsafe {
        let ns_app: *mut AnyObject = objc2::msg_send![objc2::class!(NSApplication), sharedApplication];
        let delegate: *mut AnyObject = objc2::msg_send![ns_app, delegate];
        let Some(delegate) = delegate.as_ref() else { return };
        let imp: Imp = std::mem::transmute(should_terminate as extern "C-unwind" fn(_, _, _) -> _);
        let class = delegate.class() as *const AnyClass as *mut AnyClass;
        objc2::ffi::class_addMethod(class, objc2::sel!(applicationShouldTerminate:), imp, c"Q@:@".as_ptr());
    }
}

/// macOS 27 hides menu items' pictures unless told to show them. Titer's own (a
/// palette's band, a color's swatch) are what their item says, so they stay; the
/// system's symbols (template images) keep macOS's choice. A menu of pictures alone
/// (swatches, shapes) drops the column kept for check marks, so it is no wider than
/// they are. Set as each item is added, before any menu shows.
fn show_menu_pictures() {
    #[cfg(target_os = "macos")]
    show_menu_pictures_macos();
}

/// macOS 27 hides menu items' pictures unless told to show them. Titer's own (a
/// palette's band, a color's swatch) are what their item says, so they stay; the
/// system's symbols (template images) keep macOS's choice. A menu of pictures alone
/// (swatches, shapes) drops the column kept for check marks, so it is no wider than
/// they are. Set as each item is added, before any menu shows.
#[cfg(target_os = "macos")]
fn show_menu_pictures_macos() {
    extern "C-unwind" fn item_added(_: &AnyObject, _: Sel, note: &AnyObject) {
        unsafe {
            let menu: *mut AnyObject = objc2::msg_send![note, object];
            let Some(menu) = menu.as_ref() else { return };
            let count: isize = objc2::msg_send![menu, numberOfItems];
            let mut pictures_only = true;
            for i in 0..count {
                let item: *mut AnyObject = objc2::msg_send![menu, itemAtIndex: i];
                let separator: bool = objc2::msg_send![item, isSeparatorItem];
                if separator {
                    continue;
                }
                let title: *mut AnyObject = objc2::msg_send![item, title];
                let title_length: usize = objc2::msg_send![title, length];
                let image: *mut AnyObject = objc2::msg_send![item, image];
                pictures_only &= title_length == 0 && !image.is_null();
                let Some(image) = image.as_ref() else { continue };
                let template: bool = objc2::msg_send![image, isTemplate];
                let can: bool = objc2::msg_send![item, respondsToSelector: objc2::sel!(setPreferredImageVisibility:)];
                if !template && can {
                    // NSMenuItemImageVisibility.visible
                    let _: () = objc2::msg_send![item, setPreferredImageVisibility: 1isize];
                }
            }
            if pictures_only {
                let _: () = objc2::msg_send![menu, setShowsStateColumn: false];
            }
        }
    }
    unsafe {
        let ns_app: *mut AnyObject = objc2::msg_send![objc2::class!(NSApplication), sharedApplication];
        let delegate: *mut AnyObject = objc2::msg_send![ns_app, delegate];
        let Some(delegate) = delegate.as_ref() else { return };
        let imp: Imp = std::mem::transmute(item_added as extern "C-unwind" fn(_, _, _));
        let class = delegate.class() as *const AnyClass as *mut AnyClass;
        objc2::ffi::class_addMethod(class, objc2::sel!(titerMenuItemAdded:), imp, c"v@:@".as_ptr());
        let name: *mut AnyObject =
            objc2::msg_send![objc2::class!(NSString), stringWithUTF8String: c"NSMenuDidAddItemNotification".as_ptr()];
        let center: *mut AnyObject = objc2::msg_send![objc2::class!(NSNotificationCenter), defaultCenter];
        let _: () = objc2::msg_send![center, addObserver: delegate, selector: objc2::sel!(titerMenuItemAdded:), name: name, object: std::ptr::null_mut::<AnyObject>()];
    }
}

// ── Non-macOS (Linux dev/test) ───────────────────────────────────────────
// Same command signatures as the macOS versions above, with Linux behaviour:
// no Dock recent-documents, no system accent color (the page falls back to its
// own default when accent_color is null), links via xdg-open. The Mac code is
// untouched — these only exist where target_os != macos.

/// Linux: no recent-documents menu to update.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn set_recent_documents(_app: AppHandle, _paths: Vec<String>) {}

/// Linux: no system accent color; the page uses its default.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn accent_color() -> Option<String> {
    None
}

/// Linux: the same fixed addresses as on macOS, opened with xdg-open.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn open_link(link: String) {
    let url = match link.as_str() {
        "github" => "https://github.com/smitpatel316/Titer",
        "guide" => "https://github.com/smitpatel316/Titer",
        "releases" => "https://github.com/smitpatel316/Titer/releases/latest",
        "releases-list" => "https://github.com/smitpatel316/Titer/releases",
        "coffee" => "https://www.buymeacoffee.com/smitpatel316",
        "curve-fitting" => "https://www.graphpad.com/guides/prism/latest/curve-fitting/",
        "statistics" => "https://www.graphpad.com/guides/prism/latest/statistics/",
        "support" => "https://titer.smitpatel.net/support",
        "support-policies" => "https://github.com/smitpatel316/Titer/blob/main/SUPPORT.md",
        "discussions" => "https://github.com/smitpatel316/Titer/discussions",
        "site" => "https://titer.smitpatel.net/",
        "chatgpt-mcp-guide" => "https://developers.openai.com/plugins/deploy/connect-chatgpt",
        "ollama-setup" => "https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features",
        "openai-api-key" => "https://platform.openai.com/api-keys",
        "anthropic-api-key" => "https://platform.claude.com/settings/keys",
        "gemini-api-key" => "https://aistudio.google.com/api-keys",
        "muse-api-key" => "https://dev.meta.ai/",
        "openrouter-api-key" => "https://openrouter.ai/keys",
        "deepseek-api-key" => "https://platform.deepseek.com/api_keys",
        "qwen-api-key" => "https://bailian.console.aliyun.com/?tab=model#/api-key",
        "kimi-api-key" => "https://platform.moonshot.ai/console/api-keys",
        "glm-api-key" => "https://z.ai/manage-apikey/apikey-list",
        // Seq 279: macOS-only (TCC recourse) — nothing to open elsewhere.
        "macos-privacy-files-and-folders" => return,
        _ => return,
    };
    // B-24: Windows has no `xdg-open` — `explorer` (the same opener
    // `open_file` uses there) takes the URL as one argv element.
    #[cfg(target_os = "windows")]
    let spawned = std::process::Command::new("explorer").arg(url).spawn();
    #[cfg(not(target_os = "windows"))]
    let spawned = std::process::Command::new("xdg-open").arg(url).spawn();
    if let Ok(child) = spawned {
        reap_detached(child);
    }
}

/// Linux: the support mailbox (seq 453) — same fixed `mailto:` as macOS.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn open_support_email() {
    let url = format!("mailto:smit@muse.ai?subject=Titer%20{}%20support", env!("CARGO_PKG_VERSION"));
    // B-24: `explorer` on Windows (no `xdg-open` there), as in `open_link`.
    #[cfg(target_os = "windows")]
    let spawned = std::process::Command::new("explorer").arg(url).spawn();
    #[cfg(not(target_os = "windows"))]
    let spawned = std::process::Command::new("xdg-open").arg(url).spawn();
    if let Ok(child) = spawned {
        reap_detached(child);
    }
}

/// Linux: the same file opener as on macOS, via xdg-open (Windows:
/// `explorer`, which takes the path as one argv element — no shell, so
/// `& | ^ %VAR%` in a filename are literal, unlike the old `cmd /C start`,
/// which ran the path through cmd.exe; BUG-REPORT #98).
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn open_file(path: String) -> Result<(), String> {
    check_openable_file(&path)?;
    #[cfg(target_os = "windows")]
    let spawned = std::process::Command::new("explorer").arg(&path).spawn();
    // "--" keeps a relative path starting with "-" from being read as an
    // `xdg-open` flag (BUG-REPORT #98).
    #[cfg(not(target_os = "windows"))]
    let spawned = std::process::Command::new("xdg-open").arg("--").arg(&path).spawn();
    let child = spawned.map_err(|e| e.to_string())?;
    reap_detached(child);
    Ok(())
}

/// Linux: no spinning wheel; the page never shows one here.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn set_spinner(_window: WebviewWindow, _at: Option<(f64, f64)>) {}

// ── R engine ─────────────────────────────────────────────────────────────

/// An R result: a named numeric vector (non-finite values as null), or R's error.
type RResult = Result<HashMap<String, Option<f64>>, String>;

/// The app's one R engine runs in the hidden "engine" window (src/engine.ts).
/// Project windows send it R code (`eval_r`); each request waits here, by id, for
/// the engine's `r_result`. A request made before the engine listens, or lost when
/// its page reloads (Tauri reloads a page whose process macOS ended), is sent
/// again when the engine says it is ready.
#[derive(Default)]
struct REngine(Mutex<Requests>);

impl REngine {
    fn lock(&self) -> std::sync::MutexGuard<'_, Requests> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

#[derive(Default)]
struct Requests {
    ready: bool,
    next_id: u64,
    /// Waiting requests, by id: the R code, the label of the window that
    /// asked for it, and the sender its `eval_r` waits on. The owner is
    /// what lets a cancel drop only the cancelling window's requests
    /// (FL-F14) instead of every window's.
    waiting: HashMap<u64, (String, String, Sender<RResult>)>,
    /// Ids already sent to the current engine incarnation: a request
    /// emitted directly by `eval_r` (or re-sent by `r_ready`) is in here
    /// until its result arrives (`r_result`) or it is dropped
    /// (`cancel_r`), so a second `r_ready` for the same incarnation never
    /// sends it again (CC-m6). `r_starting` clears it: a new engine page
    /// has none of these evaluations, so every waiting request must be
    /// sent to it again.
    sent: HashSet<u64>,
}

impl Requests {
    /// The engine window (re)started and is about to listen for requests:
    /// it is not ready for direct sends until it says so (`r_ready`), and
    /// a new page has none of the current incarnation's evaluations, so
    /// every waiting request must be sent to it again (CC-m6).
    fn mark_starting(&mut self) {
        self.ready = false;
        self.sent.clear();
    }

    /// The waiting requests `r_ready` must (re-)send to the engine, in
    /// arrival (id) order. Marks them sent, so a second `r_ready` for the
    /// same incarnation re-sends nothing — an evaluation already running
    /// in the engine is never started a second time (CC-m6). A request
    /// sent directly by `eval_r` is already in `sent`, so it is skipped
    /// here.
    fn take_unsent(&mut self) -> Vec<(u64, String)> {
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
        ids.into_iter().map(|id| (id, self.waiting[&id].0.clone())).collect()
    }
}

#[tauri::command]
async fn eval_r(app: AppHandle, window: WebviewWindow, engine: State<'_, REngine>, code: String) -> RResult {
    let (sender, mut receiver) = channel(1);
    {
        let mut requests = engine.lock();
        requests.next_id += 1;
        let id = requests.next_id;
        if requests.ready {
            if let Err(e) = app.emit_to("engine", "r-eval", (id, &code)) {
                eprintln!("titer: failed to emit r-eval: {e}");
            }
            requests.sent.insert(id);
        }
        requests.waiting.insert(id, (code, window.label().to_string(), sender));
    }
    receiver.recv().await.unwrap_or_else(|| Err("R stopped unexpectedly.".into()))
}

#[tauri::command]
fn r_result(window: WebviewWindow, engine: State<REngine>, id: u64, values: Option<HashMap<String, Option<f64>>>, error: Option<String>) {
    // B-10: only the engine window may deliver a result — a project window
    // guessing a sequential id must not feed fabricated values to another
    // window's waiting `eval_r` (same caller check as `cancel_r`).
    if window.label() != "engine" {
        return;
    }
    let mut requests = engine.lock();
    if let Some((_, _, sender)) = requests.waiting.remove(&id) {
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
fn cancel_r(app: AppHandle, window: WebviewWindow, engine: State<'_, REngine>) {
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
            eprintln!("titer: failed to emit r-interrupt: {e}");
        }
        return;
    }
    let dropped: Vec<u64> = {
        let mut requests = engine.lock();
        let mut dropped = Vec::new();
        requests.waiting.retain(|id, (_, owner, _)| {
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
            eprintln!("titer: failed to emit r-cancel: {e}");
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
fn r_starting(window: WebviewWindow, engine: State<REngine>) {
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
fn r_ready(app: AppHandle, window: WebviewWindow, engine: State<REngine>) {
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
        eprintln!("titer: failed to emit r-reset: {e}");
    }
    // Only the requests this engine incarnation has never seen: one
    // already sent directly by `eval_r` and executing in the engine is
    // not sent again (CC-m6) — a second `r_ready` for the same
    // incarnation re-sends nothing.
    for (id, code) in requests.take_unsent() {
        if let Err(e) = app.emit_to("engine", "r-eval", (id, &code)) {
            eprintln!("titer: failed to emit r-eval on r_ready: {e}");
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_cli::init())
        .plugin(
            // All project windows share one remembered frame, which the first one opens in.
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["engine"])
                .map_label(|label| if is_project(label) { "project" } else { label })
                .build(),
        )
        .manage(Projects::default())
        .manage(REngine::default())
        .manage(cloud::MockProvider::new())
        .manage(flow_store::FlowStore::default())
        .manage(mcp::McpState::default())
        .manage(terminal::TerminalState::default())
        .setup(|app| {
            // The `titer` command tool (2.0.22): `--help` / `--version`
            // print and exit, `convert` / `export` run headless — all
            // before any window opens. A CLI exit returns here, so no
            // session restore or MCP autostart ever runs for it; a GUI
            // launch carries the validated files to open below.
            let cli_files = match cli::handle_cli(app.handle()) {
                cli::CliDecision::Exit => return Ok(()),
                cli::CliDecision::Launch(files) => files,
            };
            // Plane #677 (2.0.32): a GUI launch without a GUI session —
            // the SSH-launched case — can never show a window (its
            // NSWindows never register with the window server), so fail
            // loudly here instead of running windowless. Runs after the
            // CLI dispatch, so headless `convert` / `export` / `--version`
            // over SSH keep working; exits 3 with guidance, before any
            // window opens or session restores.
            if let session_gate::SessionGate::NoGui = session_gate::check_gui_session() {
                eprintln!("{}", session_gate::NO_GUI_SESSION_MESSAGE);
                app.handle().exit(3);
                return Ok(());
            }
            // Opt-in anonymous error logging (seq 452): Rust panics are
            // appended to the local error log — local only, never sent
            // from the hook; the next launch's flush sends them if the
            // user opted in to error-report sharing. The default hook
            // still runs, so panics keep printing to stderr.
            if let Ok(error_log_dir) = app.handle().path().app_data_dir().map(|d| d.join("mcp")) {
                let prev_hook = std::panic::take_hook();
                std::panic::set_hook(Box::new(move |info| {
                    mcp::record_rust_panic(&error_log_dir, info);
                    prev_hook(info);
                }));
            }
            ask_before_quitting(app.handle());
            show_menu_pictures();
            open_cli_files(app.handle(), cli_files);
            restore_session(app.handle());
            // MCP autostart: if the user previously opted in (persisted
            // `mcp-opt-in.json` in <app_data>/mcp), start the local AI
            // server so Antigravity can connect shortly after launch with
            // no toggle-flip. Fresh installs and users who never opted in
            // start with the server off (see mcp::mcp_autostart_if_opted_in).
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                mcp::mcp_autostart_if_opted_in(app_handle).await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            take_opening,
            take_new_project_window,
            set_document,
            open_projects,
            first_launch_check,
            open_sample,
            new_project,
            choose_project,
            choose_prism_file,
            choose_data_file,
            choose_method_file,
            choose_merge_file,
            cancel_quit,
            close_all,
            quit_app,
            updater::fetch_channel_manifest,
            updater::download_update,
            updater::apply_update,
            read_text,
            read_prism_text,
            read_prism_bytes,
            read_data_text,
            read_data_bytes,
            write_file,
            move_file,
            list_template_files,
            get_app_temp_dir,
            send_to_keynote,
            send_images_to_keynote,
            copy_png_to_clipboard,
            copy_pdf_to_clipboard,
            copy_table_to_clipboard,
            read_clipboard_formats,
            read_my_palettes,
            write_my_palettes,
            backup_write,
            backup_list,
            backup_status,
            backup_read,
            backup_delete,
            set_recent_documents,
            accent_color,
            clipboard_text,
            open_link,
            open_support_email,
            open_file,
            set_spinner,
            open_url,
            cloud_status,
            cloud_set_box_prefer_byo,
            cloud_save_box_credentials,
            cloud_connect_box,
            cloud_disconnect,
            cloud_list,
            cloud_download,
            cloud_read_cache,
            cloud_upload,
            cloud_upload_new,
            cloud_create_folder,
            cloud_move,
            cloud_metadata,
            cloud_revisions,
            cloud_mock_set_offline,
            cloud_mock_reset,
            cloud::plugin_secure_get,
            cloud::plugin_secure_set,
            cloud::plugin_secure_delete,
            eval_r,
            r_result,
            r_ready,
            r_starting,
            cancel_r,
            mcp::mcp_status,
            mcp::mcp_set_enabled,
            mcp::mcp_connect_antigravity,
            mcp::mcp_open_antigravity,
            mcp::mcp_connect_chatgpt,
            mcp::mcp_open_chatgpt,
            mcp::mcp_token,
            mcp::mcp_regenerate_token,
            mcp::mcp_claude_code_command,
            mcp::mcp_activity,
            mcp::mcp_feedback,
            mcp::mcp_feedback_consent,
            mcp::mcp_set_feedback_consent,
            mcp::mcp_send_feedback,
            mcp::mcp_send_saved_feedback,
            mcp::mcp_log_error,
            mcp::mcp_flush_error_log,
            mcp::mcp_error_log,
            mcp::mcp_error_log_consent,
            mcp::mcp_set_error_log_consent,
            mcp::mcp_allowlist,
            mcp::mcp_set_allowlist,
            mcp::mcp_publish_snapshot,
            mcp::mcp_publish_result,
            mcp::mcp_take_jobs,
            mcp::mcp_complete_job,
            ai::ai_status,
            ai::ai_list_models,
            ai::ai_model_capabilities,
            ai::ai_connect_hosted,
            ai::ai_disconnect_hosted,
            ai::ai_restore_hosted,
            ai::ai_set_hosted_consent,
            ai::ai_set_hosted_model,
            ai::ai_chat_start,
            ai::ai_chat_stop,
            ai::ai_chat_tool_confirm,
            ai_chat_threads::ai_chat_list_threads,
            ai_chat_threads::ai_chat_save_thread,
            ai_chat_threads::ai_chat_delete_thread,
            terminal::terminal_spawn,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_kill,
            terminal::terminal_status,
            ai_chat_tools::ai_chat_tools_settings,
            ai_chat_tools::ai_chat_tools_set_groups,
            flow_store::flow_load_sample,
            flow_store::flow_load_sample_file,
            flow_store::flow_get_column,
            flow_store::flow_get_base_column,
            flow_store::flow_list_samples,
            flow_store::flow_unload_sample,
            flow_store::flow_sample_stats,
            flow_store::flow_store_status,
            flow_store::flow_apply_compensation,
            flow_store::flow_get_compensation,
            flow_store::flow_clear_compensation,
            flow::flow_import_fcs,
            flow_transform::flow_apply_transform,
            flow_gating::flow_evaluate_gates,
            flow_export::flow_export_fcs
        ])
        .build(tauri::generate_context!())
        .expect("failed to start Titer")
        .run(|app, event| match event {
            // Files opened from the Finder: a double-click, Open With, a drop on the Dock icon.
            // macOS only: these RunEvent variants don't exist on Linux.
            #[cfg(target_os = "macos")]
            RunEvent::Opened { urls } => {
                let app = app.clone();
                let paths: Vec<_> = urls.iter().filter_map(|url| url.to_file_path().ok()).collect();
                tauri::async_runtime::spawn(async move {
                    for path in paths {
                        let into = front_window(&app).map(|w| w.label().to_string());
                        let path = path.to_string_lossy().into_owned();
                        let _ = open(&app, into, opening_for(&path));
                    }
                });
            }
            RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } if is_project(&label) => {
                ai::forget_window(&label);
                let state = app.state::<Projects>();
                let mut projects = state.lock();
                projects.documents.remove(&label);
                projects.openings.remove(&label);
                projects.new_project_windows.remove(&label);
                let quitting = projects.quitting;
                let closing_all = projects.closing_all;
                // Only the window the quit sequence asked to close advances
                // it; a window the user closed by hand meanwhile leaves the
                // sequence waiting on its own window's answer. The same
                // rule holds for a close-all (seq 235).
                let advance = quitting && projects.quit_closing.as_deref() == Some(label.as_str());
                let advance_all = closing_all && projects.close_all_closing.as_deref() == Some(label.as_str());
                if advance {
                    projects.quit_closing = None;
                }
                if advance_all {
                    projects.close_all_closing = None;
                }
                drop(projects);
                // BUG-22: the MCP snapshot registry is Rust-side state too —
                // drop the destroyed window's snapshot here, where the
                // window's death is certain. The frontend's `closed: true`
                // publish never runs when a webview is destroyed (no React
                // unmount), so without this the snapshot leaked and
                // `titer_list_projects` listed dead projects for ever.
                app.state::<mcp::McpState>().drop_window(&label);
                if !app.webview_windows().keys().any(|l| is_project(l) && *l != label) {
                    if quitting {
                        app.exit(0);
                    } else {
                        // The last window of a close-all is gone: the
                        // sequence ends (Titer stays open, unlike a quit).
                        if closing_all {
                            app.state::<Projects>().lock().closing_all = false;
                        }
                        // Titer stays open: the engine window sets the menu bar for no window.
                        if let Err(e) = app.emit_to("engine", "no-windows", ()) {
                            eprintln!("titer: failed to emit no-windows: {e}");
                        }
                    }
                } else if advance {
                    // The quit's current window is gone: ask the next one.
                    // (close_next_project_window re-checks `quitting`, so a
                    // cancel that landed meanwhile stops the sequence.)
                    let _ = close_next_project_window(app);
                } else if advance_all {
                    // The close-all's current window is gone: ask the next one.
                    // (close_next_for_close_all re-checks `closing_all`, so a
                    // cancel that landed meanwhile stops the sequence.)
                    let _ = close_next_for_close_all(app);
                }
            }
            // A click on the Dock icon while no window is open: a new project.
            // macOS only: this RunEvent variant doesn't exist on Linux.
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { has_visible_windows: false, .. } => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = new_window(&app, None);
                });
            }
            _ => {}
        });
}

// ── Tests ────────────────────────────────────────────────────────────────
// Linux-first: these run under `cargo test` on the Hatch Linux VM (no Mac
// needed). They cover the Prism import gate the GUI picker feeds.
#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn fixture(name: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("tests").join("testdata").join(name)
    }

    #[test]
    fn read_prism_text_reads_a_pzfx_fixture() {
        let path = fixture("column.pzfx");
        let text = read_text_with_bom(path.to_string_lossy().into_owned(), &["pzfx"]).expect("column.pzfx should read");
        assert!(text.contains("GraphPadPrismFile"), "fixture should be a Prism file");
        assert!(text.contains("Data 1"), "fixture should contain the Data 1 table");
    }

    #[test]
    fn read_prism_text_rejects_other_extensions() {
        for bad in ["column.txt", "column.hlx", "column.pzfx.bak", "column"] {
            let err = read_text_with_bom(fixture(bad).to_string_lossy().into_owned(), &["pzfx"])
                .expect_err(&format!("{bad} should be rejected"));
            assert!(err.contains("can't access"), "error should name the refusal: {err}");
        }
    }

    #[test]
    fn read_prism_text_accepts_uppercase_pzfx() {
        // check_extension lowercases, so .PZFX is a Prism file too.
        assert!(check_extension("/tmp/x.PZFX", &["pzfx"]).is_ok());
    }

    #[test]
    fn write_file_accepts_every_export_format() {
        // titer_export_table_data advertises csv/xlsx/txt/xml (mcp.rs) and the
        // graph/figure/office exports write png/svg/pdf/docx/pptx — the
        // write gate must accept all of them (v1.6 BUG D: xlsx was missing
        // from the inline list, so every xlsx export failed at the gate).
        for ext in ["csv", "xlsx", "txt", "xml", "png", "svg", "pdf", "docx", "pptx", "hlx", "pzfx"] {
            assert!(
                check_extension(&format!("/tmp/x.{ext}"), WRITE_FILE_EXTENSIONS).is_ok(),
                "{ext} should be writable"
            );
        }
        assert!(check_extension("/tmp/x.exe", WRITE_FILE_EXTENSIONS).is_err());
    }

    #[test]
    fn read_prism_text_reports_a_missing_file() {
        let err = read_text_with_bom(fixture("no-such-file.pzfx").to_string_lossy().into_owned(), &["pzfx"])
            .expect_err("missing file should error");
        assert!(!err.contains("can't access"), "missing file is an I/O error, not a refusal: {err}");
    }

    // ── FF-F11: a non-UTF-8 / BOM `.hlx` is not "gone" ───────────────────
    // A file that exists but can't be read as UTF-8 must report a read
    // error, never the missing-file error — the page tells a missing file
    // from an unreadable one by the error's prefix, and only a missing file
    // leaves Open Recent. A UTF-8 BOM is stripped before parsing, so a
    // BOM `.hlx` opens instead of failing as "damaged".
    #[test]
    fn read_text_strips_bom() {
        let text = read_text_with_bom(fixture("bom.hlx").to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"]).expect("bom.hlx should read");
        assert!(!text.starts_with('\u{feff}'), "BOM should be stripped: {text:?}");
        assert!(text.starts_with('{'), "text should start at the JSON: {text:?}");
    }

    #[test]
    fn read_text_distinguishes_missing_from_unreadable() {
        let missing = read_text_with_bom(fixture("no-such-file.hlx").to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
            .expect_err("missing file should error");
        assert!(missing.starts_with("not found:"), "missing file must say so: {missing}");
        let unreadable = read_text_with_bom(fixture("latin1.hlx").to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
            .expect_err("non-UTF-8 file should error");
        assert!(!unreadable.starts_with("not found:"), "unreadable file is not missing: {unreadable}");
        assert!(unreadable.contains("UTF-8"), "unreadable file must say it isn't UTF-8: {unreadable}");
    }

    #[test]
    fn read_text_marks_a_prism_container_template() {
        // Seq 702: synthetic Prism-container bytes (ZIP magic + filler;
        // no Prism-authored .pzt fixture exists yet, seq 701) under a
        // .pzt/.pzm name are marked for the page's clear message, while
        // the same bytes as .hlx and a Titer JSON .pzt are untouched.
        let dir = move_scratch_dir("prism-template");
        let zip = b"PK\x03\x04\x14\x00\x06\x00\x08\x00".to_vec();
        for name in ["prism.pzt", "prism.pzm"] {
            let path = dir.join(name);
            fs::write(&path, &zip).expect("fixture write");
            let err = read_text_with_bom(path.to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
                .expect_err("a Prism container must not read as text");
            assert!(err.starts_with("prism-template:"), "{name} must be marked: {err}");
        }
        let hlx = dir.join("prism.hlx");
        fs::write(&hlx, &zip).expect("fixture write");
        let err = read_text_with_bom(hlx.to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"])
            .expect_err("binary .hlx must not read as text");
        assert!(err.contains("UTF-8"), "a binary .hlx keeps the generic refusal: {err}");
        let own = dir.join("titer.pzt");
        fs::write(&own, br#"{"app":"titer","project":{}}"#).expect("fixture write");
        assert!(
            read_text_with_bom(own.to_string_lossy().into_owned(), &["hlx", "pzt", "pzm"]).is_ok(),
            "Titer's own .pzt envelope reads as before"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    // ── B-22/B-45/B-46 ───────────────────────────────────────────────
    #[test]
    fn decode_data_bytes_falls_back_to_windows_1252_and_utf16() {
        // Windows-1252: µ (0xB5), é (0xE9), ° (0xB0), € (0x80).
        assert_eq!(decode_data_bytes(b"a\xb5b\xe9 \xb0 \x80".to_vec()), "aµb\u{e9} \u{b0} \u{20ac}");
        // UTF-16LE with BOM.
        let le: Vec<u8> = "a,b\n1,2".encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
        let mut with_bom = vec![0xff, 0xfe];
        with_bom.extend(le);
        assert_eq!(decode_data_bytes(with_bom), "a,b\n1,2");
        // UTF-16BE with BOM.
        let be: Vec<u8> = "x\ty".encode_utf16().flat_map(|u| u.to_be_bytes()).collect();
        let mut with_bom_be = vec![0xfe, 0xff];
        with_bom_be.extend(be);
        assert_eq!(decode_data_bytes(with_bom_be), "x\ty");
        // BOM-less UTF-16 with a character above U+00FF (sweep 105):
        // the € high byte is not NUL, so the old all-pairs gate
        // misrouted this to windows-1252.
        let le_nobom: Vec<u8> = "a€b".encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
        assert_eq!(decode_data_bytes(le_nobom), "a€b");
        let be_nobom: Vec<u8> = "a€b".encode_utf16().flat_map(|u| u.to_be_bytes()).collect();
        assert_eq!(decode_data_bytes(be_nobom), "a€b");
        // Valid UTF-8 (with BOM) is unchanged apart from the BOM strip.
        assert_eq!(decode_data_bytes("\u{feff}héllobackend".as_bytes().to_vec()), "héllobackend");
    }

    #[test]
    fn session_paths_round_trip_newlines_and_read_the_old_format() {
        let paths = vec![
            "/tmp/with\nnewline.hlx".to_string(),
            "/tmp/with:colon.hlx".to_string(),
            "C:\\data\\plain.hlx".to_string(),
        ];
        assert_eq!(session_paths(&encode_session_paths(&paths)), paths);
        // Pre-B-45 files were one path per line.
        assert_eq!(
            session_paths("/tmp/a.hlx\n/tmp/b.hlx"),
            vec!["/tmp/a.hlx".to_string(), "/tmp/b.hlx".to_string()]
        );
        assert!(session_paths("").is_empty());
    }

    // ── B-45/F4: a corrupt length landing mid-UTF-8-char is malformed ──
    // `decode_session_paths` must return None, not panic, when the length
    // lands inside a multi-byte char — its doc promises None for
    // malformed input. "1:é.hlx": the length says 1 byte, so the slice
    // would end after the first byte of 'é' (0xC3), mid-char.
    #[test]
    fn decode_session_paths_returns_none_for_a_length_landing_mid_char() {
        assert_eq!(decode_session_paths("1:é.hlx"), None);
        // A corrupt length past the end is malformed too, not a panic.
        assert_eq!(decode_session_paths("99:é.hlx"), None);
        // And a valid multi-byte path still round-trips.
        let paths = vec!["/tmp/é.hlx".to_string(), "/tmp/plain.hlx".to_string()];
        assert_eq!(decode_session_paths(&encode_session_paths(&paths)), Some(paths));
    }

    #[test]
    fn canonical_checked_path_refuses_a_csv_link_to_another_extension() {
        let dir = move_scratch_dir("canonical-checked");
        let target = dir.join("secret.command");
        fs::write(&target, b"x").expect("fixture");
        let link = dir.join("data.csv");
        std::os::unix::fs::symlink(&target, &link).expect("symlink");
        let err = canonical_checked_path(&link.to_string_lossy(), &["csv", "txt"])
            .expect_err("a .csv link to a .command must be refused");
        assert!(err.contains("can't access"), "{err}");
        // A link whose target keeps an allowed extension passes.
        let good_target = dir.join("real.csv");
        fs::write(&good_target, b"a,b").expect("fixture");
        let good_link = dir.join("link.csv");
        std::os::unix::fs::symlink(&good_target, &good_link).expect("symlink");
        assert!(canonical_checked_path(&good_link.to_string_lossy(), &["csv"]).is_ok());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn project_path_key_matches_symlink_and_case_variant() {
        let dir = move_scratch_dir("path-key");
        let target = dir.join("Results.HLX");
        fs::write(&target, b"{}").expect("fixture");
        let link = dir.join("link.hlx");
        std::os::unix::fs::symlink(&target, &link).expect("symlink");
        assert_eq!(project_path_key(&link.to_string_lossy()), project_path_key(&target.to_string_lossy()));
        let _ = fs::remove_dir_all(&dir);
    }

    // Sweep 105: on a case-sensitive filesystem (Linux) two files that
    // differ only by case are distinct projects — the key must not fold
    // them together. (On macOS/Windows the fold is correct and this
    // spelling pair is one file, so the test is Linux-only.)
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    #[test]
    fn project_path_key_keeps_case_variants_distinct_on_linux() {
        let dir = move_scratch_dir("path-key-case");
        let upper = dir.join("Results.HLX");
        let lower = dir.join("results.hlx");
        fs::write(&upper, b"{}").expect("fixture");
        fs::write(&lower, b"{}").expect("fixture");
        assert_ne!(
            project_path_key(&upper.to_string_lossy()),
            project_path_key(&lower.to_string_lossy())
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_prism_text_strips_bom() {
        let text = read_text_with_bom(fixture("bom.pzfx").to_string_lossy().into_owned(), &["pzfx"])
            .expect("bom.pzfx should read");
        assert!(!text.starts_with('\u{feff}'), "BOM should be stripped: {text:?}");
        assert!(text.starts_with("<?xml"), "text should start at the XML: {text:?}");
    }

    // ── seq 248: the async file-IO commands (off the main thread) ───────
    // `read_prism_bytes` is an async command whose blocking read runs on a
    // blocking-pool thread, so a TCC-blocked `open()` parks that thread,
    // never the main thread. This pins the async path itself (not just the
    // sync helper above): a real `.prism` fixture must come back as
    // base64 that decodes to the ZIP magic.
    #[tokio::test]
    async fn read_prism_bytes_async_reads_a_prism_fixture() {
        let path = fixture("prism").join("prism2R-demo_dataset.prism");
        let base64 = read_prism_bytes(path.to_string_lossy().into_owned()).await.expect("fixture should read");
        let bytes = BASE64.decode(base64).expect("command returns base64");
        assert!(bytes.starts_with(b"PK"), "a .prism file is a ZIP: {bytes:?}");
        assert!(!bytes.is_empty(), "fixture should have content");
    }

    // seq 218: the same async path for a `.pzf` fixture — base64 that
    // decodes to the legacy binary magic, and a `.pzfx` path is refused
    // (binary reader only: `.pzfx` goes through `read_prism_text`).
    #[tokio::test]
    async fn read_prism_bytes_async_reads_a_pzf_fixture() {
        let path = fixture("aggregates-size.pzf");
        let base64 = read_prism_bytes(path.to_string_lossy().into_owned()).await.expect("fixture should read");
        let bytes = BASE64.decode(base64).expect("command returns base64");
        assert!(bytes.starts_with(b"PCFFGRA4"), "a .pzf file starts with its magic: {bytes:?}");
        assert!(!bytes.is_empty(), "fixture should have content");
        let err = read_prism_bytes(fixture("column.pzfx").to_string_lossy().into_owned())
            .await
            .expect_err(".pzfx is not a bytes format");
        assert!(err.contains("can't access"), "{err}");
    }

    // ── B-61/F2: the read-stage cap refuses oversized files at stat ────
    // A sparse file reports its logical size in metadata without the
    // bytes existing on disk, so the oversize refusal is exercised
    // without writing 64 MiB.
    fn sparse_file(dir: &Path, name: &str, len: u64) -> PathBuf {
        let path = dir.join(name);
        let file = fs::File::create(&path).expect("sparse fixture");
        file.set_len(len).expect("sparse fixture size");
        path
    }

    #[test]
    fn read_capped_bytes_refuses_oversize_and_accepts_under_cap() {
        let dir = move_scratch_dir("read-cap");
        let big = sparse_file(&dir, "big.csv", MAX_READ_BYTES + 1);
        let err = read_capped_bytes(&big, "big.csv").expect_err("over-cap file must be refused");
        assert!(err.contains("too large"), "refusal must say so: {err}");
        let at_cap = sparse_file(&dir, "at-cap.csv", MAX_READ_BYTES);
        assert!(read_capped_bytes(&at_cap, "at-cap.csv").is_ok(), "exactly at the cap reads");
        let small = dir.join("small.csv");
        fs::write(&small, b"a,b\n1,2").expect("fixture");
        assert_eq!(read_capped_bytes(&small, "small.csv").expect("small file reads"), b"a,b\n1,2");
        let missing = dir.join("no-such.csv");
        let err = read_capped_bytes(&missing, "no-such.csv").expect_err("missing file errors");
        assert!(err.starts_with("not found:"), "missing file must say so: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_file_text_refuses_an_oversize_csv() {
        let dir = move_scratch_dir("read-cap-text");
        let big = sparse_file(&dir, "big.csv", MAX_READ_BYTES + 1);
        let err = read_data_text_with_bom(big.to_string_lossy().into_owned(), &["csv", "tsv", "txt", "dat", "prn"])
            .expect_err("over-cap .csv must be refused before reading");
        assert!(err.contains("too large"), "refusal must say so: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn read_prism_bytes_refuses_an_oversize_prism() {
        let dir = move_scratch_dir("read-cap-prism");
        let big = sparse_file(&dir, "big.prism", MAX_READ_BYTES + 1);
        let err = read_prism_bytes(big.to_string_lossy().into_owned())
            .await
            .expect_err("over-cap .prism must be refused before reading");
        assert!(err.contains("too large"), "refusal must say so: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn read_data_bytes_refuses_an_oversize_xlsx() {
        let dir = move_scratch_dir("read-cap-xlsx");
        let big = sparse_file(&dir, "big.xlsx", MAX_READ_BYTES + 1);
        let err = read_data_bytes(big.to_string_lossy().into_owned())
            .await
            .expect_err("over-cap .xlsx must be refused before reading");
        assert!(err.contains("too large"), "refusal must say so: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    // ── CC-m6: r_ready must not re-send an in-flight evaluation ──────────
    // `r_ready` used to re-emit EVERY waiting request, including ones
    // `eval_r` had already sent directly and the engine was executing —
    // a second `r_ready` for the same engine incarnation ran the same R
    // code twice. `take_unsent` is the re-send set: only requests this
    // incarnation never saw.
    fn waiting_requests(ids: &[u64]) -> Requests {
        let mut requests = Requests::default();
        for id in ids {
            let (sender, _receiver) = channel(1);
            requests.waiting.insert(*id, (format!("code{id}"), "project".to_string(), sender));
        }
        requests
    }

    #[test]
    fn r_ready_resends_only_requests_never_sent() {
        let mut requests = waiting_requests(&[1, 2, 3]);
        // Id 1 was emitted directly by eval_r (ready was true) and is
        // executing in the engine; 2 and 3 only queued while not ready.
        requests.sent.insert(1);
        let resent = requests.take_unsent();
        assert_eq!(
            resent,
            vec![(2, "code2".to_string()), (3, "code3".to_string())],
            "an in-flight request must not be re-sent: {resent:?}"
        );
        // A second r_ready for the same incarnation re-sends nothing.
        assert!(requests.take_unsent().is_empty(), "second r_ready must re-send nothing");
    }

    #[test]
    fn r_starting_clears_sent_so_a_restart_resends_everything() {
        let mut requests = waiting_requests(&[1, 2]);
        // Both were sent to the old engine incarnation; the new page has
        // none of these evaluations, so both must be sent again.
        requests.sent.insert(1);
        requests.sent.insert(2);
        requests.mark_starting();
        assert_eq!(requests.take_unsent().len(), 2, "a restart must re-send every waiting request");
    }

    // ── Q-77: files passed on the command line ───────────────────────────
    // The hand-rolled parser is gone (2.0.22: the CLI plugin owns argv
    // now) — its coverage lives in cli.rs: validate_open_path accepts
    // .hlx/.pzt (any case), canonicalizes, and errors on a missing file
    // or a wrong extension instead of silently skipping it.

    // seq 297: File ▸ Rename… / Move To… — the shell's move_file: the file
    // lands at the new path with its bytes intact, the old path is gone, a
    // collision is an error that leaves both files untouched, and a missing
    // source or a changed extension is refused outright.
    fn move_scratch_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("titer-move-test-{}-{tag}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch dir");
        dir
    }

    #[test]
    fn move_file_renames_and_moves_with_content_intact() {
        let dir = move_scratch_dir("rename");
        let from = dir.join("Dose Response.hlx");
        fs::write(&from, b"{\"project\":true}").expect("fixture");
        let to = dir.join("Dose Response 2.hlx");
        move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy()).expect("rename should work");
        assert!(!from.exists(), "the old path must be gone");
        assert_eq!(fs::read(&to).expect("moved file"), b"{\"project\":true}", "content must survive the move");
        let other = dir.join("Archive");
        fs::create_dir_all(&other).expect("folder");
        let moved = other.join("Dose Response 2.hlx");
        move_file_blocking(&to.to_string_lossy(), &moved.to_string_lossy()).expect("move should work");
        assert!(!to.exists(), "the old path must be gone after a move");
        assert_eq!(fs::read(&moved).expect("moved file"), b"{\"project\":true}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn move_file_collision_leaves_both_files_untouched() {
        let dir = move_scratch_dir("collision");
        let from = dir.join("Dose Response.hlx");
        let to = dir.join("Dose Response 2.hlx");
        fs::write(&from, b"mine").expect("fixture");
        fs::write(&to, b"theirs").expect("fixture");
        let err = move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy())
            .expect_err("a collision must be an error, never an overwrite");
        assert!(err.contains("already exists"), "the error should say the name is taken: {err}");
        assert_eq!(fs::read(&from).expect("source"), b"mine", "the source must be untouched");
        assert_eq!(fs::read(&to).expect("destination"), b"theirs", "the destination must be untouched");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn move_file_refuses_a_missing_source_and_a_changed_extension() {
        let dir = move_scratch_dir("refusals");
        let missing = dir.join("Gone.hlx");
        let err = move_file_blocking(
            &missing.to_string_lossy(),
            &dir.join("Gone 2.hlx").to_string_lossy(),
        )
        .expect_err("a missing source must be an error");
        assert!(err.contains("couldn't be found"), "the error should say the file is gone: {err}");
        let from = dir.join("Dose Response.hlx");
        fs::write(&from, b"mine").expect("fixture");
        let err = move_file_blocking(
            &from.to_string_lossy(),
            &dir.join("Dose Response.prism").to_string_lossy(),
        )
        .expect_err("a changed extension must be an error");
        assert!(err.contains("extension"), "the error should say the extension stays: {err}");
        assert!(from.exists(), "a refused move leaves the source alone");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn move_file_refuses_an_ungated_extension() {
        // BUG-REPORT Round 2 Issue 1: move_file checked only extension
        // equality and never called the check_extension gate its sibling
        // commands use — a compromised page could move any file on disk.
        let dir = move_scratch_dir("gate");
        let from = dir.join("Setup.exe");
        fs::write(&from, b"mine").expect("fixture");
        let err = move_file_blocking(&from.to_string_lossy(), &dir.join("Setup 2.exe").to_string_lossy())
            .expect_err("an ungated extension must be refused");
        assert!(err.contains("can't access"), "the error should name the refusal: {err}");
        assert!(from.exists(), "a refused move leaves the source alone");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn move_file_allows_an_extension_case_change() {
        // The extension check is case-insensitive, like check_extension:
        // `Data.HLX` → `Data.hlx` keeps the format, it only changes the
        // case — the old byte-exact comparison refused it.
        let dir = move_scratch_dir("case");
        let from = dir.join("Data.HLX");
        fs::write(&from, b"mine").expect("fixture");
        let to = dir.join("Data.hlx");
        move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy()).expect("case change should work");
        let names: Vec<_> = fs::read_dir(&dir)
            .expect("list renamed file")
            .map(|entry| entry.expect("directory entry").file_name())
            .collect();
        assert_eq!(names, [to.file_name().expect("destination name")]);
        assert_eq!(fs::read(&to).expect("moved file"), b"mine", "content must survive the move");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn move_file_allows_a_non_ascii_case_only_rename() {
        // `is_case_only_rename` used `eq_ignore_ascii_case`, which is
        // ASCII-only: on a case-insensitive volume (APFS) `café.hlx` →
        // `CAFÉ.hlx` was rejected as a collision ("already exists").
        // Unicode folding (`to_lowercase`) recognises the pair as a
        // case-only rename. On Linux this passes trivially — the
        // destination does not exist there, so the move never reaches
        // `is_case_only_rename` — and the macOS gate is the
        // discriminating run for it.
        let dir = move_scratch_dir("non-ascii-case");
        let from = dir.join("café.hlx");
        fs::write(&from, b"mine").expect("fixture");
        let to = dir.join("CAFÉ.hlx");
        move_file_blocking(&from.to_string_lossy(), &to.to_string_lossy()).expect("non-ASCII case change should work");
        let names: Vec<_> = fs::read_dir(&dir)
            .expect("list renamed file")
            .map(|entry| entry.expect("directory entry").file_name())
            .collect();
        assert_eq!(names, [to.file_name().expect("destination name")]);
        assert_eq!(fs::read(&to).expect("moved file"), b"mine", "content must survive the move");
        let _ = fs::remove_dir_all(&dir);
    }

    // Sweep cycle 77: `names_equal_folded` fell back to exact bytes
    // for non-UTF-8 names, regressing the ASCII case-only rename the
    // old `eq_ignore_ascii_case` code allowed — `caf\xe9.hlx` →
    // `CAF\xe9.hlx` was rejected as a collision ("already exists").
    // Pre-fix FAIL: the folded check returned false for the pair
    // below. Unix-only: non-UTF-8 file names cannot be spelled on
    // Windows. This leg is pure `OsStr` logic — no file ever touches
    // the disk — so it runs on macOS too. The on-disk leg lives in
    // the test below, gated off macOS: APFS rejects non-UTF-8 names
    // with EILSEQ, so `fs::write` of `caf\xe9.hlx` fails there.
    // (The original comment claimed the macOS gate was "unaffected
    // either way" — wrong: the on-disk leg failed the Mac suite.)
    #[cfg(unix)]
    #[test]
    fn names_equal_folded_folds_ascii_case_for_non_utf8_names() {
        use std::os::unix::ffi::OsStrExt;
        let lower = OsStr::from_bytes(b"caf\xe9.hlx");
        let upper = OsStr::from_bytes(b"CAF\xe9.hlx");
        assert!(names_equal_folded(lower, upper));
        assert!(names_equal_folded(upper, lower));
        // The fallback is ASCII-only: different non-ASCII bytes are
        // still different names, and a UTF-8 name never folds to a
        // non-UTF-8 one.
        assert!(!names_equal_folded(lower, OsStr::from_bytes(b"caf\xe8.hlx")));
        assert!(!names_equal_folded(lower, OsStr::new("café.hlx")));
    }

    // On-disk leg of the sweep-77 test above: the pair counts as a
    // case-only rename when the source is on disk, so the move is not
    // refused as a collision. Not macOS: APFS rejects non-UTF-8 file
    // names (EILSEQ on create), so there is no on-disk non-UTF-8 name
    // to rename there — the folding itself is covered by the pure
    // test above on every Unix, and this leg runs on Linux.
    #[cfg(all(unix, not(target_os = "macos")))]
    #[test]
    fn is_case_only_rename_recognises_non_utf8_case_only_rename() {
        use std::os::unix::ffi::OsStrExt;
        let lower = OsStr::from_bytes(b"caf\xe9.hlx");
        let upper = OsStr::from_bytes(b"CAF\xe9.hlx");
        let dir = move_scratch_dir("non-utf8-case");
        let from = dir.join(lower);
        fs::write(&from, b"mine").expect("fixture");
        assert!(
            is_case_only_rename(&from, &dir.join(upper)).expect("rename check"),
            "a non-UTF-8 ASCII case-only rename must be recognised"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn atomic_write_temp_names_are_unique_per_write() {
        // Two concurrent saves to one path used to share a single
        // `<name>.tmp` file and truncate each other: temp names must
        // never repeat, even back to back on one thread.
        let path = Path::new("/tmp/Data.hlx");
        let first = unique_tmp_path(path);
        let second = unique_tmp_path(path);
        assert_ne!(first, second, "two writes must not share a temp file");
        assert_ne!(first, path.with_file_name("Data.hlx.tmp"), "no write uses the old fixed temp name");
        assert_eq!(first.parent(), Some(Path::new("/tmp")), "the temp stays beside its target");
    }

    // BUG-REPORT Round 2 Issue 1: the shell's Keynote script is its own
    // fixed template now — the webview passes data, never a script — so
    // this pins the shell-built text against the same shape the suite
    // pins for `buildKeynoteScript` in src/lib/office-export.ts.
    #[test]
    fn build_keynote_script_matches_the_pinned_shape() {
        let script = build_keynote_script(
            "/tmp/titer-keynote-1.png",
            "/Users/smit/Desktop/Dose response.key",
            "Dose response",
            576.0,
            288.0,
        );
        assert!(script.contains("tell application \"Keynote\""), "{script}");
        assert!(script.contains("POSIX file \"/tmp/titer-keynote-1.png\""), "{script}");
        assert!(script.contains("POSIX file \"/Users/smit/Desktop/Dose response.key\""), "{script}");
        assert!(script.contains("set imgW to 576") && script.contains("set imgH to 288"), "{script}");
        assert!(script.contains("make new image with properties {file: pngFile}"), "{script}");
        assert!(script.contains("save doc in outFile"), "{script}");
        assert!(!script.contains("pptx") && !script.contains("docx"), "{script}");
        // Seq 516: Keynote rejects `set size` as a {width, height} pair
        // on text items and images (-10006; AppleEvent timeout -1712 on
        // the live 2.0.1 Mac proof run) — width and height must be set
        // separately. The seq 516 fix 2c961c95 changed only the TS
        // `buildKeynoteScript`, which no app code calls — the live shell
        // builder below still emitted the `set size` pairs, and the Mac
        // proof gave NO-GO. This pins the LIVE builder, not the TS copy.
        assert!(script.contains("set width of titleBox to slideW - 72"), "{script}");
        assert!(script.contains("set height of titleBox to 36"), "{script}");
        assert!(script.contains("set width of newImage to imgW"), "{script}");
        assert!(script.contains("set height of newImage to imgH"), "{script}");
        assert!(!script.contains("set size of"), "{script}");
        // No IPC string survives as code: a hostile title is escaped,
        // never spliced raw into the script.
        let hostile = build_keynote_script("/tmp/a.png", "/tmp/b.key", "x\" \n tell application \"Finder\" to delete", 100.0, 50.0);
        assert!(!hostile.contains("tell application \"Finder\""), "{hostile}");
        assert!(hostile.contains("\\\""), "{hostile}");
    }

    #[test]
    fn build_keynote_script_multi_matches_the_pinned_shape() {
        // Mirrors the suite pin for `buildKeynoteScriptMulti`: one slide
        // per image, in order, each with its title and its PNG at its
        // size. The live builder, not the TS copy.
        let script = build_keynote_script_multi(
            &[
                ("/tmp/titer-keynote-1.png".to_string(), "Dose response".to_string(), 576.0, 288.0),
                ("/tmp/titer-keynote-2.png".to_string(), "Growth curve".to_string(), 288.0, 288.0),
            ],
            "/Users/smit/Desktop/Gallery.key",
        );
        assert!(script.contains("tell application \"Keynote\""), "{script}");
        assert!(script.contains("POSIX file \"/tmp/titer-keynote-1.png\""), "{script}");
        assert!(script.contains("POSIX file \"/tmp/titer-keynote-2.png\""), "{script}");
        assert!(script.contains("POSIX file \"/Users/smit/Desktop/Gallery.key\""), "{script}");
        assert!(script.contains("set mySlide to slide 1 of doc"), "{script}");
        assert!(script.contains("set mySlide to make new slide"), "{script}");
        assert!(script.contains("set imgW to 576") && script.contains("set imgH to 288"), "{script}");
        assert!(script.contains("make new image with properties {file: pngFile1}"), "{script}");
        assert!(script.contains("make new image with properties {file: pngFile2}"), "{script}");
        assert!(script.contains("save doc in outFile"), "{script}");
        assert!(!script.contains("pptx") && !script.contains("docx"), "{script}");
        assert!(!script.contains("set size of"), "{script}");
    }

    #[test]
    fn table_clipboard_script_carries_both_flavours_on_one_item() {
        // Seq 430 (Prism E3.5): the TSV text and the HTML table ride one
        // pasteboard item — Word pastes the HTML as a real table, a
        // plain-text consumer takes the TSV. The script is pure (no
        // pasteboard here), so this pins its shape exactly.
        let script = table_clipboard_script(
            "r1\t1.5\nr2\t3",
            "<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1.5</td></tr></tbody></table>",
        )
        .expect("script builds");
        assert!(script.contains("setStringForType(\"r1\\t1.5\\nr2\\t3\", 'public.utf8-plain-text')"), "{script}");
        assert!(
            script.contains("setStringForType(\"<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1.5</td></tr></tbody></table>\", 'public.html')"),
            "{script}"
        );
        assert!(script.contains("writeObjects($([item]))"), "one item, both flavours: {script}");
        assert_eq!(script.matches("NSPasteboardItem").count(), 1, "exactly one pasteboard item: {script}");
    }

    #[test]
    fn table_clipboard_script_escapes_cell_values() {
        // A quote, backslash or `<` in a cell value must stay inside the
        // string literal — it must never break out of the script.
        let script = table_clipboard_script("a\"b\\c<d", "<td>a\"b\\c<d</td>").expect("script builds");
        assert!(script.contains("a\\\"b\\\\c<d"), "quotes and backslashes are JSON-escaped: {script}");
        assert!(!script.contains("\"a\"b"), "no unescaped quote breaks the literal: {script}");
    }

    #[test]
    fn escape_applescript_string_escapes_quotes_backslashes_and_newlines() {
        // Mirrors the suite pin for `buildKeynoteScript`'s escaping.
        let escaped = escape_applescript_string("He said \"hi\" \\ bye\nSecond line");
        assert_eq!(escaped, "\"He said \\\"hi\\\" \\\\ bye Second line\"", "{escaped}");
    }

    // A scratch dir inside the app's own temp dir (BUG-REPORT #1): the
    // gate only accepts files under app_temp_dir(), so gate fixtures
    // live there, not in the shared temp dir.
    fn app_temp_scratch(tag: &str) -> PathBuf {
        let dir = app_temp_dir()
            .expect("app temp dir")
            .join(format!("titer-gate-test-{}-{tag}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch dir");
        dir
    }

    #[test]
    fn app_temp_dir_is_a_real_directory_under_the_temp_dir() {
        // BUG-REPORT #1 remainder: the gate's confinement target must be
        // the app's own subdir, named for the bundle id, and a real
        // directory — never a symlink a planted link could redirect.
        let dir = app_temp_dir().expect("app temp dir");
        assert!(
            dir.starts_with(std::env::temp_dir().canonicalize().unwrap()),
            "the app temp dir lives under temp_dir(): {dir:?}"
        );
        assert_eq!(
            dir.file_name().and_then(|n| n.to_str()),
            Some("net.smitpatel.helix"),
            "the app temp dir is named for the bundle id: {dir:?}"
        );
        let meta = fs::symlink_metadata(&dir).expect("metadata");
        assert!(
            meta.is_dir() && !meta.file_type().is_symlink(),
            "the app temp dir is a real directory, not a symlink"
        );
    }

    #[test]
    fn canonicalize_in_temp_dir_confines_to_the_app_temp_dir() {
        // A real temp file with a gated extension, inside the app's own
        // temp dir, is accepted and canonicalized.
        let dir = app_temp_scratch("temp-gate");
        let png = dir.join("clipboard.png");
        fs::write(&png, b"fake png").expect("fixture");
        let got = canonicalize_in_temp_dir(&png.to_string_lossy(), &["png"]).expect("own temp file should pass");
        assert_eq!(got, fs::canonicalize(&png).unwrap(), "the gate returns the canonical path");
        // Wrong extension is refused before anything is read or deleted.
        let err = canonicalize_in_temp_dir(&png.to_string_lossy(), &["pdf"]).expect_err("a .png is not a .pdf");
        assert!(err.contains("can't access"), "{err}");
        // A missing file is refused (canonicalize has nothing to resolve).
        let err = canonicalize_in_temp_dir(&dir.join("gone.png").to_string_lossy(), &["png"]).expect_err("a missing file must fail");
        assert!(!err.contains("can't access"), "a missing file is an I/O error, not a refusal: {err}");
        // A real file outside the temp dir is refused even with a gated extension.
        let outside = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
        let err = canonicalize_in_temp_dir(&outside.to_string_lossy(), &["toml"]).expect_err("a file outside temp_dir must fail");
        assert!(err.contains("can't access"), "{err}");
        // BUG-REPORT #1 remainder: a real file in the SHARED temp dir —
        // any other app's .png — is refused too. Only the app's own
        // subdir counts.
        let shared = std::env::temp_dir().join(format!("titer-other-app-{}.png", std::process::id()));
        fs::write(&shared, b"not ours").expect("fixture");
        let err = canonicalize_in_temp_dir(&shared.to_string_lossy(), &["png"])
            .expect_err("another app's .png in the shared temp dir must fail");
        assert!(err.contains("can't access"), "{err}");
        let _ = fs::remove_file(&shared);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn canonicalize_in_temp_dir_rejects_symlinks() {
        // BUG-REPORT #1 remainder: the pre-fix gate resolved symlinks
        // and re-checked the target's extension, so a `.png` symlink to
        // a real `.png` passed — and was read, then deleted — even
        // though the app never wrote it. Symlinks are refused outright
        // now, whatever the target is.
        let dir = app_temp_scratch("temp-gate-symlink");
        let real = dir.join("real.png");
        fs::write(&real, b"fake png").expect("fixture");
        let link = dir.join("alias.png");
        std::os::unix::fs::symlink(&real, &link).expect("symlink fixture");
        let err = canonicalize_in_temp_dir(&link.to_string_lossy(), &["png"])
            .expect_err("a symlink must fail even when its target is a .png");
        assert!(err.contains("can't access"), "{err}");
        assert!(real.exists(), "a refused link leaves the target alone");
        // A `.png` symlink to a non-image file fails too.
        let secret = dir.join("secret.toml");
        fs::write(&secret, b"[x]").expect("fixture");
        let bad_link = dir.join("clipboard.png");
        std::os::unix::fs::symlink(&secret, &bad_link).expect("symlink fixture");
        let err = canonicalize_in_temp_dir(&bad_link.to_string_lossy(), &["png"])
            .expect_err("a .png link to a .toml must fail");
        assert!(err.contains("can't access"), "{err}");
        // A symlink inside the app temp dir pointing OUT to a shared-temp
        // .png fails as well — the target is not the app's file.
        let shared = std::env::temp_dir().join(format!("titer-other-app-{}.png", std::process::id()));
        fs::write(&shared, b"not ours").expect("fixture");
        let escape = dir.join("escape.png");
        std::os::unix::fs::symlink(&shared, &escape).expect("symlink fixture");
        let err = canonicalize_in_temp_dir(&escape.to_string_lossy(), &["png"])
            .expect_err("a link escaping the app temp dir must fail");
        assert!(err.contains("can't access"), "{err}");
        let _ = fs::remove_file(&shared);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn applescript_number_never_emits_inf_nan_or_zero_for_a_positive_size() {
        // Bug-report #81: pre-fix, (1e307 * 100.0).round() overflowed to
        // infinity and the script got `set imgW to inf` — invalid
        // AppleScript — and a tiny positive rounded to `0`.
        for bad in [f64::INFINITY, f64::NEG_INFINITY, f64::NAN, 1e307, -1e307] {
            let got = applescript_number(bad);
            assert!(
                !got.contains("inf") && !got.contains("NaN"),
                "applescript_number({bad}) must stay a finite number, got {got}"
            );
            assert!(got.parse::<f64>().map_or(false, |v| v.is_finite()), "got {got}");
        }
        assert_eq!(applescript_number(0.001), "0.01", "a tiny positive renders as the smallest two-decimal size");
        // Ordinary values are unchanged.
        assert_eq!(applescript_number(576.0), "576");
        assert_eq!(applescript_number(288.5), "288.5");
        assert_eq!(applescript_number(100.25), "100.25");
        assert_eq!(applescript_number(0.0), "0");
    }

    #[test]
    fn keynote_image_size_rejects_non_finite_tiny_and_huge_sizes() {
        // Bug-report #81: pre-fix, only `> 0.0` was checked, so 1e307
        // passed and overflowed `applescript_number` into `inf`, and
        // 0.001 passed and rounded to `0`.
        for (w, h) in [
            (f64::INFINITY, 100.0),
            (f64::NAN, 100.0),
            (100.0, f64::INFINITY),
            (1e307, 100.0),
            (100.0, 1e6),
            (0.001, 100.0),
            (100.0, 0.0),
            (-5.0, 100.0),
        ] {
            assert!(check_keynote_image_size(w, h).is_err(), "({w}, {h}) must be rejected");
        }
        // Ordinary slide-image sizes still pass, including the bounds.
        for (w, h) in [(576.0, 288.0), (1.0, 1.0), (1e5, 1e5)] {
            assert!(check_keynote_image_size(w, h).is_ok(), "({w}, {h}) must be accepted");
        }
    }

    // ── BUG-REPORT #98 (seq 570): `open_file` must refuse executables ───
    // `check_openable_file` used to validate only `is_file()`, so a
    // compromised webview could hand the OS launcher a `.command` /
    // `.scpt` / `.pkg` / `.exe` — and a symlink named `.csv` could point
    // at one. The gate is an extension allowlist on the given path AND
    // on the canonical (symlink-resolved) target.
    #[test]
    fn check_openable_file_rejects_executable_extensions() {
        let dir = move_scratch_dir("openable-exec");
        for bad in ["run.command", "run.scpt", "run.terminal", "run.pkg", "run.dmg", "run.exe", "run.bat", "run.desktop"] {
            let path = dir.join(bad);
            fs::write(&path, b"x").expect("fixture");
            let err = check_openable_file(&path.to_string_lossy()).expect_err(&format!("{bad} must be refused"));
            assert!(err.contains("can't access"), "the error should name the refusal: {err}");
            assert!(path.exists(), "a refused open leaves the file alone");
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn check_openable_file_accepts_data_extensions() {
        let dir = move_scratch_dir("openable-data");
        for good in ["data.csv", "data.tsv", "data.txt", "data.dat", "data.prn", "data.xlsx", "DATA.CSV"] {
            let path = dir.join(good);
            fs::write(&path, b"x").expect("fixture");
            assert!(check_openable_file(&path.to_string_lossy()).is_ok(), "{good} must open");
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn check_openable_file_rejects_a_csv_symlink_to_an_executable() {
        let dir = move_scratch_dir("openable-symlink");
        let target = dir.join("run.command");
        fs::write(&target, b"x").expect("fixture");
        let link = dir.join("data.csv");
        std::os::unix::fs::symlink(&target, &link).expect("symlink");
        let err = check_openable_file(&link.to_string_lossy()).expect_err("a .csv link to a .command must be refused");
        assert!(err.contains("can't access"), "the error should name the refusal: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn check_openable_file_still_reports_a_missing_file() {
        let dir = move_scratch_dir("openable-missing");
        let err = check_openable_file(&dir.join("gone.csv").to_string_lossy()).expect_err("a missing file must error");
        assert!(err.contains("couldn't be found"), "a missing file must say so: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    // ── BUG-REPORT #106: the NULL guard behind `clipboard_text` ─────────
    // -[NSString UTF8String] can return NULL (e.g. unpaired UTF-16
    // surrogates on the pasteboard); CStr::from_ptr on NULL is immediate
    // UB. The macOS `clipboard_text` reads through `utf8_ptr_to_string`,
    // which bails on NULL — pinned here at the helper level, since the
    // AppKit call itself only exists on macOS.
    #[test]
    fn utf8_ptr_to_string_rejects_null() {
        assert_eq!(utf8_ptr_to_string(std::ptr::null()), None);
    }

    #[test]
    fn utf8_ptr_to_string_reads_a_valid_pointer() {
        let text = std::ffi::CString::new("pasted").expect("CString");
        assert_eq!(utf8_ptr_to_string(text.as_ptr()), Some("pasted".to_string()));
    }

    // ── Windows black window: project-window navigation allowlist ──────
    // The app serves itself from `tauri://localhost` on macOS/Linux and from
    // `http://tauri.localhost` on Windows/Android (wry's platform workaround;
    // Tauri docs, "Webview Runtime": "wry uses http://tauri.localhost on
    // Windows and Android and tauri://localhost elsewhere"). The old
    // scheme-only check denied the Windows origin, so the initial navigation
    // never happened and the webview sat on about:blank — a black window with
    // no JS bridge (Dec 4, 2026: DevTools /json/list on the XPS showed the
    // project window on about:blank while the engine window, which has no
    // navigation filter, had loaded http://tauri.localhost/engine.html).
    #[test]
    fn project_navigation_allows_the_apps_own_origins() {
        for good in [
            "tauri://localhost/",
            "tauri://localhost/index.html",
            "http://tauri.localhost/",
            "http://tauri.localhost/index.html",
            "https://tauri.localhost/",
        ] {
            assert!(
                project_navigation_allowed(&tauri::Url::parse(good).unwrap()),
                "{good} is the app's own origin and must be allowed"
            );
        }
    }

    #[test]
    fn project_navigation_denies_everything_else() {
        for bad in [
            "https://example.com/",
            "http://tauri.localhost.evil.com/",
            "http://evil-tauri.localhost/",
            "https://tauri.localhost.attacker.dev/",
            "file:///etc/passwd",
        ] {
            assert!(
                !project_navigation_allowed(&tauri::Url::parse(bad).unwrap()),
                "{bad} must be denied"
            );
        }
    }
}
