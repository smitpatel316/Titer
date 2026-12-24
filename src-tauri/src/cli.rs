//! The `titer` command tool (2.0.22): the app binary is its own CLI, via
//! the Tauri CLI plugin (clap-based). The surface lives in exactly one
//! place — `plugins.cli` in `tauri.conf.json` — and this module is the
//! only code that reads it, so the shell never has two argv parsers to
//! disagree. It replaces the hand-rolled `cli_project_files` /
//! `open_cli_args` path, which opened `.hlx` files and silently skipped
//! everything else: a bad path now errors instead of vanishing.
//!
//! What runs where:
//! - `--help` / `--version` print to stdout and exit 0, before any window
//!   opens (the plugin turns clap's DisplayHelp/DisplayVersion into
//!   `help`/`version` matches — see `handle_cli`). A parse error prints
//!   clap's message to stderr and exits 2.
//! - `open <file...>` validates its files (`.hlx` / `.pzt` / `.fcs`,
//!   must exist) and hands them to the normal GUI launch — an `.fcs`
//!   imports as a flow sample there (the frontend routes it), which
//!   is also how a Windows/Linux file-association double-click on an
//!   `.fcs` arrives (argv, no Finder Opened event). A Prism file is refused
//!   with a pointer at File > Import Prism File — the frontend refuses
//!   one opened straight from the Finder the same way (FF-F15), so the
//!   CLI does not pretend it can open one either.
//! - `convert <in> <out>` and `export ...` run headless, with no GUI at
//!   all: they only touch Titer's own project formats (`.hlx` / `.pzt`)
//!   and the project JSON inside them. Prism import/export live in the
//!   frontend (`src/lib/pzfx.ts`, `pzfx-write.ts`), so the CLI refuses
//!   Prism paths for convert/export with a clear pointer instead of a
//!   half-conversion.
//! - Human-driven only: no MCP tool, no AI-chat path, no
//!   `titer_run_script` wiring references this module (pinned in
//!   tests/checks.ts).
//!
//! Windows note: release builds are GUI-subsystem (`windows_subsystem`
//! in main.rs), so the process starts with no console and its standard
//! handles are invalid or inherited-only. `ensure_windows_console`
//! (called first in `main`) repairs that before any CLI output: it
//! duplicates any valid inherited handles (file/pipe redirection —
//! `AttachConsole` overwrites the standard-handle table, so attaching
//! first would silently divert `--help > file` output back to the
//! console), attaches to the parent console when there is one, and
//! only for headless CLI args with no parent console and no inherited
//! output handle allocates a console so the output is not lost. A
//! plain GUI launch allocates nothing and shows no console window.

use crate::diag::{diag_eprint, diag_eprintln};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri_plugin_cli::{ArgData, CliExt, Matches};

/// What `setup` should do after the CLI has had its say: launch the GUI
/// with these (already validated) files to open, or stop — a CLI exit
/// means no window, no session restore, and no MCP autostart.
pub enum CliDecision {
    Launch(Vec<String>),
    Exit,
}

/// Flush buffered stdout/stderr before Tauri's exit path reaches
/// `std::process::exit`, which does not run destructors. `print!` to a
/// redirected stdout is block-buffered, so an unflushed tail (the last
/// line of `--help`, an export with no trailing newline) could be lost
/// on exactly the headless paths that print then exit.
fn flush_stdio() {
    use std::io::Write as _;
    let _ = std::io::stdout().flush();
    let _ = std::io::stderr().flush();
}

fn exit_app(app: &AppHandle, code: i32) {
    flush_stdio();
    app.exit(code);
}

/// Whether argv (excluding argv[0]) asks for headless CLI output: a
/// flag (`--help`, `--version`, an unknown flag that can only be a CLI
/// attempt) or one of the headless subcommands. Bare file paths and
/// `open` are GUI launches and never need a console of their own.
pub fn argv_needs_console(args: &[String]) -> bool {
    args.iter().any(|arg| {
        arg.starts_with('-')
            || matches!(
                arg.as_str(),
                "convert" | "export" | "inspect" | "validate" | "diff" | "results" | "report"
            )
    })
}

/// What to do with one standard stream after a console attach attempt.
/// (`allow(dead_code)`: the Windows path and the unit tests use these
/// decision helpers; a non-Windows release build references neither.)
#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StreamRepair {
    /// A valid handle was inherited (console, file, or pipe): put the
    /// pre-attach duplicate back, undoing AttachConsole's overwrite.
    RestoreSaved,
    /// A valid handle was inherited but duplicating it failed
    /// (sweep 135): put the ORIGINAL handle value back — the handle
    /// object itself survives AttachConsole's std-table overwrite,
    /// so restoring it undoes the diversion to the parent console
    /// the duplicate was meant to prevent.
    RestoreOriginal,
    /// The stream was missing and a console is now available: leave it
    /// pointed at the console (or, for an allocated console, open
    /// CONIN$/CONOUT$ explicitly in `ensure_windows_console`).
    UseConsole,
    /// The stream was missing and there is no console: leave it missing.
    LeaveMissing,
}

/// The per-stream repair decision, extracted so it is unit-testable on
/// every platform (the FFI that applies it is Windows-only).
#[allow(dead_code)]
pub fn stream_repair(
    saved_valid: bool,
    inherited_valid: bool,
    console_available: bool,
) -> StreamRepair {
    if saved_valid {
        StreamRepair::RestoreSaved
    } else if inherited_valid {
        // Sweep 135: valid-but-unduplicable is not missing — the
        // old two-way decision read it as UseConsole, and on an
        // AttachConsole (not AllocConsole) success nothing restored
        // it, so `--help > file` output went to the parent console
        // and the file stayed empty.
        StreamRepair::RestoreOriginal
    } else if console_available {
        StreamRepair::UseConsole
    } else {
        StreamRepair::LeaveMissing
    }
}

/// Allocate a new console only to rescue headless CLI output: the
/// caller asked for CLI output (`needs_console`), no parent console
/// attached, and at least one output stream (stdout/stderr) has no
/// inherited handle to write to. A GUI launch never allocates — that
/// is the no-flashing-console-window invariant of `windows_subsystem`.
#[allow(dead_code)]
pub fn should_alloc_console(needs_console: bool, console_attached: bool, output_missing: bool) -> bool {
    needs_console && !console_attached && output_missing
}

/// Repair the standard handles on Windows before any CLI output (see
/// the module doc). Runs first in `main`, before the Tauri builder —
/// and therefore before the CLI plugin parses argv or anything prints.
/// No-op off Windows, where a terminal launch always has stdio.
#[cfg(windows)]
pub fn ensure_windows_console(needs_console: bool) {
    type Handle = *mut std::ffi::c_void;
    const STD_INPUT: u32 = 0xFFFF_FFF6;
    const STD_OUTPUT: u32 = 0xFFFF_FFF5;
    const STD_ERROR: u32 = 0xFFFF_FFF4;
    const ATTACH_PARENT_PROCESS: u32 = 0xFFFF_FFFF;
    const ERROR_ACCESS_DENIED: u32 = 5;
    const DUPLICATE_SAME_ACCESS: u32 = 2;
    unsafe {
        extern "system" {
            fn AttachConsole(process_id: u32) -> i32;
            fn AllocConsole() -> i32;
            fn GetStdHandle(std_handle: u32) -> Handle;
            fn SetStdHandle(std_handle: u32, handle: Handle) -> i32;
            fn DuplicateHandle(
                source_process: Handle,
                source: Handle,
                target_process: Handle,
                target: *mut Handle,
                access: u32,
                inherit: i32,
                options: u32,
            ) -> i32;
            fn GetCurrentProcess() -> Handle;
            fn SetHandleInformation(handle: Handle, mask: u32, flags: u32) -> i32;
            fn GetLastError() -> u32;
            fn CreateFileA(
                file_name: *const u8,
                access: u32,
                share_mode: u32,
                security_attributes: *mut std::ffi::c_void,
                creation_disposition: u32,
                flags_and_attributes: u32,
                template_file: Handle,
            ) -> Handle;
        }
        let valid = |handle: Handle| !handle.is_null() && handle as usize != usize::MAX;
        let ids = [STD_INPUT, STD_OUTPUT, STD_ERROR];
        // Duplicate every valid inherited handle BEFORE attaching:
        // AttachConsole overwrites the process standard-handle table,
        // so a redirected stdout (`--help > file`, a pipe into a
        // consumer) would otherwise be replaced by the parent console
        // and the file/pipe would receive nothing.
        let mut saved: [Option<Handle>; 3] = [None, None, None];
        // Sweep 134: track inherited validity separately from the
        // duplicate — a valid handle whose DuplicateHandle failed is
        // NOT a missing stream, and must not read as one below (it
        // allocated a console window for output that already had a
        // redirected destination).
        let mut inherited_valid = [false; 3];
        // Sweep 135: the original handle values, kept as the
        // fallback restore target when DuplicateHandle fails.
        let mut original: [Option<Handle>; 3] = [None, None, None];
        for (index, (slot, id)) in saved.iter_mut().zip(ids).enumerate() {
            let handle = GetStdHandle(id);
            inherited_valid[index] = valid(handle);
            if valid(handle) {
                original[index] = Some(handle);
                let mut copy: Handle = std::ptr::null_mut();
                if DuplicateHandle(
                    GetCurrentProcess(),
                    handle,
                    GetCurrentProcess(),
                    &mut copy,
                    0,
                    0,
                    DUPLICATE_SAME_ACCESS,
                ) != 0
                    && valid(copy)
                {
                    // Duplicates are non-inheritable by default; std
                    // handles are the ones children (updater helper,
                    // terminal/pty spawns) may inherit, so keep that.
                    let _ = SetHandleInformation(copy, 0x1, 0x1);
                    *slot = Some(copy);
                }
            }
        }
        let attached = AttachConsole(ATTACH_PARENT_PROCESS) != 0;
        // ERROR_ACCESS_DENIED means already attached (a debug
        // console-subsystem build): the inherited handles are the
        // console's, and the restore below puts the same handles back.
        let console_attached = attached || GetLastError() == ERROR_ACCESS_DENIED;
        let output_missing = !inherited_valid[1] || !inherited_valid[2];
        let mut allocated = false;
        if should_alloc_console(needs_console, console_attached, output_missing) {
            allocated = AllocConsole() != 0;
        }
        let console_available = console_attached || allocated;
        for (index, id) in ids.iter().enumerate() {
            match stream_repair(
                saved[index].is_some(),
                inherited_valid[index],
                console_available,
            ) {
                StreamRepair::RestoreSaved => {
                    // The restored duplicate intentionally stays open
                    // for the life of the process, like a std handle.
                    let _ = SetStdHandle(*id, saved[index].expect("saved handle"));
                }
                StreamRepair::RestoreOriginal => {
                    // DuplicateHandle failed (sweep 135): restore the
                    // inherited handle itself, undoing the parent
                    // console AttachConsole installed over it.
                    let _ = SetStdHandle(*id, original[index].expect("original handle"));
                }
                StreamRepair::UseConsole if allocated => {
                    // AllocConsole creates the console; point the
                    // missing streams at it explicitly.
                    let (name, access): (&[u8], u32) =
                        if *id == STD_INPUT { (b"CONIN$\0", 0x8000_0000) } else { (b"CONOUT$\0", 0x4000_0000) };
                    let handle =
                        CreateFileA(name.as_ptr(), access, 0x3, std::ptr::null_mut(), 3, 0, std::ptr::null_mut());
                    if valid(handle) {
                        let _ = SetStdHandle(*id, handle);
                    }
                }
                StreamRepair::UseConsole | StreamRepair::LeaveMissing => {}
            }
        }
    }
}

#[cfg(not(windows))]
pub fn ensure_windows_console(_needs_console: bool) {}

/// The value of a parsed argument: a flag is a bool, a single value a
/// string, a multiple value an array, an absent one null (the plugin
/// inserts every configured arg, so absence is `Null`, not a missing key).
fn arg_string(matches: &Matches, name: &str) -> Option<String> {
    matches
        .args
        .get(name)
        .and_then(|a: &ArgData| a.value.as_str())
        .map(str::to_owned)
}

fn arg_bool(matches: &Matches, name: &str) -> bool {
    matches
        .args
        .get(name)
        .and_then(|a: &ArgData| a.value.as_bool())
        .unwrap_or(false)
}

fn arg_strings(matches: &Matches, name: &str) -> Vec<String> {
    matches
        .args
        .get(name)
        .and_then(|a: &ArgData| a.value.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default()
}

/// Identity of an existing file object, where the platform exposes
/// one: device+inode on Unix, volume+file-index on Windows. Used to
/// bind a direct write to the object that was checked, never to a
/// pathname that may have been swapped since (CodeRabbit #464).
#[cfg(unix)]
type FileIdentity = (u64, u64);
#[cfg(windows)]
type FileIdentity = (u32, u32, u32);
#[cfg(not(any(unix, windows)))]
type FileIdentity = ();

#[cfg(unix)]
fn metadata_identity(meta: &fs::Metadata) -> Option<FileIdentity> {
    use std::os::unix::fs::MetadataExt as _;
    Some((meta.dev(), meta.ino()))
}
// No Windows variant: std Metadata carries no volume/file-index
// there, so a metadata-derived identity could only be None — and
// passing that None as an expected target made every Windows
// symlink write-through fail closed (sweep 159). Windows callers
// must use handle_identity/path_identity, which open the object.
#[cfg(not(any(unix, windows)))]
fn metadata_identity(_meta: &fs::Metadata) -> Option<FileIdentity> {
    None
}

#[cfg(windows)]
fn handle_identity(file: &fs::File) -> Option<FileIdentity> {
    use std::os::windows::io::AsRawHandle as _;
    #[repr(C)]
    #[derive(Default)]
    struct ByHandleFileInformation {
        file_attributes: u32,
        creation_time: [u32; 2],
        last_access_time: [u32; 2],
        last_write_time: [u32; 2],
        volume_serial_number: u32,
        file_size_high: u32,
        file_size_low: u32,
        number_of_links: u32,
        file_index_high: u32,
        file_index_low: u32,
    }
    extern "system" {
        fn GetFileInformationByHandle(
            file: *mut std::ffi::c_void,
            information: *mut ByHandleFileInformation,
        ) -> i32;
    }
    let mut info = ByHandleFileInformation::default();
    let ok = unsafe {
        GetFileInformationByHandle(file.as_raw_handle(), &mut info)
    };
    (ok != 0).then_some((
        info.volume_serial_number,
        info.file_index_high,
        info.file_index_low,
    ))
}
#[cfg(not(windows))]
fn handle_identity(file: &fs::File) -> Option<FileIdentity> {
    file.metadata().ok().and_then(|meta| metadata_identity(&meta))
}

/// Identity of the file a path names, following links (the project
/// path may itself be a symlink to the project).
fn path_identity(path: &Path) -> Option<FileIdentity> {
    #[cfg(windows)]
    {
        fs::File::open(path).ok().and_then(|file| handle_identity(&file))
    }
    #[cfg(not(windows))]
    {
        fs::metadata(path).ok().and_then(|meta| metadata_identity(&meta))
    }
}

/// Classify a symlink's target and capture its identity from the
/// same resolution (sweep 160): the old code took the target kind
/// from one `fs::metadata` and then re-resolved the pathname with
/// `path_identity` for the identity, so a link rebound between the
/// two named target B's identity for target A's classification —
/// the open-time binding then faithfully bound the wrong object.
/// Unix derives the identity from the classified metadata itself;
/// Windows opens the target once (access_mode(0): neither read
/// nor write, so a write-only or write-locked target still
/// classifies — the write path opens it for writing itself later)
/// and takes metadata and identity from that one handle. If the
/// Windows open fails, metadata alone still classifies for the
/// rename path, but the identity is None and any write-through
/// fails closed rather than following an unverified link.
fn classify_symlink_target(out: &Path) -> (Option<fs::Metadata>, Option<FileIdentity>) {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt as _;
        if let Ok(file) = fs::OpenOptions::new().access_mode(0).open(out) {
            let identity = handle_identity(&file);
            if let Ok(meta) = file.metadata() {
                return (Some(meta), identity);
            }
        }
        (fs::metadata(out).ok(), None)
    }
    #[cfg(not(windows))]
    {
        let target = fs::metadata(out).ok();
        let identity = target.as_ref().and_then(metadata_identity);
        (target, identity)
    }
}

/// Identity of the directory entry itself, without following a final
/// symlink — for revalidating that a pre-opened direct-write file is
/// still the entry the output path names.
fn entry_identity(path: &Path) -> Option<FileIdentity> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt as _;
        // FILE_FLAG_OPEN_REPARSE_POINT: open the link itself.
        fs::OpenOptions::new()
            .read(true)
            .custom_flags(0x0020_0000)
            .open(path)
            .ok()
            .and_then(|file| handle_identity(&file))
    }
    #[cfg(not(windows))]
    {
        fs::symlink_metadata(path)
            .ok()
            .and_then(|meta| metadata_identity(&meta))
    }
}

/// True when two paths name the same existing file (canonical compare,
/// so `x.hlx`, `./x.hlx` and a symlink to it all match, plus file
/// identity so a hard link matches too). A headless verb's `-o` must
/// never overwrite the project it just read (sweep 156 for `results`,
/// sweep 157 for `report`/`export`).
fn same_existing_file(a: &str, b: &str) -> bool {
    if fs::canonicalize(a)
        .ok()
        .zip(fs::canonicalize(b).ok())
        .is_some_and(|(x, y)| x == y)
    {
        return true;
    }
    match (path_identity(Path::new(a)), path_identity(Path::new(b))) {
        (Some(x), Some(y)) => x == y,
        _ => false,
    }
}

/// Open an existing destination for a direct (in-place) write and
/// validate the opened object: right kind (regular vs non-regular),
/// not the project file. By default a final symlink is not followed
/// (a swapped-in link fails the open); `follow_symlink` is only for
/// a destination the user named as a symlink on purpose (sweep 158:
/// `-o /dev/stdout`, a link to a FIFO/device, or a link to a regular
/// file in a read-only directory) — then the opened object must
/// still be the very target that was checked before the open, so a
/// pathname swap cannot redirect the write. The returned handle is
/// the checked object — writing through it can never be redirected
/// by a pathname swap (CodeRabbit #464).
fn open_validated_direct(
    out: &Path,
    regular: bool,
    follow_symlink: bool,
    expected_target: Option<FileIdentity>,
    project_identity: Option<FileIdentity>,
) -> Result<fs::File, String> {
    // `expected_target` is the identity of the symlink target as
    // classified by the caller, bound against the opened handle
    // below (follow case only) — re-resolving the pathname here
    // would let a swapped link redirect the write to a different
    // target of the same kind (CodeRabbit #469). `project_identity`
    // is retained from before the project was read, so renaming the
    // project away afterwards cannot disable the overwrite guard.
    let mut options = fs::OpenOptions::new();
    options.write(true).truncate(false);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt as _;
        // O_NOFOLLOW: a swapped-in symlink fails the open instead of
        // redirecting the write to its target.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        const O_NOFOLLOW: i32 = 0x0100;
        #[cfg(any(target_os = "linux", target_os = "android"))]
        const O_NOFOLLOW: i32 = 0o400000;
        #[cfg(not(any(
            target_os = "macos",
            target_os = "ios",
            target_os = "linux",
            target_os = "android"
        )))]
        const O_NOFOLLOW: i32 = 0;
        if !follow_symlink {
            options.custom_flags(O_NOFOLLOW);
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt as _;
        // FILE_FLAG_OPEN_REPARSE_POINT: open a symlink itself, so the
        // metadata check below can refuse it.
        if !follow_symlink {
            options.custom_flags(0x0020_0000);
        }
    }
    let file = options
        .open(out)
        .map_err(|err| format!("could not write \"{}\": {err}", out.display()))?;
    let meta = file
        .metadata()
        .map_err(|err| format!("could not write \"{}\": {err}", out.display()))?;
    let kind = meta.file_type();
    if (!follow_symlink && kind.is_symlink()) || kind.is_file() != regular {
        return Err(format!(
            "could not write \"{}\": destination changed kind",
            out.display()
        ));
    }
    let opened_id = handle_identity(&file);
    if follow_symlink {
        // Fail closed where identities exist: an unbindable target
        // is not written through.
        #[cfg(any(unix, windows))]
        if !matches!((opened_id, expected_target), (Some(a), Some(b)) if a == b) {
            return Err(format!(
                "could not write \"{}\": destination changed kind",
                out.display()
            ));
        }
        #[cfg(not(any(unix, windows)))]
        let _ = expected_target;
    }
    if let (Some(opened), Some(project_id)) = (opened_id, project_identity) {
        if opened == project_id {
            return Err(format!(
                "output path \"{}\" is the project file itself — refusing to overwrite it",
                out.display()
            ));
        }
    } else if regular {
        // A regular-file direct write without BOTH identities
        // cannot prove it is not truncating the project: a missing
        // retained project identity and a missing opened-handle
        // identity (sweep 159: this used to fail open when only
        // the opened identity was None) both refuse.
        #[cfg(any(unix, windows))]
        {
            return Err(format!(
                "could not write \"{}\": {} identity unavailable",
                out.display(),
                if project_identity.is_none() {
                    "project"
                } else {
                    "destination"
                }
            ));
        }
    }
    Ok(file)
}

