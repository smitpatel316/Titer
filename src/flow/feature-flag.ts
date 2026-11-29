// The flow opt-in flag — off by default, per the v1 scope (module inside
// Titer, Settings toggle, default off). No sidebar/menu/graph-picker surface
// lists a flow graph while this is off; the Preferences dialog (seq 450)
// wires `setFlowEnabled` to its FlowJo switch. Flow code itself never reads
// this flag to decide what to compute — it only gates visibility.
//
// Single source of truth (BUG-REPORT #118, Plane seq 595): this module
// owns the flag's state — persisted in localStorage under
// `titer.flow.enabled`, with a module-level override as the tests' (and
// the lanes') handle on it. `src/flow/store.ts` re-exports these two
// functions (and `src/flow/index.ts` re-exports them from the store), and
// `src/store/mcp-flow.ts` imports them from here — so every reader and
// writer shares the one flag. Never keep a second copy: the old split
// (a persisted flag in the store, a separate unpersisted boolean here)
// meant enabling Flow via the index left the four MCP flow executors
// still refusing with "The FlowJo module is off".

const FLOW_ENABLED_KEY = "titer.flow.enabled";

let flowEnabledOverride: boolean | null = null;

/** Listeners for the toggle (seq 450): the menu bar is built in an
 *  effect that does not re-run when the toggle flips, so it subscribes
 *  and re-reads the flag instead of going stale. */
const listeners = new Set<() => void>();

/** Subscribe to flow-toggle changes; returns the unsubscribe function
 *  (for `useSyncExternalStore`). */
export function subscribeFlowEnabled(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when the flow module is turned on. Default off. */
export function isFlowEnabled(): boolean {
  if (flowEnabledOverride !== null) return flowEnabledOverride;
  try {
    if (typeof localStorage !== "undefined") return localStorage.getItem(FLOW_ENABLED_KEY) === "1";
  } catch {
    // No storage (tests, SSR): off.
  }
  return false;
}

/** Turn the flow module on or off (tests; the Settings toggle later). */
export function setFlowEnabled(enabled: boolean): void {
  flowEnabledOverride = enabled;
  try {
    if (typeof localStorage !== "undefined") {
      if (enabled) localStorage.setItem(FLOW_ENABLED_KEY, "1");
      else localStorage.removeItem(FLOW_ENABLED_KEY);
    }
  } catch {
    // No storage: the override still holds for this runtime.
  }
  for (const listener of listeners) listener();
}
