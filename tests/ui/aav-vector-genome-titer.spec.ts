import { expect, test } from "./fixtures";
test("AavVectorGenomeTiterDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/aav-vector-genome-titer.html");
  await expect(page.getByTestId("aav-output")).toContainText('Titer=', { timeout: 25_000 });
  await page.getByTestId("aav-input-0").fill('0');
  await expect(page.getByTestId("aav-error")).toBeVisible();
  await page.getByTestId("aav-input-0").fill("850");
  await page.getByTestId("aav-tab-capsid-dose").click();
  await expect(page.getByTestId("aav-output")).toContainText('Volume=');
  await page.getByTestId("aav-tab-empty-full").click();
  await expect(page.getByTestId("aav-output")).toContainText('Full=');
  await page.getByTestId("aav-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('AAV empty/full,Value');
});
