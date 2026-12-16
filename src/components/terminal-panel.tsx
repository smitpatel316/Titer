// The in-app terminal panel (2.0.22, Batch 2): the computer's CLI inside
// Titer — a real interactive shell in a toggleable bottom dock, VS Code
// style. v1: one terminal instance.
//
// Rendering is xterm.js (the standard terminal emulator library — no
// hand-rolled emulator, no escape-sequence parser, no custom output
// rendering). The pty behind it is portable-pty in Rust. The panel is
// human-driven only: keystrokes go to the pty, nothing here is reachable
// from MCP or the AI chat (see the boundary pin in tests/checks.ts).
//
// The xterm stylesheet lives in src/styles.css, NOT as an import here:
// a static `.css` import in a component breaks the Node-based suite
// (tsx cannot load `.css` — see the KaTeX note at the top of styles.css).
//
// CLOSE/REOPEN: the panel stays mounted once first opened and only hides,
// so closing it keeps the session (the pty keeps running, scrollback
// survives) and reopening reattaches. Only Restart — or the shell
// exiting — starts a new session.
import * as React from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { ArrowClockwiseIcon, TerminalIcon, XIcon } from "@phosphor-icons/react";
import { homeDir } from "@tauri-apps/api/path";
import { Button, IconButton } from "../ui/controls";
import {
  createTauriTerminalTransport,
  detectTerminalPlatform,
  formatTerminalExit,
  resolveTerminalCwd,
  resolveTerminalShell,
  TerminalSessionController,
  type TerminalSessionInfo,
  type TerminalTransport,
} from "../lib/terminal";

const MIN_HEIGHT = 120;
const MAX_HEIGHT = 480;

/** xterm.js themes: VS Code's dark terminal, and a light twin. */
const DARK_THEME = {
  background: "#1e1e1e",
  foreground: "#d4d4d4",
  cursor: "#d4d4d4",
  selectionBackground: "rgba(255, 255, 255, 0.25)",
};
const LIGHT_THEME = {
  background: "#ffffff",
  foreground: "#000000",
  cursor: "#000000",
  selectionBackground: "rgba(0, 0, 0, 0.18)",
};

function isDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export interface TerminalPanelProps {
  /** Whether the dock is shown. The panel mounts on first open and only
   *  hides afterwards, so the session survives close/reopen. */
  open: boolean;
  /** The open project's file path, or null: the shell starts in the
   *  project's folder when one is open, home otherwise. */
  projectFilePath: string | null;
  height: number;
  onHeightChange: (height: number) => void;
  onClose: () => void;
  /** Injected by tests and the Playwright fixture; the real app uses the
   *  Tauri transport (terminal_* shell commands + window events). */
  transport?: TerminalTransport;
}

