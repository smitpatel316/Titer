import { expect, test } from "./fixtures";
test("HistologyParaffinFixationDialog switches tabs, validates thickness, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/histology-paraffin-fixation.html");
  await expect(page.getByTestId("hist-output")).toContainText("Time=2.0 hr", { timeout: 25_000 });
  await page.getByTestId("hist-thick").fill("0");
  await expect(page.getByTestId("hist-error")).toBeVisible();
  await page.getByTestId("hist-thick").fill("4");
  await page.getByTestId("hist-tab-ethanol-dehydration-series").click();
  await expect(page.getByTestId("hist-output")).toContainText("EtOH=350 mL");
  await page.getByTestId("hist-tab-paraffin-block-trim-yield").click();
  await expect(page.getByTestId("hist-output")).toContainText("Sections=400");
  await page.getByTestId("hist-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Paraffin Block Section Yield,Value");
});
