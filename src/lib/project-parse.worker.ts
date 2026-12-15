// The parse worker: runs the same parseProjectTextMessages core the
// main-thread API streams through (lib/project-parse), so results are
// identical by construction — only the thread differs. A cancel drops
// the id's remaining chunks: the loop yields to the worker event loop
// between streamed slices so the cancel message can actually land
// mid-stream (a purely synchronous loop never receives it until every
// chunk has already been posted). The parse itself is one synchronous
// call inside the generator's first step, so cancellation applies
// between streamed slices, as documented.
import { parseProjectTextMessages } from "./project-parse";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage: (message: unknown) => void;
};

/** Ids with a parse queued or running. A cancel for any other id —
 *  one that already finished, say an abort landing after `done` was
 *  posted — is dropped instead of leaking into `cancelled` forever. */
const active = new Set<number>();
const cancelled = new Set<number>();

type ParseRequest = { kind: "parse"; id: number; text: string; opts?: { allowEmpty?: boolean } };

async function runParse({ id, text, opts }: ParseRequest): Promise<void> {
  try {
    // Cancelled while queued behind another parse: never start.
    if (cancelled.has(id)) return;
    let sinceYield = 0;
    for (const msg of parseProjectTextMessages(text, opts)) {
      if (cancelled.has(id)) break;
      scope.postMessage({ id, ...msg });
      // Yield after each row slice (the expensive chunks) and
      // periodically through long runs of small node messages, so a
      // queued cancel is delivered before the next slice posts.
      if (msg.kind === "rows" || ++sinceYield >= 256) {
        sinceYield = 0;
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  } catch {
    // The main thread falls back to the synchronous parse on this.
    if (!cancelled.has(id)) scope.postMessage({ id, kind: "worker-failure" });
  } finally {
    active.delete(id);
    cancelled.delete(id);
  }
}

// Parses run one at a time, in arrival order (as the old synchronous
// handler serialized them); cancels are handled immediately, never
// queued behind a running parse.
let chain: Promise<void> = Promise.resolve();

scope.onmessage = (e: MessageEvent) => {
  const data = e.data as { kind: "cancel"; id: number } | ParseRequest;
  if (data.kind === "cancel") {
    if (active.has(data.id)) cancelled.add(data.id);
    return;
  }
  active.add(data.id);
  chain = chain.then(() => runParse(data));
};
