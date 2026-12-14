/// <reference types="node" />
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readRustMainSource, readRustMcpSource } from "../rust-source";
import {
  TERMINAL_CTRL_C,
  TERMINAL_EXITED_EVENT,
  TERMINAL_OUTPUT_EVENT,
  TerminalSessionController,
  formatTerminalExit,
  isCurrentTerminalEvent,
  resolveTerminalCwd,
  resolveTerminalShell,
  type TerminalSessionInfo,
  type TerminalTransport,
} from "../../src/lib/terminal";
import type { CheckRegistrar } from "./types";

// ── 2.0.22: in-app terminal (Batch 2) ────────────────────────────────────
// A real interactive terminal pane (the computer's CLI inside Titer), one
// instance, xterm.js up front and a portable-pty shell behind it. The
// pins cover the shell/cwd rules, the typed-command → output → exit-status
// flow and the Ctrl-C interrupt through the same session controller the
// panel drives (the pty itself is proved live by the Mac gate + the
// Playwright spec in tests/ui/terminal.spec.ts).

/** A fake shell transport: echoes typed lines, runs `sleep` until Ctrl-C. */
class MockTerminalTransport implements TerminalTransport {
  written: string[] = [];
  running: string | null = null;
  private outputHandlers: ((data: string) => void)[] = [];
  private exitHandlers: ((code: number | null) => void)[] = [];
  async spawn(_cwd: string): Promise<TerminalSessionInfo> {
    return { id: 1, shell: "/bin/zsh", cwd: "/Users/smit/work" };
  }
  async write(data: string): Promise<void> {
    this.written.push(data);
    if (data === TERMINAL_CTRL_C) {
      if (this.running !== null) {
        this.running = null;
        this.emitOutput("^C\n");
      }
      return;
    }
    if (data.endsWith("\n")) {
      const line = data.slice(0, -1);
      if (line.startsWith("echo ")) this.emitOutput(`${line.slice(5)}\n`);
      else if (line.startsWith("sleep ")) this.running = line;
      else if (line === "exit") this.emitExit(0);
      else if (line === "false") this.emitExit(1);
    }
  }
  async resize(_cols: number, _rows: number): Promise<void> {}
  async kill(): Promise<void> {
    this.running = null;
  }
  onOutput(handler: (data: string) => void): () => void {
    this.outputHandlers.push(handler);
    return () => void (this.outputHandlers = this.outputHandlers.filter((h) => h !== handler));
  }
  onExit(handler: (code: number | null) => void): () => void {
    this.exitHandlers.push(handler);
    return () => void (this.exitHandlers = this.exitHandlers.filter((h) => h !== handler));
  }
  private emitOutput(data: string): void {
    for (const h of this.outputHandlers) h(data);
  }
  private emitExit(code: number | null): void {
    for (const h of this.exitHandlers) h(code);
  }
}

