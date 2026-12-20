//! Plane #677 (2.0.32): fail loudly when Titer is launched without a GUI
//! session — for example, directly over SSH.
//!
//! A process launched over SSH runs in a non-GUI per-session Mach bootstrap
//! namespace, not an Aqua session, so its NSWindows never register with the
//! window server: the app runs (MCP server starts, `discovery.json`
//! appears) but no window ever shows, and GUI automation waiting for a
//! window snapshot times out. No product code can "re-assert" a window —
//! a running process cannot migrate its bootstrap namespace into Aqua —
//! so the product-side fix is to detect the missing GUI session and fail
//! fast with guidance instead of running windowless.
//!
//! The probe is macOS-only and runs in `.setup()` after `handle_cli`
//! returns `Launch`, so headless commands (`convert` / `export` /
//! `--version`) keep working over SSH. It fails OPEN: a probe error
//! launches normally whatever the SSH env vars say, so a probe failure
//! can never block a legitimate GUI launch (see the Dec 15 correction
//! below).
//!
//! Discrimination proven live on the Mac (Dec 7, 2026, standalone
//! SessionGetInfo probe, macOS 27.2.1): over SSH the call returns
//! status 0 with info 0x000196a4/0x000196a6 — graphic-access bit clear,
//! SSH_CLIENT/SSH_CONNECTION set; from a LaunchAgent in the logged-in
//! GUI session it returns info 0x000186b0 — graphic-access bit set, no
//! SSH vars.
//!
//! Correction (Dec 15, 2026): the bit alone is NOT a safe decider. On a
//! managed MacBook Air (macOS 27.2.1, Aqua session, console user logged
//! in) the bit read clear from local Terminal and Finder launches, so
//! the original bit-only refusal bricked every GUI launch from 2.0.32
//! on. Refusal now requires both signals — bit clear AND SSH markers —
//! which a real SSH launch always has. See `decide_gui_session`.

/// What `setup` should do after the session gate has had its say.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionGate {
    /// A GUI session is present — launch normally.
    Gui,
    /// No graphic access — refuse the GUI launch (exit code 3).
    /// Constructed only on macOS (and in tests) but matched
    /// unconditionally in `main`, so off macOS it would warn dead-code
    /// without this allow (seq 700).
    #[allow(dead_code)]
    NoGui,
}

/// The SSH launch markers: set by an SSH session, though they can also
/// leak into a GUI launch's environment (inherited from a shell profile
/// or a remote-desktop tool) — which is why they never refuse alone.
/// macOS-or-test only (seq 700): the live caller is the macOS probe
/// path, so other platforms must not compile it (dead-code
/// warning on every Linux/Windows build).
#[cfg(any(target_os = "macos", test))]
const SSH_ENV_VARS: [&str; 3] = ["SSH_CLIENT", "SSH_CONNECTION", "SSH_TTY"];

/// Pure predicate: true when any of the SSH launch markers is among the
/// given present variable names. Takes the environment as an explicit list
/// so tests can pass a fake env — the process env is global, so tests must
/// never mutate it. macOS-or-test only (seq 700, see `SSH_ENV_VARS`).
#[cfg(any(target_os = "macos", test))]
pub fn ssh_env_present<'a>(present_vars: impl IntoIterator<Item = &'a str>) -> bool {
    present_vars
        .into_iter()
        .any(|name| SSH_ENV_VARS.contains(&name))
}

/// The live version of [`ssh_env_present`]: which of the SSH markers are
/// set in this process's environment. macOS-only — the only caller is the
/// macOS probe path, so other platforms must not even compile it (an
/// unused function would warn on every Linux build).
#[cfg(target_os = "macos")]
pub fn ssh_env_present_live() -> bool {
    ssh_env_present(SSH_ENV_VARS.iter().copied().filter(|name| std::env::var_os(name).is_some()))
}

#[cfg(target_os = "macos")]
mod macos_probe {
    //! Security framework `SessionGetInfo` probe: per-security-session
    //! graphic access, which is what distinguishes an Aqua launch from an
    //! SSH launch as the same user. (`CGSessionCopyCurrentDictionary` can
    //! return the console session dict even from an SSH shell, so it may
    //! not discriminate; the graphic-access bit does.)
    //!
    //! Constants from the Security framework (`Session.h`, via
    //! objc2-security 0.3.0's generated docs): `callerSecuritySession` is
    //! the caller's own session, `sessionHasGraphicAccess` is the bit set
    //! exactly when the session may talk to the window server.

