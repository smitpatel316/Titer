// Plane 31 (simulated/local): mounts the real ImportLossSummaryPanel
// with fixture buckets — the component the Convert dialog's done panel
// renders. No file conversion runs here; the bucket builders are pinned
// in tests/plane31/loss-report-batch.ts.
import { createRoot } from "react-dom/client";
import { ImportLossSummaryPanel } from "../../src/components/import-loss-summary";
import type { LossBuckets } from "../../src/lib/import-loss-summary";
import "../../src/styles.css";

const prismImport: LossBuckets = {
  transferred: ["table “Measured values”"],
  regenerated: [],
  dropped: [
    "graph “graph sheet A0000099” not transferred — Prism stores graphs in an undocumented binary blob; re-create in Titer",
    "not transferred: One-way ANOVA (ONE_WAY_ANOVA — no input datasets in the archive)",
  ],
  warnings: [{ severity: "warning", message: "“data/x.csv” isn't valid JSON; it was left out." }],
};

const pzfxWrite: LossBuckets = {
  transferred: ["table “T”", "info sheet “I”"],
  regenerated: [],
  dropped: ["analysis “ANOVA” not written — a .pzfx file never contains analyses"],
  warnings: [],
};

function Harness() {
  return (
    <main>
      <div data-testid="prism-import-summary">
        <ImportLossSummaryPanel summary={prismImport} />
      </div>
      <div data-testid="pzfx-write-summary">
        <ImportLossSummaryPanel summary={pzfxWrite} />
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
