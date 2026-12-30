import { expect, test } from "./fixtures";
test("EppsSingletonEdfPanel computes W2 & p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/epps-singleton-edf.html");
  await expect(page.getByTestId("es-output")).toContainText("W2=", { timeout: 25_000 });
  await page.getByTestId("es-input").fill("1 2 3 4\n5 6 7 8");
  await expect(page.getByTestId("es-error")).toBeVisible();
  await page.getByTestId("es-input").fill("1 2 3 4 5 6 7 8\n10 11 12 13 14 15 16 17");
  await expect(page.getByTestId("es-output")).toContainText("p=");
  await page.getByTestId("es-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Epps-Singleton ECF Metric,Value,Note");
});
