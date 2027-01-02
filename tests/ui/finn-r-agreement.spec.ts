import { expect, test } from "./fixtures";

test("FinnRAgreementPanel computes r_F, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/finn-r-agreement.html");
  await expect(page.getByTestId("finn-r-agreement-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("finn-output")).toContainText("r_F=");
  await page.getByTestId("finn-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Discrete scale points").fill("1");
  await expect(page.getByTestId("finn-error")).toBeVisible();
});
