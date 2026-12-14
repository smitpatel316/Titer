// The parse worker: runs the same parseProjectTextMessages core the
// main-thread API streams through (lib/project-parse), so results are
// identical by construction — only the thread differs. A cancel drops
// the id's remaining chunks (the parse itself is one synchronous call
// in this thread; cancellation applies between streamed slices).
import { parseProjectTextMessages } from "./project-parse";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage: (message: unknown) => void;
};

const cancelled = new Set<number>();

scope.onmessage = (e: MessageEvent) => {
  const data = e.data as
    | { kind: "cancel"; id: number }
    | { kind: "parse"; id: number; text: string; opts?: { allowEmpty?: boolean } };
  if (data.kind === "cancel") {
    cancelled.add(data.id);
    return;
  }
  const { id, text, opts } = data;
  try {
    for (const msg of parseProjectTextMessages(text, opts)) {
      if (cancelled.has(id)) break;
      scope.postMessage({ id, ...msg });
    }
  } catch {
    // The main thread falls back to the synchronous parse on this.
    scope.postMessage({ id, kind: "worker-failure" });
  } finally {
    cancelled.delete(id);
  }
};
