import { expect, test } from "./fixtures";
test("McnemarStuartMaxwellPanel computes Q/W, validates matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/mcnemar-stuart-maxwell.html");
  await expect(page.getByTestId("sm-output")).toContainText("Q:", { timeout: 25_000 });
  await page.getByTestId("sm-input").fill("5,0\n0,5");
  await expect(page.getByTestId("sm-error")).toBeVisible();
  await page.getByTestId("sm-input").fill("20,5,1\n2,18,4\n0,3,22");
  await page.getByTestId("sm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test,Statistic,p-value,Detail");
});
