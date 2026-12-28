import { expect, test } from "./fixtures";

test("PowerEquivalenceTostNPanel switches modes, validates SD, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/power-equivalence-tost-n.html");
  await expect(page.getByTestId("tostn-output")).toContainText("Total N =", { timeout: 25_000 });

  await page.getByTestId("tostn-mode-crossover-be").click();
  await expect(page.getByTestId("tostn-output")).toContainText("Total N =");

  await page.getByTestId("tostn-mode-two-proportion").click();
  await expect(page.getByTestId("tostn-output")).toContainText("Power =");

  await page.getByTestId("tostn-mode-parallel-mean").click();
  await page.getByTestId("tostn-sd").fill("0");
  await expect(page.getByTestId("tostn-error")).toBeVisible();
  await page.getByTestId("tostn-sd").fill("10");

  await page.getByTestId("tostn-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Design,Value,Note");
});
