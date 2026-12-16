// E2E fixture (P0, Dec 16 2026): the real checkForUpdates flow against
// a mocked Tauri bridge, as a Windows install below the channel floor.
// The dialog_message handler answers "Cancel" — what closing the
// single-button forced dialog with the window X resolves to (any
// non-ok answer). Pre-fix that left Titer running; the spec asserts
// quit_app is invoked. ?mode=optional drops the floor to 0.0.0, where
// the same dismissal (Later / X) must keep Titer running.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { checkForUpdates } from "../../src/updates";

interface Call {
  command: string;
  args?: unknown;
}

const calls: Call[] = [];
(window as unknown as { __updateCalls: Call[] }).__updateCalls = calls;

const mode = new URLSearchParams(window.location.search).get("mode") ?? "forced";
const manifest = {
  version: "2.6.2",
  update: {
    url: "https://titer.smitpatel.net/downloads/Titer-2.6.2.zip",
    sha256: "0".repeat(64),
    size: 137190059,
  },
  startup: {
    schema: 1,
    enabled: true,
    platforms: {
      windows: { latestVersion: "2.6.2", minVersion: mode === "forced" ? "2.6.0" : "0.0.0" },
      linux: { latestVersion: "2.6.2", minVersion: mode === "forced" ? "2.6.0" : "0.0.0" },
      mac: { latestVersion: "2.6.2", minVersion: mode === "forced" ? "2.6.0" : "0.0.0" },
    },
  },
};

setTauriInvokeHandler((command, args) => {
  calls.push({ command, args });
  if (command === "plugin:app|version") return Promise.resolve("2.0.23");
  if (command === "fetch_channel_manifest") return Promise.resolve(JSON.stringify(manifest));
  // The X-close / Later dismissal: never the ok label.
  if (command === "dialog_message") return Promise.resolve("Cancel");
  return Promise.resolve(undefined);
});

void checkForUpdates(false).then(
  (decided) => {
    document.body.innerHTML = `<div data-testid="update-done">${String(decided)}</div>`;
  },
  (err: unknown) => {
    document.body.innerHTML = `<div data-testid="update-error">${String(err)}</div>`;
  },
);
