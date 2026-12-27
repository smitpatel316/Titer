import { expect, test } from "./fixtures";

test("CosinorRhythmPanel recovers MESOR/amplitude/peakTime and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/cosinor-rhythm.html");
  const mesor = Number(await page.getByTestId("cos-mesor").textContent({ timeout: 25_000 }));
  expect(mesor).toBeCloseTo(10.0, 1);
  const amp = Number(await page.getByTestId("cos-amp").textContent());
  expect(amp).toBeCloseTo(5.0, 0);
  const peak6 = Number(await page.getByTestId("cos-peak").textContent());
  expect(peak6).toBeCloseTo(6.0, 0);

  await page
    .getByTestId("cos-data-input")
    .fill("0, 10\n6, 5\n12, 10\n18, 15\n24, 10");
  await expect(page.getByTestId("cos-peak")).toHaveText("18.00");

  await page.getByTestId("cos-period-input").fill("");
  await expect(page.getByTestId("cos-error")).toBeVisible();

  await page.getByTestId("cos-period-input").fill("24");
  await page.getByTestId("cos-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Estimate,SE,CI Low,CI High,Notes");
});