    /// `callerSecuritySession` — the caller's own security session.
    const CALLER_SECURITY_SESSION: u32 = u32::MAX; // 4294967295
    /// `sessionHasGraphicAccess` — the session may access the GUI.
    const SESSION_HAS_GRAPHIC_ACCESS: u32 = 0x0010;

    #[link(name = "Security", kind = "framework")]
    extern "C" {
        /// `OSStatus SessionGetInfo(SecuritySessionID session,
        /// SessionAttributeBits *sessionInfo, UInt32 *sessionInfoLen)`.
        /// Only `sessionInfo[0]` is read: the length out-param is ignored
        /// (it comes back with an undocumented value, 20512/24624 in the
        /// Mac probe runs — never relied on). The buffer is 8 entries
        /// wide so the call can never write past it.
        fn SessionGetInfo(session: u32, session_info: *mut u32, session_info_len: *mut u32) -> i32;
    }

    /// `Some(true)` — the session has graphic access; `Some(false)` — it
    /// does not; `None` — the probe itself failed (the caller launches
    /// anyway, failing open; there is no env-signal fallback).
    pub fn has_graphic_access() -> Option<bool> {
        let mut info = [0u32; 8];
        let mut len: u32 = info.len() as u32;
        let status = unsafe { SessionGetInfo(CALLER_SECURITY_SESSION, info.as_mut_ptr(), &mut len) };
        if status != 0 {
            return None;
        }
        Some(info[0] & SESSION_HAS_GRAPHIC_ACCESS != 0)
    }
}

/// Decide whether this process may open a GUI window, from the two
/// signals — the pure decision, so tests can cover every combination
/// without touching the process env or the macOS probe.
///
/// Refusal requires BOTH signals: the probe reporting no graphic access
/// AND SSH env markers present. A real SSH launch has both (proven live
/// Dec 7, 2026). Either signal alone launches:
///
/// - Probe says graphic access → launch, whatever the env says.
/// - Probe says no graphic access but no SSH markers → launch. The bit
///   alone must never refuse: on a managed MacBook Air (macOS 27.2.1,
///   `launchctl managername` = Aqua, console user logged in) the bit
///   read clear from local Terminal and Finder launches, bricking every
///   GUI launch from 2.0.32 on (diagnosed live Dec 15, 2026). A false
///   refusal is far worse than the windowless run the gate exists to
///   prevent, so the gate fails open unless SSH corroborates.
/// - Probe failed → launch (fail open — a probe failure must never
///   block a legit GUI launch). SSH markers with no probe verdict also
///   launch: env vars can leak into GUI sessions (inherited from a
///   shell profile or a remote-desktop tool), and only the probe + SSH
///   combination is proof of a non-GUI session.
///
/// macOS-or-test only (seq 700): off macOS `check_gui_session` never
/// calls it, so compiling it there only warned dead-code.
#[cfg(any(target_os = "macos", test))]
pub fn decide_gui_session(probe_graphic_access: Option<bool>, ssh_env: bool) -> SessionGate {
    match probe_graphic_access {
        Some(false) if ssh_env => SessionGate::NoGui,
        _ => SessionGate::Gui,
    }
}

/// Decide whether this process may open a GUI window.
///
/// - macOS: refuse only when the `SessionGetInfo` graphic-access bit is
///   clear AND SSH env markers are present (see `decide_gui_session`).
/// - Other platforms: no session concept applies; always launch. (An
///   SSH-launched Linux build may still show a window via X forwarding,
///   so the SSH env signal must never gate it.)
pub fn check_gui_session() -> SessionGate {
    #[cfg(target_os = "macos")]
    {
        decide_gui_session(macos_probe::has_graphic_access(), ssh_env_present_live())
    }
    #[cfg(not(target_os = "macos"))]
    {
        SessionGate::Gui
    }
}

/// The guidance printed when a GUI launch is refused for want of a GUI
/// session (exit code 3). Kept as a constant so the pin can assert on it
/// without running the app.
pub const NO_GUI_SESSION_MESSAGE: &str = "titer: no GUI session — this launch cannot show a window.\n\
Titer was started from a shell without graphic access (for example over SSH). \
macOS only lets a process in a GUI (Aqua) session talk to the window server, \
so the app would run without ever showing a window.\n\
Relaunch from the Mac itself — Terminal, or `open /Applications/Titer.app`.\n\
Headless commands still work over SSH: `titer convert …`, `titer export …`, `titer --version`.";


