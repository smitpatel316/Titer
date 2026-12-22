import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { ProjectProvider } from "./store/use-project-store";
import { LayoutProvider } from "./store/use-layout";
import { AiChatProvider } from "./store/use-ai-chat";
import { AppShell } from "./components/app-shell";
import { connectR } from "./stats/webr";
import { accentColor, cancelR, evalR, isNative, onEngineReset, onFocusChange, setSpinner, windowLabel } from "./native";
import { detectTerminalPlatform } from "./lib/terminal";
import { checkForUpdatesDaily } from "./updates";
import { watchUpdateRollbackOnLaunch } from "./lib/update-rollback";
import { installErrorCapture, startStartupErrorFlush } from "./lib/error-log";
import { beginTelemetrySession, noteColdStartInteractive } from "./lib/telemetry-reliability";
import { flushTelemetryQueue } from "./lib/telemetry-flush";
import { getMarketplaceStore } from "./marketplace/wiring";
import "./styles.css";

// Highlights take the accent color chosen in System Settings, read again whenever
// the window comes to the front (it can only change while System Settings is).
const syncAccent = () =>
  void accentColor().then((color) => color && document.documentElement.style.setProperty("--accent", color));
onFocusChange((focused) => focused && syncAccent());

// The OS on <html>: Windows gets an opaque page background (styles.css),
// since it has no vibrancy backdrop for the translucent --bg to sit over.
// Same best-effort UA check the terminal uses; harmless in a plain browser.
document.documentElement.dataset.os = detectTerminalPlatform();

// Analyses run in the app's one R, in the engine window (engine.ts). In a plain
// browser (`npm run web`), this page starts its own R at the first analysis.
// `cancelR` is the watchdog's / Cancel button's way to stop that R.
if (isNative) connectR(evalR, cancelR);
// The engine window (re)starting voids this window's installed-package
// states (R3-02): listen for its broadcast, so the next analysis
// reinstalls instead of failing with `there is no package called '…'`.
void onEngineReset();
// A wheel left by a page reloaded while an analysis ran (the window keeps it) goes.
if (isNative) setSpinner(null);

// Whether a newer Titer is out, at most once a day.
void checkForUpdatesDaily();

// Opt-in anonymous error logging (seq 452): capture uncaught exceptions
// and unhandled rejections from here on, and send any unsent entries from
// a previous run (e.g. a crash) — only when the user opted in to
// error-report sharing; otherwise everything stays on this Mac.
// Reliability telemetry (Round 10 Lane C; on by default for
// never-asked installs, explicit off respected): count this launch
// and settle any crash marker from the previous one. A no-op when
// the category is off; fail-silent inside the module.
beginTelemetrySession(new Date(), windowLabel());
// Daily telemetry flush (categories that are on only; fail-silent).
void flushTelemetryQueue({ windowLabel: windowLabel() });

if (isNative) {
  installErrorCapture();
  // One shared startup flush (see error-log.ts): the crash dialog
  // awaits this same promise before reading the log, so it never pops
  // up over POSTs still in flight.
  startStartupErrorFlush();
}

// The marketplace store is created at startup, not only when the dialog
// opens: installed+enabled plugins re-register their analyses into the
// registry on launch (seq 461), so the picker and MCP see them. A failure
// here must never break startup — the dialog reports it plainly.
// Seq 518: the mount waits for that hydration. Firing it fire-and-forget
// let a restored plugin analysis sheet (or an early MCP call) race the
// store's dynamic import() + appVersion() and permanently render
// "Unknown plugin analysis: plugin:..." — the registry resolves an
// analysis id once, at sheet open, and never retries.
async function mount(): Promise<void> {
  try {
    await getMarketplaceStore();
  } catch {
    // A failed hydration must never break startup — the dialog reports it plainly.
  }
  // flushSync (Lane B review): the initial commit must land before
  // mount() resolves. The rollback watcher keys its clean-launch
  // confirmation off that resolution; confirming before AppShell has
  // actually rendered would discard the rollback backup for a build
  // whose first render then throws. Forcing the commit here means a
  // failed initial render rejects mount() instead — the watcher never
  // starts, and probation (backup + markers) survives to offer the
  // rollback on a later launch. React 19 REPORTS an uncaught render
  // error instead of rethrowing it — including under flushSync — so
  // the root's onUncaughtError is captured here and rethrown below:
  // without that, mount() would still resolve after a failed first
  // render and the watcher would confirm over a tree that never
  // committed.
  let initialRenderError: unknown = null;
  // Sweep 134: capture only the INITIAL render. The handler lives for
  // the root's lifetime, and a bare capture replaced React's default
  // reportError for every later uncaught error too — post-mount
  // crashes reached neither the console nor the error-log capture.
  let capturingInitial = true;
  flushSync(() => {
    createRoot(document.getElementById("root")!, {
      onUncaughtError: (error) => {
        if (capturingInitial) initialRenderError ??= error;
        else reportError(error);
      },
    }).render(
      <StrictMode>
        <ProjectProvider>
          <LayoutProvider>
            <AiChatProvider>
              <AppShell />
            </AiChatProvider>
          </LayoutProvider>
        </ProjectProvider>
      </StrictMode>,
    );
  });
  capturingInitial = false;
  if (initialRenderError !== null) {
    throw initialRenderError instanceof Error
      ? initialRenderError
      : new Error(String(initialRenderError));
  }
  // Cold start (Lane C): module load → first rendered frame. Bucketed
  // and consent-checked inside the recorder; fail-silent.
  noteColdStartInteractive();
}

void mount().then(() => {
  // Clean-launch confirmation (Lane B): reaching interactive use is
  // what ends a post-update backup's probation — and what surfaces a
  // crash loop's rollback offer when launches keep dying before here.
  if (isNative) void watchUpdateRollbackOnLaunch();
});