/// Write through a validated direct handle. Regular files are
/// truncated through the handle (the checked object, whatever the
/// pathname names now); non-regular destinations (/dev/null, FIFO)
/// are written through without truncation.
fn write_validated_direct(
    file: &mut fs::File,
    out_path: &str,
    rendered: &[u8],
    truncate: bool,
) -> Result<(), String> {
    use std::io::{Seek as _, SeekFrom, Write as _};
    let write = (|| -> std::io::Result<()> {
        if truncate {
            file.seek(SeekFrom::Start(0))?;
            file.set_len(0)?;
        }
        file.write_all(rendered)?;
        // fsync is meaningless (and EINVAL on Linux) for /dev/null
        // and FIFOs; only regular files sync.
        if truncate {
            file.sync_all()?;
        }
        Ok(())
    })();
    write.map_err(|err| format!("could not write \"{out_path}\": {err}"))
}

/// Final mode for a brand-new CLI output, from the mode the kernel
/// actually gave a probe file created 0666 in the same directory:
/// creation already applied the process umask, so this is exactly
/// `0666 & ~umask` (what a plain `fs::write` would produce) with any
/// type/execute bits stripped. Probing avoids reading the umask
/// directly — no libc dependency (none is declared) and no
/// process-wide umask read-and-restore race against other threads
/// creating files (sweep 158).
#[cfg(unix)]
fn fresh_output_mode(created_mode: u32) -> u32 {
    created_mode & 0o666
}

/// Probe `dir` for the umask-masked fresh-file mode (see
/// `fresh_output_mode`): create an empty 0666 probe, stat it, remove
/// it. The probe never holds contents, so its brief existence at
/// final permissions leaks nothing; the real temp stays 0600 until
/// its bytes are synced. Any probe failure keeps the output
/// owner-only rather than guessing wider.
#[cfg(unix)]
fn probe_fresh_output_mode(dir: &Path) -> u32 {
    use std::os::unix::fs::{OpenOptionsExt as _, PermissionsExt as _};
    for attempt in 0..16 {
        let probe = dir.join(format!(".titer-cli-out-probe-{}-{attempt}", std::process::id()));
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o666)
            .open(&probe)
        {
            Ok(file) => {
                let mode = file
                    .metadata()
                    .map(|meta| fresh_output_mode(meta.permissions().mode()))
                    .unwrap_or(0o600);
                drop(file);
                let _ = fs::remove_file(&probe);
                return mode;
            }
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return 0o600,
        }
    }
    0o600
}

/// Write a headless verb's `-o` output without ever truncating the
/// project it read (CodeRabbit #461/#464): refuse the project itself
/// (canonical or hard-link identity), then write a fresh temp file in
/// the output's directory — created owner-only (0600) before any
/// bytes land, final permissions applied after — and rename it over
/// the output entry. The rename replaces a symlink/hard-link entry
/// itself, never its target — except a symlink to a non-regular
/// target (`-o /dev/stdout`, `/dev/fd/1`, a FIFO/device), which
/// cannot be rename-replaced and is written through its validated
/// target handle instead (sweep 158). Where rename cannot work
/// (read-only directory, writable existing file or symlink target;
/// non-regular destinations), the write goes through a pre-opened
/// validated handle, never a pathname reopen. A brand-new output
/// gets `0666 & ~umask`, never a forced 0644 (sweep 158).
/// Whether a CLI output is a stream the user named explicitly
/// (`-o /dev/stdout` may write through a link to a FIFO/device) or
/// a file the verb promises to publish (`convert`, `export --all`:
/// success must leave a regular file at the destination, atomically
/// — never bytes sent to a link's non-regular target, never an
/// in-place truncation fallback) (CodeRabbit #469).
#[derive(Clone, Copy, PartialEq, Eq)]
enum CliOutputPolicy {
    Stream,
    PublishFile,
}

#[cfg(test)]
fn write_cli_output(out_path: &str, project: &str, rendered: &[u8]) -> Result<(), String> {
    write_cli_output_policy(
        out_path,
        project,
        path_identity(Path::new(project)),
        CliOutputPolicy::Stream,
        rendered,
    )
}

fn write_cli_output_policy(
    out_path: &str,
    project: &str,
    project_identity: Option<FileIdentity>,
    policy: CliOutputPolicy,
    rendered: &[u8],
) -> Result<(), String> {
    if same_existing_file(out_path, project)
        || matches!(
            (path_identity(Path::new(out_path)), project_identity),
            (Some(a), Some(b)) if a == b
        )
    {
        return Err(format!(
            "output path \"{out_path}\" is the project file itself — refusing to overwrite it"
        ));
    }
    let out = Path::new(out_path);
    let existing = fs::symlink_metadata(out).ok();
    // Metadata of a symlink's target, following the link (None for a
    // non-symlink or a dangling link), with the identity of that
    // very target from the same resolution (sweep 160 — see
    // classify_symlink_target; sweep 159's path_identity re-resolve
    // could rebind A->B between classification and identity, and
    // metadata_identity alone cannot exist on Windows, where its
    // None made open_validated_direct refuse every symlink
    // write-through).
    let (target, classified_target_identity) = if existing
        .as_ref()
        .is_some_and(|meta| meta.file_type().is_symlink())
    {
        classify_symlink_target(out)
    } else {
        (None, None)
    };
    if let Some(meta) = &existing {
        let kind = meta.file_type();
        if !kind.is_file() && !kind.is_symlink() {
            if policy == CliOutputPolicy::PublishFile {
                return Err(format!(
                    "could not write \"{out_path}\": destination is not a regular file"
                ));
            }
            // /dev/null, a FIFO, a device: cannot be rename-replaced,
            // so write through the validated handle directly.
            let mut file = open_validated_direct(out, false, false, None, project_identity)?;
            return write_validated_direct(&mut file, out_path, rendered, false);
        }
        if kind.is_symlink() {
            if let Some(target_meta) = &target {
                if !target_meta.file_type().is_file() {
                    if policy == CliOutputPolicy::PublishFile {
                        return Err(format!(
                            "could not write \"{out_path}\": destination is a link to a non-regular file"
                        ));
                    }
                    // Sweep 158: `-o /dev/stdout` (and /dev/fd/1, a
                    // symlink to a FIFO/device) — the link itself
                    // cannot be rename-replaced (temp creation in
                    // /dev fails), so write through the validated
                    // target handle, link intact, exactly as the
                    // pre-window fs::write followed the link. The
                    // open binds the checked target identity and
                    // refuses the project file.
                    // Sweep 160: an identity that could not be
                    // captured at classification (e.g. the Windows
                    // target open failed) refuses distinctly here
                    // instead of surfacing as a kind change.
                    #[cfg(any(unix, windows))]
                    if classified_target_identity.is_none() {
                        return Err(format!(
                            "could not write \"{out_path}\": could not verify the symlink target's identity — refusing to write through it"
                        ));
                    }
                    let mut file = open_validated_direct(
                        out,
                        false,
                        true,
                        classified_target_identity,
                        project_identity,
                    )?;
                    return write_validated_direct(&mut file, out_path, rendered, false);
                }
            }
        }
    }
    // Preserve an existing regular file's permissions (a 0600 output
    // must not come back umask-default after rename). A symlink to a
    // regular file is still rename-replaced as an entry, but carries
    // its target's permissions/ownership, not a forced 0644
    // (sweep 158).
    let carry_meta = match (&existing, &target) {
        (Some(meta), _) if meta.file_type().is_file() => Some(meta.clone()),
        (Some(meta), Some(target_meta))
            if meta.file_type().is_symlink() && target_meta.file_type().is_file() =>
        {
            Some(target_meta.clone())
        }
        _ => None,
    };
    let existing_permissions = carry_meta.as_ref().map(|meta| meta.permissions());
    // The direct fallback follows the link only when the named entry
    // is a symlink to a regular file (read-only directory case); a
    // plain regular entry keeps the no-follow open.
    let fallback_follows_link = matches!(
        (&existing, &target),
        (Some(meta), Some(target_meta))
            if meta.file_type().is_symlink() && target_meta.file_type().is_file()
    );
    // Pre-open the existing regular file as the direct-write fallback
    // BEFORE staging the temp: the handle binds the checked object,
    // so a later pathname swap cannot redirect the fallback into the
    // project. A read-only existing file simply has no fallback —
    // the rename path can still replace it in a writable directory.
    let mut direct_fallback = if policy == CliOutputPolicy::Stream && existing_permissions.is_some()
    {
        let expected = if fallback_follows_link {
            classified_target_identity
        } else {
            None
        };
        open_validated_direct(out, true, fallback_follows_link, expected, project_identity).ok()
    } else {
        None
    };
    // Identity the pathname must still name for the fallback to be
    // used: the entry itself, or — when the fallback followed a
    // symlink to its target — that target.
    let fallback_path_identity = |out: &Path| {
        if fallback_follows_link {
            path_identity(out)
        } else {
            entry_identity(out)
        }
    };
    let dir = out
        .parent()
        .filter(|d| !d.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    for attempt in 0..16 {
        let tmp = dir.join(format!(
            ".titer-cli-out-{}-{attempt}",
            std::process::id()
        ));
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt as _;
            // Owner-only from creation: protected contents are never
            // readable through the temp under default permissions
            // (CodeRabbit #464). Final permissions are applied below,
            // after the bytes are synced.
            options.mode(0o600);
        }
        match options.open(&tmp) {
            Ok(mut file) => {
                use std::io::Write as _;
                // Final permissions are computed now but applied
                // only AFTER the rename publishes the file: widening
                // the staged temp first would let another local
                // principal who can reach the directory rewrite the
                // synced bytes before publication (CodeRabbit #469).
                // The temp stays owner-only (0600) until it is the
                // destination.
                let mut final_permissions: Option<fs::Permissions> = None;
                let written = file.write_all(rendered).and_then(|()| file.sync_all());
                if written.is_ok() {
                    {
                        #[cfg(unix)]
                        {
                            use std::os::unix::fs::{MetadataExt as _, PermissionsExt as _};
                            // Carry the existing file's owner/group
                            // where permitted, so group access does
                            // not silently change hands; if the group
                            // cannot be carried, drop group bits
                            // rather than grant a different group.
                            let mode = match &carry_meta {
                                Some(meta) => {
                                    extern "C" {
                                        fn fchown(fd: i32, uid: u32, gid: u32) -> i32;
                                    }
                                    use std::os::unix::io::AsRawFd as _;
                                    let _ = unsafe {
                                        fchown(file.as_raw_fd(), meta.uid(), meta.gid())
                                    };
                                    let mut mode = meta.permissions().mode() & 0o777;
                                    if let Ok(tmp_meta) = file.metadata() {
                                        if tmp_meta.gid() != meta.gid() {
                                            mode &= !0o070;
                                        }
                                    }
                                    mode
                                }
                                // Sweep 158: a fresh output (or a
                                // dangling symlink being replaced)
                                // gets 0666 & ~umask via the probe,
                                // never a forced world-readable 0644
                                // under a restrictive umask.
                                None => probe_fresh_output_mode(dir),
                            };
                            final_permissions = Some(fs::Permissions::from_mode(mode));
                        }
                        #[cfg(not(unix))]
                        {
                            final_permissions = existing_permissions.clone();
                        }
                    }
                }
                // Sweep 159: on Unix the staged handle stays open
                // across the rename so final permissions are
                // applied through it (fchmod) — chmod by pathname
                // after the rename could be redirected by a
                // symlink swap onto a different file. Off Unix
                // the handle is dropped before the rename
                // (Windows) and the pathname chmod below is
                // gated on a verified identity instead.
                #[cfg(not(unix))]
                let tmp_identity = handle_identity(&file);
                #[cfg(not(unix))]
                drop(file);
                if let Err(err) = written {
                    let _ = fs::remove_file(&tmp);
                    return Err(format!("could not write \"{out_path}\": {err}"));
                }
                return match fs::rename(&tmp, out) {
                    Ok(()) => match final_permissions {
                        // Published owner-only; now widen to the
                        // final mode, but only on the very object
                        // that was staged (handle on Unix,
                        // verified identity off Unix).
                        Some(perms) => {
                            #[cfg(unix)]
                            {
                                // fchmod on the staged object itself:
                                // whatever the pathname names now,
                                // only the published inode widens.
                                file.set_permissions(perms).map_err(|err| {
                                    format!(
                                        "could not write \"{out_path}\": published, but final permissions could not be applied: {err}"
                                    )
                                })
                            }
                            #[cfg(not(unix))]
                            {
                                // Pathname chmod only on a verified
                                // identity match; an unavailable
                                // identity fails closed rather
                                // than chmodding whatever the
                                // pathname now names (sweep 159).
                                if !matches!(
                                    (entry_identity(out), tmp_identity),
                                    (Some(a), Some(b)) if a == b
                                ) {
                                    return Err(format!(
                                        "could not write \"{out_path}\": destination changed kind"
                                    ));
                                }
                                fs::set_permissions(out, perms).map_err(|err| {
                                    format!(
                                        "could not write \"{out_path}\": published, but final permissions could not be applied: {err}"
                                    )
                                })
                            }
                        }
                        None => Ok(()),
                    },
                    Err(err) => {
                        let _ = fs::remove_file(&tmp);
                        // Read-only directory holding a writable
                        // existing file: rename cannot work there.
                        // Fall back to the pre-opened validated
                        // handle — but only if the pathname still
                        // names that same object.
                        match direct_fallback.as_mut() {
                            Some(file)
                                if matches!((fallback_path_identity(out), handle_identity(file)), (Some(a), Some(b)) if a == b) =>
                            {
                                write_validated_direct(file, out_path, rendered, true)
                            }
                            _ => Err(format!(
                                "could not write \"{out_path}\": {err}"
                            )),
                        }
                    }
                };
            }
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(err) => {
                // Temp creation fails in a read-only directory; the
                // pre-opened validated handle can still write the
                // existing file in place.
                match direct_fallback.as_mut() {
                    Some(file) if matches!((fallback_path_identity(out), handle_identity(file)), (Some(a), Some(b)) if a == b) => {
                        return write_validated_direct(file, out_path, rendered, true);
                    }
                    _ => {
                        return Err(format!(
                            "could not write \"{out_path}\": {err}"
                        ));
                    }
                }
            }
        }
    }
    Err(format!("could not write \"{out_path}\": temp file name collision"))
}

/// Exit code for a stdout write (sweep 157, seq 972): a closed pipe
/// (`titer report x.hlx | head`) is a quiet end of output, not a
/// panic, and keeps the command's intended code — `validate`/`diff`
/// still exit 1 for a failed validation or a found difference even
/// when nobody is left reading. Any other write error is a failure:
/// it turns an intended 0 into 1 and leaves a nonzero code as is.
fn stdout_exit_code(result: &std::io::Result<()>, intended: i32) -> i32 {
    match result {
        Ok(()) => intended,
        Err(err) if err.kind() == std::io::ErrorKind::BrokenPipe => intended,
        Err(_) if intended == 0 => 1,
        Err(_) => intended,
    }
}

/// Write rendered output to stdout without `print!` (which panics on
/// EPIPE), keeping `intended` as the exit code unless the write fails
/// for a reason other than a closed pipe. Returns the exit code.
fn print_stdout_with_code(rendered: &str, intended: i32) -> i32 {
    use std::io::Write as _;
    let stdout = std::io::stdout();
    let mut lock = stdout.lock();
    let result = lock
        .write_all(rendered.as_bytes())
        .and_then(|()| lock.flush());
    let code = stdout_exit_code(&result, intended);
    if let Err(err) = &result {
        if err.kind() != std::io::ErrorKind::BrokenPipe {
            diag_eprintln!("titer: could not write to stdout: {err}");
        }
    }
    code
}

/// Write rendered output to stdout for a command that succeeds (0)
/// unless the write itself fails. Returns the process exit code.
fn print_stdout(rendered: &str) -> i32 {
    print_stdout_with_code(rendered, 0)
}

