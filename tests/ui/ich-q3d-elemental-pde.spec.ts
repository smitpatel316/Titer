import { expect, test } from "./fixtures";
test("IchQ3dElementalPdeDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/ich-q3d-elemental-pde.html");
  await expect(page.getByTestId("q3d-output")).toContainText('Limit=', { timeout: 25_000 });
  await page.getByTestId("q3d-input-0").fill('0');
  await expect(page.getByTestId("q3d-error")).toBeVisible();
  await page.getByTestId("q3d-input-0").fill("2");
  await page.getByTestId("q3d-tab-exposure").click();
  await expect(page.getByTestId("q3d-output")).toContainText('% of PDE');
  await page.getByTestId("q3d-tab-max-dose").click();
  await expect(page.getByTestId("q3d-output")).toContainText('Max dose=');
  await page.getByTestId("q3d-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('ICH Q3D maximum daily dose,Value');
});
