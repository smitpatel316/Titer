// Windows release builds are GUI-subsystem: without this, every launch
// opened a console window beside Titer (the attribute Tauri's template
// ships; it was missing here). Debug builds keep the console for dev.
// The CLI (`titer --help` / convert / export) re-attaches to the parent
// console in main() so its output still lands in the invoking terminal.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Titer's native shell: the project windows showing the web app (src/), a hidden
// window running R (src/engine.ts), and the few things a web page can't do on its
// own. See src/native.ts for the other side.
//
// macOS-only Objective-C calls live behind #[cfg(target_os = "macos")]; the
// Linux build (dev/test only — the Mac DMG stays the release) gets no-op or
// xdg-open equivalents so the same commands keep their signatures.
// EPIPE-safe diagnostic output (seq 972): diag_eprintln! everywhere
// the std eprintln! used to panic on a closed stderr pipe.
mod diag;
use diag::diag_eprintln;
mod cloud;
// App identity + legacy app-data/keychain migration (2.5.0).
mod identity;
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
#[cfg(target_os = "macos")]
use objc2::runtime::AnyObject;
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::Path,
    sync::Mutex,
};
use tauri::{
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

// Single-hop fetch transport for the plugin broker (titer.fetch redirects).
mod plugin_fetch;

// The `titer` command tool (2.0.22, follow-up): the app binary's own CLI
// via the Tauri CLI plugin — `open` / `convert` / `export`, `--version` /
// `--help`. Human-driven only, like the terminal: no MCP tool, no AI-chat
// path. See src-tauri/src/cli.rs.
mod cli;
mod cli_report;
mod cli_results;

// Plane #677 (2.0.32): fail loudly when a GUI launch has no GUI session
// (e.g. launched directly over SSH) instead of running windowless — see
// src-tauri/src/session_gate.rs.
mod session_gate;

// ── Project windows ──────────────────────────────────────────────────────

/// A project file for a window to open once its page is ready. `untitled`: shown as a
/// new document, like the sample, so saving asks where.
#[derive(Serialize)]
pub(crate) struct Opening {
    path: String,
    untitled: bool,
}

/// What a project window holds, as its page last said.
pub(crate) struct Document {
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
pub(crate) struct Projects(Mutex<ProjectWindows>);

impl Projects {
    pub(crate) fn lock(&self) -> std::sync::MutexGuard<'_, ProjectWindows> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

#[derive(Default)]
pub(crate) struct ProjectWindows {
    count: u32,
    documents: HashMap<String, Document>,
    openings: HashMap<String, Opening>,
    /// Windows made by File ▸ New Project / New Window (seq 167 B1): the
    /// shell stamps the label at creation, and the window's page takes the
    /// stamp once on mount — a stamped window auto-shows Welcome like a
    /// first window. Only `new_project` stamps; a file open, a session
    /// restore, a Dock reopen, or an MCP window carries no stamp.
    new_project_windows: HashSet<String>,
    pub(crate) quitting: bool,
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
    pub(crate) closing_all: bool,
    pub(crate) close_all_closing: Option<String>,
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

pub(crate) fn is_project(label: &str) -> bool {
    label.starts_with("project-")
}

/// The project window in front, if any.
pub(crate) fn front_window(app: &AppHandle) -> Option<WebviewWindow> {
    let windows: Vec<_> = app.webview_windows().into_values().filter(|w| is_project(w.label())).collect();
    windows.iter().find(|w| w.is_focused().unwrap_or(false)).or(windows.first()).cloned()
}

/// Opens a project window; blank unless it has something to open.
pub(crate) fn new_window(app: &AppHandle, opening: Option<Opening>) -> tauri::Result<()> {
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
pub(crate) fn opening_for(path: &str) -> Opening {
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
pub(crate) fn open(app: &AppHandle, into: Option<String>, opening: Opening) -> tauri::Result<String> {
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

/// The rollback watch's OWN first-window token (Lane B review): the
/// daily update check and the clean-launch watcher used to share
/// `first_launch_check`'s single per-process claim, and the daily
/// check — which asks first at module load — always took it, so with
/// automatic checks on (the default) the watcher saw "not first" on
/// every launch and never confirmed a clean launch or offered a
/// crash-loop rollback. Independent claim, same semantics: only the
/// first window to ask runs the watch.
#[tauri::command]
fn first_launch_check_for_rollback() -> bool {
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
    // Process dialog gate (seq 750 round 13): the panel presents only
    // when no window has a render span in flight and no other native
    // dialog is showing process-wide; the pick callback frees the slot.
    let gate_window = into.clone();
    app.clone()
        .state::<dialog_gate::DialogGateState>()
        .enqueue_picker(&gate_window, "chooseProject", move |picker_id| Box::new(move || {
            let callback_app = app.clone();
            let callback_into = into.clone();
            app.dialog()
                .file()
                .set_title("Open Project")
                .add_filter("Titer Project", &["hlx", "pzt"])
                .add_filter("Flow Cytometry (FCS)", &["fcs"])
                .add_filter("FlowJo Workspace (WSP)", &["wsp"])
                // Data files (incl. microplate exports) open through the
                // data importer in the window they land in (plane30 lane D).
                .add_filter("Data File", &["csv", "tsv", "txt", "dat", "prn", "xlsx"])
                .pick_file(move |file| {
                    callback_app
                        .state::<dialog_gate::DialogGateState>()
                        .picker_done(picker_id, &callback_into, "chooseProject");
                    if let Some(path) = file.and_then(|file| file.into_path().ok()) {
                        let _ = open(&callback_app, Some(callback_into), opening_for(&path.to_string_lossy()));
                    }
                });
        }));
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
    // Process dialog gate (seq 750 round 13), as choose_project.
    let gate_window = label.clone();
    app.clone()
        .state::<dialog_gate::DialogGateState>()
        .enqueue_picker(&gate_window, "choosePrismFile", move |picker_id| Box::new(move || {
            let callback_app = app.clone();
            let callback_label = label.clone();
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
                callback_app
                    .state::<dialog_gate::DialogGateState>()
                    .picker_done(picker_id, &callback_label, "choosePrismFile");
                let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
                let _ = callback_app.emit_to(callback_label.as_str(), "prism-file-picked", picked);
            });
        }));
}

/// File ▸ Import Data File…: the Open panel for a data file (`.csv`,
/// `.tsv`, `.txt`, `.dat`, `.prn` or `.xlsx`).
/// Non-blocking, like choose_prism_file (a blocking picker deadlocked the
/// app Nov 9): the event carries the path, or null on Cancel, so the page
/// can unsubscribe either way.
#[tauri::command]
fn choose_data_file(app: AppHandle, window: WebviewWindow, folder: Option<String>) {
    let label = window.label().to_string();
    // Process dialog gate (seq 750 round 13), as choose_project.
    let gate_window = label.clone();
    app.clone()
        .state::<dialog_gate::DialogGateState>()
        .enqueue_picker(&gate_window, "chooseDataFile", move |picker_id| Box::new(move || {
            let callback_app = app.clone();
            let callback_label = label.clone();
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
                callback_app
                    .state::<dialog_gate::DialogGateState>()
                    .picker_done(picker_id, &callback_label, "chooseDataFile");
                let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
                let _ = callback_app.emit_to(callback_label.as_str(), "data-file-picked", picked);
            });
        }));
}

/// File ▸ Import FCS File…: the Open panel for a flow-cytometry file
/// (`.fcs`). Non-blocking, like choose_data_file; the event carries the
/// path, or null on Cancel.
#[tauri::command]
fn choose_fcs_file(app: AppHandle, window: WebviewWindow, folder: Option<String>) {
    let label = window.label().to_string();
    let gate_window = label.clone();
    app.clone()
        .state::<dialog_gate::DialogGateState>()
        .enqueue_picker(&gate_window, "chooseFcsFile", move |picker_id| Box::new(move || {
            let callback_app = app.clone();
            let callback_label = label.clone();
            let mut builder = app
                .dialog()
                .file()
                .set_title("Import FCS File")
                .add_filter("Flow Cytometry (FCS)", &["fcs"]);
            if let Some(folder) = folder.filter(|f| !f.trim().is_empty() && std::path::Path::new(f).is_dir()) {
                builder = builder.set_directory(folder);
            }
            builder.pick_file(move |file| {
                callback_app
                    .state::<dialog_gate::DialogGateState>()
                    .picker_done(picker_id, &callback_label, "chooseFcsFile");
                let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
                let _ = callback_app.emit_to(callback_label.as_str(), "fcs-file-picked", picked);
            });
        }));
}

/// File > Import FlowJo Workspace...: the Open panel for a FlowJo
/// workspace file (`.wsp`). Non-blocking, like choose_fcs_file; the
/// event carries the path, or null on Cancel. (FCS Lane C: the .wsp
/// reader had no user entry path at all.)
#[tauri::command]
fn choose_wsp_file(app: AppHandle, window: WebviewWindow, folder: Option<String>) {
    let label = window.label().to_string();
    let gate_window = label.clone();
    app.clone()
        .state::<dialog_gate::DialogGateState>()
        .enqueue_picker(&gate_window, "chooseWspFile", move |picker_id| Box::new(move || {
            let callback_app = app.clone();
            let callback_label = label.clone();
            let mut builder = app
                .dialog()
                .file()
                .set_title("Import FlowJo Workspace")
                .add_filter("FlowJo Workspace (WSP)", &["wsp"]);
            if let Some(folder) = folder.filter(|f| !f.trim().is_empty() && std::path::Path::new(f).is_dir()) {
                builder = builder.set_directory(folder);
            }
            builder.pick_file(move |file| {
                callback_app
                    .state::<dialog_gate::DialogGateState>()
                    .picker_done(picker_id, &callback_label, "chooseWspFile");
                let picked = file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
                let _ = callback_app.emit_to(callback_label.as_str(), "wsp-file-picked", picked);
            });
        }));
}

/// The project windows, lowest label first ("project-2" before "project-10"),
/// as `save_session` orders them.
pub(crate) fn project_labels(app: &AppHandle) -> Vec<String> {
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
pub(crate) fn close_next_project_window(app: &AppHandle) -> bool {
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
    // Process dialog gate (seq 750 round 13), as choose_project.
    let gate_window = label.clone();
    app.clone()
        .state::<dialog_gate::DialogGateState>()
        .enqueue_picker(&gate_window, "chooseMethodFile", move |picker_id| Box::new(move || {
            let callback_app = app.clone();
            let callback_label = label.clone();
            app.dialog()
                .file()
                .set_title("Apply Method")
                .add_filter("Titer Method File", &["pzm"])
                .pick_file(move |file| {
                    callback_app
                        .state::<dialog_gate::DialogGateState>()
                        .picker_done(picker_id, &callback_label, "chooseMethodFile");
                    let picked =
                        file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
                    let _ = callback_app.emit_to(callback_label.as_str(), "method-file-picked", picked);
                });
        }));
}

/// File ▸ Merge…: the Open panel for a project file (`.hlx`, `.pzt`,
/// `.prism`, `.pzfx` or `.pzf`) to merge into this project.
/// Non-blocking, like choose_prism_file (a blocking picker deadlocked the
/// app Nov 9): the event carries the path, or null on Cancel, so the page
/// can unsubscribe either way.
#[tauri::command]
fn choose_merge_file(app: AppHandle, window: WebviewWindow) {
    let label = window.label().to_string();
    // Process dialog gate (seq 750 round 13), as choose_project.
    let gate_window = label.clone();
    app.clone()
        .state::<dialog_gate::DialogGateState>()
        .enqueue_picker(&gate_window, "chooseMergeFile", move |picker_id| Box::new(move || {
            let callback_app = app.clone();
            let callback_label = label.clone();
            app.dialog()
                .file()
                .set_title("Merge Project")
                .add_filter("Titer Project", &["hlx", "pzt"])
                .add_filter("GraphPad Prism File", &["pzfx", "prism", "pzf"])
                .pick_file(move |file| {
                    callback_app
                        .state::<dialog_gate::DialogGateState>()
                        .picker_done(picker_id, &callback_label, "chooseMergeFile");
                    let picked =
                        file.and_then(|file| file.into_path().ok()).map(|path| path.to_string_lossy().into_owned());
                    let _ = callback_app.emit_to(callback_label.as_str(), "merge-file-picked", picked);
                });
        }));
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


mod clipboard;
mod cloud_commands;
mod dialog_gate;
mod file_io;
mod platform;
mod r_engine;
mod session;
#[cfg(test)]
mod main_tests;

use clipboard::*;
use cloud_commands::*;
pub(crate) use file_io::{is_prism_container, sync_parent_dir, unique_tmp_path, write_atomically, check_extension};
use file_io::*;
use platform::*;
use r_engine::*;
use session::*;

fn main() {
    // GUI-subsystem Windows builds start with no console and no valid
    // standard handles. Repair them before anything prints (cli.rs
    // `ensure_windows_console`): inherited redirected handles are
    // duplicated and restored around the parent-console attach (the
    // attach overwrites the handle table, which would otherwise
    // divert `titer --help > file` output back to the console), and a
    // console is allocated only for headless CLI args that would
    // otherwise have nowhere to write. Launched from Explorer with no
    // CLI args, nothing is allocated and no console window appears —
    // the point of the windows_subsystem attribute above.
    let argv: Vec<String> = std::env::args().skip(1).collect();
    cli::ensure_windows_console(cli::argv_needs_console(&argv));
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
        .manage(dialog_gate::DialogGateState::default())
        .manage(REngine::default())
        .manage(cloud::MockProvider::new())
        .manage(flow_store::FlowStore::default())
        .manage(mcp::McpState::default())
        .manage(terminal::TerminalState::default())
        .setup(|app| {
            // Identity migration (2.5.0): adopt the legacy
            // net.smitpatel.helix app-data directory into
            // net.smitpatel.titer before anything reads prefs,
            // discovery or consent. Copy-missing only, old dir kept.
            if let Ok(dir) = app.handle().path().app_data_dir() {
                match identity::migrate_app_data(&dir) {
                    Ok(n) if n > 0 => diag_eprintln!("identity migration: adopted {n} file(s) from the legacy app-data directory"),
                    Ok(_) => {}
                    Err(e) => diag_eprintln!("identity migration failed (legacy data left in place): {e}"),
                }
            }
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
                diag_eprintln!("{}", session_gate::NO_GUI_SESSION_MESSAGE);
                // Seq 788: leave a dated trace in app data before
                // exiting — a Dock bounce with no window and no log is
                // undiagnosable from a support report. Marker names
                // only, never values (they carry client IPs).
                if let Ok(dir) = app.handle().path().app_data_dir() {
                    #[cfg(target_os = "macos")]
                    let markers = session_gate::ssh_markers_present_live();
                    #[cfg(not(target_os = "macos"))]
                    let markers: Vec<&str> = Vec::new();
                    let ts_ms = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    session_gate::write_refusal_log(
                        &dir,
                        &session_gate::refusal_log_line(
                            ts_ms,
                            env!("CARGO_PKG_VERSION"),
                            session_gate::probe_graphic_access_live(),
                            &markers,
                        ),
                    );
                }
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
            // Lane B crash-loop accounting: a GUI launch that finds a
            // post-update pending marker bumps its counter here, before
            // any window — launches dying before the frontend loads
            // still count toward the rollback offer. (After the CLI
            // dispatch and GUI gate above, so headless invocations
            // never count.)
            updater::note_launch_for_update_rollback();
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
            first_launch_check_for_rollback,
            open_sample,
            new_project,
            choose_project,
            choose_prism_file,
            choose_data_file,
            choose_fcs_file,
            choose_wsp_file,
            choose_method_file,
            choose_merge_file,
            dialog_gate::dialog_gate_begin,
            dialog_gate::dialog_gate_end,
            dialog_gate::dialog_gate_acquire,
            dialog_gate::dialog_gate_release,
            dialog_gate::dialog_message,
            cancel_quit,
            close_all,
            quit_app,
            updater::fetch_channel_manifest,
            updater::download_update,
            updater::apply_update,
            updater::update_host_arch,
            updater::update_pending_state,
            updater::update_mark_clean_launch,
            updater::update_discard_pending,
            updater::rollback_update,
            read_text,
            read_prism_text,
            read_prism_bytes,
            read_data_text,
            read_data_bytes,
            read_preflight_bytes,
            read_image_bytes,
            app_current_dir,
            write_file,
            create_export_dir,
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
            open_plugin_review,
            managed_extension,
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
            plugin_fetch::plugin_fetch_hop,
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
            mcp::mcp_withdraw_result,
            mcp::mcp_take_jobs,
            mcp::mcp_complete_job,
            ai::ai_status,
            ai::ai_list_models,
            ai::ai_model_capabilities,
            ai::ai_connect_hosted,
            ai::ai_disconnect_hosted,
            ai::ai_restore_hosted,
            ai::ai_import_legacy_keychain_key,
            ai::ai_legacy_keychain_cleanup_pending,
            ai::ai_delete_legacy_keychain_key,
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
            // Sweep 131 Low #7: forget EVERY destroyed window label,
            // not only project-* — the engine (and any future) window
            // can hold render spans / queued dialogs / AI state too,
            // and a guard on is_project leaked them for the process
            // lifetime. Only the project bookkeeping below (quit /
            // close-all sequencing, last-window handling) stays
            // project-scoped.
            RunEvent::WindowEvent { label, event: WindowEvent::Destroyed, .. } => {
                ai::forget_window(&label);
                // Seq 750 round 13: the dead window's render spans and
                // queued/showing dialogs leave the process gate with
                // it, so they cannot wedge every other window.
                app.state::<dialog_gate::DialogGateState>().forget_window(&label);
                // BUG-22: drop the MCP snapshot for every label too
                // (see the project block below for the full note).
                app.state::<mcp::McpState>().drop_window(&label);
                if is_project(&label) {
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
                    // (The drop itself now runs above for every label.)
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
                                diag_eprintln!("titer: failed to emit no-windows: {e}");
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

