import { expect, test } from "./fixtures";

test("AdcDarDialog computes UV-Vis DAR, HIC DAR, conjugation mix, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/adc-dar-calculator.html");
  await expect(page.getByTestId("adc-dar")).toHaveText("4.00", { timeout: 25_000 });

  await page.getByTestId("adc-a280").fill("");
  await expect(page.getByTestId("adc-error")).toBeVisible();
  await page.getByTestId("adc-a280").fill("2.660");

  await page.getByTestId("adc-tab-hic").click();
  await expect(page.getByTestId("adc-hic-dar")).toHaveText("4.00");

  await page.getByTestId("adc-tab-conjugation").click();
  await expect(page.getByTestId("adc-payload-vol")).toHaveText("60.0 µL");
  await page.getByTestId("adc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});
