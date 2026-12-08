// The `__TAURI_INTERNALS__` mock for UI fixtures. This module MUST be the
// first import in a fixture: ES imports evaluate in order, and the app's
// `native` module reads `isNative` (whether `__TAURI_INTERNALS__` exists
// on `window`) once, at load time. A fixture that defines the mock in its
// own body — after its imports — loads `native` with `isNative: false`,
// and every handler that gates on it (Move To, Rename, the linked-data
// auto-update) silently no-ops. The invoke handler itself is registered
// later by the fixture via `setTauriInvokeHandler`; until then invokes
// resolve benignly — `native` registers event listeners at import time,
// before any fixture body runs, and those must not reject.
type InvokeFn = (command: string, args?: unknown) => Promise<unknown> | unknown;

let handler: InvokeFn = () => Promise.resolve(undefined);

export function setTauriInvokeHandler(fn: InvokeFn): void {
  handler = fn;
}

if (typeof window !== "undefined" && !("__TAURI_INTERNALS__" in window)) {
  // What the Tauri JS bindings need beyond `invoke`: `transformCallback`
  // (the event system's callback registry) and `metadata` (the current
  // window/webview labels `getCurrentWindow` / `getCurrentWebview` read).
  // With only `invoke` mocked, mounting `useDocument` crashes in
  // `onFocusChange` and the event listeners.
  const callbacks = new Map<number, (data: unknown) => void>();
  let nextCallbackId = 1;
  Object.defineProperty(window, "__TAURI_INTERNALS__", {
    value: {
      invoke: (command: string, args?: unknown) => {
        return handler(command, args);
      },
      transformCallback: (callback: (data: unknown) => void) => {
        const id = nextCallbackId++;
        callbacks.set(id, callback);
        return id;
      },
      metadata: {
        currentWindow: { label: "main" },
        currentWebview: { label: "main", windowLabel: "main" },
      },
    },
  });
}
