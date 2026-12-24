//! EPIPE-safe diagnostic output (Plane seq 972).
//!
//! `eprintln!`/`println!` panic when the write fails —
//! "failed printing to stderr: Broken pipe (os error 32)" — so any
//! diagnostic printed after the reader of a piped stderr goes away
//! (`titer … 2>&1 | head`, a terminal pipeline closed under a running
//! GUI, an MCP client that drops the bridge's stderr) used to crash
//! the process instead of merely losing the message. Diagnostics are
//! best-effort by definition: write them through these helpers, which
//! ignore every write error, and never through the std print macros.
//! The pin test below keeps it that way across the shell sources.
//!
//! No SIGPIPE games: resetting SIGPIPE to its default would kill the
//! GUI outright on the first diagnostic after a pipe closes, which is
//! worse than dropping the message, and Windows has no SIGPIPE at all.
//! Ignoring the error at the write site is the portable fix. CLI
//! stdout that carries real output (help, inspect, validate, …) goes
//! through `cli::print_stdout`, which keeps the command's exit code
//! and treats a closed pipe as a quiet end of output.

use std::fmt;
use std::io::{self, Write as _};

/// Write formatted text to `writer`, ignoring every error. Split out
/// from the stderr entry points so tests can drive it with a writer
/// whose pipe is already closed.
fn write_ignoring_errors(writer: &mut impl io::Write, args: fmt::Arguments<'_>, newline: bool) {
    let _ = if newline { writeln!(writer, "{args}") } else { write!(writer, "{args}") };
}

/// `eprint!` without the panic: best-effort stderr, no newline added.
pub(crate) fn eprint(args: fmt::Arguments<'_>) {
    write_ignoring_errors(&mut io::stderr().lock(), args, false);
}

/// `eprintln!` without the panic: best-effort stderr line.
pub(crate) fn eprintln(args: fmt::Arguments<'_>) {
    write_ignoring_errors(&mut io::stderr().lock(), args, true);
}

macro_rules! diag_eprint {
    ($($arg:tt)*) => {
        $crate::diag::eprint(format_args!($($arg)*))
    };
}
pub(crate) use diag_eprint;

macro_rules! diag_eprintln {
    () => {
        $crate::diag::eprintln(format_args!(""))
    };
    ($($arg:tt)*) => {
        $crate::diag::eprintln(format_args!($($arg)*))
    };
}
pub(crate) use diag_eprintln;

#[cfg(test)]
mod tests {
    use super::*;

    /// A writer whose reader is gone: every write is EPIPE, the exact
    /// failure behind seq 972.
    struct BrokenPipeWriter;
    impl io::Write for BrokenPipeWriter {
        fn write(&mut self, _buf: &[u8]) -> io::Result<usize> {
            Err(io::Error::from(io::ErrorKind::BrokenPipe))
        }
        fn flush(&mut self) -> io::Result<()> {
            Err(io::Error::from(io::ErrorKind::BrokenPipe))
        }
    }

    #[test]
    fn diagnostic_write_to_closed_pipe_does_not_panic() {
        // The std macros panic here ("failed printing to stderr:
        // Broken pipe"); the diag write must simply drop the message.
        let mut writer = BrokenPipeWriter;
        write_ignoring_errors(&mut writer, format_args!("titer: diagnostic {}", 972), true);
        write_ignoring_errors(&mut writer, format_args!("titer: diagnostic"), false);
    }

    #[test]
    fn diagnostic_write_reaches_a_live_writer() {
        let mut line = Vec::new();
        write_ignoring_errors(&mut line, format_args!("titer: {}", "hello"), true);
        assert_eq!(line, b"titer: hello\n");
        let mut bare = Vec::new();
        write_ignoring_errors(&mut bare, format_args!("titer: {}", "hello"), false);
        assert_eq!(bare, b"titer: hello");
    }

    #[test]
    fn no_bare_print_macros_in_shell_or_bridge_sources() {
        // Pin for seq 972: every diagnostic/output write in the shell
        // and the MCP stdio bridge goes through the EPIPE-safe helpers
        // (diag_eprintln!/diag_eprint! here, cli::print_stdout for CLI
        // stdout, the bridge's write_line for JSON-RPC). A bare std
        // print macro anywhere else reintroduces the panic. diag.rs
        // itself is the implementation, so it is exempt; comment lines
        // may name the macros.
        let manifest = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        let mut files = vec![manifest.join("mcp-bridge/src/main.rs")];
        let mut stack = vec![manifest.join("src")];
        while let Some(dir) = stack.pop() {
            for entry in std::fs::read_dir(&dir).expect("read shell source dir") {
                let path = entry.expect("source dir entry").path();
                if path.is_dir() {
                    stack.push(path);
                } else if path.extension().is_some_and(|ext| ext == "rs")
                    && path.file_name().is_some_and(|name| name != "diag.rs")
                {
                    files.push(path);
                }
            }
        }
        assert!(files.len() > 20, "source scan found suspiciously few files");
        let needles = ["eprintln!(", "println!(", "eprint!(", "print!("];
        let mut offenders = Vec::new();
        for file in &files {
            let text = std::fs::read_to_string(file).expect("read source file");
            for (index, line) in text.lines().enumerate() {
                if line.trim_start().starts_with("//") {
                    continue;
                }
                for needle in needles {
                    // diag_eprintln!( contains eprintln!( as a suffix;
                    // only a bare macro (not preceded by an identifier
                    // character) is an offender.
                    let mut from = 0;
                    while let Some(at) = line[from..].find(needle) {
                        let at = from + at;
                        let bare =
                            at == 0 || !line[..at].chars().next_back().is_some_and(|c| c.is_alphanumeric() || c == '_');
                        if bare {
                            offenders.push(format!("{}:{}: {}", file.display(), index + 1, line.trim()));
                        }
                        from = at + needle.len();
                    }
                }
            }
        }
        assert!(
            offenders.is_empty(),
            "bare print macros panic on a closed pipe (seq 972); use \
             diag_eprintln!/diag_eprint!/print_stdout instead:\n{}",
            offenders.join("\n")
        );
    }
}
