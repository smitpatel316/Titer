import { expect, test } from "./fixtures";
test("HydrogelSwellingMeshDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/hydrogel-swelling-mesh.html");
  await expect(page.getByTestId("hydrogel-output")).toContainText('Q=', { timeout: 25_000 });
  await page.getByTestId("hydrogel-input-0").fill('0');
  await expect(page.getByTestId("hydrogel-error")).toBeVisible();
  await page.getByTestId("hydrogel-input-0").fill("5");
  await page.getByTestId("hydrogel-tab-crosslink").click();
  await expect(page.getByTestId("hydrogel-output")).toContainText('nu=');
  await page.getByTestId("hydrogel-tab-mesh-size").click();
  await expect(page.getByTestId("hydrogel-output")).toContainText('Mesh=');
  await page.getByTestId("hydrogel-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('Hydrogel mesh size,Value');
});
