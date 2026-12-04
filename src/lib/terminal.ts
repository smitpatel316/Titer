// The in-app terminal (2.0.22, Batch 2): the computer's CLI inside Titer —
// one interactive shell in a toggleable bottom dock, VS Code style.
// Frontend: xterm.js renders it (no hand-rolled emulator). Backend: a real
// pty in Rust (`src-tauri/src/terminal.rs`, portable-pty). The shell is the
// user's login shell, the working directory the open project's folder.
//
// HUMAN-DRIVEN ONLY: this module talks to the shell commands
// (terminal_spawn / terminal_write / terminal_resize / terminal_kill /
// terminal_status) through Tauri invoke — never through MCP, never from
// the AI chat, never through titer_run_script. See the boundary pin in
// tests/checks.ts ("terminal: human-driven only").
//
// CLOSE/REOPEN DECISION (recorded): closing the panel KEEPS the session.
// The panel stays mounted once first opened and only hides, so the pty
// keeps running and its scrollback survives; reopening reattaches to the
// same shell. Only Restart (or the shell exiting) starts a new session.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { parentDir } from "./paths";

/** The byte the pty's line discipline turns into SIGINT. */
export const TERMINAL_CTRL_C = "\x03";

/** Tauri events the Rust side emits for the live session. */
export const TERMINAL_OUTPUT_EVENT = "terminal-output";
export const TERMINAL_EXITED_EVENT = "terminal-exited";

export type TerminalPlatform = "darwin" | "windows" | "linux";

/**
 * The shell a session runs: $SHELL when set, else /bin/zsh on macOS,
 * /bin/bash elsewhere (cmd.exe on Windows). The Rust side
 * (`src-tauri/src/terminal.rs`, `resolve_shell`) implements the same rule
 * and is authoritative for the spawned process — this helper pins the
 * rule in TypeScript and names the shell in the panel header before the
 * spawn answers.
 */
export function resolveTerminalShell(shellEnv: string | undefined, platform: TerminalPlatform): string {
  const shell = (shellEnv ?? "").trim();
  if (shell) return shell;
  if (platform === "darwin") return "/bin/zsh";
  if (platform === "windows") return "cmd.exe";
  return "/bin/bash";
}

/** Best-effort platform for the shell rule, from the browser's own UA. */
export function detectTerminalPlatform(): TerminalPlatform {
  if (typeof navigator === "undefined") return "linux";
  const platform = navigator.platform ?? "";
  if (/mac/i.test(platform)) return "darwin";
  if (/win/i.test(platform)) return "windows";
  return "linux";
}

/**
 * The session's working directory: the open project's folder when a
 * project is open, the user's home otherwise.
 */
export function resolveTerminalCwd(projectFilePath: string | null | undefined, homeDir: string): string {
  if (projectFilePath) {
    const dir = parentDir(projectFilePath);
    if (dir) return dir;
  }
  return homeDir;
}

/** The status line shown when the shell exits: the code, never just "done". */
export function formatTerminalExit(code: number | null, signal?: string | null): string {
  if (signal) return `Terminated by ${signal}`;
  if (code === null) return "Exited";
  return `Exited with code ${code}`;
}

export interface TerminalSessionInfo {
  id: number;
  shell: string;
  cwd: string;
}

/** The pty behind the panel. The Tauri transport implements it with the
 *  terminal_* shell commands; tests and the Playwright fixture inject a
 *  mock that pretends to be a shell. */
