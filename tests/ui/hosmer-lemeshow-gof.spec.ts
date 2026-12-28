import { expect, test } from "./fixtures";
test("HosmerLemeshowGofPanel computes HL chi2 & Brier, validates probs, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hosmer-lemeshow-gof.html");
  await expect(page.getByTestId("hl-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("hl-input").fill("0,1.2\n1,0.5");
  await expect(page.getByTestId("hl-error")).toBeVisible();
  await page.getByTestId("hl-input").fill("0,0.1\n0,0.2\n0,0.25\n0,0.3\n0,0.35\n1,0.5\n1,0.6\n1,0.7\n1,0.8\n1,0.9");
  await page.getByTestId("hl-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Bin / Metric,Obs / Value,Exp / Note");
});