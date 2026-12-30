import { expect, test } from "./fixtures";
test("RnaScopeSmfishDialog switches tabs, validates slides, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/rna-scope-smfish.html");
  await expect(page.getByTestId("rns-output")).toContainText("C2=17.6 µL", { timeout: 25_000 });
  await page.getByTestId("rns-slides").fill("0");
  await expect(page.getByTestId("rns-error")).toBeVisible();
  await page.getByTestId("rns-slides").fill("8");
  await page.getByTestId("rns-tab-rnascope-hscore").click();
  await expect(page.getByTestId("rns-output")).toContainText("H=175");
  await page.getByTestId("rns-tab-rnascope-nyquist-z").click();
  await expect(page.getByTestId("rns-output")).toContainText("Step=369.7 nm");
  await page.getByTestId("rns-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("smFISH Z-Stack Nyquist,Value");
});
