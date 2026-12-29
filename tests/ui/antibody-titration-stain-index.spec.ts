import { expect, test } from "./fixtures";
test("StainIndexPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/antibody-titration-stain-index.html");
  await expect(page.getByTestId("stainidx-output")).toContainText('optimal=', { timeout: 25_000 });
  await page.getByTestId("stainidx-input").fill('1,abc,100,50\n0.5,600,90,30');
  await expect(page.getByTestId("stainidx-error")).toBeVisible();
  await page.getByTestId("stainidx-input").fill('1,1000,100,50\n0.5,600,90,30');
  await page.getByTestId("stainidx-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Antibody titration stain index,Value');
});
