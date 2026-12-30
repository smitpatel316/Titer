import { expect, test } from "./fixtures";
test("ClsiEp24CutoffUtilityPanel computes sens/spec/J, validates counts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep24-cutoff-utility.html");
  await expect(page.getByTestId("ep24-output")).toContainText("J=0.800", { timeout: 25_000 });
  await page.getByTestId("ep24-tp").fill("-1");
  await expect(page.getByTestId("ep24-error")).toBeVisible();
  await page.getByTestId("ep24-tp").fill("90");
  await expect(page.getByTestId("ep24-output")).toContainText("Sens=90.0%");
  await page.getByTestId("ep24-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("EP24 Cutoff Metric,Value,Note");
});
