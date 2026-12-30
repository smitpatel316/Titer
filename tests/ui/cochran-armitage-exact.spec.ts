import { expect, test } from "./fixtures";
test("CochranArmitageExactPanel computes Z/p, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cochran-armitage-exact.html");
  await expect(page.getByTestId("ca-output")).toContainText("Z=", { timeout: 25_000 });
  await page.getByTestId("ca-input").fill("bad");
  await expect(page.getByTestId("ca-error")).toBeVisible();
  await page.getByTestId("ca-input").fill("0 5 45\n1 12 38\n2 22 28\n3 30 20");
  await expect(page.getByTestId("ca-output")).toContainText("p=");
  await page.getByTestId("ca-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cochran-Armitage Trend,Value,Notes");
});
