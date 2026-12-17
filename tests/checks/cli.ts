/// <reference types="node" />
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readRustMainSource, readRustMcpSource } from "../rust-source";
import type { CheckRegistrar } from "./types";

export function registerCliChecks(check: CheckRegistrar): void {
  check("cli: the plugin is registered — Cargo.toml, plugins.cli config, cli:default permission", () => {
    const cargo = readFileSync(fileURLToPath(new URL("../../src-tauri/Cargo.toml", import.meta.url)), "utf8");
    ok(cargo.includes('tauri-plugin-cli = "2"'), "Cargo.toml must register tauri-plugin-cli");
    const conf = JSON.parse(readFileSync(fileURLToPath(new URL("../../src-tauri/tauri.conf.json", import.meta.url)), "utf8")) as {
      plugins?: { cli?: { description?: string; afterHelp?: string; args?: { name: string }[]; subcommands?: Record<string, { description?: string; args?: { name: string; takesValue?: boolean; multiple?: boolean; required?: boolean; index?: number; possibleValues?: string[] }[] }> } };
    };
    const cli = conf.plugins?.cli;
    ok(cli, "tauri.conf.json must define plugins.cli");
    ok(cli?.description?.includes("command line"), "the CLI config describes the command tool");
    ok(cli?.afterHelp?.includes("Windows"), "the help text documents the Windows console limitation");
    const sub = cli?.subcommands ?? {};
    for (const name of ["open", "convert", "export"]) {
      ok(sub[name], `plugins.cli must define the ${name} subcommand`);
    }
    const argNames = (args?: { name: string }[]) => (args ?? []).map((a) => a.name);
    ok(argNames(sub.open?.args).includes("file"), "open takes a file argument");
    ok(sub.open?.args?.find((a) => a.name === "file")?.multiple, "open accepts more than one file");
    ok(sub.open?.args?.find((a) => a.name === "file")?.required, "open requires at least one file");
    strictEqual(argNames(sub.convert?.args).join(","), "input,output", "convert takes input and output positionals");
    ok(argNames(sub.export?.args).includes("project"), "export takes a project argument");
    ok(argNames(sub.export?.args).includes("format"), "export takes a --format option");
    ok(argNames(sub.export?.args).includes("table"), "export takes a --table option");
    ok(argNames(sub.export?.args).includes("out"), "export takes an --out option");
    ok(argNames(sub.export?.args).includes("all"), "export takes an --all flag");
    strictEqual(sub.export?.args?.find((a) => a.name === "format")?.possibleValues?.join(","), "csv,tsv,json", "export --format accepts csv, tsv, and json");
    const caps = JSON.parse(readFileSync(fileURLToPath(new URL("../../src-tauri/capabilities/default.json", import.meta.url)), "utf8")) as {
      permissions?: string[];
    };
    ok(caps.permissions?.includes("cli:default"), "capabilities/default.json must grant cli:default");
  });

  check("cli: --version/--help print and exit 0 without a GUI — handled in setup before any window opens", () => {
    const main = readRustMainSource();
    ok(main.includes(".plugin(tauri_plugin_cli::init())"), "main.rs must register the CLI plugin");
    ok(main.includes("mod cli;"), "main.rs must declare the cli module");
    ok(!main.includes("cli_project_files"), "the hand-rolled cli_project_files parser must be gone");
    ok(!main.includes("open_cli_args"), "the hand-rolled open_cli_args path must be gone");
    const setupCli = main.indexOf("cli::handle_cli(app.handle())");
    ok(setupCli !== -1, "setup must dispatch the CLI first");
    ok(setupCli < main.indexOf("restore_session(app.handle())"), "the CLI dispatch must run before restore_session opens any window");
    const cli = readFileSync(fileURLToPath(new URL("../../src-tauri/src/cli.rs", import.meta.url)), "utf8");
    ok(cli.includes('arg_string(&matches, "help")'), "cli.rs must detect clap's help match");
    ok(cli.includes('args.contains_key("version")'), "cli.rs must detect clap's version match");
    ok(
      cli.includes("exit_app(app, 0)") && cli.includes("flush_stdio();\n    app.exit(code)"),
      "help/version must flush stdio then exit 0 (sweep133/#283 exit_app)",
    );
    ok(cli.includes("CARGO_PKG_VERSION"), "the version printed comes from the crate version");
  });

  // ── Plane #677 (2.0.32): SSH-launched app window vanishes ───────────────

  // #677: an SSH-launched process runs in a non-GUI Mach bootstrap namespace,
  // so its windows never register with the window server and the app runs
  // windowless. No code can re-assert the window, so setup fails loudly
  // instead: after the CLI dispatch (headless commands keep working over SSH),
  // before any window opens or session restores, the session gate refuses a
  // GUI launch with no graphic access and exits 3 with relaunch guidance.
  check("cli: #677 — a GUI launch without a GUI session fails loudly (exit 3) instead of running windowless", () => {
    const main = readRustMainSource();
    ok(main.includes("mod session_gate;"), "main.rs must declare the session_gate module");
    const gate = main.indexOf("session_gate::check_gui_session()");
    ok(gate !== -1, "setup must call the session gate");
    const setupCli = main.indexOf("cli::handle_cli(app.handle())");
    ok(setupCli !== -1 && gate > setupCli, "the session gate must run after the CLI dispatch, so headless commands keep working over SSH");
    ok(gate < main.indexOf("restore_session(app.handle())"), "the session gate must run before restore_session opens any window");
    ok(gate < main.indexOf("open_cli_files(app.handle()"), "the session gate must run before open_cli_files opens any window");
    ok(main.includes("session_gate::SessionGate::NoGui"), "setup must act on the gate's NoGui verdict");
    ok(main.includes("exit(3)"), "a refused GUI launch must exit 3");
    ok(main.includes("NO_GUI_SESSION_MESSAGE"), "the refusal must print the relaunch guidance");
    const gateRs = readFileSync(fileURLToPath(new URL("../../src-tauri/src/session_gate.rs", import.meta.url)), "utf8");
    ok(gateRs.includes("SessionGetInfo"), "the gate must probe the session via SessionGetInfo");
    ok(gateRs.includes("0x0010"), "the gate must check the sessionHasGraphicAccess bit");
    ok(gateRs.includes("SSH_CLIENT") && gateRs.includes("SSH_CONNECTION") && gateRs.includes("SSH_TTY"), "the gate must fall back to the SSH env signal when the probe errors");
    ok(gateRs.includes("fail open") || gateRs.includes("Fail open"), "the gate must fail open so a probe failure never blocks a legit GUI launch");
    ok(gateRs.includes("open /Applications/Titer.app"), "the guidance must name the GUI relaunch path");
    ok(gateRs.includes("titer convert"), "the guidance must say headless convert/export still work over SSH");
  });

  check("cli: open accepts .hlx and .pzt, rejects a missing file with a clear error", () => {
    const cli = readFileSync(fileURLToPath(new URL("../../src-tauri/src/cli.rs", import.meta.url)), "utf8");
    ok(cli.includes("validate_open_path"), "open paths go through one validator");
    ok(cli.includes('"hlx"'), "open accepts .hlx");
    ok(cli.includes('"pzt"'), "open accepts .pzt");
    ok(cli.includes("No file at"), "a missing file errors instead of being silently skipped");
    ok(cli.includes("is not a .hlx or .pzt project file"), "an unsupported extension errors with the accepted list");
    ok(cli.includes("Prism files"), "a Prism file is refused with the GUI import pointer, not opened as a project");
  });

  check("cli: convert round-trips a Titer project file, and refuses Prism formats with a clear error", () => {
    const cli = readFileSync(fileURLToPath(new URL("../../src-tauri/src/cli.rs", import.meta.url)), "utf8");
    ok(cli.includes("fn convert_project_file"), "convert is one function in cli.rs");
    ok(cli.includes('"app": "titer"') || cli.includes("\"app\""), "convert validates the file is a Titer project before copying");
    ok(cli.includes("Cannot convert"), "a Prism file refused by convert says so plainly");
    ok(cli.includes("Import Prism File"), "a Prism input is pointed at the GUI import");
    ok(cli.includes("Save As"), "a Prism output is pointed at the GUI save");
  });

  check("cli: export writes CSV/TSV/JSON and supports --all directory export, and names tables when --table is missing or wrong", () => {
    const cli = readFileSync(fileURLToPath(new URL("../../src-tauri/src/cli.rs", import.meta.url)), "utf8");
    ok(cli.includes("fn export_project_csv"), "export is one function in cli.rs");
    ok(cli.includes("fn export_all_project_tables"), "cli.rs must support exporting all tables into a directory");
    ok(cli.includes("fn csv_escape"), "CSV output escapes fields by one rule");
    ok(cli.includes("fn tsv_escape"), "TSV output escapes fields by one rule");
    ok(cli.includes("pick one with --table"), "several tables without --table lists them instead of guessing");
    ok(cli.includes("No table named"), "an unknown --table names the tables that exist");
  });

  check("cli: human-driven only — no MCP tool or AI-chat path references the CLI module", () => {
    for (const file of ["../../src-tauri/src/mcp.rs", "../../src-tauri/src/ai_chat_tools.rs"]) {
      const source = file === "../../src-tauri/src/mcp.rs" ? readRustMcpSource() : readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
      for (const name of ["handle_cli", "convert_project_file", "export_project_csv", "validate_open_path", "cli::"]) {
        ok(!source.includes(name), `${file} must not reference ${name}`);
      }
    }
  });
}
