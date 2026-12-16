/// <reference types="node" />
// Pins for Plane Round 5 lane C (stacked on plane2/navigator-zoom #144):
// (1) thumbnail object-URL revocation in createThumbnailCache — superseded
//     URLs revoked exactly once on version change, eviction and dispose;
//     same-refs re-hover and failure-retry semantics from #144 preserved.
// (2) the "Add as Source to Graph" candidate logic (seq 316 native-menu
//     leg) behind the sidebar table menu, extracted as pure
//     graphSourceCandidates. The popupMenu items/action path is driven
//     end-to-end in tests/ui/ux-remainders5.spec.ts (web fallback menu);
//     the Tauri native Menu leg remains a Mac GUI check for Atlas.
// Run: `node --import tsx tests/plane5/ux-remainders.ts`
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  createThumbnailCache,
  graphSourceCandidates,
} from "../../src/lib/navigator-zoom";
import type { ProjectNode } from "../../src/store/types";

// ── 1: revocation on supersede, exactly once ─────────────────────────
const revoked: string[] = [];
let loads = 0;
const cache = createThumbnailCache(
  async (key: string) => {
    loads++;
    return `blob:${key}#${loads}`;
  },
  (url) => {
    revoked.push(url);
  },
);
const v1 = { id: "g1" };
const parent1 = { id: "t1" };
strictEqual(await cache.get("g1", [v1, parent1]), "blob:g1#1");
strictEqual(await cache.get("g1", [v1, parent1]), "blob:g1#1", "same refs: cached url");
strictEqual(loads, 1, "loader ran once on re-hover");
deepStrictEqual(revoked, [], "no revocation while the url is current");

// A second key is independent of the first's supersession.
strictEqual(await cache.get("g2", [v1]), "blob:g2#2");
const v2 = { id: "g1" }; // store replaced the node object = an edit
strictEqual(await cache.get("g1", [v2, parent1]), "blob:g1#3", "new refs: re-rendered");
deepStrictEqual(revoked, ["blob:g1#1"], "superseded url revoked exactly once");
strictEqual(await cache.get("g1", [v2, parent1]), "blob:g1#3");
deepStrictEqual(revoked, ["blob:g1#1"], "cached re-hover revokes nothing more");
strictEqual(cache.size, 2, "one entry per graph id");

// ── 1b: eviction revokes the current url; idempotent ─────────────────
ok(cache.evict("g1"), "evicting a cached key reports true");
deepStrictEqual(revoked, ["blob:g1#1", "blob:g1#3"], "eviction revokes current url");
ok(!cache.evict("g1"), "evicting again reports false");
deepStrictEqual(revoked, ["blob:g1#1", "blob:g1#3"], "second evict revokes nothing");
strictEqual(cache.size, 1);
deepStrictEqual(cache.keys(), ["g2"], "keys lists the survivors");

// ── 1c: dispose revokes everything left, exactly once ────────────────
cache.dispose();
deepStrictEqual(revoked, ["blob:g1#1", "blob:g1#3", "blob:g2#2"], "dispose revokes survivors");
strictEqual(cache.size, 0);
cache.dispose();
deepStrictEqual(revoked, ["blob:g1#1", "blob:g1#3", "blob:g2#2"], "second dispose is a no-op");

// ── 1d: a loader returning the same url string never revokes it ──────
const revokedSame: string[] = [];
const sameCache = createThumbnailCache(
  async () => "blob:same",
  (url) => {
    revokedSame.push(url);
  },
);
const s1 = { id: "x" };
strictEqual(await sameCache.get("g", [s1]), "blob:same");
strictEqual(await sameCache.get("g", [{ id: "x" }]), "blob:same");
deepStrictEqual(revokedSame, [], "identical url is not revoked under its live entry");

