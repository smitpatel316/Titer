//! The in-app terminal's pty (2.0.22, Batch 2): the computer's CLI inside
//! Titer — one interactive shell in a toggleable bottom dock, VS Code style.
//!
//! The libraries do the work, per Smit's rule: `portable-pty` (the
//! standard pty crate) owns the pty, xterm.js owns the rendering. No
//! hand-rolled pty layer, no raw fork/exec + pipe reimplementation.
//! `tauri-plugin-shell` was not enough: it has no pty, so no TTY
//! semantics, no Ctrl-C / job control. Mac + Linux go through the Unix
//! pty; Windows goes through ConPTY — portable-pty picks ConPTY on
//! Windows itself, so there is no Windows-specific spawn code here, only
//! the shell fallback (`COMSPEC` / `cmd.exe`) in [`resolve_shell`].
//!
//! HUMAN-DRIVEN ONLY: these five commands are invoked by the terminal
//! panel alone (`src/components/terminal-panel.tsx`, via
//! `src/lib/terminal.ts`). They are NOT registered as MCP tools, NOT
//! callable from the AI chat, and NOT wired to `titer_run_script` — see
//! the boundary pin in tests/checks.ts ("terminal: human-driven only").
//!
//! CLOSE/REOPEN DECISION (recorded): closing the panel KEEPS the session.
//! `terminal_spawn` is idempotent while the shell is alive — reopening
//! returns the same session id and the pty keeps running. Only
//! `terminal_kill` (the panel's Restart) or the shell exiting starts a
//! new session.

use portable_pty::{Child, CommandBuilder, MasterPty, NativePtySystem, PtySize, PtySystem};
use serde::Serialize;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

/// The pty's starting size, before the panel reports its fitted size.
const DEFAULT_COLS: u16 = 80;
const DEFAULT_ROWS: u16 = 24;

/// How often the exit watcher polls the child (see [`ExitState`]).
const WATCH_INTERVAL: Duration = Duration::from_millis(100);

/// The next session id. Sessions are numbered per process run, starting
/// at 1; ids let the frontend ignore output from a previous session's
/// reader draining after a restart.
static NEXT_ID: AtomicU64 = AtomicU64::new(1);

/// Whether the shell is still running, and how it ended.
enum ExitState {
    Running,
    /// The process's exit code. `None` only when the exit status itself
    /// could not be read (portable-pty 0.9's `exit_code()` returns a plain
    /// `u32`, so a signal death reports the raw wait-status code).
    Exited(Option<u32>),
}

/// One live (or just-ended) shell. The writer, master, child and exit
/// state are shared with the reader and watcher threads, so every field
/// behind them is an `Arc<Mutex<…>>` of its own — the reader thread must
/// never block the writer, and the watcher polling `try_wait` must never
/// block a kill.
struct TerminalSession {
    id: u64,
    shell: String,
    cwd: String,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    master: Arc<Mutex<Box<dyn MasterPty + Send>>>,
    child: Arc<Mutex<Box<dyn Child + Send + Sync>>>,
    exit: Arc<Mutex<ExitState>>,
}

/// The single v1 terminal instance, per window process.
pub struct TerminalState {
    inner: Mutex<Option<TerminalSession>>,
}

impl Default for TerminalState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

#[derive(Serialize)]
pub struct TerminalSessionInfo {
    id: u64,
    shell: String,
    cwd: String,
}

#[derive(Serialize)]
pub struct TerminalStatus {
    running: bool,
    shell: Option<String>,
    cwd: Option<String>,
    /// The shell's exit code once it has ended (`-1` when the exit status
    /// itself could not be read); `None` while it is still running or
    /// never started.
    exit_code: Option<i32>,
}

/// Tauri's `emit` needs `Clone` on the payload, as well as `Serialize`.
#[derive(Clone, Serialize)]
struct TerminalOutputPayload {
    id: u64,
    data: String,
}