export function registerTerminalChecks(check: CheckRegistrar): void {
  check("terminal: the shell is $SHELL, falling back to /bin/zsh on macOS and /bin/bash elsewhere", () => {
    strictEqual(resolveTerminalShell("/bin/fish", "darwin"), "/bin/fish");
    strictEqual(resolveTerminalShell("/opt/homebrew/bin/bash", "linux"), "/opt/homebrew/bin/bash");
    strictEqual(resolveTerminalShell(undefined, "darwin"), "/bin/zsh");
    strictEqual(resolveTerminalShell("", "darwin"), "/bin/zsh");
    strictEqual(resolveTerminalShell(undefined, "linux"), "/bin/bash");
    strictEqual(resolveTerminalShell(undefined, "windows"), "cmd.exe");
  });

  check("terminal: the working directory is the project folder when a project is open, home otherwise", () => {
    strictEqual(resolveTerminalCwd("/Users/smit/work/exp.hlx", "/Users/smit"), "/Users/smit/work");
    strictEqual(resolveTerminalCwd("/home/smit/exp.hlx", "/home/smit"), "/home/smit");
    strictEqual(resolveTerminalCwd(null, "/Users/smit"), "/Users/smit");
    strictEqual(resolveTerminalCwd(undefined, "/Users/smit"), "/Users/smit");
  });

  check("terminal: a typed command runs and its output appears, and the exit status is shown", async () => {
    const transport = new MockTerminalTransport();
    const session = new TerminalSessionController(transport);
    await session.start("/Users/smit/work");
    await session.sendInput("echo hello\n");
    ok(session.getTranscript().includes("hello"), "the command's output appears in the transcript");
    strictEqual(session.isExited(), false, "the shell is still running after a command");
    await session.sendInput("exit\n");
    strictEqual(session.isExited(), true, "exit ends the session");
    strictEqual(session.getExitCode(), 0, "the exit code is recorded");
    strictEqual(session.getExitLine(), "Exited with code 0", "the status line names the code");
    strictEqual(formatTerminalExit(1), "Exited with code 1");
    strictEqual(formatTerminalExit(null), "Exited");
    session.dispose();
  });

  check("terminal: Ctrl-C interrupts a running command", async () => {
    const transport = new MockTerminalTransport();
    const session = new TerminalSessionController(transport);
    await session.start("/Users/smit/work");
    await session.sendInput("sleep 30\n");
    strictEqual(transport.running, "sleep 30", "the long command is running");
    await session.interrupt();
    strictEqual(transport.written.at(-1), TERMINAL_CTRL_C, "interrupt sends exactly the Ctrl-C byte");
    strictEqual(TERMINAL_CTRL_C, "\x03", "Ctrl-C is the ETX byte the pty turns into SIGINT");
    strictEqual(transport.running, null, "the running command stops");
    ok(session.getTranscript().includes("^C"), "the interrupt is echoed in the transcript");
    strictEqual(session.isExited(), false, "interrupting a command does not kill the shell");
    session.dispose();
  });

  check("terminal: events from a previous session are ignored until the new spawn answers (cycle 78)", () => {
    strictEqual(isCurrentTerminalEvent(null, 1), false, "no spawn answered yet: drop the event");
    strictEqual(isCurrentTerminalEvent(1, 2), false, "a previous session's id: drop the event");
    strictEqual(isCurrentTerminalEvent(1, 1), true, "the live session's id: accept the event");
  });

  check("terminal: the shell commands are registered in main.rs and the state is managed", () => {
    const main = readRustMainSource();
    ok(main.includes("mod terminal;"), "the terminal module is declared");
    for (const command of [
      "terminal::terminal_spawn",
      "terminal::terminal_write",
      "terminal::terminal_resize",
      "terminal::terminal_kill",
      "terminal::terminal_status",
    ]) {
      ok(main.includes(command), `${command} is registered in the invoke handler`);
    }
    ok(main.includes(".manage(terminal::TerminalState::default())"), "the terminal state is managed");
    const terminal = readFileSync(fileURLToPath(new URL("../../src-tauri/src/terminal.rs", import.meta.url)), "utf8");
    ok(terminal.includes(`"${TERMINAL_OUTPUT_EVENT}"`), "the output event name is emitted");
    ok(terminal.includes(`"${TERMINAL_EXITED_EVENT}"`), "the exit event name is emitted");
  });

  check("terminal: human-driven only — no MCP tool or AI-chat path references a terminal command", () => {
    for (const file of ["../../src-tauri/src/mcp.rs", "../../src-tauri/src/ai_chat_tools.rs"]) {
      const source =
        file === "../../src-tauri/src/mcp.rs"
          ? readRustMcpSource()
          : readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
      for (const name of ["terminal_spawn", "terminal_write", "terminal_resize", "terminal_kill", "terminal_status"]) {
        ok(!source.includes(name), `${file} must not reference ${name}`);
      }
      ok(!source.includes("terminal::"), `${file} must not reference the terminal module`);
      ok(!source.includes('"terminal"'), `${file} must not register a "terminal" tool`);
    }
    const panel = readFileSync(fileURLToPath(new URL("../../src/components/terminal-panel.tsx", import.meta.url)), "utf8");
    ok(!panel.includes("mcp"), "the panel never touches MCP");
    ok(!panel.includes("ai_chat") && !panel.includes("ai-chat"), "the panel never touches the AI chat");
    ok(!panel.includes("titer_run_script"), "the panel is not wired to titer_run_script");
  });
}