/// Seq 788: a refused launch must leave a visible, dated log trace in
/// app data — Dock-bounce + silent exit 3 is undiagnosable from a
/// support report. Pure formatter so tests pin the content; the caller
/// (main setup) owns the app-data path and the write. Values are the
/// two gate signals + version + timestamp; SSH marker VALUES are never
/// logged (they carry client IPs), only which markers were present.
pub fn refusal_log_line(
    timestamp_ms: u64,
    version: &str,
    probe_graphic_access: Option<bool>,
    ssh_markers_present: &[&str],
) -> String {
    let probe = match probe_graphic_access {
        Some(true) => "graphic-access",
        Some(false) => "no-graphic-access",
        None => "probe-failed",
    };
    format!(
        "titer session-gate refusal ts_ms={timestamp_ms} version={version} probe={probe} ssh_markers={} exit=3 reason=no-gui-session\n",
        if ssh_markers_present.is_empty() { "none".to_string() } else { ssh_markers_present.join(",") }
    )
}

// Sweep 144: cap the refusal log — a launch loop (a script retrying
// over SSH) appends one line per refusal forever otherwise. Past the
// cap the next refusal starts the file fresh; the newest trace, the
// one a support report needs, is always present.
const REFUSAL_LOG_MAX_BYTES: u64 = 256 * 1024;

/// Seq 788: append the refusal line to `<app_data>/session-gate.log`,
/// creating the directory if needed. Best-effort: a log failure must
/// never change the refusal (or turn it into a launch).

pub fn write_refusal_log(app_data_dir: &std::path::Path, line: &str) {
    use std::io::Write;
    let _ = std::fs::create_dir_all(app_data_dir);
    let path = app_data_dir.join("session-gate.log");
    // CodeRabbit #431: always append. Truncating via the open flags
    // left a non-append handle at offset zero, so a slower writer
    // could overwrite a newer trace appended meanwhile. Append mode
    // writes at the then-current end; set_len(0) on an oversized log
    // still starts it fresh.
    // Sweep 146: hold the file lock across the size check, the
    // truncation, and the append. Without it a writer that had
    // already seen an oversized log could set_len(0) AFTER a racing
    // writer appended its trace, deleting that trace — append mode
    // alone does not make check-then-truncate atomic.
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        // CodeRabbit #447: best-effort log must never block the refusal
        // exit behind a stuck lock holder — try_lock, skip the trace
        // if contended.
        if f.try_lock().is_err() {
            return;
        }
        if f.metadata().map(|m| m.len() > REFUSAL_LOG_MAX_BYTES).unwrap_or(false) {
            let _ = f.set_len(0);
        }
        let _ = f.write_all(line.as_bytes());
    }
}

/// Which SSH markers are present (names only, never values — seq 788).
#[cfg(target_os = "macos")]
pub fn ssh_markers_present_live() -> Vec<&'static str> {
    SSH_ENV_VARS.iter().copied().filter(|name| std::env::var_os(name).is_some()).collect()
}

