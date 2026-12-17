// Lane D (plane16) — adversarial lifecycle hunt after the #216 ui/a11y/
// dialogs/keyboard cluster exhausted (46 accounted by #232/#241/#248).
// Standalone: node --import tsx tests/plane16/d.ts
// Behavioural pins (pure predicates) pass on both base and head as
// controls; every FIX pin fails on base (63e5e290) and passes on head.
// React/DOM items are pinned by source contract, the plane13/d pattern.
import { readFileSync } from "node:fs";
import { recoverySheetKeyAction } from "../../src/components/backup-recovery-dialog";
import { filterSelectorOptions } from "../../src/components/universal-modal";
import { zoomInStep, zoomOutStep, ZOOM_LIMITS } from "../../src/store/use-zoom";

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

// ── Controls (pass on base and head) ──────────────────────────────────
{
  check("C recovery keys: Escape keeps, Return restores off-button only",
    recoverySheetKeyAction("Escape", false) === "keep" &&
    recoverySheetKeyAction("Enter", false) === "restore" &&
    recoverySheetKeyAction("Enter", true) === null);
  check("C filter keeps case-insensitive substring matches",
    filterSelectorOptions([{ value: "a", label: "Alpha" }, { value: "b", label: "Beta" }], "ALP").map((o) => o.value).join() === "a");
  check("C zoom steps: below-floor out-step returns floor, at-cap in-step returns cap",
    zoomOutStep(0.1) === ZOOM_LIMITS.min && zoomInStep(ZOOM_LIMITS.max) === ZOOM_LIMITS.max);
  const convert = src("src/components/convert-to-nested-dialog.tsx");
  check("C sibling sheet already guards dialog[open] (premise)",
    convert.includes('document.querySelector("dialog[open]")'));
  const exportAll = src("src/components/export-all-dialog.tsx");
  check("C Export All already refuses dismiss while busy (premise)",
    exportAll.includes("onClose={progress ? undefined : closeSelector}"));
  const consent = src("src/components/feedback-consent-dialog.tsx");
  const consentDialog = consent.slice(consent.indexOf("<Dialog"), consent.indexOf("<Dialog") + 300);
  check("C feedback consent already omits onClose (premise)", !consentDialog.includes("onClose"));
}

// ── FIX 1: hand-rolled sheets defer to an over-open native dialog ─────
{
  const backup = src("src/components/backup-recovery-dialog.tsx");
  check("F1 backup sheet keydown guards dialog[open]",
    /const onKeyDown = \(e: KeyboardEvent\) => \{\s*\/\/ A native modal dialog[\s\S]{0,300}querySelector\("dialog\[open\]"\)\) return;/.test(backup));
  const imp = src("src/views/tables/import-dialog.tsx");
  check("F1 import sheet keydown guards dialog[open]",
    /const onKeyDown = \(e: KeyboardEvent\) => \{\s*\/\/ A native modal dialog[\s\S]{0,300}querySelector\("dialog\[open\]"\)\) return;/.test(imp));
  check("F1 import sheet Tab pulls escaped focus back into the panel",
    imp.includes("!focusable.includes(document.activeElement as HTMLElement)"));
}

// ── FIX 2: Escape cannot close a dialog over an in-flight IPC ─────────
{
  const gated = (path: string) =>
    src(path).includes("onClose={busy ? undefined :");
  check("F2 send-feedback refuses dismiss while sending", gated("src/components/send-feedback-dialog.tsx"));
  check("F2 crash-report refuses dismiss while flushing", gated("src/components/crash-report-dialog.tsx"));
  check("F2 ai-connections refuses dismiss while busy", gated("src/components/ai-connections-dialog.tsx"));
  check("F2 marketplace refuses dismiss while busy", gated("src/components/marketplace-dialog.tsx"));
}

// ── FIX 3: picker hover highlights without stealing keyboard focus ────
{
  const modal = src("src/components/universal-modal.tsx");
  check("F3 row hover no longer focuses on mousemove",
    !/onMouseMove=\{[^}]*\.focus\(\)/.test(modal));
  check("F3 row hover sets the shown detail on real pointer movement (sweep133)",
    modal.includes("if (e.movementX !== 0 || e.movementY !== 0) setShown(opt.value)"));
  check("F3 row hover paints the focus highlight",
    modal.includes("hover:bg-accent hover:text-on-accent"));
  check("F3 filter input and ArrowDown handoff kept (control)",
    modal.includes('querySelector<HTMLButtonElement>("ul button")'));
}

// ── FIX 4: figure zoom-out at the floor is a no-op, not a reset ───────
{
  const view = src("src/views/figures/figure-view.tsx");
  const handler = view.split("onKeyDown={(e) => {")[1]?.slice(0, 1100) ?? "";
  check("F4 zoom-out branch stands alone (no fallthrough to reset)",
    handler.includes('else if (action === "out") {') &&
      handler.includes("zoomRef.current > ZOOM_LIMITS.min"));
  check("F4 only the reset key returns to the fit",
    /else setExplicitZoom\(null\)/.test(handler) &&
      !/action === "out" && zoomRef\.current > ZOOM_LIMITS\.min\)\s*\n\s*setExplicitZoom\(zoomOutStep[^;]*;\s*\n\s*else/.test(handler));
  check("F4 zoom-in branch unchanged (control)",
    handler.includes('action === "in"') && handler.includes("zoomInStep(zoomRef.current)"));
}

// ── FIX 5: a rejected close question holds the window open ────────────
{
  const native = src("src/native.ts");
  const start = native.indexOf("export function onCloseRequested");
  const block = native.slice(start, native.indexOf("/** The accent color", start));
  check("F5 canClose rejection maps to not-allowed (fail closed)",
    /let allowed = false;[\s\S]{0,200}allowed = await canClose\(\);[\s\S]{0,120}catch \{\s*allowed = false;/.test(block));
  check("F5 unguarded await canClose is gone",
    !block.includes("if (await canClose())"));
}

// ── FIX 6: fallback menu dismissal + viewport at any focus / size ─────
{
  const native = src("src/native.ts");
  const start = native.indexOf("function openFallbackMenu");
  const block = native.slice(start, native.indexOf("/** The fallback menu bar", start));
  const closer = native.slice(native.indexOf("function closeFallback"), native.indexOf("/** The fallback popup", native.indexOf("function closeFallback")));
  check("F6 Escape closes from document capture (focus outside menu)",
    block.includes('document.addEventListener("keydown", onKeys, true)') &&
      block.includes('closeFallback(true)'));
  check("F6 menu keys defer to an over-open native dialog",
    block.includes('document.querySelector("dialog[open]")'));
  check("F6 resize re-clamps the fixed menu into the viewport",
    block.includes('window.addEventListener("resize", onResize)') &&
      block.includes("clampIntoViewport"));
  check("F6 container is focusable and takes focus with no enabled item",
    block.includes("el.tabIndex = -1") && block.includes("else el.focus()"));
  check("F6 close removes the document + resize listeners",
    closer.includes('document.removeEventListener("keydown", menu.onKeys, true)') &&
      closer.includes('window.removeEventListener("resize", menu.onResize)'));
}

console.log(`\nplane16/d: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