/// Dispatches the command line, from `setup`, before anything GUI runs.
/// Prints to stdout/stderr as the command dictates and exits the process
/// for every headless outcome; a GUI launch returns `Launch(files)`.
pub fn handle_cli(app: &AppHandle) -> CliDecision {
    let matches = match app.cli().matches() {
        Ok(matches) => matches,
        Err(err) => {
            diag_eprintln!("titer: {err}\nRun `titer --help` for usage.");
            exit_app(app, 2);
            return CliDecision::Exit;
        }
    };
    // --help / --version: clap's DisplayHelp/DisplayVersion arrive here
    // as a `help` arg holding the full help text, and a bare `version`
    // arg — the plugin never prints them itself, so this is the print.
    if let Some(help) = arg_string(&matches, "help") {
        let code = print_stdout(&help);
        exit_app(app, code);
        return CliDecision::Exit;
    }
    if matches.args.contains_key("version") {
        let code = print_stdout(&format!(
            "{} {}\n",
            env!("CARGO_PKG_NAME"),
            env!("CARGO_PKG_VERSION")
        ));
        exit_app(app, code);
        return CliDecision::Exit;
    }
    let (subcommand, sub) = match &matches.subcommand {
        Some(sub) => (Some(sub.name.as_str()), Some(&sub.matches)),
        None => (None, None),
    };
    match subcommand {
        Some("open") => {
            let sub = sub.expect("open has matches");
            match arg_strings(sub, "file")
                .iter()
                .map(|path| validate_open_path(path))
                .collect::<Result<Vec<_>, _>>()
            {
                Ok(files) => CliDecision::Launch(files),
                Err(err) => {
                    diag_eprintln!("titer: {err}");
                    exit_app(app, 2);
                    CliDecision::Exit
                }
            }
        }
        Some("convert") => {
            let sub = sub.expect("convert has matches");
            let (input, output) = (
                arg_string(sub, "input").unwrap_or_default(),
                arg_string(sub, "output").unwrap_or_default(),
            );
            match convert_project_file(&input, &output) {
                Ok(()) => {
                    let code = print_stdout(&format!("Converted {input} to {output}\n"));
                    exit_app(app, code);
                    CliDecision::Exit
                }
                Err(err) => {
                    diag_eprintln!("titer: {err}");
                    exit_app(app, 1);
                    CliDecision::Exit
                }
            }
        }
        Some("export") => {
            let sub = sub.expect("export has matches");
            let project = arg_string(sub, "project").unwrap_or_default();
            let format = arg_string(sub, "format").unwrap_or_else(|| "csv".into());
            let table = arg_string(sub, "table");
            let out = arg_string(sub, "out");
            if arg_bool(sub, "all") {
                match export_all_project_tables(
                    &project,
                    &format,
                    table.as_deref(),
                    out.as_deref(),
                ) {
                    Ok(paths) => {
                        let code = print_stdout(&format!(
                            "Exported {} table(s) to {}\n",
                            paths.len(),
                            out.as_deref().unwrap_or_default()
                        ));
                        exit_app(app, code);
                    }
                    Err(err) => {
                        diag_eprintln!("titer: {err}");
                        exit_app(app, 1);
                    }
                }
                CliDecision::Exit
            } else {
                let project_identity = path_identity(Path::new(&project));
                match export_project_csv(&project, table.as_deref(), &format) {
                    Ok((name, text)) => {
                        match out {
                            Some(path) => {
                                // Sweep 157: same project-overwrite
                                // guard as results/report.
                                if let Err(err) = write_cli_output_policy(
                                    &path,
                                    &project,
                                    project_identity,
                                    CliOutputPolicy::Stream,
                                    text.as_bytes(),
                                ) {
                                    diag_eprintln!("titer: {err}");
                                    exit_app(app, 1);
                                } else {
                                    let code = print_stdout(&format!(
                                        "Exported table \"{name}\" to {path}\n"
                                    ));
                                    exit_app(app, code);
                                }
                            }
                            None => {
                                let code = print_stdout(&text);
                                exit_app(app, code);
                            }
                        }
                        CliDecision::Exit
                    }
                    Err(err) => {
                        diag_eprintln!("titer: {err}");
                        exit_app(app, 1);
                        CliDecision::Exit
                    }
                }
            }
        }
        Some("inspect") => {
            let sub = sub.expect("inspect has matches");
            let project = arg_string(sub, "project").unwrap_or_default();
            let as_json = arg_bool(sub, "json");
            match inspect_project_file(&project, as_json) {
                Ok(out) => {
                    let code = print_stdout(&out);
                    exit_app(app, code);
                }
                Err(err) => {
                    diag_eprintln!("titer: {err}");
                    exit_app(app, 1);
                }
            }
            CliDecision::Exit
        }
        Some("validate") => {
            let sub = sub.expect("validate has matches");
            let files = arg_strings(sub, "file");
            let as_json = arg_bool(sub, "json");
            let (all_ok, out) = validate_project_files(&files, as_json);
            let intended = if all_ok { 0 } else { 1 };
            let code = if all_ok || as_json {
                print_stdout_with_code(&out, intended)
            } else {
                diag_eprint!("{out}");
                intended
            };
            exit_app(app, code);
            CliDecision::Exit
        }
        Some("diff") => {
            let sub = sub.expect("diff has matches");
            let left = arg_string(sub, "left").unwrap_or_default();
            let right = arg_string(sub, "right").unwrap_or_default();
            let as_json = arg_bool(sub, "json");
            match diff_project_files(&left, &right, as_json) {
                Ok((has_diff, out)) => {
                    let code =
                        print_stdout_with_code(&out, if has_diff { 1 } else { 0 });
                    exit_app(app, code);
                }
                Err(err) => {
                    diag_eprintln!("titer: {err}");
                    exit_app(app, 2);
                }
            }
            CliDecision::Exit
        }
        Some("results") => {
            let sub = sub.expect("results has matches");
            let project = arg_string(sub, "project").unwrap_or_default();
            let analysis = arg_string(sub, "analysis");
            let format = arg_string(sub, "format").unwrap_or_else(|| "markdown".to_string());
            let output = arg_string(sub, "output");
            let project_identity = path_identity(Path::new(&project));
            match crate::cli_results::export_project_results(&project, analysis.as_deref(), &format) {
                Ok(rendered) => {
                    if let Some(out_path) = output {
                        // Sweep 156 + CodeRabbit #461: never let -o
                        // overwrite the project being read.
                        match write_cli_output_policy(
                            &out_path,
                            &project,
                            project_identity,
                            CliOutputPolicy::Stream,
                            rendered.as_bytes(),
                        ) {
                            Ok(()) => exit_app(app, 0),
                            Err(err) => {
                                diag_eprintln!("titer: {err}");
                                exit_app(app, 1);
                            }
                        }
                    } else {
                        let code = print_stdout(&rendered);
                        exit_app(app, code);
                    }
                }
                Err(err) => {
                    diag_eprintln!("titer: {err}");
                    exit_app(app, 1);
                }
            }
            CliDecision::Exit
        }
        Some("report") => {
            let sub = sub.expect("report has matches");
            let project = arg_string(sub, "project").unwrap_or_default();
            let output = arg_string(sub, "output");
            let project_identity = path_identity(Path::new(&project));
            match crate::cli_report::export_project_report(&project) {
                Ok(rendered) => {
                    if let Some(out_path) = output {
                        // Sweep 157: same guard as `results` — report
                        // x.hlx -o x.hlx must not destroy the project.
                        match write_cli_output_policy(
                            &out_path,
                            &project,
                            project_identity,
                            CliOutputPolicy::Stream,
                            rendered.as_bytes(),
                        ) {
                            Ok(()) => exit_app(app, 0),
                            Err(err) => {
                                diag_eprintln!("titer: {err}");
                                // Sweep 157: 1 like every sibling verb
                                // (2 is clap/open usage errors).
                                exit_app(app, 1);
                            }
                        }
                    } else {
                        let code = print_stdout(&rendered);
                        exit_app(app, code);
                    }
                }
                Err(err) => {
                    diag_eprintln!("titer: {err}");
                    exit_app(app, 1);
                }
            }
            CliDecision::Exit
        }
        Some(other) => {
            // Unreachable through the plugin's own config (it only knows
            // open/convert/export), but a stale config must fail loudly
            // instead of launching the GUI behind the user's back.
            diag_eprintln!("titer: unknown subcommand \"{other}\" — run `titer --help` for usage.");
            exit_app(app, 2);
            CliDecision::Exit
        }
        // No subcommand: a bare `titer file.hlx` still opens it (the old
        // argv behaviour, and the E2E cold-start case) — anything else is
        // a plain GUI launch.
        None => match arg_strings(&matches, "file")
            .iter()
            .map(|path| validate_open_path(path))
            .collect::<Result<Vec<_>, _>>()
        {
            Ok(files) => CliDecision::Launch(files),
            Err(err) => {
                diag_eprintln!("titer: {err}");
                exit_app(app, 2);
                CliDecision::Exit
            }
        },
    }
}

fn extension_of(path: &str) -> String {
    Path::new(path)
        .extension()
        .and_then(|ext| ext.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default()
}

/// The `.hlx` / `.pzt` / `.fcs` files among the `open` arguments: a
/// missing file or a wrong extension is an error, never a silent skip,
/// and the path is canonicalized so the window's stored path is
/// absolute. `.fcs` is accepted (sweep 138): the GUI launch routes it
/// to the flow import, never the project opener — refusing it here
/// broke the Windows/Linux `.fcs` file association, whose double-click
/// arrives as a bare argv path.
pub fn validate_open_path(path: &str) -> Result<String, String> {
    let ext = extension_of(path);
    if ext == "prism" || ext == "pzfx" || ext == "pzf" {
        return Err(format!(
            "\"{path}\" is not a .hlx or .pzt project file — Prism files open with File > Import Prism File in the app, not from the command line."
        ));
    }
    if ext != "hlx" && ext != "pzt" && ext != "fcs" {
        return Err(format!(
            "\"{path}\" is not a .hlx or .pzt project file or .fcs flow-cytometry file — open a .hlx project, a .pzt template, or a .fcs file to import."
        ));
    }
    let canonical = fs::canonicalize(path)
        .map_err(|_| format!("No file at \"{path}\" — check the path and try again."))?;
    if !canonical.is_file() {
        return Err(format!("No file at \"{path}\" — check the path and try again."));
    }
    Ok(canonical.to_string_lossy().into_owned())
}

/// Reads a Titer project file (`.hlx` / `.pzt`) and returns its bytes
/// plus the parsed JSON: the file must be UTF-8 JSON with
/// `{"app": "titer", "project": {...}}` (a leading BOM is tolerated, as
/// the shell's own reader does). Anything else is refused outright.
pub(crate) fn read_project_file(path: &str) -> Result<(Vec<u8>, serde_json::Value), String> {
    let bytes = fs::read(path).map_err(|_| format!("No file at \"{path}\" — check the path and try again."))?;
    // Seq 702: a Prism-native `.pzt` shares Titer's template extension
    // with incompatible contents — detected by its container magic and
    // named, with the way in, instead of a generic JSON refusal.
    if extension_of(path) == "pzt" && crate::is_prism_container(&bytes) {
        return Err(format!(
            "\"{path}\" is a GraphPad Prism template file — Prism and Titer both use the .pzt extension, \
             but the files aren't interchangeable, and Titer can't open Prism templates yet. \
             To bring its contents into Titer, open it in Prism, save the project as a .prism file, \
             then use File > Import Prism File in the app."
        ));
    }
    let text = String::from_utf8(bytes.clone())
        .map_err(|_| format!("\"{path}\" is not a Titer project file — it is not valid UTF-8 JSON."))?;
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let value: serde_json::Value = serde_json::from_str(text)
        .map_err(|_| format!("\"{path}\" is not a Titer project file — it does not parse as JSON."))?;
    if value.get("app").and_then(|app| app.as_str()) != Some("titer")
        || !value.get("project").map(|p| p.is_object()).unwrap_or(false)
    {
        return Err(format!(
            "\"{path}\" is not a Titer project file — it has no Titer project in it."
        ));
    }
    Ok((bytes, value))
}

/// A minimal JSON text scanner, just enough to walk the envelope →
/// `project` → `nodes` objects in the raw file text. It exists because
/// serde_json collapses duplicate object keys (last wins) before any
/// parsed value can show them. Input here has already parsed as valid
/// JSON in `read_project_file`, so every `None` below is "not the shape
/// we look for", never a syntax verdict — callers treat it as no
/// finding rather than inventing an error.
struct JsonScanner {
    chars: Vec<char>,
    pos: usize,
}

impl JsonScanner {
    fn new(text: &str) -> Self {
        Self { chars: text.chars().collect(), pos: 0 }
    }

    fn skip_ws(&mut self) {
        while self.chars.get(self.pos).is_some_and(|c| c.is_whitespace()) {
            self.pos += 1;
        }
    }

    fn peek(&mut self) -> Option<char> {
        self.skip_ws();
        self.chars.get(self.pos).copied()
    }

    fn expect(&mut self, wanted: char) -> Option<()> {
        if self.peek()? == wanted {
            self.pos += 1;
            Some(())
        } else {
            None
        }
    }

    /// Parses a JSON string at the cursor, decoding escapes (including
    /// `\uXXXX` surrogate pairs) so `"t1"` and `"t\u0031"` compare
    /// equal, exactly as serde's key collapse sees them.
    fn parse_string(&mut self) -> Option<String> {
        self.expect('"')?;
        let mut out = String::new();
        loop {
            let c = *self.chars.get(self.pos)?;
            self.pos += 1;
            match c {
                '"' => return Some(out),
                '\\' => {
                    let esc = *self.chars.get(self.pos)?;
                    self.pos += 1;
                    match esc {
                        '"' => out.push('"'),
                        '\\' => out.push('\\'),
                        '/' => out.push('/'),
                        'b' => out.push('\u{0008}'),
                        'f' => out.push('\u{000c}'),
                        'n' => out.push('\n'),
                        'r' => out.push('\r'),
                        't' => out.push('\t'),
                        'u' => {
                            let unit = self.parse_hex4()?;
                            if (0xD800..0xDC00).contains(&unit) {
                                // High surrogate: a `\uXXXX` low half follows.
                                if self.chars.get(self.pos) == Some(&'\\')
                                    && self.chars.get(self.pos + 1) == Some(&'u')
                                {
                                    self.pos += 2;
                                    let low = self.parse_hex4()?;
                                    let combined =
                                        0x10000 + ((unit - 0xD800) << 10) + low.wrapping_sub(0xDC00);
                                    out.push(char::from_u32(combined)?);
                                } else {
                                    return None;
                                }
                            } else {
                                out.push(char::from_u32(unit)?);
                            }
                        }
                        _ => return None,
                    }
                }
                other => out.push(other),
            }
        }
    }

    fn parse_hex4(&mut self) -> Option<u32> {
        let mut value = 0u32;
        for _ in 0..4 {
            value = value * 16 + self.chars.get(self.pos)?.to_digit(16)?;
            self.pos += 1;
        }
        Some(value)
    }

    /// Skips one JSON value of any shape (nested objects/arrays and
    /// strings holding braces or quotes included).
    fn skip_value(&mut self) -> Option<()> {
        match self.peek()? {
            '"' => {
                self.parse_string()?;
            }
            '{' => {
                self.pos += 1;
                if self.expect('}').is_some() {
                    return Some(());
                }
                loop {
                    self.parse_string()?;
                    self.expect(':')?;
                    self.skip_value()?;
                    if self.expect(',').is_none() {
                        return self.expect('}');
                    }
                }
            }
            '[' => {
                self.pos += 1;
                if self.expect(']').is_some() {
                    return Some(());
                }
                loop {
                    self.skip_value()?;
                    if self.expect(',').is_none() {
                        return self.expect(']');
                    }
                }
            }
            _ => {
                // Number / true / false / null: runs to the next delimiter.
                while self
                    .chars
                    .get(self.pos)
                    .is_some_and(|c| !matches!(c, ',' | '}' | ']' | ' ' | '\t' | '\n' | '\r'))
                {
                    self.pos += 1;
                }
            }
        }
        Some(())
    }

    /// In the object at the cursor, the cursor position of `wanted`'s
    /// value — the LAST occurrence, matching serde's last-wins collapse
    /// of a duplicated `project` / `nodes` key itself.
    fn object_value_pos(&mut self, wanted: &str) -> Option<usize> {
        self.expect('{')?;
        let mut found = None;
        if self.expect('}').is_some() {
            return None;
        }
        loop {
            let key = self.parse_string()?;
            self.expect(':')?;
            self.skip_ws();
            if key == wanted {
                found = Some(self.pos);
            }
            self.skip_value()?;
            if self.expect(',').is_none() {
                self.expect('}')?;
                return found;
            }
        }
    }

    /// The top-level keys of the object at the cursor, in file order,
    /// duplicates included.
    fn object_keys(&mut self) -> Option<Vec<String>> {
        self.expect('{')?;
        let mut keys = Vec::new();
        if self.expect('}').is_some() {
            return Some(keys);
        }
        loop {
            keys.push(self.parse_string()?);
            self.expect(':')?;
            self.skip_value()?;
            if self.expect(',').is_none() {
                self.expect('}')?;
                return Some(keys);
            }
        }
    }
}

/// Duplicate node ids in the raw text of `project.nodes`, if any: the
/// first id that appears twice. The app's reader rescues a duplicate
/// by renaming it (`t1__2`, project-file.ts `rescueDuplicateNodeIds`),
/// but a parsed `serde_json::Value` has already collapsed it
/// last-wins, so diff/validate/inspect would silently undercount —
/// they refuse instead, naming the id. Deliberately NOT in
/// `read_project_file`: `convert` is a byte-for-byte copy (the rescue
/// path into the app must not regress) and `export` keeps reading the
/// surviving node, so only the counting/reporting verbs check.
fn duplicate_node_id(bytes: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(bytes).ok()?;
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut scanner = JsonScanner::new(text);
    let project_pos = scanner.object_value_pos("project")?;
    scanner.pos = project_pos;
    let nodes_pos = scanner.object_value_pos("nodes")?;
    scanner.pos = nodes_pos;
    let keys = scanner.object_keys()?;
    let mut seen: HashSet<&str> = HashSet::new();
    keys.iter().find(|key| !seen.insert(key.as_str())).cloned()
}

pub(crate) fn check_duplicate_node_ids(path: &str, bytes: &[u8]) -> Result<(), String> {
    match duplicate_node_id(bytes) {
        Some(id) => Err(format!(
            "\"{path}\" is invalid: duplicate node id \"{id}\" in project.nodes — \
             the later entry hides the earlier one. Open the file in Titer and \
             re-save it (the app renames the duplicate), then try again."
        )),
        None => Ok(()),
    }
}

/// Converts a Titer project file to another Titer project file (`.hlx`
/// ↔ `.pzt`): validated, then copied byte-for-byte, so a round-trip is
/// exact. Prism files are refused — their import/export lives in the
/// frontend, not here.
pub fn convert_project_file(input: &str, output: &str) -> Result<(), String> {
    for (path, role) in [(input, "input"), (output, "output")] {
        let ext = extension_of(path);
        if ext == "prism" || ext == "pzfx" || ext == "pzf" {
            return Err(if role == "input" {
                format!("Cannot convert \"{path}\" — Prism files (.prism/.pzfx/.pzf) convert in the app with File > Import Prism File, not from the command line.")
            } else {
                format!("Cannot convert to \"{path}\" — writing Prism files (.prism/.pzfx) happens in the app with File > Save As, not from the command line.")
            });
        }
        if ext != "hlx" && ext != "pzt" {
            return Err(if role == "input" {
                format!("Cannot convert \"{path}\" — convert reads .hlx projects and .pzt templates.")
            } else {
                format!("Cannot convert to \"{path}\" — convert writes .hlx projects and .pzt templates.")
            });
        }
    }
    // Retained before the read: renaming the input away afterwards
    // must not disable the overwrite guard (CodeRabbit #469).
    let project_identity = path_identity(Path::new(input));
    let (bytes, _) = read_project_file(input)?;
    if let Some(parent) = Path::new(output).parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|err| format!("Couldn't create the folder for \"{output}\": {err}"))?;
        }
    }
    // Sweep 158: convert writes through the same validated atomic
    // path as export — a crash mid-write cannot corrupt an existing
    // output, and a symlink entry is replaced, never followed into
    // another file. Converting a file onto itself is a no-op.
    if same_existing_file(output, input) {
        return Ok(());
    }
    write_cli_output_policy(
        output,
        input,
        project_identity,
        CliOutputPolicy::PublishFile,
        &bytes,
    )
}

/// One CSV field: quoted (with doubled quotes) when it holds a comma, a
/// quote, or a line break — the whole rule, in one place.
pub fn csv_escape(field: &str) -> String {
    if field.contains(',') || field.contains('"') || field.contains('\n') || field.contains('\r') {
        format!("\"{}\"", field.replace('"', "\"\""))
    } else {
        field.to_string()
    }
}

/// One TSV field: quoted (with doubled quotes) when it holds a tab, quote, or line break.
pub fn tsv_escape(field: &str) -> String {
    if field.contains('\t') || field.contains('"') || field.contains('\n') || field.contains('\r') {
        format!("\"{}\"", field.replace('"', "\"\""))
    } else {
        field.to_string()
    }
}

fn validate_export_format(format: &str) -> Result<(), String> {
    match format {
        "csv" | "tsv" | "json" => Ok(()),
        other => Err(format!(
            "Unknown export format \"{other}\" — expected \"csv\", \"tsv\", or \"json\"."
        )),
    }
}

pub(crate) fn check_project_extension(path: &str, verb: &str) -> Result<String, String> {
    let ext = extension_of(path);
    if ext == "prism" || ext == "pzfx" || ext == "pzf" {
        return Err(format!(
            "\"{path}\" is a Prism file — {verb} it from the app (File > Import Prism File first), not from the command line."
        ));
    }
    if ext != "hlx" && ext != "pzt" {
        return Err(format!(
            "\"{path}\" is not a .hlx or .pzt project file — {verb} reads .hlx projects and .pzt templates."
        ));
    }
    Ok(ext)
}

fn read_validated_project_tables(project: &str) -> Result<(serde_json::Value, String), String> {
    let ext = check_project_extension(project, "export")?;
    let (_, value) = read_project_file(project)?;
    Ok((value, ext))
}

fn format_delimited_table(
    columns: &[String],
    rows: &[Vec<Option<String>>],
    delimiter: &str,
    escape: fn(&str) -> String,
) -> String {
    let mut out = String::new();
    out.push_str(
        &columns
            .iter()
            .map(|c| escape(c))
            .collect::<Vec<_>>()
            .join(delimiter),
    );
    out.push('\n');
    for row in rows {
        out.push_str(
            &row.iter()
                .map(|cell| escape(cell.as_deref().unwrap_or("")))
                .collect::<Vec<_>>()
                .join(delimiter),
        );
        out.push('\n');
    }
    out
}

fn format_table_export(
    name: &str,
    data: &serde_json::Value,
    format: &str,
) -> Result<String, String> {
    let columns: Vec<String> = data
        .get("columns")
        .and_then(|c| c.as_array())
        .map(|cols| {
            cols.iter()
                .map(|c| c.as_str().unwrap_or_default().to_string())
                .collect()
        })
        .unwrap_or_default();
    let rows: Vec<Vec<Option<String>>> = data
        .get("rows")
        .and_then(|r| r.as_array())
        .map(|rows| {
            rows.iter()
                .map(|row| {
                    row.as_array()
                        .map(|cells| {
                            cells
                                .iter()
                                .map(|cell| match cell {
                                    serde_json::Value::Null => None,
                                    serde_json::Value::String(s) => Some(s.clone()),
                                    other => Some(other.to_string()),
                                })
                                .collect()
                        })
                        .unwrap_or_default()
                })
                .collect()
        })
        .unwrap_or_default();
    match format {
        "csv" => Ok(format_delimited_table(&columns, &rows, ",", csv_escape)),
        "tsv" => Ok(format_delimited_table(&columns, &rows, "\t", tsv_escape)),
        "json" => {
            let payload = serde_json::json!({
                "table": name,
                "columns": columns,
                "rows": rows,
            });
            let mut pretty = serde_json::to_string_pretty(&payload)
                .map_err(|err| format!("Couldn't serialize \"{name}\" as JSON: {err}"))?;
            pretty.push('\n');
            Ok(pretty)
        }
        other => Err(format!(
            "Unknown export format \"{other}\" — expected \"csv\", \"tsv\", or \"json\"."
        )),
    }
}

