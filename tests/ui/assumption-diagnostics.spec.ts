import { expect, test } from "./fixtures";

test("AssumptionDiagnosticsPanel recommends pooled parametric and flags heavy skew", async ({ page }) => {
  await page.goto("/tests/ui/assumption-diagnostics.html");
  await expect(page.getByTestId("ad-badge")).toHaveText("Parametric (Pooled)", { timeout: 25_000 });
  await expect(page.getByTestId("ad-bf-p")).toContainText(/\d/);

  await page.getByTestId("ad-group-a").fill("1, 1, 1, 1, 1, 1, 2, 2, 2, 50");
  await expect(page.getByTestId("ad-badge")).toHaveText("Nonparametric");
});
