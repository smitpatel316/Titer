import { expect, test } from "./fixtures";

test("JamesDemareeRwgPanel computes r_WG(J), validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/james-demaree-rwg.html");
  await expect(page.getByTestId("james-demaree-rwg-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("jrwg-output")).toContainText("r_WG(J)=");
  await page.getByTestId("jrwg-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Discrete scale points").fill("1");
  await expect(page.getByTestId("jrwg-error")).toBeVisible();
});
