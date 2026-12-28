import { expect, test } from "./fixtures";
test("ControlChartXbarRPanel computes limits, validates subgroups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/control-chart-xbar-r.html");
  await expect(page.getByTestId("xr-output")).toContainText("OOC=0", { timeout: 25_000 });
  await page.getByTestId("xr-input").fill("10,11\n10,11,12\n10,11");
  await expect(page.getByTestId("xr-error")).toBeVisible();
  await page.getByTestId("xr-input").fill("10,10.1,9.9\n10,10,10\n10,10.1,9.9\n15,15.1,14.9");
  await expect(page.getByTestId("xr-output")).toContainText("OOC=4");
  await page.getByTestId("xr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Subgroup / Limit,X̄,R / Note");
});