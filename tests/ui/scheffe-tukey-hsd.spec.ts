import { expect, test } from "./fixtures";

test("ScheffeTukeyHsdPanel switches Tukey/Scheffé, validates weights, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/scheffe-tukey-hsd.html");
  await expect(page.getByTestId("tukey-output")).toContainText("q_crit", { timeout: 25_000 });

  await page.getByTestId("tukey-mode-scheffe-contrast").click();
  await expect(page.getByTestId("tukey-output")).toContainText("L =");

  await page.getByTestId("scheffe-weights").fill("1, 1, 1");
  await expect(page.getByTestId("tukey-error")).toBeVisible();
  await page.getByTestId("scheffe-weights").fill("-1, 0, 1");

  await page.getByTestId("tukey-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Detail");
});
