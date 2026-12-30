import { expect, test } from "./fixtures";
test("TrimethoprimSmxPkDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/trimethoprim-smx-pk.html");
  await expect(page.getByTestId("tmp-output")).toContainText("TMP=960 mg/d", { timeout: 25_000 });
  await page.getByTestId("tmp-wt").fill("0");
  await expect(page.getByTestId("tmp-error")).toBeVisible();
  await page.getByTestId("tmp-wt").fill("64");
  await page.getByTestId("tmp-tab-tmpsmx-renal-band").click();
  await expect(page.getByTestId("tmp-output")).toContainText("Factor=100%");
  await page.getByTestId("tmp-tab-tmpsmx-tablets").click();
  await expect(page.getByTestId("tmp-output")).toContainText("Tabs=6.0/d");
  await page.getByTestId("tmp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("TMP-SMX Tablet Count,Value");
});
