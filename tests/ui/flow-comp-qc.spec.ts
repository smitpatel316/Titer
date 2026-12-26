import { expect, test } from "./fixtures";

test("FlowCompDialog flags severe spectral overlap warning and applies valid matrix", async ({ page }) => {
  await page.goto("/tests/ui/flow-comp-qc.html");
  await expect(page.getByRole("heading", { name: "Compensation Matrix & Spillover QC" })).toBeVisible();
  const cell = page.getByLabel("FITC into PE");
  await cell.fill("0.92");
  await expect(page.getByText(/Severe spectral overlap/)).toBeVisible();
  await cell.fill("0.18");
  await expect(page.getByText(/Severe spectral overlap/)).toHaveCount(0);
  await page.getByRole("button", { name: "Apply Compensation" }).click();
  await expect(page.locator("#applied")).toHaveText("true");
});
