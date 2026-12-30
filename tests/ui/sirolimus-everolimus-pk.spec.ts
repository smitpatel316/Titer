import { expect, test } from "./fixtures";
test("SirolimusEverolimusPkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/sirolimus-everolimus-pk.html");
  await expect(page.getByTestId("mtor-output")).toContainText("Load=6.3 mg", { timeout: 25_000 });
  await page.getByTestId("mtor-wt").fill("0");
  await expect(page.getByTestId("mtor-error")).toBeVisible();
  await page.getByTestId("mtor-wt").fill("70");
  await page.getByTestId("mtor-tab-mtor-trough-adjust").click();
  await expect(page.getByTestId("mtor-output")).toContainText("New=4.0 mg/d");
  await page.getByTestId("mtor-tab-mtor-steady-state-washout").click();
  await expect(page.getByTestId("mtor-output")).toContainText("SS=12.9 d");
  await page.getByTestId("mtor-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("mTOR Steady-State & Washout,Value");
});
