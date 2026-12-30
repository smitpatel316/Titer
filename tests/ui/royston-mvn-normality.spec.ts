import { expect, test } from "./fixtures";
test("RoystonMvnNormalityPanel computes H/p, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/royston-mvn-normality.html");
  await expect(page.getByTestId("roy-output")).toContainText("H=", { timeout: 25_000 });
  await page.getByTestId("roy-input").fill("bad");
  await expect(page.getByTestId("roy-error")).toBeVisible();
  await page.getByTestId("roy-input").fill("1.2 2.1\n1.5 2.4\n1.8 2.9\n2.1 3.0\n2.4 3.5\n1.9 2.7\n2.6 3.8\n1.4 2.0");
  await expect(page.getByTestId("roy-output")).toContainText("p=");
  await page.getByTestId("roy-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Royston MVN Metric,Value,Notes");
});
