// Lane D (plane16b) — adversarial round 2 after the round-16 cluster
// exhausted (F1–F6 in open #263, claimed there, not duplicated here).
// Standalone: node --import tsx tests/plane16b/d.ts
// Behavioural pins (pure helpers) fail on base (31fd7ca8) and pass on
// head; React/DOM wiring is pinned by source contract, the plane13/d
// pattern. Helpers added by this lane are loaded defensively so the
// base run fails assertions instead of dying at import. Controls
// pass on both base and head.
import { readFileSync } from "node:fs";
import { recoverySheetKeyAction } from "../../src/components/backup-recovery-dialog";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

async function loadHelper<T>(path: string, name: string, fallback: T): Promise<T> {
  try {
    const mod = (await import(path)) as Record<string, unknown>;
    return typeof mod[name] === "function" ? (mod[name] as T) : fallback;
  } catch {
    return fallback;
  }
}

type FirstConnected = (candidates: readonly (Element | null)[], connected: (el: Element) => boolean) => Element | null;
type KeyAction = (e: { key: string; isComposing: boolean; targetIsButton: boolean }) => string | null;
type RemovalIndex = (sets: readonly { name: string }[], name: string) => number;

const firstConnected = await loadHelper<FirstConnected>("../../src/ui/dialog", "firstConnected", () => null);
const convertSheetKeyAction = await loadHelper<KeyAction>(
  "../../src/components/convert-to-nested-dialog",
  "convertSheetKeyAction",
  () => "convert",
);
const removalIndexForName = await loadHelper<RemovalIndex>(
  "../../src/components/dataset-manager-dialog",
  "removalIndexForName",
  () => -2,
);

// ── Controls (pass on base and head) ──────────────────────────────────
{
  check("C recovery keys: Escape keeps, Return restores off-button only",
    recoverySheetKeyAction("Escape", false) === "keep" &&
    recoverySheetKeyAction("Enter", false) === "restore" &&
    recoverySheetKeyAction("Enter", true) === null);
  const dialog = src("src/ui/dialog.tsx");
  check("C shared Dialog already caps height and scrolls (premise)",
    dialog.includes("max-h-[calc(100dvh_-_2rem)]") && dialog.includes("overflow-y-auto"));
  const exportAll = src("src/components/export-all-dialog.tsx");
  check("C Export All already refuses dismiss while busy (premise)",
    exportAll.includes("onClose={progress ? undefined : closeSelector}"));
  const imp = src("src/views/tables/import-dialog.tsx");
  check("C import sheet already caps height with an inner scroll (premise)",
    imp.includes("max-h-[85vh]") && imp.includes("overflow-auto"));
  const nestedImport = src("src/components/convert-nested-import-dialog.tsx");
  check("C convert-nested-import sheet has no text field (IME scope premise)",
    !nestedImport.includes("<Input"));
  const manager = src("src/components/dataset-manager-dialog.tsx");
  check("C dataset removal awaits a confirm before applying (premise)",
    manager.includes("await confirmDelete"));
  const guide = src("src/components/startup-guide-dialog.tsx");
  check("C startup guide ignores keys from fields (premise)",
    guide.includes("target instanceof HTMLInputElement"));
}

// ── G1: Converter cannot be Esc-dismissed mid-conversion ─────────────
{
  const converter = src("src/components/converter-dialog.tsx");
  check("G1 converter refuses dismiss while progress is showing",
    converter.includes("onClose={progress || busy ? undefined : closeSelector}"));
  check("G1 converter no longer dismisses unconditionally",
    !converter.includes("onClose={closeSelector}"));
  check("G1 progress covers both conversion paths (premise)",
    converter.includes("Reading tables from") && converter.includes("Writing ${project.rootOrder.length}"));
}

// ── G2: dataset removal is single-flight and applies fresh ───────────
{
  check("G2 removalIndexForName finds by name, -1 when gone",
    removalIndexForName([{ name: "A" }, { name: "B" }], "B") === 1 &&
    removalIndexForName([{ name: "A" }], "B") === -1);
  const manager = src("src/components/dataset-manager-dialog.tsx");
  check("G2 second remove() while confirming is refused",
    manager.includes("removingRef.current") && manager.includes("if (frozen || removingRef.current) return;"));
  check("G2 apply step re-locates the named set in the latest snapshot",
    manager.includes("removalIndexForSet(latest.sets, capturedSet)") &&
    manager.includes("removeDataSet(latest.data, capturedType, idx)"));
  check("G2 Remove button disabled while a removal is in flight",
    manager.includes("!sets[at] || removing"));
}

// ── G3: chained dialogs return focus to a connected invoker ──────────
{
  const dead = { isConnected: false } as unknown as Element;
  const live = { isConnected: true } as unknown as Element;
  const connected = (el: Element) => el.isConnected;
  check("G3 firstConnected skips a disconnected invoker",
    firstConnected([dead, live], connected) === live);
  check("G3 firstConnected returns null when none survive",
    firstConnected([dead], connected) === null &&
    firstConnected([null, live], connected) === live);
  const dialog = src("src/ui/dialog.tsx");
  // Round-20 Lane F (#306): capture routes through isLiveFocusCandidate
  // (disconnected + disabled + closed-dialog exclusion), applied
  // per-candidate by firstConnected — the behavioural rows above pin
  // the disconnected-skip itself.
  check("G3 invoker capture skips disconnected candidates",
    dialog.includes("firstConnected(") && dialog.includes("(el) => isLiveFocusCandidate(el)"));
}

// ── G4: hand-rolled sheets scroll instead of clipping at 200% zoom ───
{
  const sheets: [string, string][] = [
    ["src/components/convert-to-nested-dialog.tsx", "convert-to-nested"],
    ["src/components/convert-nested-import-dialog.tsx", "convert-nested-import"],
    ["src/components/startup-guide-dialog.tsx", "startup-guide"],
    ["src/components/backup-recovery-dialog.tsx", "backup-recovery"],
  ];
  for (const [path, label] of sheets) {
    const sheet = src(path);
    check(`G4 ${label} panel caps height and scrolls`,
      sheet.includes("max-h-[calc(100dvh_-_2rem)]") && sheet.includes("overflow-y-auto"));
  }
}

// ── G5: IME composition owns Enter/Escape in the convert sheet ───────
{
  check("G5 composing Enter does not convert, composing Escape does not close",
    convertSheetKeyAction({ key: "Enter", isComposing: true, targetIsButton: false }) === null &&
    convertSheetKeyAction({ key: "Escape", isComposing: true, targetIsButton: false }) === null);
  check("G5 plain Enter in a field converts, on a button does not",
    convertSheetKeyAction({ key: "Enter", isComposing: false, targetIsButton: false }) === "convert" &&
    convertSheetKeyAction({ key: "Enter", isComposing: false, targetIsButton: true }) === null);
  check("G5 plain Escape closes, other keys do nothing",
    convertSheetKeyAction({ key: "Escape", isComposing: false, targetIsButton: false }) === "close" &&
    convertSheetKeyAction({ key: "a", isComposing: false, targetIsButton: false }) === null);
  const sheet = src("src/components/convert-to-nested-dialog.tsx");
  check("G5 sheet handler feeds isComposing to the action",
    sheet.includes("isComposing: e.isComposing"));
}

console.log(`\nplane16b/d: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