/// Tauri's `emit` needs `Clone` on the payload, as well as `Serialize`.
#[derive(Clone, Serialize)]
struct TerminalExitPayload {
    id: u64,
    code: Option<u32>,
}

/// The shell a session runs: `$SHELL` when set, else `/bin/zsh` on
/// macOS, `/bin/bash` elsewhere (`COMSPEC` / `cmd.exe` on Windows).
/// The TypeScript side (`src/lib/terminal.ts`, `resolveTerminalShell`)
/// pins the same rule.
fn resolve_shell() -> String {
    if let Ok(shell) = std::env::var("SHELL") {
        if !shell.trim().is_empty() {
            return shell;
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(comspec) = std::env::var("COMSPEC") {
            if !comspec.trim().is_empty() {
                return comspec;
            }
        }
        "cmd.exe".to_string()
    }
    #[cfg(target_os = "macos")]
    {
        "/bin/zsh".to_string()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        "/bin/bash".to_string()
    }
}

/// Pure half of [`resolve_shell`], for the unit test: the same rule with
/// the environment passed in. The Windows COMSPEC preference is read
/// from the environment in production and is not modeled here — this
/// helper pins the fallback only, which is the part the tests cover.
#[cfg(test)]
fn resolve_shell_from(shell_env: Option<&str>) -> String {
    if let Some(shell) = shell_env {
        if !shell.trim().is_empty() {
            return shell.to_string();
        }
    }
    #[cfg(target_os = "windows")]
    {
        "cmd.exe".to_string()
    }
    #[cfg(target_os = "macos")]
    {
        "/bin/zsh".to_string()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        "/bin/bash".to_string()
    }
}

/// The session's working directory: the caller's folder when given, the
/// user's home otherwise.
fn resolve_cwd(cwd: Option<String>) -> String {
    if let Some(cwd) = cwd {
        if !cwd.trim().is_empty() {
            return cwd;
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(home) = std::env::var("USERPROFILE") {
            if !home.trim().is_empty() {
                return home;
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(home) = std::env::var("HOME") {
            if !home.trim().is_empty() {
                return home;
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        "C:\\".to_string()
    }
    #[cfg(not(target_os = "windows"))]
    {
        "/".to_string()
    }
}

/// The exit code as the status command reports it: `-1` for a signal
/// death, so it stays distinguishable from a real code.
fn status_exit_code(exit: &ExitState) -> Option<i32> {
    match exit {
        ExitState::Running => None,
        ExitState::Exited(code) => Some(code.map(|c| c as i32).unwrap_or(-1)),
    }
}

/// Spawn the shell (or return the live session when one already exists —
/// closing and reopening the panel reattaches to the same shell).
#[tauri::command]
pub fn terminal_spawn(
    app: AppHandle,
    state: State<TerminalState>,
    cwd: Option<String>,
) -> Result<TerminalSessionInfo, String> {
    let mut guard = state.inner.lock().map_err(|e| e.to_string())?;
    if let Some(session) = guard.as_ref() {
        let exit = session.exit.lock().map_err(|e| e.to_string())?;
        if matches!(*exit, ExitState::Running) {
            return Ok(TerminalSessionInfo {
                id: session.id,
                shell: session.shell.clone(),
                cwd: session.cwd.clone(),
            });
        }
    }

    let shell = resolve_shell();
    let cwd = resolve_cwd(cwd);
    let pty_system = NativePtySystem::default();
    let pair = pty_system
        .openpty(PtySize {
            rows: DEFAULT_ROWS,
            cols: DEFAULT_COLS,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;
    let mut cmd = CommandBuilder::new(&shell);
    cmd.cwd(&cwd);
    // A login shell, like a terminal emulator runs: profile files are
    // read, so the user's PATH and aliases are there. `-l` is a login
    // flag for sh/bash/zsh/fish; Windows (cmd.exe / PowerShell) takes
    // no flag.
    #[cfg(not(target_os = "windows"))]
    cmd.arg("-l");
    cmd.env("TERM", "xterm-256color");
    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;

    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let writer = Arc::new(Mutex::new(pair.master.take_writer().map_err(|e| e.to_string())?));
    let master = Arc::new(Mutex::new(pair.master));
    let child = Arc::new(Mutex::new(child));
    let exit = Arc::new(Mutex::new(ExitState::Running));

    // The reader: pty output → the "terminal-output" window event, as
    // lossy UTF-8 (a stray byte must not kill the stream). Cloned from
    // the stored master — `pair.master` moved into it above.
    let reader = {
        let master_guard = master.lock().map_err(|e| e.to_string())?;
        master_guard.try_clone_reader().map_err(|e| e.to_string())?
    };
    spawn_output_reader(app.clone(), id, reader);
    spawn_exit_watcher(app.clone(), id, Arc::clone(&child), Arc::clone(&exit));

    let info = TerminalSessionInfo {
        id,
        shell: shell.clone(),
        cwd: cwd.clone(),
    };
    *guard = Some(TerminalSession {
        id,
        shell,
        cwd,
        writer,
        master,
        child,
        exit,
    });
    Ok(info)
}

fn spawn_output_reader(app: AppHandle, id: u64, mut reader: Box<dyn Read + Send>) {
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    let data = String::from_utf8_lossy(&buf[..n]).into_owned();
                    // The window may be gone (quit while output drains):
                    // dropping output is fine, the session is over anyway.
                    let _ = app.emit(
                        "terminal-output",
                        TerminalOutputPayload { id, data },
                    );
                }
                Err(_) => break,
            }
        }
    });
}

fn spawn_exit_watcher(
    app: AppHandle,
    id: u64,
    child: Arc<Mutex<Box<dyn Child + Send + Sync>>>,
    exit: Arc<Mutex<ExitState>>,
) {
    std::thread::spawn(move || loop {
        std::thread::sleep(WATCH_INTERVAL);
        let status = {
            let mut child = match child.lock() {
                Ok(child) => child,
                Err(_) => break,
            };
            child.try_wait()
        };
        match status {
            Ok(Some(status)) => {
                let code = status.exit_code();
                if let Ok(mut exit) = exit.lock() {
                    *exit = ExitState::Exited(Some(code));
                }
                let _ = app.emit("terminal-exited", TerminalExitPayload { id, code: Some(code) });
                break;
            }
            Ok(None) => continue,
            Err(_) => {
                if let Ok(mut exit) = exit.lock() {
                    *exit = ExitState::Exited(None);
                }
                let _ = app.emit("terminal-exited", TerminalExitPayload { id, code: None });
                break;
            }
        }
    });
}

/// Keystrokes (including the typed command and Ctrl-C) go to the pty
/// as-is — the line discipline turns the Ctrl-C byte into SIGINT.
///
/// B-26: async on the blocking pool (seq 248 pattern, as `read_text` in
/// main.rs) — a sync command's `write_all` blocks when the shell has
/// stopped (Ctrl-Z) or is not reading and the pty buffer fills, and
/// sync commands run on the macOS main thread, wedging the whole app.
/// Only the writer `Arc` is taken out here (a brief lock); the blocking
/// write+flush runs on a blocking-pool thread, so a stalled shell parks
/// that thread, never the main thread. Writes from one panel still
/// serialize on the writer lock.
#[tauri::command]
pub async fn terminal_write(state: State<'_, TerminalState>, data: String) -> Result<(), String> {
    let writer = {
        let guard = state.inner.lock().map_err(|e| e.to_string())?;
        let session = guard.as_ref().ok_or("no terminal session")?;
        Arc::clone(&session.writer)
    };
    tokio::task::spawn_blocking(move || {
        let mut writer = writer.lock().map_err(|e| e.to_string())?;
        writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
        writer.flush().map_err(|e| e.to_string())?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The panel's fitted size, in cells.
#[tauri::command]
pub fn terminal_resize(state: State<TerminalState>, cols: u16, rows: u16) -> Result<(), String> {
    let guard = state.inner.lock().map_err(|e| e.to_string())?;
    let session = guard.as_ref().ok_or("no terminal session")?;
    let master = session.master.lock().map_err(|e| e.to_string())?;
    master
        .resize(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Kill the shell. The reader drains to EOF and the watcher emits the
/// exit event; the next spawn starts a fresh session.
#[tauri::command]
pub fn terminal_kill(state: State<TerminalState>) -> Result<(), String> {
    let mut guard = state.inner.lock().map_err(|e| e.to_string())?;
    if let Some(session) = guard.take() {
        let mut child = session.child.lock().map_err(|e| e.to_string())?;
        // Already exited (or already killed): not an error.
        let _ = child.kill();
    }
    Ok(())
}

#[tauri::command]
pub fn terminal_status(state: State<TerminalState>) -> Result<TerminalStatus, String> {
    let guard = state.inner.lock().map_err(|e| e.to_string())?;
    match guard.as_ref() {
        Some(session) => {
            let exit = session.exit.lock().map_err(|e| e.to_string())?;
            Ok(TerminalStatus {
                running: matches!(*exit, ExitState::Running),
                shell: Some(session.shell.clone()),
                cwd: Some(session.cwd.clone()),
                exit_code: status_exit_code(&exit),
            })
        }
        None => Ok(TerminalStatus {
            running: false,
            shell: None,
            cwd: None,
            exit_code: None,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_resolution_prefers_shell_env() {
        assert_eq!(resolve_shell_from(Some("/bin/fish")), "/bin/fish");
        assert_eq!(resolve_shell_from(Some("  ")), resolve_shell_from(None));
    }

    #[test]
    fn shell_fallback_is_zsh_on_macos_cmd_on_windows_bash_elsewhere() {
        let fallback = resolve_shell_from(None);
        #[cfg(target_os = "macos")]
        assert_eq!(fallback, "/bin/zsh");
        #[cfg(target_os = "windows")]
        assert_eq!(fallback, "cmd.exe");
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        assert_eq!(fallback, "/bin/bash");
    }

    #[test]
    fn status_exit_code_names_signal_death() {
        assert_eq!(status_exit_code(&ExitState::Running), None);
        assert_eq!(status_exit_code(&ExitState::Exited(Some(1))), Some(1));
        assert_eq!(status_exit_code(&ExitState::Exited(Some(0))), Some(0));
        assert_eq!(status_exit_code(&ExitState::Exited(None)), Some(-1));
    }

    /// A real pty round-trip: spawn `echo` through the pty and read its
    /// output back. Unix only — Windows spawns through ConPTY instead
    /// (download-only, no proof gate).
    #[test]
    #[cfg(unix)]
    fn pty_spawns_and_reads_output() {
        let pty_system = NativePtySystem::default();
        let pair = pty_system
            .openpty(PtySize {
                rows: 24,
                cols: 80,
                pixel_width: 0,
                pixel_height: 0,
            })
            .expect("openpty");
        let mut cmd = CommandBuilder::new("echo");
        cmd.arg("hello-terminal");
        let mut child = pair.slave.spawn_command(cmd).expect("spawn echo");
        // Drop our slave handle before reading: the child holds its own
        // copy, and the master only sees EOF once every slave fd is
        // closed. Without this the read below blocks forever on Linux,
        // where the master never returns EOF/EIO while this process
        // still holds the slave open.
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().expect("clone reader");
        let mut buf = [0u8; 256];
        let mut out = Vec::new();
        // The child exits at once; the reader sees EOF after its output.
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => out.extend_from_slice(&buf[..n]),
                Err(_) => break,
            }
        }
        let _ = child.wait();
        let text = String::from_utf8_lossy(&out);
        assert!(
            text.contains("hello-terminal"),
            "pty output should carry the echo, got: {text:?}"
        );
    }
}
