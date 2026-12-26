import { expect, test } from "./fixtures";

test("RoCrateDialog builds archive with checksums and shows clean verification", async ({ page }) => {
  await page.goto("/tests/ui/ro-crate-ui.html");
  await expect(page.getByRole("heading", { name: "FAIR RO-Crate 1.1 Archive" })).toBeVisible();
  await expect(page.getByTestId("ro-crate-preview-count")).toHaveText("6 files");

  await page.getByTestId("ro-crate-build").click();
  await expect(page.getByTestId("ro-crate-built-summary")).toContainText("Built 6 files");
  await expect(page.getByTestId("ro-crate-built-summary")).toContainText("SHA-256 checksums embedded");

  await page.getByTestId("ro-crate-tab-verify").click();
  await expect(page.getByTestId("ro-crate-verify-status")).toContainText("Valid RO-Crate");
});

test("RoCrateDialog flags tampered archive errors loudly", async ({ page }) => {
  await page.goto("/tests/ui/ro-crate-ui.html?mode=tampered");
  await page.getByTestId("ro-crate-tab-verify").click();
  await expect(page.getByTestId("ro-crate-verify-status")).toContainText("Invalid RO-Crate");
  await expect(page.getByTestId("ro-crate-verify-errors")).toContainText("SHA-256 mismatch detected.");
  await expect(page.getByText("tampered")).toBeVisible();
  await expect(page.getByText("missing")).toBeVisible();
});
