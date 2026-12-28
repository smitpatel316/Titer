import { expect, test } from "./fixtures";

test("BufferIonicStrengthDialog computes ionic strength, Debye length, HH split, pKa(T), emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/buffer-ionic-strength-calc.html");
  await expect(page.getByTestId("buf-i")).toHaveText("0.180 M", { timeout: 25_000 });

  await page.getByTestId("buf-nacl").fill("-10");
  await expect(page.getByTestId("buf-error")).toBeVisible();
  await page.getByTestId("buf-nacl").fill("150");

  await page.getByTestId("buf-tab-hh").click();
  await expect(page.getByTestId("buf-base")).toHaveText("50.0 mM");
  await expect(page.getByTestId("buf-acid")).toHaveText("50.0 mM");

  await page.getByTestId("buf-tab-temp").click();
  await expect(page.getByTestId("buf-pkat")).toHaveText("8.648");
  await page.getByTestId("buf-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
