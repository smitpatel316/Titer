import { expect, test } from "./fixtures";

test("MvRolePicker switches modes, previews adapted columns, rejects bad event coding, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/mv-role-picker.html");
  await expect(page.getByTestId("mv-role-status")).toContainText("rows adapted");
  await expect(page.getByTestId("mv-role-preview")).toContainText("Ctrl");

  await page.getByTestId("mv-mode-xy").click();
  await expect(page.getByTestId("mv-role-preview")).toContainText("Dose");

  await page.getByTestId("mv-mode-survival").click();
  await page.getByTestId("mv-role-event").selectOption("BadEvent");
  await expect(page.getByTestId("mv-role-error")).toBeVisible();
  await expect(page.getByTestId("mv-role-apply")).toBeDisabled();

  await page.getByTestId("mv-role-event").selectOption("Event");
  await expect(page.getByTestId("mv-role-apply")).toBeEnabled();
  await page.getByTestId("mv-role-apply").click();
  await expect(page.locator("#adapted")).toContainText("survival:Title,Time");
});
