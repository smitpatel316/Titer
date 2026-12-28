import { expect, test } from "./fixtures";
test("ReceptorReserveFurchgottDialog switches tabs, validates slope, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/receptor-reserve-furchgott.html");
  await expect(page.getByTestId("furch-output")).toContainText("pK_A: 7.00", { timeout: 25_000 });
  await page.getByTestId("furch-tab-receptor-reserve-pct").click();
  await expect(page.getByTestId("furch-output")).toContainText("Reserve:");
  await page.getByTestId("furch-tab-partial-agonist-kp").click();
  await expect(page.getByTestId("furch-output")).toContainText("pK_p:");
  await page.getByTestId("furch-tab-furchgott-ka").click();
  await page.getByTestId("furch-slope").fill("0.5");
  await expect(page.getByTestId("furch-error")).toBeVisible();
  await page.getByTestId("furch-slope").fill("2");
  await page.getByTestId("furch-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});