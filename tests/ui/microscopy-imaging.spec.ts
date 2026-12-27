import { expect, test } from "./fixtures";

test("MicroscopyImagingDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/microscopy-imaging.html");
  await expect(page.getByTestId("mi-abbe")).toHaveText("185.7 nm", { timeout: 25_000 });

  await page.getByTestId("mi-modality").selectOption("confocal");
  await expect(page.getByTestId("mi-abbe")).toHaveText("148.6 nm");

  await page.getByTestId("mi-tab-cam").click();
  await expect(page.getByTestId("mi-eff-px")).toHaveText("108.3 nm/px");
  await expect(page.getByTestId("mi-nyq-status")).toHaveText("Undersampled");

  await page.getByTestId("mi-obj-mag").fill("100");
  await expect(page.getByTestId("mi-eff-px")).toHaveText("65.0 nm/px");
  await expect(page.getByTestId("mi-nyq-status")).toHaveText("Optimal Nyquist");

  await page.getByTestId("mi-tab-snr").click();
  await expect(page.getByTestId("mi-snr")).toHaveText("17.61");
  await expect(page.getByTestId("mi-rose")).toHaveText("Met");

  await page.getByTestId("mi-signal").fill("10");
  await expect(page.getByTestId("mi-rose")).toHaveText("Below Rose (<5)");

  await page.getByTestId("mi-signal").fill("");
  await expect(page.getByTestId("mi-error")).toBeVisible();

  await page.getByTestId("mi-signal").fill("400");
  await page.getByTestId("mi-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});