// ── 1e: failure semantics preserved (#144): not cached, no revoke ────
const revokedFlaky: string[] = [];
let flakyCalls = 0;
let flakyFails = false;
const flaky = createThumbnailCache(
  async (key: string) => {
    flakyCalls++;
    if (flakyFails) throw new Error("render failed");
    return `blob:${key}#${flakyCalls}`;
  },
  (url) => {
    revokedFlaky.push(url);
  },
);
const f1 = { id: "f1" };
flakyFails = true;
await flaky.get("g", [f1]).then(
  () => ok(false, "first load must reject"),
  () => undefined,
);
strictEqual(flaky.size, 0, "failed load is not cached");
deepStrictEqual(revokedFlaky, [], "failure revokes nothing");
flakyFails = false;
strictEqual(await flaky.get("g", [f1]), "blob:g#2", "retry runs the loader again");
strictEqual(flakyCalls, 2, "#144 failure-retry preserved");
// A failed reload keeps the previous url live and unrevoked.
flakyFails = true;
await flaky.get("g", [{ id: "f1-new" }]).then(
  () => ok(false, "reload must reject"),
  () => undefined,
);
deepStrictEqual(revokedFlaky, [], "failed reload does not revoke the live url");
strictEqual(await flaky.get("g", [f1]), "blob:g#2", "previous version still cached");

// ── 1f: dispose during a pending load revokes its url on landing ─────
const revokedPending: string[] = [];
let landLoad: ((url: string) => void) | null = null;
const pendingCache = createThumbnailCache(
  () =>
    new Promise<string>((resolve) => {
      landLoad = resolve;
    }),
  (url) => {
    revokedPending.push(url);
  },
);
const inFlight = pendingCache.get("g", [f1]);
pendingCache.dispose();
landLoad!("blob:late");
await inFlight.then(
  () => ok(false, "dispose-mid-load must reject, never resolve a revoked url (sweep 129)"),
  () => undefined,
);
deepStrictEqual(revokedPending, ["blob:late"], "late-landing url revoked, not cached");
strictEqual(pendingCache.size, 0);

// ── 1g: evict during a pending load: the late URL lands revoked ─────
const revokedEvict: string[] = [];
let landEvictLoad: ((url: string) => void) | null = null;
const evictCache = createThumbnailCache(
  () =>
    new Promise<string>((resolve) => {
      landEvictLoad = resolve;
    }),
  (url) => {
    revokedEvict.push(url);
  },
);
const evictInFlight = evictCache.get("g", [f1]);
ok(!evictCache.evict("g"), "evict with nothing cached reports false");
landEvictLoad!("blob:evicted-late");
await evictInFlight.then(
  () => ok(false, "evict-mid-load must reject, never resolve a revoked url (sweep 129)"),
  () => undefined,
);
deepStrictEqual(revokedEvict, ["blob:evicted-late"], "evicted key's late URL revoked, not cached");
strictEqual(evictCache.size, 0);

// ── 2: Add-as-Source candidates (seq 316 decision layer) ─────────────
function node(partial: Partial<ProjectNode> & { id: string }): ProjectNode {
  return { type: "table", name: partial.id, parentId: null, ...partial } as ProjectNode;
}
const nodes: Record<string, ProjectNode> = {
  t1: node({ id: "t1", type: "table", name: "Alpha", tableType: "column" }),
  t2: node({ id: "t2", type: "table", name: "Beta", tableType: "column" }),
  t3: node({ id: "t3", type: "table", name: "Gamma", tableType: "xy" }),
  g1: node({ id: "g1", type: "graph", name: "Graph on Alpha", parentId: "t1" }),
  g2: node({ id: "g2", type: "graph", name: "Graph on Gamma", parentId: "t3" }),
  g3: node({ id: "g3", type: "graph", name: "Second graph on Alpha", parentId: "t1", sourceTableIds: ["t2"] }),
  g4: node({ id: "g4", type: "graph", name: "Orphan graph", parentId: null }),
  g5: node({ id: "g5", type: "graph", name: "Graph on Beta", parentId: "t2" }),
};
const ids = (list: ProjectNode[]) => list.map((n) => n.id);
// Beta (column) can be added to graphs on other column tables only:
// g1 (on Alpha) qualifies; g5 is Beta's own graph, g2 is an XY graph,
// g3 already lists Beta as a source, g4 has no parent table.
deepStrictEqual(ids(graphSourceCandidates(nodes, "t2")), ["g1"], "column candidates for Beta");
deepStrictEqual(ids(graphSourceCandidates(nodes, "t3")), [], "Gamma's only graph is its own (primary)");
deepStrictEqual(
  ids(graphSourceCandidates(nodes, "t1")),
  ["g5"],
  "Alpha's own graphs excluded; g3 already has Beta only, so Alpha still qualifies there minus primary rule",
);
deepStrictEqual(graphSourceCandidates(nodes, "missing"), [], "unknown table has no candidates");

console.log("plane5/ux-remainders: all pins pass");
