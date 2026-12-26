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
use std::io;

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

    /// The end (exclusive) of the char literal opening at `start`, or
    /// None when the quote opens a lifetime/label instead (`'a`, `'a:`,
    /// `'_` — a single character not followed by a closing quote).
    fn char_literal_end(chars: &[char], start: usize) -> Option<usize> {
        let mut j = start + 1;
        match chars.get(j).copied()? {
            '\\' => {
                j += 1;
                match chars.get(j).copied()? {
                    'x' => {
                        j += 1;
                        while chars.get(j).is_some_and(|c| c.is_ascii_hexdigit()) {
                            j += 1;
                        }
                    }
                    'u' if chars.get(j + 1) == Some(&'{') => {
                        while j < chars.len() && chars[j] != '}' {
                            j += 1;
                        }
                        j += 1;
                    }
                    _ => j += 1,
                }
            }
            '\'' | '\n' => return None,
            _ => j += 1,
        }
        if chars.get(j) == Some(&'\'') { Some(j + 1) } else { None }
    }

    /// The end (exclusive) of the raw string opening at `start`
    /// (`r"…"`, `r#"…"#`, `br#"…"#`), or None when `start` is not one
    /// (a raw identifier `r#name` has no quote after the hashes).
    fn raw_string_end(chars: &[char], start: usize) -> Option<usize> {
        let mut j = start;
        if chars[j] == 'b' {
            j += 1;
        }
        if chars.get(j) != Some(&'r') {
            return None;
        }
        j += 1;
        let hashes_start = j;
        while chars.get(j) == Some(&'#') {
            j += 1;
        }
        let hashes = j - hashes_start;
        if chars.get(j) != Some(&'"') {
            return None;
        }
        j += 1;
        while j < chars.len() {
            if chars[j] == '"' && (0..hashes).all(|k| chars.get(j + 1 + k) == Some(&'#')) {
                return Some(j + 1 + hashes);
            }
            j += 1;
        }
        Some(chars.len())
    }

    /// `text` with comments and string/char literals blanked to spaces
    /// (newlines kept, so line numbers survive): the matcher below
    /// then sees only code, and a macro named in a comment, a format
    /// string or a test sample is not an offender.
    fn blank_comments_and_literals(text: &str) -> Vec<char> {
        let chars: Vec<char> = text.chars().collect();
        let mut out = chars.clone();
        let blank = |out: &mut Vec<char>, from: usize, to: usize| {
            for slot in &mut out[from..to] {
                if *slot != '\n' {
                    *slot = ' ';
                }
            }
        };
        let mut i = 0;
        while i < chars.len() {
            let c = chars[i];
            let next = chars.get(i + 1).copied();
            if c == '/' && next == Some('/') {
                let mut j = i;
                while j < chars.len() && chars[j] != '\n' {
                    j += 1;
                }
                blank(&mut out, i, j);
                i = j;
            } else if c == '/' && next == Some('*') {
                // Block comments nest in Rust.
                let mut depth = 0usize;
                let mut j = i;
                while j < chars.len() {
                    if chars[j] == '/' && chars.get(j + 1) == Some(&'*') {
                        depth += 1;
                        j += 2;
                    } else if chars[j] == '*' && chars.get(j + 1) == Some(&'/') {
                        depth -= 1;
                        j += 2;
                        if depth == 0 {
                            break;
                        }
                    } else {
                        j += 1;
                    }
                }
                blank(&mut out, i, j);
                i = j;
            } else if let Some(end) = raw_string_end(&chars, i) {
                blank(&mut out, i, end);
                i = end;
            } else if c == '"' || (c == 'b' && next == Some('"')) {
                let mut j = if c == 'b' { i + 2 } else { i + 1 };
                while j < chars.len() {
                    match chars[j] {
                        '\\' => j = (j + 2).min(chars.len()),
                        '"' => {
                            j += 1;
                            break;
                        }
                        _ => j += 1,
                    }
                }
                blank(&mut out, i, j);
                i = j;
            } else if c == '\'' || (c == 'b' && next == Some('\'')) {
                let start = if c == 'b' { i + 1 } else { i };
                if let Some(end) = char_literal_end(&chars, start) {
                    blank(&mut out, i, end);
                    i = end;
                } else {
                    i += 1;
                }
            } else {
                i += 1;
            }
        }
        out
    }

    fn skip_ws(chars: &[char], mut i: usize) -> usize {
        while chars.get(i).is_some_and(|c| c.is_whitespace()) {
            i += 1;
        }
        i
    }

    /// The identifier starting at `start`: its end and text.
    fn ident_at(chars: &[char], start: usize) -> Option<(usize, String)> {
        let first = *chars.get(start)?;
        if !(first.is_alphabetic() || first == '_') {
            return None;
        }
        let mut end = start + 1;
        while chars.get(end).is_some_and(|c| c.is_alphanumeric() || *c == '_') {
            end += 1;
        }
        Some((end, chars[start..end].iter().collect()))
    }

    /// The index of the delimiter closing the one at `open`, or
    /// None when it never closes.
    fn matching_close(chars: &[char], open: usize, delim: char) -> Option<usize> {
        let close_delim = match delim {
            '(' => ')',
            '[' => ']',
            _ => '}',
        };
        let mut depth = 0usize;
        let mut close = open;
        loop {
            if close >= chars.len() {
                return None;
            }
            if chars[close] == delim {
                depth += 1;
            } else if chars[close] == close_delim {
                depth -= 1;
                if depth == 0 {
                    return Some(close);
                }
            }
            close += 1;
        }
    }

    /// Whether the expression ending at `close` (a closing
    /// delimiter) is immediately `.unwrap()`/`.expect(..)`ed — or
    /// `.ok().unwrap()`/`.ok().expect(..)`ed, the same panic on a
    /// closed pipe through an Option (sweep 171).
    fn trailing_unwrap(chars: &[char], close: usize) -> bool {
        let dot = skip_ws(chars, close + 1);
        if chars.get(dot) != Some(&'.') {
            return false;
        }
        let Some((end, name)) = ident_at(chars, skip_ws(chars, dot + 1)) else {
            return false;
        };
        let open = skip_ws(chars, end);
        if chars.get(open) != Some(&'(') {
            return false;
        }
        match name.as_str() {
            "unwrap" | "expect" => true,
            "ok" => matching_close(chars, open, '(').is_some_and(|ok_close| {
                let dot = skip_ws(chars, ok_close + 1);
                if chars.get(dot) != Some(&'.') {
                    return false;
                }
                match ident_at(chars, skip_ws(chars, dot + 1)) {
                    Some((end, name)) => {
                        (name == "unwrap" || name == "expect")
                            && chars.get(skip_ws(chars, end)) == Some(&'(')
                    }
                    None => false,
                }
            }),
            _ => false,
        }
    }

    /// Sweep 173 D11: simple stdio bindings in `chars`, as
    /// (position, name, is_stdio) in source order: `let [mut] e =
    /// stderr();`, `let mut out = io::stdout().lock();`, and plain
    /// reassignments `e = stderr();`. A binding whose RHS names no
    /// stdio handle un-tracks the name (shadowed by a file/String).
    /// The old scanner only saw literal stderr/stdout at the write
    /// site, so `let mut e = stderr(); e.write_all(..).unwrap();`
    /// and `writeln!(e, ..).unwrap()` evaded it entirely.
    /// The stack of enclosing `{` positions at each index (sweep 175
    /// C16): a binding only governs uses inside its own block, so a
    /// shadow in an inner block or a sibling function neither leaks
    /// out (false positive) nor hides an outer binding (false
    /// negative). Index `i` holds the stack BEFORE chars[i].
    fn block_stacks(chars: &[char]) -> Vec<Vec<usize>> {
        let mut stacks = Vec::with_capacity(chars.len() + 1);
        let mut stack: Vec<usize> = Vec::new();
        for (i, c) in chars.iter().enumerate() {
            stacks.push(stack.clone());
            match c {
                '{' => stack.push(i),
                '}' => {
                    stack.pop();
                }
                _ => {}
            }
        }
        stacks.push(stack);
        stacks
    }

    fn stdio_bindings(
        chars: &[char],
        stacks: &[Vec<usize>],
    ) -> Vec<(usize, String, bool, Vec<usize>)> {
        fn rhs_is_stdio(chars: &[char], from: usize) -> (bool, usize) {
            // RHS runs to the statement's top-level ';'.
            let mut depth = 0usize;
            let mut end = from;
            while end < chars.len() {
                match chars[end] {
                    '(' | '[' | '{' => depth += 1,
                    ')' | ']' | '}' => depth = depth.saturating_sub(1),
                    ';' if depth == 0 => break,
                    _ => {}
                }
                end += 1;
            }
            let mut is_stdio = false;
            let mut m = from;
            while m < end {
                match ident_at(chars, m) {
                    Some((ident_end, name)) => {
                        is_stdio |= name == "stderr" || name == "stdout";
                        m = ident_end;
                    }
                    None => m += 1,
                }
            }
            (is_stdio, end)
        }
        let mut bindings = Vec::new();
        let mut i = 0;
        while i < chars.len() {
            let Some((end, name)) = ident_at(chars, i) else {
                i += 1;
                continue;
            };
            if name == "let" {
                // let [mut] NAME [: type] = RHS;
                let mut cursor = skip_ws(chars, end);
                if let Some((mut_end, word)) = ident_at(chars, cursor) {
                    if word == "mut" {
                        cursor = skip_ws(chars, mut_end);
                    }
                }
                if let Some((name_end, bound)) = ident_at(chars, cursor) {
                    // Find the top-level '=' of this let (skipping a
                    // type ascription), stopping at ';'.
                    let mut scan = name_end;
                    let mut depth = 0usize;
                    let mut eq = None;
                    while scan < chars.len() {
                        match chars[scan] {
                            '(' | '[' | '{' => depth += 1,
                            ')' | ']' | '}' => depth = depth.saturating_sub(1),
                            ';' if depth == 0 => break,
                            '=' if depth == 0 && chars.get(scan + 1) != Some(&'=') => {
                                eq = Some(scan);
                                break;
                            }
                            _ => {}
                        }
                        scan += 1;
                    }
                    if let Some(eq) = eq {
                        let (is_stdio, _) = rhs_is_stdio(chars, eq + 1);
                        bindings.push((i, bound, is_stdio, stacks[i].clone()));
                    }
                }
            } else {
                // Plain reassignment NAME = RHS; (not ==, <=, >=, !=,
                // +=, field access, or a let binding handled above).
                let eq = skip_ws(chars, end);
                let prev = chars[..i].iter().rposition(|c| !c.is_whitespace());
                let prev_ok = prev.is_none_or(|at| !matches!(chars[at], '.' | ':' | '&'));
                if prev_ok
                    && chars.get(eq) == Some(&'=')
                    && chars.get(eq + 1) != Some(&'=')
                    && !matches!(name.as_str(), "let" | "mut" | "if" | "while" | "match" | "return")
                {
                    let (is_stdio, _) = rhs_is_stdio(chars, eq + 1);
                    // Sweep 176 D12: a plain assignment governs at
                    // its DECLARATION's block, not the assignment's
                    // enclosing block — `{ e = stderr(); }` rebinds
                    // the outer `e`, and the value governs after the
                    // block ends. The latest let-binding of the name
                    // whose stack encloses this assignment is the
                    // declaration (an inner shadow wins); with none
                    // (a parameter), the assignment's own stack.
                    let stack = bindings
                        .iter()
                        .rev()
                        .find(|(_, bound, _, decl_stack)| {
                            bound == &name
                                && decl_stack.len() <= stacks[i].len()
                                && stacks[i][..decl_stack.len()] == decl_stack[..]
                        })
                        .map_or_else(|| stacks[i].clone(), |(_, _, _, decl_stack)| decl_stack.clone());
                    bindings.push((i, name.clone(), is_stdio, stack));
                }
            }
            i = end;
        }
        bindings
    }

    /// Whether `name` is bound to a stdio handle by the latest
    /// simple binding before `at` (sweep 173 D11).
    fn bound_to_stdio(
        bindings: &[(usize, String, bool, Vec<usize>)],
        stacks: &[Vec<usize>],
        name: &str,
        at: usize,
    ) -> bool {
        let use_stack = &stacks[at];
        bindings
            .iter()
            .rev()
            .find(|(pos, bound, _, stack)| {
                *pos < at
                    && bound == name
                    && stack.len() <= use_stack.len()
                    && use_stack[..stack.len()] == stack[..]
            })
            .is_some_and(|(_, _, is_stdio, _)| *is_stdio)
    }

    /// Whether the `write_all`/`write_fmt` method call whose name
    /// spans `start..end` is on a stdout/stderr receiver and
    /// unwraps/expects the result — `io::stderr().write_all(..)
    /// .unwrap()` is the same EPIPE panic spelled as a method
    /// (sweep 171). The receiver is the stretch of the current
    /// statement before the method name; a write to a file, or one
    /// whose error is handled, is not an offender.
    fn stdio_write_method_unwraps(
        chars: &[char],
        start: usize,
        end: usize,
        bindings: &[(usize, String, bool, Vec<usize>)],
        stacks: &[Vec<usize>],
    ) -> bool {
        let open = skip_ws(chars, end);
        if chars.get(open) != Some(&'(') {
            return false;
        }
        let Some(close) = matching_close(chars, open, '(') else {
            return false;
        };
        if !trailing_unwrap(chars, close) {
            return false;
        }
        let mut stmt = start;
        while stmt > 0 && !matches!(chars[stmt - 1], ';' | '{' | '}') {
            stmt -= 1;
        }
        let mut m = stmt;
        while m < start {
            match ident_at(chars, m) {
                Some((ident_end, name)) => {
                    if name == "stderr"
                        || name == "stdout"
                        || bound_to_stdio(bindings, stacks, &name, start)
                    {
                        return true;
                    }
                    m = ident_end;
                }
                None => m += 1,
            }
        }
        false
    }

    /// Whether the `write!`/`writeln!` whose delimiter opens at `open`
    /// writes to stdout/stderr and unwraps/expects the result — the
    /// same EPIPE panic as the print macros, spelled out. A write to a
    /// file or a String, or one whose error is handled (`let _ =`,
    /// `match`, `map_err`), is not an offender.
    fn write_to_stdio_unwraps(
        chars: &[char],
        open: usize,
        delim: char,
        bindings: &[(usize, String, bool, Vec<usize>)],
        stacks: &[Vec<usize>],
    ) -> bool {
        let Some(close) = matching_close(chars, open, delim) else {
            return false;
        };
        // The first argument: up to the first top-level comma.
        let mut arg_end = open + 1;
        let mut nested = 0usize;
        while arg_end < close {
            match chars[arg_end] {
                '(' | '[' | '{' => nested += 1,
                ')' | ']' | '}' => nested = nested.saturating_sub(1),
                ',' if nested == 0 => break,
                _ => {}
            }
            arg_end += 1;
        }
        let mut m = open + 1;
        let mut to_stdio = false;
        while m < arg_end {
            match ident_at(chars, m) {
                Some((end, name)) => {
                    to_stdio |= name == "stderr"
                        || name == "stdout"
                        || bound_to_stdio(bindings, stacks, &name, open);
                    m = end;
                }
                None => m += 1,
            }
        }
        to_stdio && trailing_unwrap(chars, close)
    }

    /// Every bare print/dbg macro invocation in `text`, and every
    /// `write!`/`writeln!` or `write_all`/`write_fmt` method call
    /// to stdout/stderr that unwraps (directly or through `.ok()`):
    /// (line, trimmed source line). Sweep 170: the old
    /// line-substring pin missed `dbg!(`, spaced `eprintln !(`, a
    /// macro split across lines, and `writeln!(stderr, …).unwrap()`.
    /// Sweep 171: it also missed the method spellings and
    /// `.ok().unwrap()`. Identifiers match whole, so
    /// `diag_eprintln!`/`my_println!` never count, and
    /// `println != x` is a comparison, not a macro (no delimiter
    /// after the `!`).
    fn bare_print_offenders(text: &str) -> Vec<(usize, String)> {
        let chars = blank_comments_and_literals(text);
        let stacks = block_stacks(&chars);
        let bindings = stdio_bindings(&chars, &stacks);
        let lines: Vec<&str> = text.lines().collect();
        let mut offenders = Vec::new();
        let mut i = 0;
        while i < chars.len() {
            let Some((end, name)) = ident_at(&chars, i) else {
                i += 1;
                continue;
            };
            let is_print = matches!(name.as_str(), "println" | "eprintln" | "print" | "eprint" | "dbg");
            let is_write = matches!(name.as_str(), "write" | "writeln");
            if matches!(name.as_str(), "write_all" | "write_fmt")
                && stdio_write_method_unwraps(&chars, i, end, &bindings, &stacks)
            {
                let line = chars[..i].iter().filter(|c| **c == '\n').count() + 1;
                offenders.push((line, lines.get(line - 1).map_or("", |l| l.trim()).to_string()));
            }
            if is_print || is_write {
                let bang = skip_ws(&chars, end);
                if chars.get(bang) == Some(&'!') {
                    let open = skip_ws(&chars, bang + 1);
                    if let Some(&delim) = chars.get(open) {
                        if matches!(delim, '(' | '[' | '{')
                            && (is_print || write_to_stdio_unwraps(&chars, open, delim, &bindings, &stacks))
                        {
                            let line = chars[..i].iter().filter(|c| **c == '\n').count() + 1;
                            offenders.push((line, lines.get(line - 1).map_or("", |l| l.trim()).to_string()));
                        }
                    }
                }
            }
            i = end;
        }
        offenders
    }

    #[test]
    fn bare_print_matcher_catches_evasions_and_ignores_mentions() {
        let cases: &[(&str, usize)] = &[
            // Evasions the old substring pin missed.
            (r##"dbg!(x);"##, 1),
            (r##"std::dbg!(x);"##, 1),
            (r##"eprintln ! ("x");"##, 1),
            ("eprintln\n!\n(\"x\");", 1),
            (r##"eprintln!["x"];"##, 1),
            (r##"writeln!(io::stderr(), "x").unwrap();"##, 1),
            (r##"writeln!(stderr, "x").unwrap();"##, 1),
            ("writeln!(io::stderr(), \"x\")\n    .unwrap();", 1),
            (r##"write!(std::io::stdout().lock(), "x").expect("write");"##, 1),
            (r##"writeln!(&mut io::stderr(), "x").unwrap();"##, 1),
            // Sweep 171: method spellings and `.ok().unwrap()`.
            (r##"io::stderr().write_all(b"x").unwrap();"##, 1),
            (r##"std::io::stdout().lock().write_fmt(args).expect("write");"##, 1),
            ("io::stderr()\n    .lock()\n    .write_all(b\"x\")\n    .unwrap();", 1),
            (r##"writeln!(io::stderr(), "x").ok().unwrap();"##, 1),
            (r##"io::stderr().write_all(b"x").ok().expect("write");"##, 1),
            (r##"println!("a"); eprintln!("b");"##, 2),
            // Mentions and handled writes are not offenders.
            (r##"diag_eprintln!("x"); diag_eprint!("y");"##, 0),
            (r##"my_println!("x"); println2!("x");"##, 0),
            (r##"let println = 1; if println != 2 { diag_eprintln!("ok"); }"##, 0),
            (r##"// println!("x")"##, 0),
            (r##"let x = 1; // eprintln!("x")"##, 0),
            (r##"/* outer /* inner */ println!("x"); */ diag_eprintln!("ok");"##, 0),
            (r##"let s = "println!(\"x\")";"##, 0),
            (r###"let s = r#"eprintln!("x")"#;"###, 0),
            (r##"let s = format!("dbg!({x})");"##, 0),
            (r##"let _ = writeln!(io::stderr().lock(), "{args}");"##, 0),
            (r##"writeln!(file, "{line}").unwrap();"##, 0),
            (r##"writeln!(s, "x").unwrap();"##, 0),
            (r##"writeln!(io::stderr(), "x").unwrap_or_default();"##, 0),
            // Sweep 173 D11: variable receivers bound to stdio.
            (r##"let mut e = stderr(); e.write_all(b"x").unwrap();"##, 1),
            (r##"let mut e = io::stderr().lock(); writeln!(e, "x").unwrap();"##, 1),
            (r##"let out = std::io::stdout(); write!(&mut out.clone(), "x").expect("w");"##, 1),
            ("let mut e = stderr();\ne.write_fmt(args).unwrap();", 1),
            (r##"let mut e = file; e = stderr(); e.write_all(b"x").unwrap();"##, 1),
            // Rebound away from stdio / handled / file bindings: clean.
            (r##"let mut e = stderr(); e = file; e.write_all(b"x").unwrap();"##, 0),
            (r##"let mut e = stderr(); let _ = e.write_all(b"x");"##, 0),
            (r##"let mut f = File::create(p).unwrap(); writeln!(f, "x").unwrap();"##, 0),
            (r##"file.write_all(b"x").unwrap();"##, 0),
            (r##"let _ = io::stderr().write_all(b"x");"##, 0),
            (r##"io::stderr().write_all(b"x").unwrap_or_default();"##, 0),
            (r##"writeln!(file, "x").ok().unwrap();"##, 0),
            (r##"fn f<'a>(x: &'a str) { diag_eprintln!("{x}"); }"##, 0),
            // A quote char literal must not swallow the code after it.
            (r##"let q = '"'; println!("x");"##, 1),
            (r##"let q = '"'; diag_eprintln!("ok");"##, 0),
            // Sweep 175 C16: bindings are block-scoped — an inner
            // shadow must not leak out, a sibling function's binding
            // must not govern, and an outer binding still governs
            // after an inner shadow ends.
            (r##"fn a() { let mut e = stderr(); } fn b() { let mut e = file; e.write_all(b"x").unwrap(); }"##, 0),
            (r##"fn a() { let mut e = stderr(); { let mut e = file; } e.write_all(b"x").unwrap(); }"##, 1),
            (r##"fn a() { { let mut e = stderr(); } let mut e = file; e.write_all(b"x").unwrap(); }"##, 0),
            // Sweep 176 D12: a plain assignment inside a block
            // rebinds the outer variable and governs after the block.
            (r##"fn a() { let mut e = file; { e = stderr(); } e.write_all(b"x").unwrap(); }"##, 1),
            (r##"fn a() { let mut e = stderr(); { e = file; } e.write_all(b"x").unwrap(); }"##, 0),
            (r##"fn a() { let mut e = file; { let mut e = stderr(); e = file; } e.write_all(b"x").unwrap(); }"##, 0),
        ];
        for (sample, expected) in cases {
            assert_eq!(
                bare_print_offenders(sample).len(),
                *expected,
                "sample: {sample:?} -> {:?}",
                bare_print_offenders(sample)
            );
        }
        // Line numbers survive blanking.
        assert_eq!(bare_print_offenders("let a = 1;\n\nprintln!(\"x\");")[0].0, 3);
    }

    #[test]
    fn no_bare_print_macros_in_shell_or_bridge_sources() {
        // Pin for seq 972: every diagnostic/output write in the shell
        // and the MCP stdio bridge goes through the EPIPE-safe helpers
        // (diag_eprintln!/diag_eprint! here, cli::print_stdout for CLI
        // stdout, the bridge's write_line for JSON-RPC). A bare std
        // print/dbg macro — or a write!/writeln! to stdout/stderr that
        // unwraps — anywhere else reintroduces the panic. Sweep 170:
        // both source trees are scanned recursively (bridge modules
        // beyond main.rs included) and diag.rs itself is scanned too,
        // tests and all — the matcher blanks comments and literals,
        // so its own samples and doc mentions do not self-flag and no
        // blanket exemption is needed. build.rs is not scanned: its
        // println! lines are cargo's build-script protocol, not app
        // diagnostics.
        let manifest = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        let mut files = Vec::new();
        let mut bridge_files = 0;
        for (root, is_bridge) in [(manifest.join("src"), false), (manifest.join("mcp-bridge/src"), true)] {
            let mut stack = vec![root];
            while let Some(dir) = stack.pop() {
                for entry in std::fs::read_dir(&dir).expect("read source dir") {
                    let path = entry.expect("source dir entry").path();
                    if path.is_dir() {
                        stack.push(path);
                    } else if path.extension().is_some_and(|ext| ext == "rs") {
                        if is_bridge {
                            bridge_files += 1;
                        }
                        files.push(path);
                    }
                }
            }
        }
        files.sort();
        assert!(files.len() > 20, "source scan found suspiciously few files");
        assert!(bridge_files >= 1, "bridge source scan found no files");
        assert!(
            files.iter().any(|f| f.file_name().is_some_and(|name| name == "diag.rs")),
            "diag.rs itself must be scanned (no blanket exemption)"
        );
        assert!(
            !files.iter().any(|f| f.file_name().is_some_and(|name| name == "build.rs")),
            "build.rs cargo directives are not app diagnostics"
        );
        let mut offenders = Vec::new();
        for file in &files {
            let text = std::fs::read_to_string(file).expect("read source file");
            for (line, snippet) in bare_print_offenders(&text) {
                offenders.push(format!("{}:{}: {}", file.display(), line, snippet));
            }
        }
        assert!(
            offenders.is_empty(),
            "bare print/dbg macros and unwrapped stdio writes panic on a closed pipe (seq 972); use \
             diag_eprintln!/diag_eprint!/print_stdout instead:\n{}",
            offenders.join("\n")
        );
    }
}
