import { expect, test } from "./fixtures";
test("ProteaseCleavageTevDialog switches tabs, validates mass, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/protease-cleavage-tev.html");
  await expect(page.getByTestId("tev-output")).toContainText("TEV=", { timeout: 25_000 });
  await page.getByTestId("tev-mg").fill("-5");
  await expect(page.getByTestId("tev-error")).toBeVisible();
  await page.getByTestId("tev-tab-temp-time-scaling").click();
  await expect(page.getByTestId("tev-output")).toContainText("Time=");
  await page.getByTestId("tev-tab-cleaved-band-imac").click();
  await expect(page.getByTestId("tev-output")).toContainText("Target=");
  await page.getByTestId("tev-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Reverse IMAC Yield,Value");
});