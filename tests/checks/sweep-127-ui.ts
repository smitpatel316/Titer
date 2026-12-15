/// <reference types="node" />
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { CheckRegistrar } from "./types";

// ── Sweep 127 UI lane ───────────────────────────────────────────────────
// Source pins (the repo pattern for dialog/component wiring that has no
// headless seam): each assertion fails on the pre-fix source.

const read = (rel: string) => readFileSync(rel, "utf8");
const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;

export function registerSweep127UiChecks(check: CheckRegistrar): void {
  check("sweep-127: plain paste drops payload marks under the older-text default", () => {
    const grid = read("src/views/tables/grid.tsx");
    ok(
      grid.includes("opts.olderTextFormat ? null : (parseTiterCellsFull(payload)?.marks ?? null)"),
      "plain Ctrl+V guards marks on olderTextFormat, as Paste Special does",
    );
  });

  check("sweep-127: daily update recheck judges only this platform's block", () => {
    const updates = read("src/updates.ts");
    ok(
      updates.includes("latestManifestVersion(manifest, isMacOs(), currentPlatform())"),
      "the recheck reads the platform-correct latest version",
    );
    ok(
      !updates.includes("latestManifestVersion(manifest, isMacOs())"),
      "no legacy boolean-form re-test (the linux block) vetoes a windows offer",
    );
  });

  check("sweep-127: manual update dialog never interpolates an absent reason", () => {
    const native = read("src/native.ts");
    ok(!native.includes("manualDetail"), "the mis-parenthesised manualDetail branch is gone");
    ok(
      native.includes(": manualUpdateInstructions(currentPlatform())"),
      "no manualReason means the platform instructions alone (SmartScreen / chmod +x)",
    );
  });

  check("sweep-127: status bar renders the update status once", () => {
    const bar = read("src/components/status-bar.tsx");
    strictEqual(occurrences(bar, "{updateStatus}"), 0, "the pre-existing visible span is deleted");
    strictEqual(
      occurrences(bar, '{updateStatus ?? ""}'),
      1,
      "only the always-mounted live region renders it",
    );
  });

  check("sweep-127: duplicating a figure panel stays in the figure", () => {
    const figure = read("src/views/figures/figure-view.tsx");
    const start = figure.indexOf("const duplicatePanel");
    const end = figure.indexOf("// Linked panels", start);
    ok(start >= 0 && end > start, "duplicatePanel is present");
    const body = figure.slice(start, end);
    const insertAt = body.indexOf("insertPanel({ ...panel, graphId: copyId");
    const reactivateAt = body.indexOf("setActiveNode(node.id)");
    ok(insertAt >= 0, "the copy is inserted as a panel");
    ok(
      reactivateAt > insertAt,
      "the figure is re-activated after duplicateNode activated the graph copy",
    );
  });

  check("sweep-127: tips state the autosave delay once", () => {
    const menus = read("src/menus.ts");
    strictEqual(
      occurrences(menus, "10 seconds after you stop editing"),
      1,
      "the truncated duplicate autosave sentence is deleted",
    );
  });
}
