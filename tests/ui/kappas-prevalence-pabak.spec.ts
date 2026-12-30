import { expect, test } from "./fixtures";
test("KappasPrevalencePabakPanel computes PABAK/PI/BI, validates counts, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/kappas-prevalence-pabak.html");
  await expect(page.getByTestId("pabak-output")).toContainText("PABAK=", { timeout: 25_000 });
  await page.getByTestId("pabak-a").fill("-1");
  await expect(page.getByTestId("pabak-error")).toBeVisible();
  await page.getByTestId("pabak-a").fill("85");
  await page.getByTestId("pabak-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,95% CI / Context");
});
