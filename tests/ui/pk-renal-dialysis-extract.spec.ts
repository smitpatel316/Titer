import { expect, test } from "./fixtures";
test("PkRenalDialysisExtractDialog switches tabs, validates flow, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/pk-renal-dialysis-extract.html");
  await expect(page.getByTestId("hd-output")).toContainText("CL_HD=", { timeout: 25_000 });
  await page.getByTestId("hd-flow").fill("0");
  await expect(page.getByTestId("hd-error")).toBeVisible();
  await page.getByTestId("hd-tab-fraction-removed-hd").click();
  await expect(page.getByTestId("hd-output")).toContainText("Removed=");
  await page.getByTestId("hd-tab-post-hd-supplement").click();
  await expect(page.getByTestId("hd-output")).toContainText("Supp=");
  await page.getByTestId("hd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Post-HD Supplement,Value");
});
