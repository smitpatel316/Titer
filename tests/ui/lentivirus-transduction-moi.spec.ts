import { expect, test } from "./fixtures";
test("LentivirusTransductionMoiDialog switches tabs, validates MOI, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/lentivirus-transduction-moi.html");
  await expect(page.getByTestId("lenti-output")).toContainText("Vol=", { timeout: 25_000 });
  await page.getByTestId("lenti-moi").fill("0");
  await expect(page.getByTestId("lenti-error")).toBeVisible();
  await page.getByTestId("lenti-tab-poisson-vcn-single").click();
  await expect(page.getByTestId("lenti-output")).toContainText("Single=");
  await page.getByTestId("lenti-tab-puromycin-kill-split").click();
  await expect(page.getByTestId("lenti-output")).toContainText("Stock=");
  await page.getByTestId("lenti-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Puromycin Selection Prep,Value");
});