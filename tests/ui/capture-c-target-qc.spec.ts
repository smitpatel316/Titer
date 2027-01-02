import { expect, test } from "./fixtures";

test("CaptureCTargetQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/capture-c-target-qc.html");
  await expect(page.getByTestId("cc-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("cc-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("cc-tab-cc-ontarget-qc").click();
  await expect(page.getByTestId("cc-output")).toContainText("45.0%");
  await page.getByTestId("cc-tab-cc-dup-qc").click();
  await expect(page.getByTestId("cc-output")).toContainText("PASS");
  await page.getByLabel("PCR duplication (%)").fill("150");
  await expect(page.getByTestId("cc-error")).toBeVisible();
});
