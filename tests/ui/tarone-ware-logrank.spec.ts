import { expect, test } from "./fixtures";
test("TaroneWareLogrankPanel computes chi2/p, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tarone-ware-logrank.html");
  await expect(page.getByTestId("tw-output")).toContainText("χ²=", { timeout: 25_000 });
  await page.getByTestId("tw-input").fill("bad row");
  await expect(page.getByTestId("tw-error")).toBeVisible();
  await page.getByTestId("tw-input").fill("2 1 0\n4 1 0\n5 1 0\n6 0 0\n8 1 1\n10 1 1\n12 0 1\n14 1 1");
  await expect(page.getByTestId("tw-output")).toContainText("p=");
  await page.getByTestId("tw-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Tarone-Ware Metric,Value,Notes");
});
