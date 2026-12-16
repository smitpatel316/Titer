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
}
