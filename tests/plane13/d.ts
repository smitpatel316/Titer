// Lane D (plane13) — CodeRabbit Low burn-down, ui/a11y/dialogs/keyboard cluster.
// Standalone: node --import tsx tests/plane13/d.ts
// Behavioural pins (pure predicates / counters) fail on base (6458ce43) and
// pass on head; React/DOM items are pinned by source contract, the pattern
// plane12/e.ts uses for those surfaces. Controls pass on both.
import { readFileSync } from "node:fs";
import { isTextEditingTarget, shouldToggleTerminal } from "../../src/lib/terminal-shortcut";
import { exportShapeCount, VECTOR_EXPORT_SHAPE_CAP } from "../../src/views/graphs/plot-helpers";
import { zoomOutStep, ZOOM_LIMITS } from "../../src/store/use-zoom";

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
const fakeInput = (idle: boolean) => ({
  tagName: "INPUT",
  isContentEditable: false,
  hasAttribute: (n: string) => idle && n === "data-grid-idle",
  closest: () => null,
});

// ── Low#135: terminal toggle from an idle (non-editing) grid cell ──
{
  check(
    "L135 Ctrl+` toggles from data-grid-idle input",
    shouldToggleTerminal({ key: "`", ctrlKey: true, target: fakeInput(true) }) === true,
  );
  check(
    "L135 Cmd+` toggles from data-grid-idle input",
    shouldToggleTerminal({ key: "`", metaKey: true, target: fakeInput(true) }) === true,
  );
  check("L135 ordinary INPUT still protected", shouldToggleTerminal({ key: "`", ctrlKey: true, target: fakeInput(false) }) === false);
  check("L135 idle input is not text-editing", isTextEditingTarget(fakeInput(true)) === false);
  check("L135 ordinary input is text-editing (control)", isTextEditingTarget(fakeInput(false)) === true);
}

// ── Low#162: preferences describes the same-day small check truthfully ──
{
  const prefs = src("src/components/preferences-dialog.tsx");
  check(
    "L162 prefs no longer ties the small check to an outstanding offer",
    !prefs.includes("while an update offer is outstanding"),
  );
  check(
    "L162 prefs admits a small check on later same-day launches",
    prefs.includes("launches later the same day"),
  );
  const updates = src("src/updates.ts");
  check(
    "L162 up-to-date check records OFFERED_KEY (premise, control)",
    updates.includes("Up to date: the manifest's latest is the version this install") &&
      updates.includes("noteOfferedVersion?.(latestManifestVersion(manifest, deps.isMacOs(), platform))"),
  );
}

// ── Low#148: Titer Tips quit claim matches the quit loop ──
{
  const menus = src("src/menus.ts");
  check(
    "L148 tip no longer claims quit autosaves every cloud project",
    !menus.includes("cloud location. Untitled work is never autosaved"),
  );
  check(
    "L148 tip names the background-cloud-tab quit prompt",
    menus.includes("background tab that lives only in the cloud prompts first"),
  );
}

// ── Low#274: keyboard zoom-out honours the minimum like the button ──
{
  check(
    "L274 hazard premise: zoomOutStep below the floor returns the floor (control)",
    zoomOutStep(0.1) === ZOOM_LIMITS.min,
    String(zoomOutStep(0.1)),
  );
  const view = src("src/views/figures/figure-view.tsx");
  const handler = view.split("onKeyDown={(e) => {")[1]?.slice(0, 900) ?? "";
  check(
    "L274 keyboard zoom-out branch applies the minimum guard",
    handler.includes('action === "out"') &&
      /zoomRef\.current > ZOOM_LIMITS\.min/.test(handler) &&
      handler.indexOf("ZOOM_LIMITS.min") < handler.indexOf("zoomOutStep"),
    handler.slice(0, 200),
  );
  check("L274 zoom-in branch unchanged (control)", handler.includes('action === "in"') && handler.includes("zoomInStep(zoomRef.current)"));
}

// ── Low#168: figure vector cap counts shapes across all panels ──
{
  const pts = (n: number) => ({ type: "scatter", mode: "markers", x: Array(n).fill(1), y: Array(n).fill(2) });
  check(
    "L168 two under-cap panels sum over the cap (premise, control)",
    exportShapeCount([pts(30_000)]) <= VECTOR_EXPORT_SHAPE_CAP &&
      exportShapeCount([pts(30_000), pts(30_000)]) > VECTOR_EXPORT_SHAPE_CAP,
  );
  const figExp = src("src/views/figures/figure-export.ts");
  const svgStart = figExp.indexOf("async function renderFigureSvgInner");
  const svgInner = figExp.slice(svgStart, figExp.indexOf("async function renderFigurePdf", svgStart));
  check(
    "L168 composed SVG path refuses on the combined shape total",
    svgInner.includes("totalShapes") &&
      /throw new VectorExportError\(vectorExportTooLarge\(totalShapes, "SVG"\)\)/.test(svgInner),
  );
  check(
    "L168 PDF path keeps the VectorExportError raster fallback (control)",
    figExp.includes("if (!(err instanceof VectorExportError)) throw err;"),
  );
}

// ── Low#131: dialog lifecycle survives StrictMode effect replay ──
{
  const dialog = src("src/ui/dialog.tsx");
  check(
    "L131 replay recaptures the invoker when the native dialog stayed open",
    /if \(open && dialog\.open && !isOpenRef\.current\)[\s\S]{0,400}lastOutsideFocus/.test(dialog),
  );
  check(
    "L131 unmount-while-open restore kept (control)",
    dialog.includes("if (isOpenRef.current && invoker instanceof HTMLElement && invoker.isConnected) invoker.focus()"),
  );
}

// ── Low#136/#137: focusable splitters expose value and consume orthogonal arrows ──
{
  const layout = src("src/ui/layout.tsx");
  const sep = layout.split('role="separator"')[1]?.slice(0, 1400) ?? "";
  check(
    "L136 sidebar/inspector splitter exposes aria-valuenow with bounds",
    sep.includes("aria-valuenow=") && sep.includes("aria-valuemin=") && sep.includes("aria-valuemax="),
  );
  check(
    "L137 vertical splitter consumes ArrowUp/ArrowDown without resizing",
    sep.includes('"ArrowUp"') && sep.includes('"ArrowDown"') && /preventDefault\(\)/.test(sep),
  );
  const term = src("src/components/terminal-panel.tsx");
  const tsep = term.split('role="separator"')[1]?.slice(0, 1200) ?? "";
  check(
    "L136 terminal splitter exposes aria-valuenow with bounds",
    tsep.includes("aria-valuenow={height}") && tsep.includes("aria-valuemin={MIN_HEIGHT}") && tsep.includes("aria-valuemax={MAX_HEIGHT}"),
  );
  check(
    "L137 horizontal splitter consumes ArrowLeft/ArrowRight without resizing",
    tsep.includes('"ArrowLeft"') && tsep.includes('"ArrowRight"'),
  );
}

console.log(`\nplane13/d: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
