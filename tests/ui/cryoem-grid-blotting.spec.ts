import { expect, test } from "./fixtures";
test("CryoemGridBlottingDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cryoem-grid-blotting.html");
  await expect(page.getByTestId("cryoem-output")).toContainText('Density=', { timeout: 25_000 });
  await page.getByTestId("cryoem-input-0").fill('0');
  await expect(page.getByTestId("cryoem-error")).toBeVisible();
  await page.getByTestId("cryoem-input-0").fill("1");
  await page.getByTestId("cryoem-tab-electron-dose").click();
  await expect(page.getByTestId("cryoem-output")).toContainText('Total=');
  await page.getByTestId("cryoem-tab-ctf-nyquist").click();
  await expect(page.getByTestId("cryoem-output")).toContainText('Nyquist=');
  await page.getByTestId("cryoem-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('CTF Nyquist sampling,Value');
});
