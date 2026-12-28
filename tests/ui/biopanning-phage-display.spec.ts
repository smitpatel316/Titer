import { expect, test } from "./fixtures";
test("BiopanningPhageDisplayDialog switches tabs, validates diversity, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/biopanning-phage-display.html");
  await expect(page.getByTestId("phd-output")).toContainText("Cov=", { timeout: 25_000 });
  await page.getByTestId("phd-div").fill("-5");
  await expect(page.getByTestId("phd-error")).toBeVisible();
  await page.getByTestId("phd-tab-panning-enrichment").click();
  await expect(page.getByTestId("phd-output")).toContainText("Enrich=");
  await page.getByTestId("phd-tab-phage-a269-virions").click();
  await expect(page.getByTestId("phd-output")).toContainText("vir/mL");
  await page.getByTestId("phd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Quantification,Value");
});