export interface TerminalTransport {
  spawn(cwd: string): Promise<TerminalSessionInfo>;
  write(data: string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  kill(): Promise<void>;
  onOutput(handler: (data: string) => void): () => void;
  onExit(handler: (code: number | null) => void): () => void;
}

interface TerminalOutputPayload {
  id: number;
  data: string;
}

interface TerminalExitPayload {
  id: number;
  code: number | null;
}

/**
 * The Tauri transport: invoke for spawn/write/resize/kill, window events
 * for output/exit. Events carry the session id; once a spawn has
 * answered, events from any other id (a previous session's reader
 * draining) are ignored.
 */
export function createTauriTerminalTransport(): TerminalTransport {
  let currentId: number | null = null;
  const window = getCurrentWebviewWindow();
  return {
    async spawn(cwd: string): Promise<TerminalSessionInfo> {
      // A new spawn answers with a new id — until it does, no id is
      // current, so a previous session's reader draining (or its exit
      // watcher firing after a Restart kill) cannot land on the fresh
      // shell (cycle 78: the old id stayed current across the spawn, so
      // the killed shell's exit event wrote a stale "Exited with code N"
      // banner onto the live shell). A reattach to a still-live session
      // loses at most one invoke round-trip of output; the panel never
      // reattaches without a kill first.
      currentId = null;
      const info = await invoke<TerminalSessionInfo>("terminal_spawn", { cwd });
      currentId = info.id;
      return info;
    },
    async write(data: string): Promise<void> {
      await invoke("terminal_write", { data });
    },
    async resize(cols: number, rows: number): Promise<void> {
      await invoke("terminal_resize", { cols, rows });
    },
    async kill(): Promise<void> {
      await invoke("terminal_kill");
    },
    onOutput(handler: (data: string) => void): () => void {
      let unlisten: (() => void) | null = null;
      void window
        .listen<TerminalOutputPayload>(TERMINAL_OUTPUT_EVENT, (event) => {
          if (isCurrentTerminalEvent(currentId, event.payload.id)) handler(event.payload.data);
        })
        .then((off) => void (unlisten = off));
      return () => void unlisten?.();
    },
    onExit(handler: (code: number | null) => void): () => void {
      let unlisten: (() => void) | null = null;
      void window
        .listen<TerminalExitPayload>(TERMINAL_EXITED_EVENT, (event) => {
          if (isCurrentTerminalEvent(currentId, event.payload.id)) handler(event.payload.code);
        })
        .then((off) => void (unlisten = off));
      return () => void unlisten?.();
    },
  };
}

/** Whether a terminal event belongs to the live session: only once a spawn
 *  has answered with an id, and only for that id. Events arriving before
 *  the spawn answers — a previous session's reader draining after a
 *  restart — are dropped, never shown on the fresh shell. */
export function isCurrentTerminalEvent(currentId: number | null, eventId: number): boolean {
  return currentId !== null && eventId === currentId;
}

/**
 * The session the panel drives: one pty, a transcript of everything it
 * printed, and the exit status once the shell ends. Subscribes before
 * spawning so no early output is missed. Restart kills the old session
 * and starts a fresh one with an empty transcript; hiding the panel
 * (close/reopen) does not touch the session at all.
 */
export class TerminalSessionController {
  private transcript = "";
  private exitCode: number | null = null;
  private exited = false;
  private unsubscribers: Array<() => void> = [];

  constructor(private readonly transport: TerminalTransport) {}

  async start(cwd: string): Promise<TerminalSessionInfo> {
    this.unsubscribers.push(
      this.transport.onOutput((data) => {
        this.transcript += data;
      }),
      this.transport.onExit((code) => {
        this.exited = true;
        this.exitCode = code;
      }),
    );
    try {
      return await this.transport.spawn(cwd);
    } catch (err) {
      this.unsubscribeAll();
      throw err;
    }
  }

  async restart(cwd: string): Promise<TerminalSessionInfo> {
    await this.transport.kill().catch(() => {
      // No live session to kill: start fresh anyway.
    });
    this.unsubscribeAll();
    this.transcript = "";
    this.exited = false;
    this.exitCode = null;
    return this.start(cwd);
  }

  /** Keystrokes (including the typed command) go to the pty as-is. */
  async sendInput(data: string): Promise<void> {
    await this.transport.write(data);
  }

  /** Interrupt the running command: the Ctrl-C byte, which the pty turns
   *  into SIGINT — the shell itself keeps running. */
  async interrupt(): Promise<void> {
    await this.transport.write(TERMINAL_CTRL_C);
  }

  async resize(cols: number, rows: number): Promise<void> {
    await this.transport.resize(cols, rows);
  }

  getTranscript(): string {
    return this.transcript;
  }

  isExited(): boolean {
    return this.exited;
  }

  getExitCode(): number | null {
    return this.exitCode;
  }

  /** The status line, or null while the shell is still running. */
  getExitLine(): string | null {
    return this.exited ? formatTerminalExit(this.exitCode) : null;
  }

  dispose(): void {
    this.unsubscribeAll();
  }

  private unsubscribeAll(): void {
    for (const off of this.unsubscribers) off();
    this.unsubscribers = [];
  }
}
