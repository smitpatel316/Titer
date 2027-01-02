import { expect, test } from "./fixtures";

test("TafenoquinePkDosingDialog switches tabs, validates G6PD >=70%, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tafenoquine-pk-dosing.html");
  await expect(page.getByTestId("tq-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("tq-output")).toContainText("300mg");
  await page.getByTestId("tq-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByTestId("tq-tab-tq-prophylaxis").click();
  await expect(page.getByTestId("tq-output")).toContainText("100mg Tabs=16");
  await page.getByTestId("tq-tab-tq-g6pd-gate").click();
  await page.getByLabel("Quantitative G6PD activity (%)").fill("60");
  await expect(page.getByTestId("tq-output")).toContainText("CONTRAINDICATED");
  await page.getByLabel("Quantitative G6PD activity (%)").fill("250");
  await expect(page.getByTestId("tq-error")).toBeVisible();
});
