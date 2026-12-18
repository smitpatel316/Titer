// Lane D (plane17) — adversarial round 3 after the ui/dialogs cluster
// exhausted (F1–F6 in open #263, G1–G5 in open #277, claimed there, not
// duplicated here). Standalone: node --import tsx tests/plane17/d.ts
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

type ImportSheetKeyAction = (e: {
  key: string;
  isComposing: boolean;
  defaultPrevented: boolean;
  targetIsButton: boolean;
  targetIsField: boolean;
}) => string | null;
type FirstLive = (
  candidates: readonly (Element | null)[],
  isLive: (el: Element) => boolean,
) => Element | null;

const importSheetKeyAction = await loadHelper<ImportSheetKeyAction>(
  "../../src/views/tables/import-dialog",
  "importSheetKeyAction",
  () => "cancel",
);
const firstLiveFocusTarget = await loadHelper<FirstLive>(
  "../../src/ui/dialog",
  "firstLiveFocusTarget",
  () => null,
);

const ev = (over: Partial<Parameters<ImportSheetKeyAction>[0]>): Parameters<ImportSheetKeyAction>[0] => ({
  key: "Escape",
  isComposing: false,
  defaultPrevented: false,
  targetIsButton: false,
  targetIsField: false,
  ...over,
});

// ── Controls (pass on base and head) ──────────────────────────────────
{
  check(
    "C recovery keys: Escape keeps, Return restores off-button only",
    recoverySheetKeyAction("Escape", false) === "keep" &&
      recoverySheetKeyAction("Enter", false) === "restore" &&
      recoverySheetKeyAction("Enter", true) === null,
  );
  const grid = src("src/views/tables/grid.tsx");
  check(
    "C grid handler Escape already refuses consumed keys (Low#126 fixed on main)",
    grid.includes('e.key === "Escape" && pasteOffer && !e.defaultPrevented'),
  );
  const cnid = src("src/components/convert-nested-import-dialog.tsx");
  check(
    "C convert-nested-import sheet has no text field (IME scope premise)",
    !cnid.includes("<Input") && !cnid.includes("<textarea"),
  );
  const guide = src("src/components/startup-guide-dialog.tsx");
  check(
    "C startup guide ignores keys typed into fields (premise)",
    guide.includes("target instanceof HTMLInputElement"),
  );
  const dialog = src("src/ui/dialog.tsx");
  check(
    "C shared Dialog already caps height and scrolls (premise)",
    dialog.includes("max-h-[calc(100dvh_-_2rem)]") && dialog.includes("overflow-y-auto"),
  );
  const imp = src("src/views/tables/import-dialog.tsx");
  check(
    "C import sheet has text inputs an IME can compose in (H1 premise)",
    imp.includes('aria-label="Missing-value marker"'),
  );
}

// ── H1: Import sheet — IME-composing or already-consumed keys are not its ──
{
  check(
    "H1 composing Escape does not cancel the import sheet",
    importSheetKeyAction(ev({ isComposing: true })) === null,
  );
  check(
    "H1 composing Enter in a field does not confirm the import",
    importSheetKeyAction(ev({ key: "Enter", isComposing: true, targetIsField: true })) === null,
  );
  check(
    "H1 defaultPrevented Escape is another control's, not the sheet's",
    importSheetKeyAction(ev({ defaultPrevented: true })) === null,
  );
  check("H1 plain Escape cancels", importSheetKeyAction(ev({})) === "cancel");
  check(
    "H1 plain Enter off button/field confirms",
    importSheetKeyAction(ev({ key: "Enter" })) === "confirm",
  );
  check(
    "H1 Enter on a button or field is theirs, not confirm",
    importSheetKeyAction(ev({ key: "Enter", targetIsButton: true })) === null &&
      importSheetKeyAction(ev({ key: "Enter", targetIsField: true })) === null,
  );
  const imp = src("src/views/tables/import-dialog.tsx");
  check(
    "H1 sheet handler decides through importSheetKeyAction with isComposing",
    imp.includes("importSheetKeyAction({") && imp.includes("isComposing: e.isComposing"),
  );
}

// ── H2: Focus-return target must be live (connected, not in a closed dialog) ──
{
  const live = { id: "live" } as unknown as Element;
  const dead = { id: "dead" } as unknown as Element;
  const isLive = (el: Element) => el === live;
  check(
    "H2 first live candidate wins over a dead one",
    firstLiveFocusTarget([dead, live], isLive) === live,
  );
  check(
    "H2 null candidates are skipped; all-dead yields null",
    firstLiveFocusTarget([null, dead], isLive) === null &&
      firstLiveFocusTarget([live], isLive) === live,
  );
  const dialog = src("src/ui/dialog.tsx");
  check(
    "H2 liveness requires connection and an open dialog ancestor",
    dialog.includes("export function isLiveFocusCandidate") &&
      dialog.includes("el.isConnected") &&
      dialog.includes('(dialog as HTMLDialogElement).open'),
  );
  check(
    "H2 returnFocusTarget walks lastFocus then lastOutsideFocus for a live one",
    dialog.includes("firstLiveFocusTarget([lastFocus, lastOutsideFocus], isLiveFocusCandidate)"),
  );
  check(
    "H2 tracker treats role=dialog sheet panels as inside, not outside",
    dialog.includes("el.closest('[role=\"dialog\"]')") &&
      dialog.includes("if (!insideDialog(t)) lastOutsideFocus = t;") &&
      dialog.includes("if (!insideDialog(control)) lastOutsideFocus = control;"),
  );
}

// ── H3: Paste Special window Escape must defer to a native dialog over the grid ──
{
  const grid = src("src/views/tables/grid.tsx");
  check(
    "H3 pasteOffer Escape listener guards defaultPrevented and dialog[open]",
    grid.includes('e.key !== "Escape" || e.defaultPrevented || e.isComposing || e.keyCode === 229 || document.querySelector("dialog[open]")'),
  );
}

console.log(`\n${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