/// Probe verdict for the refusal log (macOS); `None` elsewhere.
#[cfg(target_os = "macos")]
pub fn probe_graphic_access_live() -> Option<bool> {
    macos_probe::has_graphic_access()
}
#[cfg(not(target_os = "macos"))]
pub fn probe_graphic_access_live() -> Option<bool> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ssh_env_present_detects_each_marker() {
        // Each marker alone is enough — an SSH session sets at least one.
        assert!(ssh_env_present(["SSH_CLIENT"]));
        assert!(ssh_env_present(["SSH_CONNECTION"]));
        assert!(ssh_env_present(["SSH_TTY"]));
        assert!(ssh_env_present(["SSH_CLIENT", "SSH_CONNECTION", "SSH_TTY"]));
        // ...and a marker among other vars still counts.
        assert!(ssh_env_present(["HOME", "SSH_TTY", "PATH"]));
    }

    #[test]
    fn ssh_env_present_ignores_non_markers() {
        assert!(!ssh_env_present([] as [&str; 0]));
        assert!(!ssh_env_present(["HOME", "PATH", "SHELL"]));
        // Near-misses are not markers: a prefix or a longer name must not
        // trip the gate (fail open, never fail a legit GUI launch).
        assert!(!ssh_env_present(["SSH_AUTH_SOCK"]));
        assert!(!ssh_env_present(["SSH"]));
        assert!(!ssh_env_present(["MY_SSH_CLIENT"]));
    }

    #[test]
    fn decide_gui_session_covers_every_combination() {
        // Refusal needs BOTH signals — the only combination that is
        // proof of a non-GUI (SSH) session.
        assert_eq!(decide_gui_session(Some(false), true), SessionGate::NoGui);
        // Probe says graphic access: launch, whatever the env says.
        assert_eq!(decide_gui_session(Some(true), false), SessionGate::Gui);
        assert_eq!(decide_gui_session(Some(true), true), SessionGate::Gui);
        // Bit clear but no SSH markers: launch. The bit alone bricked
        // every GUI launch on a managed MacBook Air whose session was
        // Aqua with the console user logged in (Dec 15, 2026) — a false
        // refusal must never happen again.
        assert_eq!(decide_gui_session(Some(false), false), SessionGate::Gui);
        // Probe failed: fail open, even with SSH markers — env vars can
        // leak into GUI sessions, and without the probe there is no
        // proof of a non-GUI session.
        assert_eq!(decide_gui_session(None, true), SessionGate::Gui);
        assert_eq!(decide_gui_session(None, false), SessionGate::Gui);
    }

    // macOS-only gate: the live SessionGetInfo probe decides, and a
    // headless host (GitHub's macOS runners run outside any Aqua
    // session) correctly reports NoGui — so this assertion can only
    // hold on a non-macOS host or a Mac in a GUI session. The probe's
    // discrimination is proven live on the Mac, not here — see the
    // #677 Mac validation in the release record. Standing behaviour on
    // main (sweep 110: the "dispatch-branch CI fix only" note was
    // stale once the fix merged): this test failed on macos-latest
    // in the 2.0.34 tag run while the gate Mac's GUI-session run
    // passed it, so it runs off macOS only.
    #[cfg(not(target_os = "macos"))]
    #[test]
    fn check_gui_session_is_a_noop_off_macos() {
        // The gate is macOS-only: on this (Linux) build host it must let
        // the launch through regardless of the SSH env in the test process.
        // The macOS probe's discrimination is proven live on the Mac, not
        // here — see the #677 Mac validation in the release record.
        assert_eq!(check_gui_session(), SessionGate::Gui);
    }

    #[test]
    fn refusal_log_line_names_reason_without_marker_values_seq788() {
        let line = refusal_log_line(1_800_000_000_000, "2.13.0", Some(false), &["SSH_CLIENT", "SSH_TTY"]);
        assert!(line.contains("ts_ms=1800000000000"), "{line}");
        assert!(line.contains("version=2.13.0"), "{line}");
        assert!(line.contains("probe=no-graphic-access"), "{line}");
        assert!(line.contains("ssh_markers=SSH_CLIENT,SSH_TTY"), "{line}");
        assert!(line.contains("exit=3"), "{line}");
        assert!(line.ends_with('\n'), "one line per refusal: {line:?}");
    }

    #[test]
    fn write_refusal_log_appends_dated_trace_seq788() {
        let dir = std::env::temp_dir().join(format!("titer-session-gate-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        write_refusal_log(&dir, &refusal_log_line(1, "2.13.0", Some(false), &["SSH_CLIENT"]));
        write_refusal_log(&dir, &refusal_log_line(2, "2.13.0", Some(false), &["SSH_CLIENT"]));
        let text = std::fs::read_to_string(dir.join("session-gate.log")).expect("log exists");
        assert_eq!(text.lines().count(), 2, "refusals append, never truncate: {text}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn refusal_log_is_capped_sweep144() {
        let dir = std::env::temp_dir().join(format!("titer-session-gate-cap-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("dir");
        std::fs::write(dir.join("session-gate.log"), vec![b'x'; (REFUSAL_LOG_MAX_BYTES + 1) as usize])
            .expect("oversized log");
        write_refusal_log(&dir, &refusal_log_line(3, "2.13.1", Some(false), &["SSH_CLIENT"]));
        let text = std::fs::read_to_string(dir.join("session-gate.log")).expect("log exists");
        assert_eq!(text.lines().count(), 1, "oversized log restarts with the newest trace: {text}");
        assert!(text.contains("ts_ms=3"), "{text}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