fn sanitize_table_filename(name: &str) -> String {
    let sanitized: String = name
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0'..='\x1f' => '_',
            other => other,
        })
        .collect();
    let trimmed = sanitized.trim().trim_matches('.');
    if trimmed.is_empty() {
        "table".to_string()
    } else {
        trimmed.to_string()
    }
}

/// The table nodes of a parsed project: (name, data) in file order.
/// A node counts as a table when its `type` is `table` and its `data`
/// holds `columns` and `rows`.
fn project_tables(value: &serde_json::Value) -> Vec<(String, &serde_json::Value)> {
    let Some(nodes) = value
        .get("project")
        .and_then(|p| p.get("nodes"))
        .and_then(|n| n.as_object())
    else {
        return Vec::new();
    };
    nodes
        .values()
        .filter(|node| node.get("type").and_then(|t| t.as_str()) == Some("table"))
        .filter(|node| {
            node.get("data")
                .and_then(|d| d.get("columns"))
                .map(|c| c.is_array())
                .unwrap_or(false)
        })
        .filter_map(|node| {
            let name = node.get("name").and_then(|n| n.as_str()).unwrap_or("Untitled");
            node.get("data").map(|data| (name.to_string(), data))
        })
        .collect()
}

fn table_names(tables: &[(String, &serde_json::Value)]) -> String {
    tables
        .iter()
        .map(|(name, _)| format!("\"{name}\""))
        .collect::<Vec<_>>()
        .join(", ")
}

/// Exports one table of a Titer project file as CSV, TSV, or JSON: the
/// header is the table's `columns`, then one line per `row` — a missing
/// cell is empty. With several tables and no `--table` the choice is
/// refused, with the names listed, instead of guessing.
/// Returns the table's name and the formatted text.
pub fn export_project_csv(
    project: &str,
    table: Option<&str>,
    format: &str,
) -> Result<(String, String), String> {
    validate_export_format(format)?;
    let (value, _) = read_validated_project_tables(project)?;
    let tables = project_tables(&value);
    if tables.is_empty() {
        return Err(format!("No tables in \"{project}\" — nothing to export."));
    }
    let (name, data) = match table {
        Some(wanted) => tables
            .iter()
            .find(|(name, _)| name == wanted)
            .ok_or_else(|| {
                format!(
                    "No table named \"{wanted}\" in \"{project}\" — tables: {}.",
                    table_names(&tables)
                )
            })?,
        None => {
            if tables.len() > 1 {
                return Err(format!(
                    "\"{project}\" has {} tables — pick one with --table: {}.",
                    tables.len(),
                    table_names(&tables)
                ));
            }
            &tables[0]
        }
    };
    let text = format_table_export(name, data, format)?;
    Ok((name.clone(), text))
}

/// Exports every table of a Titer project file into `out_dir` using the
/// chosen format (`csv`, `tsv`, or `json`), sanitizing filenames and
/// suffixing `-2`, `-3`, … on duplicate sanitized stems.
pub fn export_all_project_tables(
    project: &str,
    format: &str,
    table: Option<&str>,
    out_dir: Option<&str>,
) -> Result<Vec<PathBuf>, String> {
    if table.is_some() {
        return Err("Cannot combine --all with --table — omit --table to export every table.".into());
    }
    let dir_str = out_dir
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Exporting all tables with --all requires --out <directory>.".to_string())?;
    validate_export_format(format)?;
    let project_identity = path_identity(Path::new(project));
    let (value, _) = read_validated_project_tables(project)?;
    let tables = project_tables(&value);
    if tables.is_empty() {
        return Err(format!("No tables in \"{project}\" — nothing to export."));
    }
    let out_path = Path::new(dir_str);
    fs::create_dir_all(out_path)
        .map_err(|err| format!("Couldn't create the export directory \"{dir_str}\": {err}"))?;
    let mut used_stems: HashSet<String> = HashSet::new();
    let mut written = Vec::with_capacity(tables.len());
    for (name, data) in &tables {
        let base = sanitize_table_filename(name);
        let mut stem = base.clone();
        let mut suffix = 2usize;
        while !used_stems.insert(stem.to_ascii_lowercase()) {
            stem = format!("{base}-{suffix}");
            suffix += 1;
        }
        let file_path = out_path.join(format!("{stem}.{format}"));
        let content = format_table_export(name, data, format)?;
        // Sweep 157: route through write_cli_output with the project
        // path — a pre-planted link at the target name must not let
        // --all overwrite the project being exported.
        // PublishFile: a link planted at a generated table name
        // must not select a stream recipient or be truncated in
        // place — each counted path is a published table file.
        write_cli_output_policy(
            &file_path.to_string_lossy(),
            project,
            project_identity,
            CliOutputPolicy::PublishFile,
            content.as_bytes(),
        )?;
        written.push(file_path);
    }
    Ok(written)
}

/// Inspects a Titer `.hlx` project or `.pzt` template headlessly:
/// summarizes node counts plus tables, analyses, graphs, and figures as
/// structured JSON or human-readable lines.
pub fn inspect_project_file(path: &str, as_json: bool) -> Result<String, String> {
    let _ = check_project_extension(path, "inspect")?;
    let (bytes, value) = read_project_file(path)?;
    check_duplicate_node_ids(path, &bytes)?;
    let project = value
        .get("project")
        .and_then(|p| p.as_object())
        .ok_or_else(|| format!("\"{path}\" has no Titer project object."))?;
    let nodes = project
        .get("nodes")
        .and_then(|n| n.as_object())
        .ok_or_else(|| format!("\"{path}\" has no project nodes map."))?;

    let mut tables = Vec::new();
    let mut analyses = Vec::new();
    let mut graphs = Vec::new();
    let mut figures = Vec::new();
    let mut info_count = 0usize;
    let mut sample_count = 0usize;

    for (key, node) in nodes {
        let id = node.get("id").and_then(|v| v.as_str()).unwrap_or(key);
        let name = node.get("name").and_then(|v| v.as_str()).unwrap_or("Untitled");
        let kind = node.get("type").and_then(|v| v.as_str()).unwrap_or("");
        let parent_id = node.get("parentId").and_then(|v| v.as_str());
        match kind {
            "table" => {
                let table_type = node.get("tableType").and_then(|v| v.as_str()).unwrap_or("column");
                let cols = node
                    .get("data")
                    .and_then(|d| d.get("columns"))
                    .and_then(|c| c.as_array())
                    .map(|a| a.len())
                    .unwrap_or(0);
                let rows = node
                    .get("data")
                    .and_then(|d| d.get("rows"))
                    .and_then(|r| r.as_array())
                    .map(|a| a.len())
                    .unwrap_or(0);
                let linked = node.get("linkedData").is_some_and(|v| !v.is_null());
                tables.push(serde_json::json!({
                    "id": id,
                    "name": name,
                    "table_type": table_type,
                    "columns": cols,
                    "rows": rows,
                    "linked": linked,
                }));
            }
            "analysis" => {
                let analysis_type = node.get("analysisType").and_then(|v| v.as_str()).unwrap_or("unknown");
                analyses.push(serde_json::json!({
                    "id": id,
                    "name": name,
                    "analysis_type": analysis_type,
                    "parent_id": parent_id,
                }));
            }
            "graph" => {
                let graph_type = node.get("graphType").and_then(|v| v.as_str()).unwrap_or("unknown");
                graphs.push(serde_json::json!({
                    "id": id,
                    "name": name,
                    "graph_type": graph_type,
                    "parent_id": parent_id,
                }));
            }
            "figure" => {
                let panels = node
                    .get("panels")
                    .and_then(|p| p.as_array())
                    .map(|a| a.len())
                    .unwrap_or(0);
                figures.push(serde_json::json!({
                    "id": id,
                    "name": name,
                    "panels": panels,
                }));
            }
            "info" => info_count += 1,
            "sample" => sample_count += 1,
            _ => {}
        }
    }

    // The saver writes `schemaVersion` (project-file.ts); there is no
    // top-level `version` field in a .hlx/.pzt file.
    let schema_version = value.get("schemaVersion").and_then(|v| v.as_u64());
    let summary = serde_json::json!({
        "path": path,
        "schema_version": schema_version,
        "counts": {
            "nodes": nodes.len(),
            "tables": tables.len(),
            "analyses": analyses.len(),
            "graphs": graphs.len(),
            "figures": figures.len(),
            "info": info_count,
            "samples": sample_count,
        },
        "tables": tables,
        "analyses": analyses,
        "graphs": graphs,
        "figures": figures,
    });

    if as_json {
        let mut pretty = serde_json::to_string_pretty(&summary)
            .map_err(|err| format!("Couldn't serialize inspection summary: {err}"))?;
        pretty.push('\n');
        return Ok(pretty);
    }

    let mut lines = vec![format!(
        "{path}: {} node(s) ({} table(s), {} analysis/analyses, {} graph(s), {} figure(s))",
        nodes.len(),
        summary["counts"]["tables"],
        summary["counts"]["analyses"],
        summary["counts"]["graphs"],
        summary["counts"]["figures"]
    )];
    for (section, key, fmt_fn) in [
        (
            "Tables",
            "tables",
            (|item: &serde_json::Value| {
                format!(
                    "{} [{}] ({} rows x {} cols{})",
                    item["name"].as_str().unwrap_or("Untitled"),
                    item["table_type"].as_str().unwrap_or("column"),
                    item["rows"],
                    item["columns"],
                    if item["linked"].as_bool() == Some(true) { ", linked" } else { "" }
                )
            }) as fn(&serde_json::Value) -> String,
        ),
        (
            "Analyses",
            "analyses",
            (|item: &serde_json::Value| {
                format!(
                    "{} ({})",
                    item["name"].as_str().unwrap_or("Untitled"),
                    item["analysis_type"].as_str().unwrap_or("unknown")
                )
            }) as fn(&serde_json::Value) -> String,
        ),
        (
            "Graphs",
            "graphs",
            (|item: &serde_json::Value| {
                format!(
                    "{} ({})",
                    item["name"].as_str().unwrap_or("Untitled"),
                    item["graph_type"].as_str().unwrap_or("unknown")
                )
            }) as fn(&serde_json::Value) -> String,
        ),
        (
            "Figures",
            "figures",
            (|item: &serde_json::Value| {
                format!(
                    "{} ({} panel(s))",
                    item["name"].as_str().unwrap_or("Untitled"),
                    item["panels"]
                )
            }) as fn(&serde_json::Value) -> String,
        ),
    ] {
        if let Some(items) = summary[key].as_array() {
            if !items.is_empty() {
                lines.push(format!("{section}:"));
                for item in items {
                    lines.push(format!("  - {}", fmt_fn(item)));
                }
            }
        }
    }
    let mut text = lines.join("\n");
    text.push('\n');
    Ok(text)
}

/// The structural floor every project reader needs: a `project` object
/// holding a `nodes` object. Shared by `validate` and `diff` (seq 743:
/// diff used to read a missing/non-object `nodes` as an empty project
/// and report two malformed files identical, exit 0, instead of the
/// error exit 2 validate gives). The deeper integrity checks —
/// dangling references, table `data` shape — stay validate-only: two
/// files with a dangling parentId can still be diffed.
type JsonObject<'a> = &'a serde_json::Map<String, serde_json::Value>;

pub(crate) fn project_and_nodes<'a>(
    path: &str,
    value: &'a serde_json::Value,
) -> Result<(JsonObject<'a>, JsonObject<'a>), String> {
    let project = value
        .get("project")
        .and_then(|p| p.as_object())
        .ok_or_else(|| format!("\"{path}\" is invalid: missing project object."))?;
    let nodes = project
        .get("nodes")
        .and_then(|n| n.as_object())
        .ok_or_else(|| format!("\"{path}\" is invalid: project.nodes must be an object."))?;
    Ok((project, nodes))
}

/// Validates a Titer `.hlx` project or `.pzt` template for JSON validity,
/// required project fields, node integrity, dangling parent/root/child
/// references, and table `data` array structure.
pub fn validate_project_file(path: &str) -> Result<serde_json::Value, String> {
    let _ = check_project_extension(path, "validate")?;
    let (bytes, value) = read_project_file(path)?;
    check_duplicate_node_ids(path, &bytes)?;
    let (project, nodes) = project_and_nodes(path, &value)?;

    if let Some(root_order) = project.get("rootOrder") {
        let arr = root_order
            .as_array()
            .ok_or_else(|| format!("\"{path}\" is invalid: project.rootOrder must be an array."))?;
        for entry in arr {
            let id = entry
                .as_str()
                .ok_or_else(|| format!("\"{path}\" is invalid: rootOrder entries must be strings."))?;
            if !nodes.contains_key(id) {
                return Err(format!("\"{path}\" is invalid: rootOrder references missing node \"{id}\"."));
            }
        }
    }

    if let Some(child_order) = project.get("childOrder") {
        let map = child_order
            .as_object()
            .ok_or_else(|| format!("\"{path}\" is invalid: project.childOrder must be an object."))?;
        for (parent_id, children) in map {
            if !nodes.contains_key(parent_id) {
                return Err(format!(
                    "\"{path}\" is invalid: childOrder references missing parent node \"{parent_id}\"."
                ));
            }
            let arr = children
                .as_array()
                .ok_or_else(|| format!("\"{path}\" is invalid: childOrder[\"{parent_id}\"] must be an array."))?;
            for child in arr {
                let child_id = child
                    .as_str()
                    .ok_or_else(|| format!("\"{path}\" is invalid: childOrder entries must be strings."))?;
                if !nodes.contains_key(child_id) {
                    return Err(format!(
                        "\"{path}\" is invalid: childOrder[\"{parent_id}\"] references missing child node \"{child_id}\"."
                    ));
                }
            }
        }
    }

    // Node types the frontend reader (`readNode` in project-file.ts)
    // keeps; anything else is skipped on open, so it is invalid here.
    // The reader lowercases `type` first, so the check does too.
    const NODE_TYPES: [&str; 6] = ["table", "analysis", "graph", "figure", "info", "sample"];
    let mut tables = 0usize;
    // Content the reader can open with no tables at all: orphaned
    // analyses (their saved result is what they show) and flow samples
    // (a sample-only project is a real project).
    let mut orphaned_analyses = 0usize;
    let mut samples = 0usize;
    for (key, node) in nodes {
        let obj = node
            .as_object()
            .ok_or_else(|| format!("\"{path}\" is invalid: node \"{key}\" must be an object."))?;
        let id = obj
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| format!("\"{path}\" is invalid: node \"{key}\" is missing string id."))?;
        // References (parentId, rootOrder, childOrder) name the map key,
        // and the reader renames the node to its key on open; a stored id
        // that disagrees is a corrupt file, not a node under either name.
        // `__proto__` can never be a node id: the reader drops it outright.
        if id != key || key == "__proto__" {
            return Err(format!(
                "\"{path}\" is invalid: node \"{key}\" has id \"{id}\" that does not match its key."
            ));
        }
        let kind_raw = obj
            .get("type")
            .and_then(|v| v.as_str())
            .ok_or_else(|| format!("\"{path}\" is invalid: node \"{id}\" is missing string type."))?;
        let kind = kind_raw.to_ascii_lowercase();
        if !NODE_TYPES.contains(&kind.as_str()) {
            return Err(format!(
                "\"{path}\" is invalid: node \"{id}\" has unknown type \"{kind_raw}\"."
            ));
        }
        if obj.get("name").and_then(|v| v.as_str()).is_none() {
            return Err(format!("\"{path}\" is invalid: node \"{id}\" is missing string name."));
        }
        let orphaned = kind == "analysis" && obj.get("orphaned").and_then(|v| v.as_bool()) == Some(true);
        if let Some(parent_val) = obj.get("parentId") {
            if let Some(parent_id) = parent_val.as_str() {
                if !nodes.contains_key(parent_id) {
                    return Err(format!(
                        "\"{path}\" is invalid: node \"{id}\" references missing parentId \"{parent_id}\"."
                    ));
                }
            } else if !parent_val.is_null() {
                return Err(format!(
                    "\"{path}\" is invalid: node \"{id}\" has non-string parentId."
                ));
            }
        }
        // Analyses and graphs belong to a table: the reader drops one
        // whose parent is missing or is not a table (orphaned analyses
        // excepted — they live at the root on their saved result).
        if (kind == "analysis" && !orphaned) || kind == "graph" {
            let parent_is_table = obj
                .get("parentId")
                .and_then(|v| v.as_str())
                .and_then(|parent_id| nodes.get(parent_id))
                .and_then(|parent| parent.get("type"))
                .and_then(|t| t.as_str())
                .is_some_and(|t| t.eq_ignore_ascii_case("table"));
            if !parent_is_table {
                return Err(format!(
                    "\"{path}\" is invalid: node \"{id}\" parentId does not reference a table."
                ));
            }
        }
        match kind.as_str() {
            "table" => {
                tables += 1;
                // The reader drops a table whose data is missing, null,
                // or not an object with columns/rows arrays.
                let data_ok = obj.get("data").and_then(|d| d.as_object()).is_some_and(|data| {
                    data.get("columns").and_then(|c| c.as_array()).is_some()
                        && data.get("rows").and_then(|r| r.as_array()).is_some()
                });
                if !data_ok {
                    return Err(format!(
                        "\"{path}\" is invalid: table \"{id}\" data must have columns and rows arrays."
                    ));
                }
            }
            "analysis" if orphaned => orphaned_analyses += 1,
            "sample" => {
                // A sample is only a sample when its reference reads
                // (`readFlowSample`): an object with a non-empty sampleId
                // and at least one parameter with a non-empty name. The
                // reader drops any other sample node on open.
                let sample_ok = obj
                    .get("flowSample")
                    .and_then(|s| s.as_object())
                    .is_some_and(|sample| {
                        let has_id = sample
                            .get("sampleId")
                            .and_then(|v| v.as_str())
                            .is_some_and(|s| !s.is_empty());
                        let has_parameter = sample
                            .get("parameters")
                            .and_then(|p| p.as_array())
                            .is_some_and(|params| {
                                params.iter().any(|param| {
                                    param
                                        .get("name")
                                        .and_then(|n| n.as_str())
                                        .is_some_and(|n| !n.is_empty())
                                })
                            });
                        has_id && has_parameter
                    });
                if !sample_ok {
                    return Err(format!(
                        "\"{path}\" is invalid: sample \"{id}\" has no readable flowSample reference."
                    ));
                }
                samples += 1;
            }
            _ => {}
        }
    }

    // With no tables, no orphaned analyses, and no samples there is
    // nothing to show: the reader errors "no readable data tables"
    // (an empty nodes map included).
    if tables == 0 && orphaned_analyses == 0 && samples == 0 {
        return Err(format!(
            "\"{path}\" is invalid: project has no readable data tables."
        ));
    }

    Ok(serde_json::json!({
        "path": path,
        "valid": true,
        "nodes": nodes.len(),
        "tables": tables,
    }))
}

/// Validates a batch of project files without stopping at the first error.
/// Returns `(all_ok, formatted_output)`.
pub fn validate_project_files(paths: &[String], as_json: bool) -> (bool, String) {
    let mut results = Vec::with_capacity(paths.len());
    let mut lines = Vec::with_capacity(paths.len());
    let mut all_ok = !paths.is_empty();

    for path in paths {
        match validate_project_file(path) {
            Ok(info) => {
                lines.push(format!(
                    "OK {path} ({} nodes, {} tables)",
                    info["nodes"], info["tables"]
                ));
                results.push(info);
            }
            Err(err) => {
                all_ok = false;
                lines.push(format!("ERROR {err}"));
                results.push(serde_json::json!({
                    "path": path,
                    "valid": false,
                    "error": err,
                }));
            }
        }
    }

    if as_json {
        let mut pretty = serde_json::to_string_pretty(&serde_json::json!({
            "ok": all_ok,
            "results": results,
        }))
        .unwrap_or_else(|_| "{\"ok\":false,\"results\":[]}".into());
        pretty.push('\n');
        return (all_ok, pretty);
    }

    let mut out = lines.join("\n");
    if !out.is_empty() {
        out.push('\n');
    }
    (all_ok, out)
}

