import { expect, test } from "./fixtures";
test("BlomqvistBetaMedialPanel computes beta/z/p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/blomqvist-beta-medial.html");
  await expect(page.getByTestId("blm-output")).toContainText("β=1.00", { timeout: 25_000 });
  await page.getByTestId("blm-input").fill("1 2\n2 3");
  await expect(page.getByTestId("blm-error")).toBeVisible();
  await page.getByTestId("blm-input").fill("1 2\n2 3\n3 4\n4 5\n5 6\n6 7\n7 8\n8 9");
  await expect(page.getByTestId("blm-output")).toContainText("z=2.83");
  await page.getByTestId("blm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Blomqvist Medial Metric,Value,Note");
});
