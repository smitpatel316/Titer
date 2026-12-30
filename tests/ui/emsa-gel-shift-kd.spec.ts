import { expect, test } from "./fixtures";
test("EmsaGelShiftKdDialog switches tabs, validates signal, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/emsa-gel-shift-kd.html");
  await expect(page.getByTestId("emsa-output")).toContainText("Bound=60.0%", { timeout: 25_000 });
  await page.getByTestId("emsa-shifted").fill("-10");
  await expect(page.getByTestId("emsa-error")).toBeVisible();
  await page.getByTestId("emsa-shifted").fill("600");
  await page.getByTestId("emsa-tab-emsa-apparent-kd-hill").click();
  await expect(page.getByTestId("emsa-output")).toContainText("Kd=20.0 nM");
  await page.getByTestId("emsa-tab-emsa-poly-didc-mix").click();
  await expect(page.getByTestId("emsa-output")).toContainText("Poly=11.0 µL");
  await page.getByTestId("emsa-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("EMSA Competitor Mix (10 lanes + 10%),Volume (µL)");
});
