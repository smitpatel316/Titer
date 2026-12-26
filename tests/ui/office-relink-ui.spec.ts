import { expect, test } from "./fixtures";

test("OfficeRelinkDialog shows hash mismatch lock, extracts .hlx, and relinks selected graph", async ({ page }) => {
  await page.goto("/tests/ui/office-relink-ui.html");
  await expect(page.getByRole("heading", { name: "Office Document Re-Link Inspector" })).toBeVisible();
  await expect(page.getByTestId("office-relink-format")).toHaveText("DOCX");
  await expect(page.getByTestId("office-relink-warning")).toContainText("Hash mismatch detected");

  await expect(page.getByTestId("office-relink-check-1")).toBeChecked();
  await expect(page.getByTestId("office-relink-check-2")).toBeDisabled();
  await expect(page.getByTestId("office-relink-check-3")).toBeDisabled();

  await page.getByTestId("office-relink-extract").click();
  await expect(page.locator("#extracted")).toHaveText("1");

  await page.getByTestId("office-relink-apply").click();
  await expect(page.locator("#relinked")).toHaveText("g-1");
});
