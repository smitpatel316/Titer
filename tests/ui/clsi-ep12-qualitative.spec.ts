import { expect, test } from "./fixtures";
test("ClsiEp12QualitativePanel computes PPA/NPA/kappa, validates counts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep12-qualitative.html");
  await expect(page.getByTestId("ep12-output")).toContainText("PPA=", { timeout: 25_000 });
  await page.getByTestId("ep12-tp").fill("-1");
  await expect(page.getByTestId("ep12-error")).toBeVisible();
  await page.getByTestId("ep12-tp").fill("48");
  await page.getByTestId("ep12-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,95% Wilson CI / p");
});