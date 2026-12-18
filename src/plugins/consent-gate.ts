// Single in-flight consent per panel (M6). The dialog gate queues
// every native dialog FIFO, so without this layer five concurrent
// identical consent requests presented five dialogs, and a request
// that waited in the queue presented its dialog even when the user
// had since switched tab or revoked the permission — the answer then
// arrived for a panel state that no longer existed (callers recheck
// afterwards, but the stale dialog itself was the harm).
//
// `run` coalesces concurrent requests with the same key onto one
// pending dialog: the key names the exact intent (panel, tab and
// the action's subject), so only true duplicates share an answer.
// Validity is rechecked inside the dialog callback — at present
// time, after any queue wait — and a stale request resolves with
// the caller's denied value without the dialog ever showing.
// A throwing validity check denies (fail closed), like the dialog
// surfaces' other fail-closed paths.
//
// Distinct intents are capped too: at most MAX_PENDING_CONSENTS
// different dialogs may be in flight per panel. A further distinct
// request resolves denied immediately instead of queueing another
// dialog behind them — consent fatigue is itself the harm, and a
// panel that wants more can ask again once the user has answered.
// Duplicates of an in-flight intent still coalesce onto it.
export const MAX_PENDING_CONSENTS = 4;

/** The slice of the dialog gate this layer needs: run one dialog
 *  behind the shared FIFO queue and resolve with its answer. */
export type ConsentRunDialog = <T>(label: string, show: () => Promise<T>) => Promise<T>;

export interface PanelConsentGate {
  run<T>(
    key: string,
    label: string,
    stillValid: () => boolean,
    denied: T,
    show: () => Promise<T>,
  ): Promise<T>;
  inFlight(key?: string): boolean;
}

export function createPanelConsentGate(runDialog: ConsentRunDialog): PanelConsentGate {
  const pending = new Map<string, Promise<unknown>>();
  return {
    run<T>(key: string, label: string, stillValid: () => boolean, denied: T, show: () => Promise<T>): Promise<T> {
      const existing = pending.get(key);
      if (existing) return existing as Promise<T>;
      if (pending.size >= MAX_PENDING_CONSENTS) return Promise.resolve(denied);
      const presented = runDialog(label, async (): Promise<T> => {
        let valid = false;
        try {
          valid = stillValid();
        } catch {
          valid = false;
        }
        return valid ? show() : denied;
      });
      const tracked = presented.finally(() => {
        pending.delete(key);
      });
      pending.set(key, tracked);
      return tracked;
    },
    inFlight(key) {
      return key === undefined ? pending.size > 0 : pending.has(key);
    },
  };
}
