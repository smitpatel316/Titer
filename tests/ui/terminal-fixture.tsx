// The in-app terminal panel in the app's real height chain — AppShell's
// flex column (row + terminal dock + status bar), so a layout pin can
// catch the dock growing past the window or failing to reflow the sheet.
// The shell behind the panel is a mock (MockShellTransport): a real pty
// needs the Tauri shell, so the live shell is proved by the Mac gate;
// the mock pretends to be a shell — it echoes keystrokes, runs `echo`,
// runs `sleep` until Ctrl-C, and exits on `exit` / `false`.
import React from "react";
import { createRoot } from "react-dom/client";
import { TerminalPanel } from "../../src/components/terminal-panel";
import type { TerminalSessionInfo, TerminalTransport } from "../../src/lib/terminal";
import "../../src/styles.css";

/** A fake shell: echo, sleep-until-Ctrl-C, exit, and a `$ ` prompt. */
export class MockShellTransport implements TerminalTransport {
  written: string[] = [];
  running: string | null = null;
  private line = "";
  private outputHandlers: ((data: string) => void)[] = [];
  private exitHandlers: ((code: number | null) => void)[] = [];

  async spawn(cwd: string): Promise<TerminalSessionInfo> {
    // The shell prints its prompt once started.
    queueMicrotask(() => this.emitOutput("$ "));
    return { id: 1, shell: "/bin/zsh", cwd };
  }

  async write(data: string): Promise<void> {
    this.written.push(data);
    for (const ch of data) {
      if (ch === "\x03") {
        // Ctrl-C: interrupt the running command (or an empty line).
        this.line = "";
        this.running = null;
        this.emitOutput("^C\r\n$ ");
        continue;
      }
      if (ch === "\r" || ch === "\n") {
        this.emitOutput("\r\n");
        const line = this.line;
        this.line = "";
        this.run(line);
        continue;
      }
      if (ch === "\x7f") {
        // Backspace: erase one echoed char.
        if (this.line.length > 0) {
          this.line = this.line.slice(0, -1);
          this.emitOutput("\b \b");
        }
        continue;
      }
      this.line += ch;
      this.emitOutput(ch);
    }
  }

  private run(line: string): void {
    if (line.startsWith("echo ")) {
      this.emitOutput(`${line.slice(5)}\r\n$ `);
    } else if (line.startsWith("sleep ")) {
      // A long command: no output until it is interrupted.
      this.running = line;
    } else if (line === "exit") {
      this.emitExit(0);
    } else if (line === "false") {
      this.emitExit(1);
    } else if (line === "") {
      this.emitOutput("$ ");
    } else {
      this.emitOutput(`zsh: command not found: ${line}\r\n$ `);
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

function TerminalFixture() {
  const [open, setOpen] = React.useState(true);
  const [height, setHeight] = React.useState(240);
  const transport = React.useMemo(() => new MockShellTransport(), []);
  // Sweep 171: expose the transport so the spec can poll the
  // observable running state — the echoed line + single prompt
  // look identical before Enter is pressed.
  (window as unknown as { __TITER_TERMINAL_TRANSPORT__?: MockShellTransport })
    .__TITER_TERMINAL_TRANSPORT__ = transport;
  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex h-full flex-col">
      {/* AppShell's middle row: the sheet the dock reflows around. */}
      <div className="flex min-h-0 flex-1">
        <main data-testid="sheet" className="flex min-w-0 flex-1 flex-col">
          <div data-testid="sheet-body" className="min-h-0 flex-1 px-3 py-2 text-regular">
            Data 1
          </div>
        </main>
      </div>
      <TerminalPanel
        open={open}
        projectFilePath="/Users/smit/work/exp.hlx"
        height={height}
        onHeightChange={setHeight}
        onClose={() => setOpen(false)}
        transport={transport}
      />
      {/* The status bar (28px): the dock must end above it. */}
      <div data-testid="statusbar" className="flex h-7 shrink-0 items-center gap-3 border-t border-separator px-3">
        <span className="text-small text-secondary">Table — Data 1</span>
        <button type="button" onClick={() => setOpen((v) => !v)}>
          Toggle terminal
        </button>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<TerminalFixture />);
