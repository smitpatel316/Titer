import { expect, test } from "./fixtures";
test("Cha2ds2VascDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cha2ds2-vasc-risk.html");
  await expect(page.getByTestId("cha2ds2-output")).toContainText('%/year', { timeout: 25_000 });
  await page.getByTestId("cha2ds2-input-0").fill('99');
  await expect(page.getByTestId("cha2ds2-error")).toBeVisible();
  await page.getByTestId("cha2ds2-input-0").fill("2");
  await page.getByTestId("cha2ds2-tab-band").click();
  await expect(page.getByTestId("cha2ds2-output")).toContainText('Band:');
  await page.getByTestId("cha2ds2-tab-age-points").click();
  await expect(page.getByTestId("cha2ds2-output")).toContainText('points');
  await page.getByTestId("cha2ds2-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('CHA2DS2-VASc age points,Value');
});
