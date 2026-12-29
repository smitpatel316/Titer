import { expect, test } from "./fixtures";
test("HartungKnappPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hartung-knapp-meta.html");
  await expect(page.getByTestId("hkmeta-output")).toContainText('pooled=', { timeout: 25_000 });
  await page.getByTestId("hkmeta-input").fill('0.5,abc');
  await expect(page.getByTestId("hkmeta-error")).toBeVisible();
  await page.getByTestId("hkmeta-input").fill('0.5,0.1\n0.3,0.15\n0.7,0.2');
  await page.getByTestId("hkmeta-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Hartung-Knapp random-effects meta-analysis,Value');
});
