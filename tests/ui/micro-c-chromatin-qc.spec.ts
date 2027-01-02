import { expect, test } from "./fixtures";

test("MicroCChromatinQcDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/micro-c-chromatin-qc.html");
  await expect(page.getByTestId("mc-output")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("mc-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("mc-tab-mc-contact-qc").click();
  await expect(page.getByTestId("mc-output")).toContainText("50.0%");
  await page.getByTestId("mc-tab-mc-dinuc-qc").click();
  await expect(page.getByTestId("mc-output")).toContainText("PASS");
  await page.getByLabel("PCR duplicates (%)").fill("120");
  await expect(page.getByTestId("mc-error")).toBeVisible();
});
