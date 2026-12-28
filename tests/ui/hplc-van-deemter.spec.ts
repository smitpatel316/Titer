import { expect, test } from "./fixtures";

test("HplcVanDeemterDialog switches tabs, validates velocity, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/hplc-van-deemter.html");
  await expect(page.getByTestId("vd-output")).toContainText("H:", { timeout: 25_000 });

  await page.getByTestId("vd-tab-purnell-rs").click();
  await expect(page.getByTestId("vd-output")).toContainText("Rs:");

  await page.getByTestId("vd-tab-backpressure").click();
  await expect(page.getByTestId("vd-output")).toContainText("bar");

  await page.getByTestId("vd-tab-van-deemter").click();
  await page.getByTestId("vd-vel").fill("0");
  await expect(page.getByTestId("vd-error")).toBeVisible();
  await page.getByTestId("vd-vel").fill("2.0");

  await page.getByTestId("vd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
