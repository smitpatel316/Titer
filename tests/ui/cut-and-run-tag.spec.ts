import { expect, test } from "./fixtures";
test("CutAndRunTagDialog switches tabs, validates samples, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cut-and-run-tag.html");
  await expect(page.getByTestId("cnr-output")).toContainText("Beads=88.0 µL", { timeout: 25_000 });
  await page.getByTestId("cnr-samples").fill("0");
  await expect(page.getByTestId("cnr-error")).toBeVisible();
  await page.getByTestId("cnr-samples").fill("8");
  await page.getByTestId("cnr-tab-cutrun-spikein-scale").click();
  await expect(page.getByTestId("cnr-output")).toContainText("Scale=0.50");
  await page.getByTestId("cnr-tab-cutrun-library-nm").click();
  await expect(page.getByTestId("cnr-output")).toContainText("M=75.76 nM");
  await page.getByTestId("cnr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CUT&RUN / CUT&Tag Library Pool,Value");
});
