// Plane 31 (simulated/local E2E): the Convert dialog's import summary
// panel renders the transferred/regenerated/dropped buckets with counts
// and warnings. The fixture mounts the real panel component with
// fixture buckets (no conversion runs); bucket derivation itself is
// pinned in tests/plane31/loss-report-batch.ts.
import { expect, test } from "./fixtures";

test("ImportLossSummaryPanel shows headline, bucket counts, items and warnings", async ({ page }) => {
  await page.goto("/tests/ui/import-loss-summary.html");

  const prism = page.getByTestId("prism-import-summary");
  await expect(prism.getByText("Import summary: 1 transferred · 0 regenerated · 2 dropped.")).toBeVisible();
  await expect(prism.getByRole("heading", { name: "Transferred (1)" })).toBeVisible();
  await expect(prism.getByText("table “Measured values”")).toBeVisible();
  await expect(prism.getByRole("heading", { name: "Dropped (2)" })).toBeVisible();
  await expect(prism.getByText(/graph “graph sheet A0000099” not transferred/)).toBeVisible();
  await expect(prism.getByRole("heading", { name: "Warnings (1)" })).toBeVisible();
  await expect(prism.getByText(/Warning: “data\/x\.csv” isn't valid JSON/)).toBeVisible();
  // Empty regenerated bucket renders no section (headline still counts it).
  await expect(prism.getByRole("heading", { name: /^Regenerated/ })).toHaveCount(0);

  const pzfx = page.getByTestId("pzfx-write-summary");
  await expect(pzfx.getByText("Import summary: 2 transferred · 0 regenerated · 1 dropped.")).toBeVisible();
  await expect(pzfx.getByRole("heading", { name: "Transferred (2)" })).toBeVisible();
  await expect(pzfx.getByText("analysis “ANOVA” not written — a .pzfx file never contains analyses")).toBeVisible();
  await expect(pzfx.getByRole("heading", { name: /^Warnings/ })).toHaveCount(0);
});
