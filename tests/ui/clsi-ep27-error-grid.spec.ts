import { expect, test } from "./fixtures";
test("ClsiEp27ErrorGridPanel classifies Zones A-E & ISO, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep27-error-grid.html");
  await expect(page.getByTestId("ep27-output")).toContainText("ZoneA=100%", { timeout: 25_000 });
  await page.getByTestId("ep27-input").fill("100 100\n200 200");
  await expect(page.getByTestId("ep27-error")).toBeVisible();
  await page.getByTestId("ep27-input").fill("65 62\n95 102\n140 135\n210 225\n300 280");
  await expect(page.getByTestId("ep27-output")).toContainText("ISO=100%");
  await page.getByTestId("ep27-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP27 Error Grid Zone,Count,Percent");
});