export function TerminalPanel({
  open,
  projectFilePath,
  height,
  onHeightChange,
  onClose,
  transport,
}: TerminalPanelProps) {
  const [mounted, setMounted] = React.useState(false);
  const [info, setInfo] = React.useState<TerminalSessionInfo | null>(null);
  // Null while the shell runs; `{ code }` once it exits — the code
  // itself is null when the shell died on a signal.
  const [exit, setExit] = React.useState<{ code: number | null } | null>(null);
  const [spawnError, setSpawnError] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const termRef = React.useRef<Terminal | null>(null);
  const fitRef = React.useRef<FitAddon | null>(null);
  const controllerRef = React.useRef<TerminalSessionController | null>(null);
  const transportRef = React.useRef<TerminalTransport | null>(null);
  const exitAnnouncedRef = React.useRef(false);
  const dragRef = React.useRef<{ startY: number; startHeight: number } | null>(null);

  // First open mounts the panel for good; later closes only hide it.
  React.useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  // The shell name before the spawn answers (the spawn's own info
  // replaces it): $SHELL, else /bin/zsh on macOS, /bin/bash elsewhere.
  const shellLabel = info?.shell ?? resolveTerminalShell(undefined, detectTerminalPlatform());

  React.useEffect(() => {
    if (!mounted) return;
    const container = containerRef.current;
    if (!container) return;
    const termTransport = transport ?? createTauriTerminalTransport();
    transportRef.current = termTransport;
    const controller = new TerminalSessionController(termTransport);
    controllerRef.current = controller;
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      theme: isDark() ? DARK_THEME : LIGHT_THEME,
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = term;
    fitRef.current = fit;
    // Keystrokes go straight to the pty — including Ctrl-C, which
    // xterm.js sends as the \x03 byte the pty turns into SIGINT.
    const dataDisposable = term.onData((data) => void controller.sendInput(data));
    const resizeDisposable = term.onResize(({ cols, rows }) => void controller.resize(cols, rows));
    // Output from the pty goes straight into the terminal — xterm.js
    // renders it (no hand-rolled emulator). The controller keeps the
    // same output in its transcript for the checks.ts pins.
    const offOutput = termTransport.onOutput((data) => term.write(data));
    // The shell exiting: announce it in the scrollback and in the
    // header, and offer Restart. The shell's own output stays.
    const offExit = termTransport.onExit((code) => {
      setExit({ code });
      if (!exitAnnouncedRef.current) {
        exitAnnouncedRef.current = true;
        term.write(`\r\n[${formatTerminalExit(code)} — Restart to open a new shell]\r\n`);
      }
    });
    // Follow the system appearance, like the rest of the app.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onAppearance = () => (term.options.theme = media.matches ? DARK_THEME : LIGHT_THEME);
    media.addEventListener("change", onAppearance);
    // Fit the terminal to the dock, and keep it fitted as the dock
    // resizes (drag handle, window resize).
    const observer = new ResizeObserver(() => {
      try {
        fit.fit();
      } catch {
        // Not laid out yet (hidden on first mount): the next resize fits.
      }
    });
    observer.observe(container);
    let cancelled = false;
    void (async () => {
      try {
        const home = await homeDir().catch(() => "/");
        const cwd = resolveTerminalCwd(projectFilePath, home);
        const session = await controller.start(cwd);
        if (cancelled) return;
        setInfo(session);
        try {
          fit.fit();
        } catch {
          // Laid out on the next observer tick.
        }
        term.focus();
      } catch (err) {
        if (cancelled) return;
        setSpawnError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
      observer.disconnect();
      media.removeEventListener("change", onAppearance);
      dataDisposable.dispose();
      resizeDisposable.dispose();
      offOutput();
      offExit();
      controller.dispose();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      controllerRef.current = null;
    };
    // Mounted once, for the panel's life: re-running would kill the pty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  // Re-shown after a close: refit (the container had no size while
  // hidden) and hand the keyboard back to the shell.
  React.useEffect(() => {
    if (!open || !mounted) return;
    try {
      fitRef.current?.fit();
    } catch {
      // Laid out on the next observer tick.
    }
    termRef.current?.focus();
  }, [open, mounted]);

  const restart = React.useCallback(() => {
    const controller = controllerRef.current;
    const term = termRef.current;
    if (!controller || !term) return;
    void (async () => {
      try {
        const home = await homeDir().catch(() => "/");
        const cwd = resolveTerminalCwd(projectFilePath, home);
        exitAnnouncedRef.current = false;
        setExit(null);
        setSpawnError(null);
        term.clear();
        const session = await controller.restart(cwd);
        setInfo(session);
        try {
          fitRef.current?.fit();
        } catch {
          // Laid out on the next observer tick.
        }
        term.focus();
      } catch (err) {
        setSpawnError(err instanceof Error ? err.message : String(err));
      }
    })();
  }, [projectFilePath]);

  const onDragStart = React.useCallback(
    (e: React.PointerEvent) => {
      dragRef.current = { startY: e.clientY, startHeight: height };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [height],
  );
  const onDragMove = React.useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      onHeightChange(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, drag.startHeight + (drag.startY - e.clientY))));
    },
    [onHeightChange],
  );
  const onDragEnd = React.useCallback(() => {
    dragRef.current = null;
  }, []);

  if (!mounted) return null;
  return (
    <section
      data-testid="terminal-panel"
      aria-label="Terminal"
      className="flex shrink-0 flex-col border-t border-separator bg-surface print:hidden"
      style={{ height, display: open ? "flex" : "none" }}
    >
      {/* The drag handle: resize the dock between 120 and 480 px. */}
      {/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- APG window splitter: a focusable separator resized with the arrow keys */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize terminal"
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={MAX_HEIGHT}
        aria-valuenow={height}
        tabIndex={0}
        onKeyDown={(e) => {
          const step = e.key === "ArrowUp" ? 8 : e.key === "ArrowDown" ? -8 : 0;
          if (!step) {
            // Consume the orthogonal arrows: unconsumed, they reach the
            // graph view's window handler and nudge a selected drawing.
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.preventDefault();
            return;
          }
          e.preventDefault();
          onHeightChange(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, height + step)));
        }}
        className="h-1 shrink-0 cursor-ns-resize focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        onPointerDown={onDragStart}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
      />
      {/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */}
      <div className="flex h-8 shrink-0 items-center gap-2 px-3">
        <TerminalIcon className="size-4 text-secondary" aria-hidden />
        <span className="text-strong">Terminal</span>
        <span className="truncate text-small text-secondary" title={info ? `${info.shell} — ${info.cwd}` : shellLabel}>
          {info ? `${info.shell} — ${info.cwd}` : shellLabel}
        </span>
        {exit !== null && (
          <span data-testid="terminal-exit-status" className="text-small text-secondary">
            {formatTerminalExit(exit.code)}
          </span>
        )}
        {spawnError !== null && (
          <span data-testid="terminal-error" className="truncate text-small text-secondary">
            {spawnError}
          </span>
        )}
        <span className="flex-1" />
        {exit !== null && (
          <Button variant="ghost" size="small" onClick={restart} title="Restart terminal">
            <ArrowClockwiseIcon className="size-4" />
            Restart
          </Button>
        )}
        <IconButton aria-label="Close terminal" onClick={onClose}>
          <XIcon />
        </IconButton>
      </div>
      <div ref={containerRef} data-testid="terminal-view" className="min-h-0 flex-1 px-2 pb-2" />
    </section>
  );
}
