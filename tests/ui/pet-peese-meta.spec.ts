import { expect, test } from "./fixtures";
test("PetPeeseMetaPanel computes, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pet-peese-meta.html");
  await expect(page.getByTestId("petpeese-output")).toContainText('PET=', { timeout: 25_000 });
  await page.getByTestId("petpeese-input").fill('0.5,abc');
  await expect(page.getByTestId("petpeese-error")).toBeVisible();
  await page.getByTestId("petpeese-input").fill('0.5,0.05\n0.45,0.1\n0.4,0.15\n0.35,0.2');
  await page.getByTestId("petpeese-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('PET-PEESE publication-bias correction,Value');
});
