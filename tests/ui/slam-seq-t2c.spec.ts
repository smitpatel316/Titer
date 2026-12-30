import { expect, test } from "./fixtures";
test("SlamSeqT2cDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/slam-seq-t2c.html");
  await expect(page.getByTestId("slam-output")).toContainText("4sU=10.0 µL", { timeout: 25_000 });
  await page.getByTestId("slam-ml").fill("0");
  await expect(page.getByTestId("slam-error")).toBeVisible();
  await page.getByTestId("slam-ml").fill("10");
  await page.getByTestId("slam-tab-slam-iaa-alkylation").click();
  await expect(page.getByTestId("slam-output")).toContainText("IAA=5.0 µL");
  await page.getByTestId("slam-tab-slam-t2c-halflife").click();
  await expect(page.getByTestId("slam-output")).toContainText("t1/2=3.00 hr");
  await page.getByTestId("slam-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("SLAM-seq T>C Decay,Value");
});