fn node_string_field<'a>(node: &'a serde_json::Value, key: &str) -> &'a str {
    node.get(key).and_then(|v| v.as_str()).unwrap_or("")
}

fn table_columns(node: &serde_json::Value) -> Vec<String> {
    node.get("data")
        .and_then(|d| d.get("columns"))
        .and_then(|c| c.as_array())
        .map(|arr| {
            arr.iter()
                .map(|v| v.as_str().unwrap_or("").to_string())
                .collect()
        })
        .unwrap_or_default()
}

fn table_rows(node: &serde_json::Value) -> &[serde_json::Value] {
    node.get("data")
        .and_then(|d| d.get("rows"))
        .and_then(|r| r.as_array())
        .map(Vec::as_slice)
        .unwrap_or(&[])
}

fn floating_note_count(node: &serde_json::Value) -> usize {
    node.get("floatingNotes")
        .and_then(|v| v.as_array())
        .map_or(0, Vec::len)
}

fn count_changed_table_cells(left: &serde_json::Value, right: &serde_json::Value) -> usize {
    // Header width caps the count (cells past it were never counted);
    // each row pair only scans as far as the longer row actually
    // reaches, so a wide header over short rows stays linear in the
    // cells present instead of header × rows.
    let header_width = table_columns(left).len().max(table_columns(right).len());
    let l_rows = table_rows(left);
    let r_rows = table_rows(right);
    let max_rows = l_rows.len().max(r_rows.len());
    let mut changed = 0usize;
    for r in 0..max_rows {
        let lr = l_rows.get(r).and_then(|v| v.as_array());
        let rr = r_rows.get(r).and_then(|v| v.as_array());
        let width = lr
            .map_or(0, Vec::len)
            .max(rr.map_or(0, Vec::len))
            .min(header_width);
        for c in 0..width {
            let lv = lr.and_then(|row| row.get(c)).unwrap_or(&serde_json::Value::Null);
            let rv = rr.and_then(|row| row.get(c)).unwrap_or(&serde_json::Value::Null);
            if lv != rv {
                changed += 1;
            }
        }
    }
    changed
}

/// Sorted top-level keys whose values differ between two JSON objects
/// (added, removed, or changed). The whole-object backstop behind the
/// friendly per-field diff detail (seq 742).
fn changed_keys(
    left: &serde_json::Map<String, serde_json::Value>,
    right: &serde_json::Map<String, serde_json::Value>,
) -> Vec<String> {
    let mut keys: Vec<&str> = left.keys().chain(right.keys()).map(String::as_str).collect();
    keys.sort_unstable();
    keys.dedup();
    keys.into_iter()
        .filter(|key| left.get(*key) != right.get(*key))
        .map(str::to_string)
        .collect()
}

