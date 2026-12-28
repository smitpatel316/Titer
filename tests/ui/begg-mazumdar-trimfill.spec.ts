import { expect, test } from "./fixtures";
test("BeggMazumdarTrimFillPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/begg-mazumdar-trimfill.html");
  await expect(page.getByTestId("trimfill-output")).toContainText('adjusted=', { timeout: 25_000 });
  await page.getByTestId("trimfill-input").fill('0.5,0\n0.4,0.2\n0.3,0.2\n0.2,0.2');
  await expect(page.getByTestId("trimfill-error")).toBeVisible();
  await page.getByTestId("trimfill-input").fill('0.82,0.30\n0.64,0.26\n0.55,0.22\n0.48,0.20');
  await page.getByTestId("trimfill-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Trim-and-fill,Value');
});
