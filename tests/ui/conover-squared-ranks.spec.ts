import { expect, test } from "./fixtures";
test("ConoverSquaredRanksPanel computes T & p, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/conover-squared-ranks.html");
  await expect(page.getByTestId("conover-output")).toContainText("T=", { timeout: 25_000 });
  await page.getByTestId("conover-input").fill("bad");
  await expect(page.getByTestId("conover-error")).toBeVisible();
  await page.getByTestId("conover-input").fill("10 10.1 9.9 10.2 9.8 10\n1 5 10 15 20 25");
  await expect(page.getByTestId("conover-output")).toContainText("p=");
  await page.getByTestId("conover-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Conover Squared-Ranks Metric,Value,Note");
});
