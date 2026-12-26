import { expect, test } from "./fixtures";

test("HybridExportDialog recommends hybrid export, switches DPI, and composes SVG", async ({ page }) => {
  await page.goto("/tests/ui/hybrid-export-dialog.html");
  await expect(page.getByRole("heading", { name: "Hybrid Dense-Scatter SVG Export" })).toBeVisible();
  await expect(page.getByTestId("hybrid-export-badge")).toContainText("Hybrid recommended");
  await page.getByTestId("hybrid-export-dpi-300").check();
  await page.getByTestId("hybrid-export-compose").click();
  await expect(page.getByTestId("hybrid-export-result")).toContainText("300 DPI");
});

test("HybridExportDialog surfaces script injection error loudly", async ({ page }) => {
  await page.goto("/tests/ui/hybrid-export-dialog.html?mode=bad");
  await page.getByTestId("hybrid-export-compose").click();
  await expect(page.getByTestId("hybrid-export-error")).toContainText("script");
});
