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
//! - `open <file...>` validates its files (`.hlx` / `.pzt`, must exist)
//!   and hands them to the normal GUI launch. A Prism file is refused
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
//! Windows note (documented, not blocking — Windows is download-only):
//! production apps cannot write back to the calling console, so
//! `--help` / `--version` output may not appear there (Tauri #8305).
//! The same note is in the config's `afterHelp`, so it shows in the
//! help text itself.

use std::fs;
use std::path::Path;
use tauri::AppHandle;
use tauri_plugin_cli::{ArgData, CliExt, Matches};

/// What `setup` should do after the CLI has had its say: launch the GUI
/// with these (already validated) files to open, or stop — a CLI exit
/// means no window, no session restore, and no MCP autostart.
pub enum CliDecision {
    Launch(Vec<String>),
    Exit,
}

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

/// Dispatches the command line, from `setup`, before anything GUI runs.
/// Prints to stdout/stderr as the command dictates and exits the process
/// for every headless outcome; a GUI launch returns `Launch(files)`.
pub fn handle_cli(app: &AppHandle) -> CliDecision {
    let matches = match app.cli().matches() {
        Ok(matches) => matches,
        Err(err) => {
            eprintln!("titer: {err}\nRun `titer --help` for usage.");
            app.exit(2);
            return CliDecision::Exit;
        }
    };
    // --help / --version: clap's DisplayHelp/DisplayVersion arrive here
    // as a `help` arg holding the full help text, and a bare `version`
    // arg — the plugin never prints them itself, so this is the print.
    if let Some(help) = arg_string(&matches, "help") {
        print!("{help}");
        app.exit(0);
        return CliDecision::Exit;
    }
    if matches.args.contains_key("version") {
        println!("{} {}", env!("CARGO_PKG_NAME"), env!("CARGO_PKG_VERSION"));
        app.exit(0);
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
                    eprintln!("titer: {err}");
                    app.exit(2);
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
                    println!("Converted {input} to {output}");
                    app.exit(0);
                    CliDecision::Exit
                }
                Err(err) => {
                    eprintln!("titer: {err}");
                    app.exit(1);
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
            match export_project_csv(&project, table.as_deref(), &format) {
                Ok((name, csv)) => {
                    match out {
                        Some(path) => {
                            if let Err(err) = fs::write(&path, csv.as_bytes()) {
                                eprintln!("titer: couldn't write {path}: {err}");
                                app.exit(1);
                            } else {
                                println!("Exported table \"{name}\" to {path}");
                                app.exit(0);
                            }
                        }
                        None => {
                            print!("{csv}");
                            app.exit(0);
                        }
                    }
                    CliDecision::Exit
                }
                Err(err) => {
                    eprintln!("titer: {err}");
                    app.exit(1);
                    CliDecision::Exit
                }
            }
        }
        Some(other) => {
            // Unreachable through the plugin's own config (it only knows
            // open/convert/export), but a stale config must fail loudly
            // instead of launching the GUI behind the user's back.
            eprintln!("titer: unknown subcommand \"{other}\" — run `titer --help` for usage.");
            app.exit(2);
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
                eprintln!("titer: {err}");
                app.exit(2);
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

/// The `.hlx` / `.pzt` files among the `open` arguments: a missing file
/// or a wrong extension is an error, never a silent skip, and the path is
/// canonicalized so the window's stored path is absolute.
pub fn validate_open_path(path: &str) -> Result<String, String> {
    let ext = extension_of(path);
    if ext == "prism" || ext == "pzfx" || ext == "pzf" {
        return Err(format!(
            "\"{path}\" is not a .hlx or .pzt project file — Prism files open with File > Import Prism File in the app, not from the command line."
        ));
    }
    if ext != "hlx" && ext != "pzt" {
        return Err(format!(
            "\"{path}\" is not a .hlx or .pzt project file — open a .hlx project or a .pzt template."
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
fn read_project_file(path: &str) -> Result<(Vec<u8>, serde_json::Value), String> {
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
    let (bytes, _) = read_project_file(input)?;
    if let Some(parent) = Path::new(output).parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|err| format!("Couldn't create the folder for \"{output}\": {err}"))?;
        }
    }
    fs::write(output, bytes).map_err(|err| format!("Couldn't write \"{output}\": {err}"))?;
    Ok(())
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

/// Exports one table of a Titer project file as CSV (the only format
/// today): the header is the table's `columns`, then one line per `row`
/// — a missing cell is empty. With several tables and no `--table` the
/// choice is refused, with the names listed, instead of guessing.
/// Returns the table's name and the CSV text.
pub fn export_project_csv(
    project: &str,
    table: Option<&str>,
    format: &str,
) -> Result<(String, String), String> {
    if format != "csv" {
        return Err(format!("Unknown export format \"{format}\" — only \"csv\" is supported."));
    }
    let ext = extension_of(project);
    if ext == "prism" || ext == "pzfx" || ext == "pzf" {
        return Err(format!(
            "\"{project}\" is a Prism file — export it from the app (File > Import Prism File first), not from the command line."
        ));
    }
    if ext != "hlx" && ext != "pzt" {
        return Err(format!(
            "\"{project}\" is not a .hlx or .pzt project file — export reads .hlx projects and .pzt templates."
        ));
    }
    let (_, value) = read_project_file(project)?;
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
    let columns: Vec<String> = data
        .get("columns")
        .and_then(|c| c.as_array())
        .map(|cols| {
            cols.iter()
                .map(|c| c.as_str().unwrap_or_default().to_string())
                .collect()
        })
        .unwrap_or_default();
    let mut csv = String::new();
    csv.push_str(
        &columns
            .iter()
            .map(|c| csv_escape(c))
            .collect::<Vec<_>>()
            .join(","),
    );
    csv.push('\n');
    if let Some(rows) = data.get("rows").and_then(|r| r.as_array()) {
        for row in rows {
            let cells: Vec<String> = row
                .as_array()
                .map(|cells| {
                    cells
                        .iter()
                        .map(|cell| match cell {
                            serde_json::Value::Null => String::new(),
                            serde_json::Value::String(s) => s.clone(),
                            other => other.to_string(),
                        })
                        .collect()
                })
                .unwrap_or_default();
            csv.push_str(
                &cells
                    .iter()
                    .map(|c| csv_escape(c))
                    .collect::<Vec<_>>()
                    .join(","),
            );
            csv.push('\n');
        }
    }
    Ok((name.clone(), csv))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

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

    /// A minimal project file with the given tables: (name, columns, rows).
    fn write_project(dir: &Path, file: &str, tables: &[(&str, &[&str], &[&[&str]])]) -> PathBuf {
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
            .expect_err("a non-csv format must error");
        assert!(err.contains("only \"csv\" is supported"), "the error names the supported format: {err}");
        let (name, csv) = export_project_csv(&path.to_string_lossy(), Some("Beta"), "csv").expect("named export");
        assert_eq!((name.as_str(), csv.as_str()), ("Beta", "X\n2\n"));
        let empty = write_project(&dir, "empty.hlx", &[]);
        let err = export_project_csv(&empty.to_string_lossy(), None, "csv")
            .expect_err("a project with no tables must error");
        assert!(err.contains("No tables"), "the error says there is nothing to export: {err}");
        let _ = fs::remove_dir_all(&dir);
    }
}
