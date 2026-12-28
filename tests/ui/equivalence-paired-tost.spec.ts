import { expect, test } from "./fixtures";
test("EquivalencePairedTostPanel switches scale, validates pairs, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/equivalence-paired-tost.html");
  await expect(page.getByTestId("ptost-output")).toContainText("Equivalent", { timeout: 25_000 });
  await page.getByTestId("ptost-scale").selectOption("difference");
  await expect(page.getByTestId("ptost-output")).toContainText("Equivalent");
  await page.getByTestId("ptost-input").fill("1,2\n3,4");
  await expect(page.getByTestId("ptost-error")).toBeVisible();
  await page.getByTestId("ptost-input").fill("10,10.2\n12,11.9\n15,15.3\n18,17.8");
  await page.getByTestId("ptost-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});