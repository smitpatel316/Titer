import { expect, test } from "./fixtures";
test("PetSuvPercistDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pet-suv-percist.html");
  await expect(page.getByTestId("petsuv-output")).toContainText('SUV=', { timeout: 25_000 });
  await page.getByTestId("petsuv-input-0").fill('-1');
  await expect(page.getByTestId("petsuv-error")).toBeVisible();
  await page.getByTestId("petsuv-input-0").fill("10");
  await page.getByTestId("petsuv-tab-sul").click();
  await expect(page.getByTestId("petsuv-output")).toContainText('SUL=');
  await page.getByTestId("petsuv-tab-percist").click();
  await expect(page.getByTestId("petsuv-output")).toContainText('Threshold=');
  await page.getByTestId("petsuv-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('PERCIST measurability threshold,Value');
});
