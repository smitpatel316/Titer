import { expect, test } from "./fixtures";
test("SpriBeadCleanupDialog switches tabs, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/spri-bead-cleanup.html");
  await expect(page.getByTestId("spri-output")).toContainText('Beads=', { timeout: 25_000 });
  await page.getByTestId("spri-input-0").fill('0');
  await expect(page.getByTestId("spri-error")).toBeVisible();
  await page.getByTestId("spri-input-0").fill("0.8");
  await page.getByTestId("spri-tab-peg-nacl-final").click();
  await expect(page.getByTestId("spri-output")).toContainText('PEG=');
  await page.getByTestId("spri-tab-ethanol-wash").click();
  await expect(page.getByTestId("spri-output")).toContainText('EtOH=');
  await page.getByTestId("spri-insert-btn").click();
  await expect(page.locator("#created")).toHaveText('SPRI ethanol wash prep,Value');
});
