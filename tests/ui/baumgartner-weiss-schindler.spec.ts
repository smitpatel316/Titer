import { expect, test } from "./fixtures";
test("BaumgartnerWeissSchindlerPanel computes B & p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/baumgartner-weiss-schindler.html");
  await expect(page.getByTestId("bws-output")).toContainText("B=", { timeout: 25_000 });
  await page.getByTestId("bws-input").fill("1 2 3\n4 5 6");
  await expect(page.getByTestId("bws-error")).toBeVisible();
  await page.getByTestId("bws-input").fill("1.2 1.8 2.1 2.4 2.9 3.1\n3.5 4.0 4.4 4.9 5.2 5.8");
  await expect(page.getByTestId("bws-output")).toContainText("p=");
  await page.getByTestId("bws-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("BWS Rank Test Metric,Value,Note");
});
