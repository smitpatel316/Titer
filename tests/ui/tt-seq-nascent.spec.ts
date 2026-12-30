import { expect, test } from "./fixtures";
test("TtSeqNascentDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tt-seq-nascent.html");
  await expect(page.getByTestId("tt-output")).toContainText("4sU=20 µL", { timeout: 25_000 });
  await page.getByTestId("tt-ml").fill("0");
  await expect(page.getByTestId("tt-error")).toBeVisible();
  await page.getByTestId("tt-ml").fill("10");
  await page.getByTestId("tt-tab-ttseq-synthesis-rate").click();
  await expect(page.getByTestId("tt-output")).toContainText("Rate=10.0");
  await page.getByTestId("tt-tab-ttseq-halflife-ratio").click();
  await expect(page.getByTestId("tt-output")).toContainText("t1/2=");
  await page.getByTestId("tt-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("TT-seq RNA Half-Life,Value");
});