/// Structurally compares two Titer `.hlx` / `.pzt` project files without launching the GUI.
/// Returns `(has_differences, formatted_output)`.
///
/// The per-type field enumeration below is detail, not the verdict
/// (seq 742): a node counts as modified whenever its whole JSON
/// differs, with the changed top-level keys reported, so a field the
/// enumeration never learned about — table `data.excluded`, analysis
/// `cachedResult`, graph `drawingObjects`, a sample node's anything —
/// can no longer diff as identical. Project-level content outside
/// `nodes` (rootOrder, childOrder, scripts, savedLayouts, …) and the
/// envelope outside `project` compare the same way: the `template`
/// block and any unknown top-level key, which the app reader
/// preserves verbatim (`fileUnknowns`, project-file.ts), are content.
/// Envelope noise is not: `app` / `schemaVersion` are format identity
/// (the reader already gates `app`) and `savedAt` changes on every
/// save, so a re-save of the same project stays identical.
///
/// Malformed structure is an error, not an empty project (seq 743):
/// missing/non-object `nodes` or a non-object node fails with the
/// same messages `validate` gives, so the CLI exits 2.
pub fn diff_project_files(
    left_path: &str,
    right_path: &str,
    as_json: bool,
) -> Result<(bool, String), String> {
    let _ = check_project_extension(left_path, "diff")?;
    let _ = check_project_extension(right_path, "diff")?;
    let (left_bytes, left_val) = read_project_file(left_path)?;
    let (right_bytes, right_val) = read_project_file(right_path)?;
    check_duplicate_node_ids(left_path, &left_bytes)?;
    check_duplicate_node_ids(right_path, &right_bytes)?;

    let (left_project, left_nodes) = project_and_nodes(left_path, &left_val)?;
    let (right_project, right_nodes) = project_and_nodes(right_path, &right_val)?;
    for (path, nodes) in [(left_path, left_nodes), (right_path, right_nodes)] {
        for (key, node) in nodes {
            if !node.is_object() {
                return Err(format!("\"{path}\" is invalid: node \"{key}\" must be an object."));
            }
        }
    }

    let mut project_changed_keys: Vec<String> = changed_keys(left_project, right_project)
        .into_iter()
        .filter(|key| key != "nodes")
        .collect();
    // Envelope content: everything outside `project` except the
    // format-identity / per-save noise keys. `template` and unknown
    // preserved keys land here naturally.
    if let (Some(left_env), Some(right_env)) = (left_val.as_object(), right_val.as_object()) {
        project_changed_keys.extend(
            changed_keys(left_env, right_env)
                .into_iter()
                .filter(|key| !matches!(key.as_str(), "app" | "schemaVersion" | "savedAt" | "project")),
        );
    }
    project_changed_keys.sort_unstable();
    project_changed_keys.dedup();

    let mut all_ids: Vec<&str> = left_nodes
        .keys()
        .chain(right_nodes.keys())
        .map(String::as_str)
        .collect();
    all_ids.sort_unstable();
    all_ids.dedup();

    let mut added: Vec<serde_json::Value> = Vec::new();
    let mut removed: Vec<serde_json::Value> = Vec::new();
    let mut modified: Vec<serde_json::Value> = Vec::new();
    let mut text_changes: Vec<String> = Vec::new();

    for id in all_ids {
        match (left_nodes.get(id), right_nodes.get(id)) {
            (None, Some(rn)) => {
                let kind = node_string_field(rn, "type");
                let name = node_string_field(rn, "name");
                added.push(serde_json::json!({ "id": id, "type": kind, "name": name }));
                text_changes.push(format!("+ {id} [{kind}] \"{name}\""));
            }
            (Some(ln), None) => {
                let kind = node_string_field(ln, "type");
                let name = node_string_field(ln, "name");
                removed.push(serde_json::json!({ "id": id, "type": kind, "name": name }));
                text_changes.push(format!("- {id} [{kind}] \"{name}\""));
            }
            (Some(ln), Some(rn)) => {
                let mut changes: Vec<String> = Vec::new();
                let l_type = node_string_field(ln, "type");
                let r_type = node_string_field(rn, "type");
                let l_name = node_string_field(ln, "name");
                let r_name = node_string_field(rn, "name");
                let mut detail = serde_json::Map::new();
                // Top-level keys an enumerated change below already
                // names in text, so the changed-keys backstop only
                // appends the ones it would otherwise hide.
                let mut covered_keys: Vec<&str> = Vec::new();

                if l_name != r_name {
                    covered_keys.push("name");
                    changes.push(format!("name \"{l_name}\" -> \"{r_name}\""));
                    detail.insert("name".into(), serde_json::json!({ "left": l_name, "right": r_name }));
                }
                if l_type != r_type {
                    covered_keys.push("type");
                    changes.push(format!("type {l_type} -> {r_type}"));
                    detail.insert("type".into(), serde_json::json!({ "left": l_type, "right": r_type }));
                }
                let l_frozen = ln.get("frozen").and_then(|v| v.as_bool()).unwrap_or(false);
                let r_frozen = rn.get("frozen").and_then(|v| v.as_bool()).unwrap_or(false);
                if l_frozen != r_frozen {
                    covered_keys.push("frozen");
                    changes.push(format!("frozen {l_frozen} -> {r_frozen}"));
                    detail.insert("frozen".into(), serde_json::json!({ "left": l_frozen, "right": r_frozen }));
                }
                let l_notes = floating_note_count(ln);
                let r_notes = floating_note_count(rn);
                if ln.get("floatingNotes") != rn.get("floatingNotes") {
                    covered_keys.push("floatingNotes");
                    if l_notes == r_notes {
                        changes.push(format!("floatingNotes modified ({l_notes})"));
                    } else {
                        changes.push(format!("floatingNotes {l_notes} -> {r_notes}"));
                    }
                    detail.insert("floatingNotes".into(), serde_json::json!({ "left": l_notes, "right": r_notes }));
                }

                if l_type == "table" && r_type == "table" {
                    let l_tt = node_string_field(ln, "tableType");
                    let r_tt = node_string_field(rn, "tableType");
                    if l_tt != r_tt {
                        covered_keys.push("tableType");
                        changes.push(format!("tableType {l_tt} -> {r_tt}"));
                        detail.insert("tableType".into(), serde_json::json!({ "left": l_tt, "right": r_tt }));
                    }
                    let l_cols = table_columns(ln);
                    let r_cols = table_columns(rn);
                    if l_cols != r_cols {
                        covered_keys.push("data");
                        // Multiset diff: duplicate column names count
                        // per occurrence, so adding a second "Y" is an
                        // addition, not a reorder of an unchanged set.
                        let mut unmatched_left: HashMap<&str, usize> = HashMap::new();
                        for c in &l_cols {
                            *unmatched_left.entry(c.as_str()).or_default() += 1;
                        }
                        let mut cols_added: Vec<&str> = Vec::new();
                        for c in &r_cols {
                            match unmatched_left.get_mut(c.as_str()) {
                                Some(count) if *count > 0 => *count -= 1,
                                _ => cols_added.push(c.as_str()),
                            }
                        }
                        let mut unmatched_right: HashMap<&str, usize> = HashMap::new();
                        for c in &r_cols {
                            *unmatched_right.entry(c.as_str()).or_default() += 1;
                        }
                        let mut cols_removed: Vec<&str> = Vec::new();
                        for c in &l_cols {
                            match unmatched_right.get_mut(c.as_str()) {
                                Some(count) if *count > 0 => *count -= 1,
                                _ => cols_removed.push(c.as_str()),
                            }
                        }
                        let reordered = l_cols.len() == r_cols.len()
                            && cols_added.is_empty()
                            && cols_removed.is_empty();
                        if reordered {
                            changes.push(format!("columns reordered ({})", l_cols.len()));
                        } else if l_cols.len() == r_cols.len() {
                            changes.push(format!("columns modified ({})", l_cols.len()));
                        } else {
                            changes.push(format!("columns ({} -> {})", l_cols.len(), r_cols.len()));
                        }
                        detail.insert(
                            "columns".into(),
                            serde_json::json!({
                                "added": cols_added,
                                "removed": cols_removed,
                                "reordered": reordered,
                            }),
                        );
                    }
                    let l_rc = table_rows(ln).len();
                    let r_rc = table_rows(rn).len();
                    if l_rc != r_rc {
                        covered_keys.push("data");
                        changes.push(format!("rows {l_rc} -> {r_rc}"));
                        detail.insert("rowCount".into(), serde_json::json!({ "left": l_rc, "right": r_rc }));
                    }
                    let changed_cells = count_changed_table_cells(ln, rn);
                    if changed_cells > 0 {
                        covered_keys.push("data");
                        changes.push(format!("{changed_cells} changed cell(s)"));
                        detail.insert("changedCells".into(), serde_json::json!(changed_cells));
                    }
                } else if l_type == "analysis" && r_type == "analysis" {
                    let l_at = node_string_field(ln, "analysisType");
                    let r_at = node_string_field(rn, "analysisType");
                    if l_at != r_at {
                        covered_keys.push("analysisType");
                        changes.push(format!("analysisType {l_at} -> {r_at}"));
                        detail.insert("analysisType".into(), serde_json::json!({ "left": l_at, "right": r_at }));
                    }
                    if ln.get("parentId") != rn.get("parentId") {
                        covered_keys.push("parentId");
                        changes.push("source table changed".into());
                        detail.insert("sourceChanged".into(), serde_json::json!(true));
                    }
                    if ln.get("analysisParams") != rn.get("analysisParams") {
                        covered_keys.push("analysisParams");
                        changes.push("params modified".into());
                        detail.insert("paramsChanged".into(), serde_json::json!(true));
                    }
                } else if l_type == "graph" && r_type == "graph" {
                    let l_gt = node_string_field(ln, "graphType");
                    let r_gt = node_string_field(rn, "graphType");
                    if l_gt != r_gt {
                        covered_keys.push("graphType");
                        changes.push(format!("graphType {l_gt} -> {r_gt}"));
                        detail.insert("graphType".into(), serde_json::json!({ "left": l_gt, "right": r_gt }));
                    }
                    if ln.get("parentId") != rn.get("parentId") {
                        covered_keys.push("parentId");
                        changes.push("source table changed".into());
                        detail.insert("sourceChanged".into(), serde_json::json!(true));
                    }
                    if ln.get("graphOptions") != rn.get("graphOptions") {
                        covered_keys.push("graphOptions");
                        changes.push("options modified".into());
                        detail.insert("optionsChanged".into(), serde_json::json!(true));
                    }
                } else if l_type == "figure" && r_type == "figure" {
                    let l_pc = ln.get("panels").and_then(|v| v.as_array()).map_or(0, Vec::len);
                    let r_pc = rn.get("panels").and_then(|v| v.as_array()).map_or(0, Vec::len);
                    if l_pc != r_pc || ln.get("panels") != rn.get("panels") {
                        covered_keys.push("panels");
                        if l_pc == r_pc {
                            changes.push(format!("panels modified ({l_pc})"));
                        } else {
                            changes.push(format!("panels {l_pc} -> {r_pc}"));
                        }
                        detail.insert("panelCount".into(), serde_json::json!({ "left": l_pc, "right": r_pc }));
                    }
                    if ln.get("figureTitle") != rn.get("figureTitle") {
                        covered_keys.push("figureTitle");
                        changes.push("figureTitle modified".into());
                        detail.insert("figureTitleChanged".into(), serde_json::json!(true));
                    }
                } else if l_type == "info" && r_type == "info" {
                    let l_info = ln.get("info");
                    let r_info = rn.get("info");
                    let l_link = l_info.and_then(|i| i.get("linkedTableId")).and_then(|v| v.as_str()).unwrap_or("");
                    let r_link = r_info.and_then(|i| i.get("linkedTableId")).and_then(|v| v.as_str()).unwrap_or("");
                    if l_link != r_link {
                        covered_keys.push("info");
                        changes.push(format!("linkedTableId \"{l_link}\" -> \"{r_link}\""));
                        detail.insert("linkedTableId".into(), serde_json::json!({ "left": l_link, "right": r_link }));
                    }
                    if l_info.and_then(|i| i.get("notes")) != r_info.and_then(|i| i.get("notes")) {
                        covered_keys.push("info");
                        changes.push("notes modified".into());
                        detail.insert("notesChanged".into(), serde_json::json!(true));
                    }
                    let l_cc = l_info.and_then(|i| i.get("constants")).and_then(|v| v.as_array()).map_or(0, Vec::len);
                    let r_cc = r_info.and_then(|i| i.get("constants")).and_then(|v| v.as_array()).map_or(0, Vec::len);
                    if l_info.and_then(|i| i.get("constants")) != r_info.and_then(|i| i.get("constants")) {
                        covered_keys.push("info");
                        if l_cc == r_cc {
                            changes.push(format!("constants modified ({l_cc})"));
                        } else {
                            changes.push(format!("constants ({l_cc} -> {r_cc})"));
                        }
                        detail.insert("constantsChanged".into(), serde_json::json!(true));
                    }
                }

                // Seq 742 backstop: the enumeration above is detail;
                // the verdict is the whole node. Any top-level key
                // that differs marks the node modified, named in
                // `changedKeys`, even when no enumerated field moved.
                let keys = changed_keys(
                    ln.as_object().expect("node objects checked above"),
                    rn.as_object().expect("node objects checked above"),
                );
                if !keys.is_empty() {
                    // Text names every changed key the enumeration
                    // above did not already cover (all of them, when
                    // it covered none) — never a duplicate list.
                    let uncovered: Vec<&str> = keys
                        .iter()
                        .map(String::as_str)
                        .filter(|key| !covered_keys.contains(key))
                        .collect();
                    if !uncovered.is_empty() {
                        changes.push(format!("changed: {}", uncovered.join(", ")));
                    }
                    detail.insert("changedKeys".into(), serde_json::json!(keys));
                }

                if !changes.is_empty() {
                    text_changes.push(format!("~ {id} [{r_type}] \"{r_name}\": {}", changes.join(", ")));
                    modified.push(serde_json::json!({
                        "id": id,
                        "type": r_type,
                        "name": r_name,
                        "changes": detail,
                    }));
                }
            }
            (None, None) => {}
        }
    }

    let has_diff = !(added.is_empty()
        && removed.is_empty()
        && modified.is_empty()
        && project_changed_keys.is_empty());
    if as_json {
        let mut pretty = serde_json::to_string_pretty(&serde_json::json!({
            "left": left_path,
            "right": right_path,
            "identical": !has_diff,
            "summary": {
                "added": added.len(),
                "removed": removed.len(),
                "modified": modified.len(),
            },
            "added": added,
            "removed": removed,
            "modified": modified,
            "projectChangedKeys": project_changed_keys,
        }))
        .map_err(|err| format!("Couldn't format diff JSON: {err}"))?;
        pretty.push('\n');
        return Ok((has_diff, pretty));
    }

    if !has_diff {
        return Ok((false, "No differences.\n".into()));
    }
    if !project_changed_keys.is_empty() {
        text_changes.insert(
            0,
            format!("~ project: changed: {}", project_changed_keys.join(", ")),
        );
    }
    let mut text = text_changes.join("\n");
    text.push('\n');
    Ok((true, text))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn windows_console_argv_needs_console_matrix() {
        let needs = |args: &[&str]| argv_needs_console(&args.iter().map(|s| s.to_string()).collect::<Vec<_>>());
        // Headless CLI output: flags (help/version/unknown) and the
        // headless subcommands, wherever they appear in argv.
        assert!(needs(&["--help"]));
        assert!(needs(&["--version"]));
        assert!(needs(&["-h"]));
        assert!(needs(&["--bogus"]));
        assert!(needs(&["convert", "a.hlx", "b.pzt"]));
        assert!(needs(&["export", "a.hlx"]));
        assert!(needs(&["inspect", "a.hlx"]));
        assert!(needs(&["validate", "a.hlx"]));
        assert!(needs(&["diff", "a.hlx", "b.hlx"]));
        assert!(needs(&["a.hlx", "--help"]));
        // GUI launches: no args, bare files (incl. file-association
        // full paths), and `open` — none of these may allocate a console.
        assert!(!needs(&[]));
        assert!(!needs(&["a.hlx"]));
        assert!(!needs(&["C:\\projects\\a.hlx"]));
        assert!(!needs(&["open", "a.hlx"]));
        assert!(!needs(&[""]));
    }

    #[test]
    fn same_existing_file_matches_aliases_not_other_files() {
        let dir = std::env::temp_dir().join(format!("titer-same-file-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let a = dir.join("x.hlx");
        let b = dir.join("y.hlx");
        fs::write(&a, b"{}").unwrap();
        fs::write(&b, b"{}").unwrap();
        let a_str = a.to_string_lossy().into_owned();
        assert!(same_existing_file(&a_str, &a_str));
        assert!(same_existing_file(
            &dir.join("./x.hlx").to_string_lossy(),
            &a_str
        ));
        assert!(!same_existing_file(&b.to_string_lossy(), &a_str));
        assert!(!same_existing_file(
            &dir.join("missing.md").to_string_lossy(),
            &a_str
        ));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn write_cli_output_refuses_project_and_replaces_links_safely() {
        let dir = std::env::temp_dir().join(format!("titer-cli-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let project = dir.join("x.hlx");
        fs::write(&project, b"PROJECT").unwrap();
        let project_str = project.to_string_lossy().into_owned();
        // Direct same path refused, project untouched.
        assert!(write_cli_output(&project_str, &project_str, b"OUT").is_err());
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        // Hard link to the project refused (same inode, different path).
        let hard = dir.join("hard.md");
        fs::hard_link(&project, &hard).unwrap();
        assert!(write_cli_output(&hard.to_string_lossy(), &project_str, b"OUT").is_err());
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        // Normal output written; existing file replaced via rename.
        let out = dir.join("out.md");
        fs::write(&out, b"OLD").unwrap();
        write_cli_output(&out.to_string_lossy(), &project_str, b"NEW").unwrap();
        assert_eq!(fs::read(&out).unwrap(), b"NEW");
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn write_cli_output_preserves_permissions_and_writes_dev_null() {
        use std::os::unix::fs::PermissionsExt as _;
        let dir = std::env::temp_dir().join(format!("titer-cli-out-perms-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let project = dir.join("x.hlx");
        fs::write(&project, b"PROJECT").unwrap();
        let project_str = project.to_string_lossy().into_owned();
        // Sweep 157: a 0600 output stays 0600 after the rename.
        let out = dir.join("out.md");
        fs::write(&out, b"OLD").unwrap();
        fs::set_permissions(&out, fs::Permissions::from_mode(0o600)).unwrap();
        write_cli_output(&out.to_string_lossy(), &project_str, b"NEW").unwrap();
        assert_eq!(fs::read(&out).unwrap(), b"NEW");
        assert_eq!(
            fs::metadata(&out).unwrap().permissions().mode() & 0o777,
            0o600
        );
        // Sweep 157: /dev/null is written through, not rename-replaced.
        write_cli_output("/dev/null", &project_str, b"NEW").unwrap();
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn write_cli_output_readonly_dir_fallback_and_validated_open() {
        use std::os::unix::fs::PermissionsExt as _;
        let dir = std::env::temp_dir().join(format!("titer-cli-out-rodir-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let project = dir.join("x.hlx");
        fs::write(&project, b"PROJECT").unwrap();
        let project_str = project.to_string_lossy().into_owned();
        // Sweep 158: a new output gets 0666 & ~umask — the same mode
        // a plain fs::write produces under this process's umask —
        // staged through an owner-only temp (CodeRabbit #464), never
        // a forced 0644 under a restrictive umask. Comparing against
        // a reference file avoids mutating the process-wide umask,
        // which would race parallel tests.
        let fresh = dir.join("fresh.md");
        write_cli_output(&fresh.to_string_lossy(), &project_str, b"NEW").unwrap();
        let reference = dir.join("reference.md");
        fs::write(&reference, b"REF").unwrap();
        assert_eq!(
            fs::metadata(&fresh).unwrap().permissions().mode() & 0o777,
            fs::metadata(&reference).unwrap().permissions().mode() & 0o777
        );
        // Read-only directory + writable existing file: the fallback
        // writes through the pre-opened validated handle, in place,
        // preserving the file (and its 0600 mode).
        let out = dir.join("out.md");
        fs::write(&out, b"OLD LONGER CONTENT").unwrap();
        fs::set_permissions(&out, fs::Permissions::from_mode(0o600)).unwrap();
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o555)).unwrap();
        let result = write_cli_output(&out.to_string_lossy(), &project_str, b"NEW");
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o755)).unwrap();
        result.unwrap();
        assert_eq!(fs::read(&out).unwrap(), b"NEW");
        assert_eq!(
            fs::metadata(&out).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        // The validated direct open refuses a symlink to the project
        // and a hard link to it — the fallback can never be aimed at
        // the project by a pathname swap.
        let link = dir.join("link.md");
        std::os::unix::fs::symlink(&project, &link).unwrap();
        assert!(open_validated_direct(&link, true, false, None, path_identity(&project)).is_err());
        let hard = dir.join("hard.md");
        fs::hard_link(&project, &hard).unwrap();
        assert!(open_validated_direct(&hard, true, false, None, path_identity(&project)).is_err());
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn write_cli_output_symlink_targets_and_fresh_mode_helper() {
        use std::os::unix::fs::PermissionsExt as _;
        // Sweep 158: the fresh-mode helper keeps exactly the
        // umask-masked creation bits (0600 under umask 077, 0644
        // under 022) and strips type/execute bits.
        assert_eq!(fresh_output_mode(0o100600), 0o600);
        assert_eq!(fresh_output_mode(0o100644), 0o644);
        assert_eq!(fresh_output_mode(0o100777), 0o666);
        let dir = std::env::temp_dir().join(format!("titer-cli-out-links-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let project = dir.join("x.hlx");
        fs::write(&project, b"PROJECT").unwrap();
        let project_str = project.to_string_lossy().into_owned();
        // Sweep 158: a symlink to a non-regular target (/dev/null,
        // like /dev/stdout or /dev/fd/1) is written through, link
        // intact, instead of failing on temp creation in /dev.
        let dev_link = dir.join("devnull.md");
        std::os::unix::fs::symlink("/dev/null", &dev_link).unwrap();
        write_cli_output(&dev_link.to_string_lossy(), &project_str, b"NEW").unwrap();
        assert!(fs::symlink_metadata(&dev_link)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(fs::read_link(&dev_link).unwrap(), Path::new("/dev/null"));
        // Sweep 158: replacing a symlink to a 0600 regular file
        // carries the target's mode, replaces the link entry (target
        // untouched), and never widens to a forced 0644.
        let target = dir.join("target.md");
        fs::write(&target, b"OLD").unwrap();
        fs::set_permissions(&target, fs::Permissions::from_mode(0o600)).unwrap();
        let link = dir.join("link.md");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        write_cli_output(&link.to_string_lossy(), &project_str, b"NEW").unwrap();
        assert!(!fs::symlink_metadata(&link).unwrap().file_type().is_symlink());
        assert_eq!(fs::read(&link).unwrap(), b"NEW");
        assert_eq!(
            fs::metadata(&link).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(fs::read(&target).unwrap(), b"OLD");
        // Sweep 158: a symlink to a writable regular file inside a
        // read-only directory writes through to the target via the
        // pre-opened validated fallback, link intact.
        let ro = dir.join("ro");
        fs::create_dir_all(&ro).unwrap();
        let ro_link = ro.join("out.md");
        std::os::unix::fs::symlink(&target, &ro_link).unwrap();
        fs::set_permissions(&ro, fs::Permissions::from_mode(0o555)).unwrap();
        // Establish that directory writes are actually denied
        // before asserting fallback behavior: a privileged test
        // runner bypasses mode 0555, rename then correctly replaces
        // the link, and only this subcase is skipped
        // (CodeRabbit #469).
        let probe = ro.join("probe");
        let denied = fs::write(&probe, b"x").is_err();
        if !denied {
            let _ = fs::remove_file(&probe);
        }
        let result = if denied {
            Some(write_cli_output(
                &ro_link.to_string_lossy(),
                &project_str,
                b"THROUGH",
            ))
        } else {
            None
        };
        fs::set_permissions(&ro, fs::Permissions::from_mode(0o755)).unwrap();
        if let Some(result) = result {
            result.unwrap();
            assert_eq!(fs::read(&target).unwrap(), b"THROUGH");
        }
        if denied {
            assert!(fs::symlink_metadata(&ro_link)
                .unwrap()
                .file_type()
                .is_symlink());
        }
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn publish_file_policy_and_retained_project_identity() {
        use std::os::unix::fs::PermissionsExt as _;
        let dir = std::env::temp_dir().join(format!("titer-cli-out-publish-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let project = dir.join("x.hlx");
        fs::write(&project, b"PROJECT").unwrap();
        let project_str = project.to_string_lossy().into_owned();
        let retained = path_identity(&project);
        // CodeRabbit #469: PublishFile (convert / export --all)
        // refuses a link to a non-regular target instead of sending
        // the bytes there and reporting success without a file.
        let dev_link = dir.join("out.hlx");
        std::os::unix::fs::symlink("/dev/null", &dev_link).unwrap();
        assert!(write_cli_output_policy(
            &dev_link.to_string_lossy(),
            &project_str,
            retained,
            CliOutputPolicy::PublishFile,
            b"NEW",
        )
        .is_err());
        assert!(fs::symlink_metadata(&dev_link)
            .unwrap()
            .file_type()
            .is_symlink());
        // PublishFile never truncates in place: in a read-only
        // directory (where writes are actually denied) the existing
        // file is left byte-for-byte intact and the write fails.
        let ro = dir.join("ro");
        fs::create_dir_all(&ro).unwrap();
        let existing = ro.join("out.csv");
        fs::write(&existing, b"OLD").unwrap();
        fs::set_permissions(&ro, fs::Permissions::from_mode(0o555)).unwrap();
        let denied = fs::write(ro.join("probe"), b"x").is_err();
        if !denied {
            let _ = fs::remove_file(ro.join("probe"));
        }
        let result = write_cli_output_policy(
            &existing.to_string_lossy(),
            &project_str,
            retained,
            CliOutputPolicy::PublishFile,
            b"NEW",
        );
        fs::set_permissions(&ro, fs::Permissions::from_mode(0o755)).unwrap();
        if denied {
            assert!(result.is_err());
            assert_eq!(fs::read(&existing).unwrap(), b"OLD");
        }
        // Retained identity: renaming the project away after the
        // read does not disable the guard — a hard link to the
        // original project object is still refused.
        let hard = dir.join("hard.md");
        fs::hard_link(&project, &hard).unwrap();
        let moved = dir.join("moved.hlx");
        fs::rename(&project, &moved).unwrap();
        assert!(write_cli_output_policy(
            &hard.to_string_lossy(),
            &project_str,
            retained,
            CliOutputPolicy::Stream,
            b"OUT",
        )
        .is_err());
        assert_eq!(fs::read(&moved).unwrap(), b"PROJECT");
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn sweep159_cli_identity_pins() {
        use std::os::unix::fs::PermissionsExt as _;
        // Sweep 159 pins (UNRUN in the fix lane; the Windows
        // symlink write-through itself cannot be pinned from a
        // Unix test — there is no cfg(windows) test pattern in
        // this module and Windows symlink creation needs a
        // privilege the test runner may not have — so this pins
        // the identity contract the Windows path now uses).
        let dir = std::env::temp_dir().join(format!("titer-cli-out-sweep159-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let project = dir.join("x.hlx");
        fs::write(&project, b"PROJECT").unwrap();
        let project_str = project.to_string_lossy().into_owned();
        // (1) The expected target for a symlink write-through is
        // the classified target's path_identity: Some, equal to
        // the target's own identity, and accepted by the
        // validated open — while a None expected (what
        // metadata_identity produced on Windows) refuses.
        let target = dir.join("target.md");
        fs::write(&target, b"OLD").unwrap();
        let link = dir.join("link.md");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        assert!(path_identity(&link).is_some());
        assert_eq!(path_identity(&link), path_identity(&target));
        assert!(open_validated_direct(
            &link,
            true,
            true,
            path_identity(&link),
            path_identity(&project),
        )
        .is_ok());
        assert!(open_validated_direct(
            &link,
            true,
            true,
            None,
            path_identity(&project),
        )
        .is_err());
        // (1, non-regular) Same contract for a link to /dev/null.
        let dev_link = dir.join("devnull.md");
        std::os::unix::fs::symlink("/dev/null", &dev_link).unwrap();
        assert_eq!(path_identity(&dev_link), path_identity(Path::new("/dev/null")));
        assert!(open_validated_direct(
            &dev_link,
            false,
            true,
            path_identity(&dev_link),
            path_identity(&project),
        )
        .is_ok());
        // (3) A regular direct write requires the project
        // identity too: None refuses even for a plain file that
        // is not the project, a retained other identity allows.
        let plain = dir.join("plain.md");
        fs::write(&plain, b"OLD").unwrap();
        assert!(open_validated_direct(&plain, true, false, None, None).is_err());
        assert!(open_validated_direct(
            &plain,
            true,
            false,
            None,
            path_identity(&project),
        )
        .is_ok());
        // (4) Sweep 160: classification and identity come from one
        // resolution — the identity classify_symlink_target
        // returns is the classified metadata's own, and rebinding
        // the link afterwards cannot rebind a write bound to it.
        let (classified_meta, classified_id) = classify_symlink_target(&link);
        assert!(classified_meta.is_some_and(|meta| meta.file_type().is_file()));
        assert_eq!(
            classified_id,
            fs::metadata(&link).ok().as_ref().and_then(metadata_identity)
        );
        assert_eq!(classified_id, path_identity(&target));
        let other = dir.join("other.md");
        fs::write(&other, b"OTHER").unwrap();
        fs::remove_file(&link).unwrap();
        std::os::unix::fs::symlink(&other, &link).unwrap();
        assert_ne!(classified_id, path_identity(&link));
        assert!(open_validated_direct(
            &link,
            true,
            true,
            classified_id,
            path_identity(&project),
        )
        .is_err());
        assert_eq!(fs::read(&other).unwrap(), b"OTHER");
        // Restore the original link for the checks below.
        fs::remove_file(&link).unwrap();
        std::os::unix::fs::symlink(&target, &link).unwrap();
        // (2) Final permissions land on the published object
        // (through the staged handle on Unix): a 0640 output
        // stays 0640, never the temp's owner-only 0600.
        let out = dir.join("out.md");
        fs::write(&out, b"OLD").unwrap();
        fs::set_permissions(&out, fs::Permissions::from_mode(0o640)).unwrap();
        write_cli_output(&out.to_string_lossy(), &project_str, b"NEW").unwrap();
        assert_eq!(fs::read(&out).unwrap(), b"NEW");
        assert_eq!(
            fs::metadata(&out).unwrap().permissions().mode() & 0o777,
            0o640
        );
        assert_eq!(fs::read(&project).unwrap(), b"PROJECT");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn stdout_broken_pipe_is_quiet_success() {
        // Sweep 157: `| head` closing the pipe exits 0, other stdout
        // errors exit 1 — neither panics like print! on EPIPE.
        // Seq 972: the same holds for every stdout verb (help,
        // version, convert, export, inspect), and a closed pipe keeps
        // an intended nonzero code — validate/diff still exit 1.
        let broken_pipe = Err(std::io::Error::from(std::io::ErrorKind::BrokenPipe));
        let denied = Err(std::io::Error::from(std::io::ErrorKind::PermissionDenied));
        assert_eq!(stdout_exit_code(&Ok(()), 0), 0);
        assert_eq!(stdout_exit_code(&Ok(()), 1), 1);
        assert_eq!(stdout_exit_code(&broken_pipe, 0), 0);
        assert_eq!(stdout_exit_code(&broken_pipe, 1), 1);
        assert_eq!(stdout_exit_code(&denied, 0), 1);
        assert_eq!(stdout_exit_code(&denied, 1), 1);
    }

    #[test]
    fn windows_console_stream_repair_matrix() {
        // Inherited valid handle (redirected file/pipe/console) is
        // always restored, whatever the attach outcome.
        assert_eq!(stream_repair(true, true, true), StreamRepair::RestoreSaved);
        assert_eq!(stream_repair(true, true, false), StreamRepair::RestoreSaved);
        // Sweep 135: valid but the duplicate failed — restore the
        // original handle, never divert to the parent console,
        // whether or not a console is available.
        assert_eq!(stream_repair(false, true, true), StreamRepair::RestoreOriginal);
        assert_eq!(stream_repair(false, true, false), StreamRepair::RestoreOriginal);
        // Missing stream + available console: use the console.
        assert_eq!(stream_repair(false, false, true), StreamRepair::UseConsole);
        // Missing stream + no console: leave it missing (a later
        // allocated console is handled by the caller, not here).
        assert_eq!(stream_repair(false, false, false), StreamRepair::LeaveMissing);
    }

    #[test]
    fn windows_console_should_alloc_only_for_headless_output_without_console() {
        // Rescue case: headless CLI, no parent console attached, an
        // output stream missing — allocate so the output is visible.
        assert!(should_alloc_console(true, false, true));
        // Parent console attached: output already has somewhere to go.
        assert!(!should_alloc_console(true, true, true));
        // Inherited redirected output (pipe/file) is present: it is
        // restored by stream_repair, no console window needed.
        assert!(!should_alloc_console(true, false, false));
        // GUI launch with no console and no stdio (Explorer): never
        // allocate — no flashing console window on a normal launch.
        assert!(!should_alloc_console(false, false, true));
        assert!(!should_alloc_console(false, false, false));
        assert!(!should_alloc_console(false, true, true));
    }

    fn cli_scratch_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("titer-cli-test-{}-{tag}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("scratch dir");
        dir
    }

    fn fixture(name: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("tests")
            .join("testdata")
            .join(name)
    }

    type TestTable<'a> = (&'a str, &'a [&'a str], &'a [&'a [&'a str]]);

    /// A minimal project file with the given tables: (name, columns, rows).
    fn write_project(dir: &Path, file: &str, tables: &[TestTable<'_>]) -> PathBuf {
        let mut nodes = serde_json::Map::new();
        for (i, (name, columns, rows)) in tables.iter().enumerate() {
            let rows_json: Vec<serde_json::Value> = rows
                .iter()
                .map(|row| serde_json::Value::Array(row.iter().map(|c| serde_json::Value::String(c.to_string())).collect()))
                .collect();
            nodes.insert(
                format!("t-{i}"),
                serde_json::json!({
                    "id": format!("t-{i}"),
                    "type": "table",
                    "name": name,
                    "data": { "columns": columns, "rows": rows_json },
                }),
            );
        }
        let path = dir.join(file);
        fs::write(
            &path,
            serde_json::json!({ "app": "titer", "project": { "nodes": nodes } }).to_string(),
        )
        .expect("write project fixture");
        path
    }

    #[test]
    fn validate_open_path_accepts_hlx_and_pzt_and_canonicalizes() {
        let hlx = fixture("bom.hlx");
        let found = validate_open_path(&hlx.to_string_lossy()).expect("bom.hlx should validate");
        assert_eq!(found, fs::canonicalize(&hlx).unwrap().to_string_lossy(), "path should be absolute");
        let dir = cli_scratch_dir("pzt");
        let pzt = dir.join("template.pzt");
        fs::copy(&hlx, &pzt).expect("fixture copy");
        assert!(validate_open_path(&pzt.to_string_lossy()).is_ok(), ".pzt should validate");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_open_path_accepts_uppercase_hlx() {
        // Same APFS case-insensitivity care as the old cli test: the .HLX
        // file lives in a per-test temp dir, never next to the fixture.
        let dir = cli_scratch_dir("upper");
        let upper = dir.join("bom.HLX");
        fs::copy(fixture("bom.hlx"), &upper).expect("fixture copy");
        assert!(validate_open_path(&upper.to_string_lossy()).is_ok(), ".HLX should validate");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_open_path_accepts_fcs_and_uppercase_fcs() {
        // Sweep 138: the .fcs file association (Windows/Linux
        // double-click, bare `titer file.fcs`) arrives as argv, so
        // the open validator must accept it — the GUI launch routes
        // it to the flow import. Pre-fix this errored and no window
        // opened.
        let dir = cli_scratch_dir("fcs");
        for name in ["sample.fcs", "SAMPLE.FCS"] {
            let fcs = dir.join(name);
            fs::write(&fcs, b"FCS3.1").expect("write fcs");
            let found = validate_open_path(&fcs.to_string_lossy())
                .unwrap_or_else(|e| panic!("{name} should validate: {e}"));
            assert_eq!(found, fs::canonicalize(&fcs).unwrap().to_string_lossy());
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_open_path_rejects_missing_unsupported_and_prism() {
        let missing = fixture("no-such-file.hlx").to_string_lossy().into_owned();
        let err = validate_open_path(&missing).expect_err("a missing .hlx must error");
        assert!(err.contains("No file at"), "missing file names the problem: {err}");
        let pzfx = fixture("column.pzfx").to_string_lossy().into_owned();
        let err = validate_open_path(&pzfx).expect_err("a .pzfx must error");
        assert!(err.contains("Prism files"), "a Prism file points at the GUI import: {err}");
        let dir = cli_scratch_dir("txt");
        let txt = dir.join("notes.txt");
        fs::write(&txt, "hello").expect("write txt");
        let err = validate_open_path(&txt.to_string_lossy()).expect_err("a .txt must error");
        assert!(
            err.contains("is not a .hlx or .pzt project file"),
            "an unsupported extension names the accepted list: {err}"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn convert_round_trips_hlx_to_pzt_and_back() {
        let dir = cli_scratch_dir("roundtrip");
        let hlx = fixture("bom.hlx");
        let pzt = dir.join("copy.pzt");
        convert_project_file(&hlx.to_string_lossy(), &pzt.to_string_lossy()).expect("hlx -> pzt");
        let back = dir.join("back.hlx");
        convert_project_file(&pzt.to_string_lossy(), &back.to_string_lossy()).expect("pzt -> hlx");
        assert_eq!(
            fs::read(&back).unwrap(),
            fs::read(&hlx).unwrap(),
            "the round-trip must be byte-identical"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn convert_rejects_prism_and_non_project_files() {
        let dir = cli_scratch_dir("reject");
        let pzfx = fixture("column.pzfx");
        let out = dir.join("out.hlx");
        let err = convert_project_file(&pzfx.to_string_lossy(), &out.to_string_lossy())
            .expect_err("a .pzfx input must error");
        assert!(err.contains("Cannot convert"), "Prism input refused: {err}");
        assert!(err.contains("Import Prism File"), "Prism input points at the GUI import: {err}");
        let hlx = fixture("bom.hlx");
        let pzfx_out = dir.join("out.pzfx");
        let err = convert_project_file(&hlx.to_string_lossy(), &pzfx_out.to_string_lossy())
            .expect_err("a .pzfx output must error");
        assert!(err.contains("Cannot convert to"), "Prism output refused: {err}");
        assert!(err.contains("Save As"), "Prism output points at the GUI save: {err}");
        let txt = dir.join("notes.txt");
        fs::write(&txt, "not json").expect("write txt");
        let err = convert_project_file(&txt.to_string_lossy(), &out.to_string_lossy())
            .expect_err("a .txt input must error");
        assert!(err.contains("Cannot convert"), "non-project input refused: {err}");
        let bad = dir.join("bad.hlx");
        fs::write(&bad, "{\"app\": \"other\"}").expect("write bad");
        let err = convert_project_file(&bad.to_string_lossy(), &out.to_string_lossy())
            .expect_err("a non-Titer .hlx must error");
        assert!(err.contains("is not a Titer project file"), "non-Titer JSON refused: {err}");
        // Seq 702: synthetic Prism-container bytes (ZIP magic + filler;
        // no Prism-authored .pzt fixture yet, seq 701) under a .pzt name
        // are named as a Prism template, not a generic JSON refusal.
        let prism_pzt = dir.join("prism.pzt");
        fs::write(&prism_pzt, b"PK\x03\x04\x14\x00\x06\x00\x08\x00").expect("write prism pzt");
        let err = convert_project_file(&prism_pzt.to_string_lossy(), &out.to_string_lossy())
            .expect_err("a Prism .pzt must error");
        assert!(err.contains("GraphPad Prism template"), "Prism .pzt named: {err}");
        assert!(err.contains("Import Prism File"), "Prism .pzt points at the GUI import: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_writes_one_table_as_csv() {
        let dir = cli_scratch_dir("export");
        let path = write_project(
            &dir,
            "one.hlx",
            &[("Viability", &["Title", "Dose", "Y1"], &[&["", "-9.0", "98.2"], &["", "-8.5", "97.2"]])],
        );
        let (name, csv) = export_project_csv(&path.to_string_lossy(), None, "csv").expect("single-table export");
        assert_eq!(name, "Viability");
        assert_eq!(csv, "Title,Dose,Y1\n,-9.0,98.2\n,-8.5,97.2\n");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_csv_escapes_commas_quotes_and_newlines() {
        assert_eq!(csv_escape("plain"), "plain");
        assert_eq!(csv_escape("a,b"), "\"a,b\"");
        assert_eq!(csv_escape("say \"hi\""), "\"say \"\"hi\"\"\"");
        assert_eq!(csv_escape("line1\nline2"), "\"line1\nline2\"");
        let dir = cli_scratch_dir("escape");
        let path = write_project(
            &dir,
            "esc.hlx",
            &[("T", &["A", "B"], &[&["x,y", "say \"hi\""]])],
        );
        let (_, csv) = export_project_csv(&path.to_string_lossy(), None, "csv").expect("export");
        assert_eq!(csv, "A,B\n\"x,y\",\"say \"\"hi\"\"\"\n");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_errors_name_the_tables() {
        let dir = cli_scratch_dir("names");
        let path = write_project(
            &dir,
            "two.hlx",
            &[
                ("Alpha", &["X"], &[&["1"]]),
                ("Beta", &["X"], &[&["2"]]),
            ],
        );
        let err = export_project_csv(&path.to_string_lossy(), None, "csv")
            .expect_err("two tables without --table must error");
        assert!(err.contains("pick one with --table"), "the error refuses to guess: {err}");
        assert!(err.contains("\"Alpha\"") && err.contains("\"Beta\""), "the error lists the tables: {err}");
        let err = export_project_csv(&path.to_string_lossy(), Some("Gamma"), "csv")
            .expect_err("an unknown --table must error");
        assert!(err.contains("No table named \"Gamma\""), "the error names the missing table: {err}");
        assert!(err.contains("\"Alpha\""), "the error lists the tables: {err}");
        let err = export_project_csv(&path.to_string_lossy(), Some("Alpha"), "pdf")
            .expect_err("an unsupported format must error");
        assert!(
            err.contains("expected \"csv\", \"tsv\", or \"json\""),
            "the error names the supported formats: {err}"
        );
        let (name, csv) = export_project_csv(&path.to_string_lossy(), Some("Beta"), "csv").expect("named export");
        assert_eq!((name.as_str(), csv.as_str()), ("Beta", "X\n2\n"));
        let empty = write_project(&dir, "empty.hlx", &[]);
        let err = export_project_csv(&empty.to_string_lossy(), None, "csv")
            .expect_err("a project with no tables must error");
        assert!(err.contains("No tables"), "the error says there is nothing to export: {err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_writes_tsv_and_json_formats() {
        let dir = cli_scratch_dir("tsv-json");
        let path = write_project(
            &dir,
            "one.hlx",
            &[("Dose Curve", &["Title", "X", "Y"], &[&["ctrl", "1\t2", "9.5"]])],
        );
        let (name, tsv) = export_project_csv(&path.to_string_lossy(), None, "tsv").expect("tsv export");
        assert_eq!(name, "Dose Curve");
        assert_eq!(tsv, "Title\tX\tY\nctrl\t\"1\t2\"\t9.5\n");

        let (name, json) = export_project_csv(&path.to_string_lossy(), None, "json").expect("json export");
        assert_eq!(name, "Dose Curve");
        let parsed: serde_json::Value = serde_json::from_str(&json).expect("valid json");
        assert_eq!(parsed["table"], "Dose Curve");
        assert_eq!(parsed["columns"], serde_json::json!(["Title", "X", "Y"]));
        assert_eq!(parsed["rows"][0][2], "9.5");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_all_tables_writes_sanitized_and_deduplicated_files() {
        let dir = cli_scratch_dir("all");
        let path = write_project(
            &dir,
            "multi.hlx",
            &[
                ("A/B", &["X"], &[&["1"]]),
                ("A:B", &["X"], &[&["2"]]),
                ("Summary", &["X", "Y"], &[&["3", "4"]]),
            ],
        );
        let out_dir = dir.join("out");
        let written = export_all_project_tables(
            &path.to_string_lossy(),
            "tsv",
            None,
            Some(&out_dir.to_string_lossy()),
        )
        .expect("export --all tsv");
        assert_eq!(written.len(), 3);
        let names: Vec<String> = written
            .iter()
            .map(|p| p.file_name().unwrap().to_string_lossy().into_owned())
            .collect();
        assert!(names.contains(&"A_B.tsv".to_string()), "first sanitized: {names:?}");
        assert!(names.contains(&"A_B-2.tsv".to_string()), "deduped second: {names:?}");
        assert!(names.contains(&"Summary.tsv".to_string()), "third table: {names:?}");
        let err = export_all_project_tables(
            &path.to_string_lossy(),
            "json",
            Some("Summary"),
            Some(&out_dir.to_string_lossy()),
        )
        .expect_err("--all with --table must error");
        assert!(err.contains("--table"), "{err}");
        let err = export_all_project_tables(&path.to_string_lossy(), "json", None, None)
            .expect_err("--all without --out must error");
        assert!(err.contains("--out"), "{err}");
        // Sweep 157: --all must not overwrite the project through a
        // pre-planted hard link at a table's target name.
        let link_dir = dir.join("link-out");
        fs::create_dir_all(&link_dir).unwrap();
        let before = fs::read(&path).unwrap();
        fs::hard_link(&path, link_dir.join("Summary.tsv")).unwrap();
        let err = export_all_project_tables(
            &path.to_string_lossy(),
            "tsv",
            None,
            Some(&link_dir.to_string_lossy()),
        )
        .expect_err("--all onto the project itself must error");
        assert!(err.contains("project file itself"), "{err}");
        assert_eq!(fs::read(&path).unwrap(), before);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn inspect_summarizes_nodes_as_text_and_json() {
        let dir = cli_scratch_dir("inspect");
        let path = dir.join("study.hlx");
        fs::write(
            &path,
            serde_json::json!({
                "app": "titer",
                "schemaVersion": 1,
                "project": {
                    "rootOrder": ["t1", "fig1"],
                    "childOrder": { "t1": ["a1", "g1"] },
                    "nodes": {
                        "t1": {
                            "id": "t1",
                            "type": "table",
                            "name": "Dose Response",
                            "tableType": "xy",
                            "data": { "columns": ["Title", "X", "Y1"], "rows": [["ctrl", "1", "10"]] }
                        },
                        "a1": {
                            "id": "a1",
                            "type": "analysis",
                            "name": "EC50 Fit",
                            "analysisType": "nonlinear-regression",
                            "parentId": "t1"
                        },
                        "g1": {
                            "id": "g1",
                            "type": "graph",
                            "name": "Curve Plot",
                            "graphType": "xy-scatter",
                            "parentId": "t1"
                        },
                        "fig1": {
                            "id": "fig1",
                            "type": "figure",
                            "name": "Main Figure",
                            "panels": [{ "id": "p1", "graphId": "g1" }]
                        }
                    }
                }
            })
            .to_string(),
        )
        .expect("write fixture");

        let text = inspect_project_file(&path.to_string_lossy(), false).expect("text inspect");
        assert!(text.contains("Dose Response [xy] (1 rows x 3 cols)"), "{text}");
        assert!(text.contains("EC50 Fit (nonlinear-regression)"), "{text}");
        assert!(text.contains("Curve Plot (xy-scatter)"), "{text}");
        assert!(text.contains("Main Figure (1 panel(s))"), "{text}");

        let json_text = inspect_project_file(&path.to_string_lossy(), true).expect("json inspect");
        let parsed: serde_json::Value = serde_json::from_str(&json_text).expect("valid inspect json");
        assert_eq!(parsed["schema_version"], 1, "inspect reads the saver's schemaVersion");
        assert_eq!(parsed["counts"]["nodes"], 4);
        assert_eq!(parsed["counts"]["tables"], 1);
        assert_eq!(parsed["counts"]["analyses"], 1);
        assert_eq!(parsed["counts"]["graphs"], 1);
        assert_eq!(parsed["counts"]["figures"], 1);

        let prism = fixture("column.pzfx");
        let err = inspect_project_file(&prism.to_string_lossy(), false).expect_err("prism refused");
        assert!(err.contains("Prism file"), "{err}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_checks_integrity_and_batch_exit_status() {
        let dir = cli_scratch_dir("validate");
        let good = write_project(&dir, "good.hlx", &[("Alpha", &["X"], &[&["1"]])]);
        let info = validate_project_file(&good.to_string_lossy()).expect("valid project passes");
        assert_eq!(info["valid"], true);
        assert_eq!(info["nodes"], 1);
        assert_eq!(info["tables"], 1);

        let dangling = dir.join("dangling.hlx");
        fs::write(
            &dangling,
            serde_json::json!({
                "app": "titer",
                "project": {
                    "nodes": {
                        "a1": { "id": "a1", "type": "analysis", "name": "Bad Analysis", "parentId": "missing-table" }
                    }
                }
            })
            .to_string(),
        )
        .expect("write dangling");
        let err = validate_project_file(&dangling.to_string_lossy()).expect_err("dangling parentId fails");
        assert!(err.contains("missing parentId \"missing-table\""), "{err}");

        let bad_table = dir.join("bad-table.hlx");
        fs::write(
            &bad_table,
            serde_json::json!({
                "app": "titer",
                "project": {
                    "nodes": {
                        "t1": { "id": "t1", "type": "table", "name": "Broken", "data": { "columns": "not-array" } }
                    }
                }
            })
            .to_string(),
        )
        .expect("write bad table");
        let err = validate_project_file(&bad_table.to_string_lossy()).expect_err("bad table data fails");
        assert!(err.contains("columns and rows arrays"), "{err}");

        // Nodes the frontend reader drops on open must not validate:
        // id disagreeing with its map key, an unknown type, a table
        // with missing/null data, an unreadable sample reference, and
        // a project with nothing readable at all (empty included).
        // Orphaned analyses and readable samples open with no tables,
        // and the reader lowercases `type`, so those pass.
        let table_node = serde_json::json!({
            "id": "t1", "type": "table", "name": "Alpha",
            "data": { "columns": ["Title", "Y1"], "rows": [["", "1"]] }
        });
        let cases: Vec<(&str, serde_json::Value, Option<&str>)> = vec![
            (
                "id-mismatch.hlx",
                serde_json::json!({ "t1": { "id": "other", "type": "table", "name": "Alpha",
                    "data": { "columns": [], "rows": [] } } }),
                Some("does not match its key"),
            ),
            (
                "unknown-type.hlx",
                serde_json::json!({ "t1": table_node,
                    "x1": { "id": "x1", "type": "widget", "name": "Mystery" } }),
                Some("unknown type \"widget\""),
            ),
            (
                "missing-data.hlx",
                serde_json::json!({ "t1": { "id": "t1", "type": "table", "name": "Alpha" } }),
                Some("columns and rows arrays"),
            ),
            (
                "null-data.hlx",
                serde_json::json!({ "t1": { "id": "t1", "type": "table", "name": "Alpha", "data": null } }),
                Some("columns and rows arrays"),
            ),
            (
                "empty.hlx",
                serde_json::json!({}),
                Some("no readable data tables"),
            ),
            (
                "info-only.hlx",
                serde_json::json!({ "i1": { "id": "i1", "type": "info", "name": "Notes" } }),
                Some("no readable data tables"),
            ),
            (
                "bad-sample.hlx",
                serde_json::json!({ "s1": { "id": "s1", "type": "sample", "name": "Sample" } }),
                Some("no readable flowSample reference"),
            ),
            (
                "orphaned-only.hlx",
                serde_json::json!({ "a1": { "id": "a1", "type": "analysis", "name": "Kept Result",
                    "parentId": null, "orphaned": true } }),
                None,
            ),
            (
                "sample-only.hlx",
                serde_json::json!({ "s1": { "id": "s1", "type": "sample", "name": "Sample",
                    "flowSample": { "sampleId": "s1", "parameters": [{ "name": "FSC-A" }] } } }),
                None,
            ),
            (
                "uppercase-type.hlx",
                serde_json::json!({ "t1": { "id": "t1", "type": "Table", "name": "Alpha",
                    "data": { "columns": ["Title"], "rows": [] } } }),
                None,
            ),
        ];
        for (file, nodes, expected_err) in cases {
            let case = dir.join(file);
            fs::write(
                &case,
                serde_json::json!({ "app": "titer", "project": { "nodes": nodes } }).to_string(),
            )
            .expect("write validate case");
            match expected_err {
                Some(fragment) => {
                    let err = validate_project_file(&case.to_string_lossy())
                        .expect_err("reader-dropped content must not validate");
                    assert!(err.contains(fragment), "{file}: {err}");
                }
                None => {
                    validate_project_file(&case.to_string_lossy())
                        .unwrap_or_else(|err| panic!("{file} should validate: {err}"));
                }
            }
        }

        let (all_ok, batch_json) = validate_project_files(
            &[good.to_string_lossy().into_owned(), dangling.to_string_lossy().into_owned()],
            true,
        );
        assert!(!all_ok, "mixed batch must report ok=false");
        let parsed: serde_json::Value = serde_json::from_str(&batch_json).expect("valid batch json");
        assert_eq!(parsed["ok"], false);
        assert_eq!(parsed["results"][0]["valid"], true);
        assert_eq!(parsed["results"][1]["valid"], false);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn diff_detects_identical_added_removed_modified_and_refuses_prism() {
        let dir = cli_scratch_dir("diff");
        let left = dir.join("left.hlx");
        let right = dir.join("right.hlx");

        let base_doc = serde_json::json!({
            "app": "titer",
            "project": {
                "nodes": {
                    "t1": {
                        "id": "t1", "type": "table", "name": "Dose",
                        "tableType": "xy",
                        "data": { "columns": ["", "X", "Y1"], "rows": [["1", "10", "5"], ["2", "20", "15"]] }
                    },
                    "a1": {
                        "id": "a1", "type": "analysis", "name": "Old Fit",
                        "parentId": "t1", "analysisType": "linear-regression",
                        "analysisParams": { "forceOrigin": false }
                    },
                    "i1": {
                        "id": "i1", "type": "info", "name": "Notes",
                        "info": { "linkedTableId": "t1", "notes": "v1", "constants": [] }
                    }
                }
            }
        });
        fs::write(&left, base_doc.to_string()).expect("write left");
        fs::write(&right, base_doc.to_string()).expect("write right");

        let (same, same_text) = diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false).expect("identical diff");
        assert!(!same);
        assert_eq!(same_text, "No differences.\n");

        let modified_doc = serde_json::json!({
            "app": "titer",
            "project": {
                "nodes": {
                    "t1": {
                        "id": "t1", "type": "table", "name": "Dose",
                        "tableType": "xy",
                        "data": { "columns": ["", "X", "Y1", "Y2"], "rows": [["1", "10", "8", "1"], ["2", "20", "15", "2"]] }
                    },
                    "g1": {
                        "id": "g1", "type": "graph", "name": "Plot",
                        "parentId": "t1", "graphType": "xy-scatter"
                    },
                    "i1": {
                        "id": "i1", "type": "info", "name": "Notes",
                        "info": { "linkedTableId": "t1", "notes": "v2", "constants": [{ "id": "c1", "name": "Lot", "value": "A" }] }
                    }
                }
            }
        });
        fs::write(&right, modified_doc.to_string()).expect("write modified right");

        let (changed, text) = diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false).expect("changed text diff");
        assert!(changed);
        assert!(text.contains("+ g1 [graph] \"Plot\""), "{text}");
        assert!(text.contains("- a1 [analysis] \"Old Fit\""), "{text}");
        assert!(text.contains("~ t1 [table] \"Dose\""), "{text}");
        assert!(text.contains("~ i1 [info] \"Notes\""), "{text}");

        let (changed_json, json_out) = diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), true).expect("changed json diff");
        assert!(changed_json);
        let parsed: serde_json::Value = serde_json::from_str(&json_out).expect("valid diff json");
        assert_eq!(parsed["identical"], false);
        assert_eq!(parsed["summary"]["added"], 1);
        assert_eq!(parsed["summary"]["removed"], 1);
        assert_eq!(parsed["summary"]["modified"], 2);
        let mod_t1 = parsed["modified"].as_array().unwrap().iter().find(|m| m["id"] == "t1").expect("t1 in modified");
        assert_eq!(mod_t1["changes"]["columns"]["added"][0], "Y2");
        assert_eq!(mod_t1["changes"]["changedCells"], 3);

        let prism = fixture("column.pzfx");
        let err = diff_project_files(&left.to_string_lossy(), &prism.to_string_lossy(), false).expect_err("prism refused");
        assert!(err.contains("Prism file"), "{err}");
        let _ = fs::remove_dir_all(&dir);
    }

    /// Seq 742: the diff must not report "identical" for a change in a
    /// field the hand-enumerated per-type comparison never looked at.
    /// Whole-node JSON compare + changed-keys reporting covers every
    /// current and future field; this pins the fields the sweep found
    /// missed, one mutation at a time.
    #[test]
    fn diff_whole_node_compare_catches_unenumerated_fields() {
        let dir = cli_scratch_dir("diff-whole-node");
        let left = dir.join("left.hlx");
        let right = dir.join("right.hlx");
        let base = serde_json::json!({
            "app": "titer",
            "schemaVersion": 1,
            "savedAt": "2026-12-11T00:00:00Z",
            "project": {
                "nodes": {
                    "t1": {
                        "id": "t1", "type": "table", "name": "Dose", "tableType": "xy",
                        "data": { "columns": ["X", "Y"], "rows": [["1", "2"]] }
                    },
                    "a1": {
                        "id": "a1", "type": "analysis", "name": "Fit",
                        "parentId": "t1", "analysisType": "linear-regression"
                    },
                    "g1": {
                        "id": "g1", "type": "graph", "name": "Plot",
                        "parentId": "t1", "graphType": "xy-scatter"
                    },
                    "f1": { "id": "f1", "type": "figure", "name": "Fig", "panels": [] },
                    "s1": { "id": "s1", "type": "sample", "name": "Sample A" }
                },
                "rootOrder": ["t1", "f1", "s1"],
                "childOrder": { "t1": ["a1", "g1"] },
                "activeNodeId": "t1"
            }
        });
        fs::write(&left, base.to_string()).expect("write left");

        fn set_path(value: &mut serde_json::Value, path: &[&str], new: serde_json::Value) {
            let mut cur = value;
            for key in &path[..path.len() - 1] {
                cur = &mut cur[*key];
            }
            cur[path[path.len() - 1]] = new;
        }

        // (node id, mutation path under project.nodes.<id>, new value,
        // expected top-level changed key)
        let node_cases: Vec<(&str, Vec<&str>, serde_json::Value, &str)> = vec![
            ("t1", vec!["data", "excluded"], serde_json::json!([[true, false]]), "data"),
            ("t1", vec!["groups"], serde_json::json!([{ "name": "Control" }]), "groups"),
            ("t1", vec!["replicates"], serde_json::json!(3), "replicates"),
            ("t1", vec!["transform"], serde_json::json!({ "kind": "log10" }), "transform"),
            ("t1", vec!["parentId"], serde_json::json!("elsewhere"), "parentId"),
            ("t1", vec!["notes"], serde_json::json!("check outlier"), "notes"),
            ("t1", vec!["tags"], serde_json::json!(["pilot"]), "tags"),
            ("t1", vec!["highlight"], serde_json::json!("yellow"), "highlight"),
            ("a1", vec!["pluginAnalysisId"], serde_json::json!("plugin-9"), "pluginAnalysisId"),
            ("a1", vec!["params"], serde_json::json!({ "alpha": 0.01 }), "params"),
            ("a1", vec!["cachedResult"], serde_json::json!({ "slope": 2.5 }), "cachedResult"),
            ("a1", vec!["orphaned"], serde_json::json!(true), "orphaned"),
            ("g1", vec!["drawingObjects"], serde_json::json!([{ "id": "d1" }]), "drawingObjects"),
            ("g1", vec!["frozenData"], serde_json::json!({ "series": [] }), "frozenData"),
            ("g1", vec!["sourceTableIds"], serde_json::json!(["t1", "t2"]), "sourceTableIds"),
            ("f1", vec!["grid"], serde_json::json!({ "rows": 2, "cols": 2 }), "grid"),
            ("f1", vec!["size"], serde_json::json!({ "widthIn": 7.0 }), "size"),
            ("f1", vec!["dpi"], serde_json::json!(600), "dpi"),
            ("f1", vec!["sharedLegend"], serde_json::json!(true), "sharedLegend"),
            ("f1", vec!["frozenDataByGraph"], serde_json::json!({ "g1": {} }), "frozenDataByGraph"),
            ("s1", vec!["gates"], serde_json::json!([{ "id": "gate-1" }]), "gates"),
            ("s1", vec!["compensation"], serde_json::json!({ "applied": true }), "compensation"),
        ];
        for (id, path, new_value, expected_key) in node_cases {
            let mut mutated = base.clone();
            let mut full: Vec<&str> = vec!["project", "nodes", id];
            full.extend(path.iter().copied());
            set_path(&mut mutated, &full, new_value);
            fs::write(&right, mutated.to_string()).expect("write mutated right");
            let (has_diff, json_out) =
                diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), true)
                    .expect("diff runs");
            assert!(has_diff, "{id}.{} must not diff as identical", path.join("."));
            let parsed: serde_json::Value = serde_json::from_str(&json_out).expect("valid diff json");
            assert_eq!(parsed["identical"], false, "{id}.{}", path.join("."));
            let entry = parsed["modified"]
                .as_array()
                .unwrap()
                .iter()
                .find(|m| m["id"] == id)
                .unwrap_or_else(|| panic!("{id} must be in modified for {}", path.join(".")));
            let keys: Vec<&str> = entry["changes"]["changedKeys"]
                .as_array()
                .unwrap_or_else(|| panic!("{id} modified entry must carry changedKeys"))
                .iter()
                .filter_map(|k| k.as_str())
                .collect();
            assert!(
                keys.contains(&expected_key),
                "{id}.{} changedKeys {keys:?} must include {expected_key}",
                path.join(".")
            );
            let (_, text) =
                diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
                    .expect("text diff runs");
            assert!(text.contains(&format!("~ {id} ")), "{text}");
        }

        // Project-level fields outside `nodes` are content too.
        let project_cases: Vec<(Vec<&str>, serde_json::Value, &str)> = vec![
            (vec!["rootOrder"], serde_json::json!(["f1", "t1", "s1"]), "rootOrder"),
            (vec!["childOrder"], serde_json::json!({ "t1": ["g1", "a1"] }), "childOrder"),
            (vec!["scripts"], serde_json::json!([{ "name": "s", "body": "x" }]), "scripts"),
            (vec!["savedLayouts"], serde_json::json!([{ "name": "pub" }]), "savedLayouts"),
            (vec!["projectName"], serde_json::json!("Renamed"), "projectName"),
            (vec!["activeNodeId"], serde_json::json!("f1"), "activeNodeId"),
        ];
        for (path, new_value, expected_key) in project_cases {
            let mut mutated = base.clone();
            let mut full: Vec<&str> = vec!["project"];
            full.extend(path.iter().copied());
            set_path(&mut mutated, &full, new_value);
            fs::write(&right, mutated.to_string()).expect("write mutated right");
            let (has_diff, json_out) =
                diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), true)
                    .expect("diff runs");
            assert!(has_diff, "project.{} must not diff as identical", path.join("."));
            let parsed: serde_json::Value = serde_json::from_str(&json_out).expect("valid diff json");
            let keys: Vec<&str> = parsed["projectChangedKeys"]
                .as_array()
                .expect("diff json must carry projectChangedKeys")
                .iter()
                .filter_map(|k| k.as_str())
                .collect();
            assert!(
                keys.contains(&expected_key),
                "project.{} projectChangedKeys {keys:?} must include {expected_key}",
                path.join(".")
            );
        }

        // Envelope noise is not content: a re-save (new savedAt) of the
        // same project is identical.
        let mut resaved = base.clone();
        resaved["savedAt"] = serde_json::json!("2026-12-12T00:00:00Z");
        fs::write(&right, resaved.to_string()).expect("write resaved right");
        let (has_diff, text) =
            diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
                .expect("diff runs");
        assert!(!has_diff, "savedAt-only change must be identical: {text}");
        assert_eq!(text, "No differences.\n");
        let _ = fs::remove_dir_all(&dir);
    }

    /// Seq 743: a malformed project (missing / non-object `nodes`, or a
    /// non-object node) is an error (exit 2 at the CLI), never an empty
    /// project that diffs identical (exit 0).
    #[test]
    fn diff_malformed_nodes_is_an_error_not_identical() {
        let dir = cli_scratch_dir("diff-malformed");
        let left = dir.join("left.hlx");
        let right = dir.join("right.hlx");
        let good = serde_json::json!({
            "app": "titer",
            "project": { "nodes": { "t1": { "id": "t1", "type": "table", "name": "Dose" } } }
        });
        fs::write(&left, good.to_string()).expect("write left");

        let malformed: Vec<serde_json::Value> = vec![
            serde_json::json!({ "app": "titer", "project": {} }),
            serde_json::json!({ "app": "titer", "project": { "nodes": [] } }),
            serde_json::json!({ "app": "titer", "project": { "nodes": "t1" } }),
            serde_json::json!({ "app": "titer", "project": { "nodes": null } }),
            serde_json::json!({ "app": "titer", "project": { "nodes": { "t1": 42 } } }),
            serde_json::json!({ "app": "titer", "project": { "nodes": { "t1": null } } }),
        ];
        for bad in &malformed {
            fs::write(&right, bad.to_string()).expect("write malformed right");
            let err = diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
                .expect_err("malformed right must error, not diff identical");
            assert!(err.contains("nodes") || err.contains("must be an object"), "{err}");
            // And on the left side too.
            fs::write(&left, bad.to_string()).expect("write malformed left");
            fs::write(&right, good.to_string()).expect("write good right");
            diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
                .expect_err("malformed left must error, not diff identical");
            fs::write(&left, good.to_string()).expect("restore good left");
        }
        // Two identically malformed files are still an error, not exit 0.
        fs::write(&left, malformed[0].to_string()).expect("write malformed left");
        fs::write(&right, malformed[0].to_string()).expect("write malformed right");
        diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), true)
            .expect_err("identical malformed files must error");
        let _ = fs::remove_dir_all(&dir);
    }

    /// Sweep 114: unknown top-level envelope keys are preserved by the
    /// app reader (`fileUnknowns`), so they are diff content like
    /// `template` — only `app` / `schemaVersion` / `savedAt` are noise.
    #[test]
    fn diff_catches_unknown_envelope_keys() {
        let dir = cli_scratch_dir("diff-envelope");
        let left = dir.join("left.hlx");
        let right = dir.join("right.hlx");
        let base = serde_json::json!({
            "app": "titer",
            "schemaVersion": 1,
            "savedAt": "2026-12-11T00:00:00Z",
            "template": { "name": "Assay" },
            "futureField": { "level": 1 },
            "project": { "nodes": {
                "t1": { "id": "t1", "type": "table", "name": "Dose",
                        "data": { "columns": ["X"], "rows": [["1"]] } }
            } }
        });
        fs::write(&left, base.to_string()).expect("write left");

        let check = |mutated: &serde_json::Value, expected: Option<&str>| {
            fs::write(&right, mutated.to_string()).expect("write right");
            let (has_diff, json_out) =
                diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), true)
                    .expect("diff runs");
            let parsed: serde_json::Value = serde_json::from_str(&json_out).expect("valid diff json");
            let keys: Vec<&str> = parsed["projectChangedKeys"]
                .as_array()
                .expect("projectChangedKeys")
                .iter()
                .filter_map(|k| k.as_str())
                .collect();
            match expected {
                Some(key) => {
                    assert!(has_diff, "{key} change must not diff as identical");
                    assert_eq!(keys, vec![key], "only {key} changed");
                    let (_, text) =
                        diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
                            .expect("text diff runs");
                    assert!(text.contains(&format!("~ project: changed: {key}")), "{text}");
                }
                None => {
                    assert!(!has_diff, "envelope noise must stay identical: {keys:?}");
                    assert!(keys.is_empty(), "{keys:?}");
                }
            }
        };

        let mut changed_unknown = base.clone();
        changed_unknown["futureField"] = serde_json::json!({ "level": 2 });
        check(&changed_unknown, Some("futureField"));

        let mut added_unknown = base.clone();
        added_unknown["brandNew"] = serde_json::json!(true);
        check(&added_unknown, Some("brandNew"));

        let mut removed_unknown = base.clone();
        removed_unknown.as_object_mut().unwrap().remove("futureField");
        check(&removed_unknown, Some("futureField"));

        // `template` still reports, exactly once.
        let mut changed_template = base.clone();
        changed_template["template"] = serde_json::json!({ "name": "Other" });
        check(&changed_template, Some("template"));

        // Format identity + per-save noise stay identical.
        let mut resaved = base.clone();
        resaved["schemaVersion"] = serde_json::json!(2);
        resaved["savedAt"] = serde_json::json!("2026-12-12T00:00:00Z");
        check(&resaved, None);
        let _ = fs::remove_dir_all(&dir);
    }

    /// Sweep 114: duplicate node ids collapse last-wins in serde, so
    /// diff/validate/inspect must refuse them by name instead of
    /// undercounting. `convert` stays a byte copy (the app rescues
    /// the duplicate on open), so it must NOT refuse.
    #[test]
    fn duplicate_node_ids_error_in_diff_validate_inspect_but_not_convert() {
        let dir = cli_scratch_dir("dup-nodes");
        let dup = dir.join("dup.hlx");
        let good = dir.join("good.hlx");
        let table = r#"{"id":"t1","type":"table","name":"Dose","data":{"columns":["X"],"rows":[["1"]]}}"#;
        let dup_text = format!(
            r#"{{"app":"titer","project":{{"nodes":{{"t1":{table},"t1":{table}}}}}}}"#
        );
        fs::write(&dup, &dup_text).expect("write dup");
        fs::write(
            &good,
            format!(r#"{{"app":"titer","project":{{"nodes":{{"t1":{table}}}}}}}"#),
        )
        .expect("write good");

        for (l, r) in [(&dup, &good), (&good, &dup), (&dup, &dup)] {
            let err = diff_project_files(&l.to_string_lossy(), &r.to_string_lossy(), false)
                .expect_err("duplicate node id must error, not diff");
            assert!(err.contains("duplicate node id \"t1\""), "{err}");
        }
        let err = validate_project_file(&dup.to_string_lossy()).expect_err("validate refuses dup");
        assert!(err.contains("duplicate node id \"t1\""), "{err}");
        let err = inspect_project_file(&dup.to_string_lossy(), false).expect_err("inspect refuses dup");
        assert!(err.contains("duplicate node id \"t1\""), "{err}");

        // Convert is the byte-for-byte rescue path: unchanged.
        let converted = dir.join("dup.pzt");
        convert_project_file(&dup.to_string_lossy(), &converted.to_string_lossy())
            .expect("convert still byte-copies a duplicate-node file");
        assert_eq!(fs::read(&converted).expect("read converted"), dup_text.as_bytes());

        // Escaped spelling of the same id is the same duplicate.
        let escaped = format!(
            r#"{{"app":"titer","project":{{"nodes":{{"t1":{table},"t\u0031":{table}}}}}}}"#
        );
        assert_eq!(duplicate_node_id(escaped.as_bytes()).as_deref(), Some("t1"));
        // A BOM does not hide it either.
        let bom = format!("\u{feff}{dup_text}");
        assert_eq!(duplicate_node_id(bom.as_bytes()).as_deref(), Some("t1"));

        // No false positives: duplicates nested inside a node, a node
        // named "nodes", and brace/quote-laden strings are not node ids.
        let nested = r#"{"app":"titer","note":"\"nodes\":{\"t1\":{},\"t1\":{}}","project":{"nodes":{"t1":{"id":"t1","type":"table","name":"nodes } , \"t1\"","meta":{"x":1,"x":2},"data":{"columns":["X"],"rows":[]}}}}}"#;
        assert_eq!(duplicate_node_id(nested.as_bytes()), None);
        // A duplicated `nodes` key itself collapses last-wins in
        // serde, so only the surviving (last) map is checked.
        let shadowed = format!(
            r#"{{"app":"titer","project":{{"nodes":{{"t1":{table},"t1":{table}}},"nodes":{{"t1":{table}}}}}}}"#
        );
        assert_eq!(duplicate_node_id(shadowed.as_bytes()), None);
        let _ = fs::remove_dir_all(&dir);
    }

    /// Sweep 114: column add/remove is a multiset diff — a second
    /// column with an existing name is an addition, not a reorder.
    #[test]
    fn diff_columns_multiset_counts_duplicates() {
        let dir = cli_scratch_dir("diff-columns");
        let left = dir.join("left.hlx");
        let right = dir.join("right.hlx");
        let doc = |cols: &[&str]| {
            serde_json::json!({
                "app": "titer",
                "project": { "nodes": { "t1": {
                    "id": "t1", "type": "table", "name": "Dose",
                    "data": { "columns": cols, "rows": [] }
                } } }
            })
            .to_string()
        };
        let columns_detail = |l: &[&str], r: &[&str]| {
            fs::write(&left, doc(l)).expect("write left");
            fs::write(&right, doc(r)).expect("write right");
            let (has_diff, json_out) =
                diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), true)
                    .expect("diff runs");
            assert!(has_diff);
            let parsed: serde_json::Value = serde_json::from_str(&json_out).expect("valid diff json");
            parsed["modified"][0]["changes"]["columns"].clone()
        };

        let added_dup = columns_detail(&["X", "Y"], &["X", "Y", "Y"]);
        assert_eq!(added_dup["added"], serde_json::json!(["Y"]));
        assert_eq!(added_dup["removed"], serde_json::json!([]));
        assert_eq!(added_dup["reordered"], false);

        let removed_dup = columns_detail(&["X", "Y", "Y"], &["X", "Y"]);
        assert_eq!(removed_dup["added"], serde_json::json!([]));
        assert_eq!(removed_dup["removed"], serde_json::json!(["Y"]));
        assert_eq!(removed_dup["reordered"], false);

        let swapped_dup = columns_detail(&["X", "X", "Y"], &["X", "Y", "Y"]);
        assert_eq!(swapped_dup["added"], serde_json::json!(["Y"]));
        assert_eq!(swapped_dup["removed"], serde_json::json!(["X"]));
        assert_eq!(swapped_dup["reordered"], false);

        let reordered = columns_detail(&["X", "Y", "Y"], &["Y", "X", "Y"]);
        assert_eq!(reordered["added"], serde_json::json!([]));
        assert_eq!(reordered["removed"], serde_json::json!([]));
        assert_eq!(reordered["reordered"], true);
        let (_, text) = diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
            .expect("text diff runs");
        assert!(text.contains("columns reordered (3)"), "{text}");
        let _ = fs::remove_dir_all(&dir);
    }

    /// Sweep 114: same-count content changes say "modified (n)", not
    /// "n -> n", and text mode names changed keys the enumeration did
    /// not already cover instead of suppressing them.
    #[test]
    fn diff_text_same_count_wording_and_uncovered_changed_keys() {
        let dir = cli_scratch_dir("diff-wording");
        let left = dir.join("left.hlx");
        let right = dir.join("right.hlx");
        let base = serde_json::json!({
            "app": "titer",
            "project": { "nodes": {
                "t1": { "id": "t1", "type": "table", "name": "Dose",
                        "data": { "columns": ["X"], "rows": [["1"]] },
                        "floatingNotes": [{ "id": "n1", "text": "a" }] },
                "f1": { "id": "f1", "type": "figure", "name": "Fig",
                        "panels": [{ "id": "p1", "title": "A" }] },
                "i1": { "id": "i1", "type": "info", "name": "Notes",
                        "info": { "linkedTableId": "t1", "notes": "v1",
                                  "constants": [{ "id": "c1", "value": "A" }] } },
                "s1": { "id": "s1", "type": "sample", "name": "Sample A", "tags": ["pilot"] }
            } }
        });
        fs::write(&left, base.to_string()).expect("write left");
        let mut mutated = base.clone();
        mutated["project"]["nodes"]["t1"]["floatingNotes"][0]["text"] = serde_json::json!("b");
        mutated["project"]["nodes"]["f1"]["panels"][0]["title"] = serde_json::json!("B");
        mutated["project"]["nodes"]["i1"]["info"]["constants"][0]["value"] = serde_json::json!("B");
        mutated["project"]["nodes"]["s1"]["name"] = serde_json::json!("Sample B");
        mutated["project"]["nodes"]["s1"]["tags"] = serde_json::json!(["final"]);
        fs::write(&right, mutated.to_string()).expect("write right");

        let (has_diff, text) =
            diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
                .expect("text diff runs");
        assert!(has_diff);
        assert!(text.contains("floatingNotes modified (1)"), "{text}");
        assert!(text.contains("panels modified (1)"), "{text}");
        assert!(text.contains("constants modified (1)"), "{text}");
        assert!(!text.contains("1 -> 1"), "{text}");
        // `name` is already enumerated; the uncovered `tags` is named.
        assert!(text.contains("changed: tags"), "{text}");
        assert!(!text.contains("changed: name"), "{text}");

        // Count changes keep the arrow wording, with no changed-keys
        // echo for the already-covered key.
        let mut grown = base.clone();
        grown["project"]["nodes"]["t1"]["floatingNotes"] =
            serde_json::json!([{ "id": "n1", "text": "a" }, { "id": "n2", "text": "b" }]);
        fs::write(&right, grown.to_string()).expect("write grown right");
        let (_, text) = diff_project_files(&left.to_string_lossy(), &right.to_string_lossy(), false)
            .expect("text diff runs");
        assert!(text.contains("floatingNotes 1 -> 2"), "{text}");
        assert!(!text.contains("changed:"), "{text}");
        let _ = fs::remove_dir_all(&dir);
    }
}
