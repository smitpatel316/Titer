use crate::check_extension;
#[cfg(target_os = "macos")]
use crate::{close_next_project_window, project_labels, save_session, Projects};
#[cfg(target_os = "macos")]
use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
#[cfg(target_os = "macos")]
use std::sync::OnceLock;
#[cfg(target_os = "macos")]
use tauri::Manager;
use tauri::{AppHandle, WebviewWindow};

// ── macOS ────────────────────────────────────────────────────────────────
// The functions in this section are macOS-only (Objective-C via objc2). Each
// command keeps a non-macOS twin below it with the same signature so the page
// (src/native.ts) can call it on Linux too.

/// Hands Titer's recent projects (newest first) to macOS, which lists them in the
/// Dock icon's Open Recent menu. The system list is rebuilt to match File ▸ Open Recent.
#[cfg(target_os = "macos")]
#[tauri::command]
pub(crate) fn set_recent_documents(app: AppHandle, paths: Vec<String>) {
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
pub(crate) fn accent_color() -> Option<String> {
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
pub(crate) fn utf8_ptr_to_string(ptr: *const std::ffi::c_char) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    Some(unsafe { std::ffi::CStr::from_ptr(ptr) }.to_string_lossy().into_owned())
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub(crate) fn clipboard_text() -> Option<String> {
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
pub(crate) fn clipboard_text() -> Option<String> {
    None
}

/// macOS's own spinning wheel over a project window while an analysis runs, centered
/// `at` (x, y in points from the window's top left); `None` takes it away.
/// (Upstream 1.0.9; macOS-only — the Linux twin below is a no-op, like accent_color.)
#[cfg(target_os = "macos")]
#[tauri::command]
pub(crate) fn set_spinner(window: WebviewWindow, at: Option<(f64, f64)>) {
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
pub(crate) fn open_link(link: String) {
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
        "validation" => c"https://titer.smitpatel.net/validation.html",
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
pub(crate) fn open_support_email() {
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
pub(crate) fn check_openable_file(path: &str) -> Result<(), String> {
    if path.is_empty() {
        return Err("No file to open.".to_string());
    }
    if !std::path::Path::new(path).is_file() {
        return Err(format!("“{path}” couldn't be found — the file may have moved or been deleted."));
    }
    const OPENABLE: &[&str] = &["csv", "tsv", "txt", "dat", "prn", "xlsx", "r"];
    check_extension(path, OPENABLE)?;
    let canonical = std::fs::canonicalize(path).map_err(|_| format!("Titer can't access {path}"))?;
    check_extension(&canonical.to_string_lossy(), OPENABLE)?;
    Ok(())
}

/// Reap a detached launcher child on its own thread: dropping a `Child`
/// without waiting leaves a zombie until Titer exits (BUG-REPORT #98).
pub(crate) fn reap_detached(child: std::process::Child) {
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
pub(crate) fn open_file(path: String) -> Result<(), String> {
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
pub(crate) fn ask_before_quitting(app: &AppHandle) {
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
pub(crate) fn ask_before_quitting_macos(app: &AppHandle) {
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
pub(crate) fn show_menu_pictures() {
    #[cfg(target_os = "macos")]
    show_menu_pictures_macos();
}

/// macOS 27 hides menu items' pictures unless told to show them. Titer's own (a
/// palette's band, a color's swatch) are what their item says, so they stay; the
/// system's symbols (template images) keep macOS's choice. A menu of pictures alone
/// (swatches, shapes) drops the column kept for check marks, so it is no wider than
/// they are. Set as each item is added, before any menu shows.
#[cfg(target_os = "macos")]
pub(crate) fn show_menu_pictures_macos() {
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
pub(crate) fn set_recent_documents(_app: AppHandle, _paths: Vec<String>) {}

/// Linux: no system accent color; the page uses its default.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub(crate) fn accent_color() -> Option<String> {
    None
}

/// Linux: the same fixed addresses as on macOS, opened with xdg-open.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub(crate) fn open_link(link: String) {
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
        "validation" => "https://titer.smitpatel.net/validation.html",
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
pub(crate) fn open_support_email() {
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
pub(crate) fn open_file(path: String) -> Result<(), String> {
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
pub(crate) fn set_spinner(_window: WebviewWindow, _at: Option<(f64, f64)>) {}

