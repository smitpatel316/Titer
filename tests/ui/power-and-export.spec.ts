import { expect, test } from "@playwright/test";

test("SampleSizePowerDialog calculates sample size, switches solve modes and tests, and closes on Escape", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/tests/ui/power-and-export.html");
  await page.getByRole("button", { name: "Open Power Calculator" }).click();

  const dialog = page.getByRole("dialog", { name: "Sample size & power" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Calculate" }).click();
  await expect(dialog.getByText(/per group/i).first()).toBeVisible();

  await dialog.getByRole("button", { name: "Power", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Test" }).selectOption("one-way-anova");
  await expect(dialog.getByLabel("Groups")).toBeVisible();
  await dialog.getByRole("button", { name: "Calculate" }).click();
  await expect(dialog.getByText(/4 groups/).first()).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");
  expect(pageErrors).toEqual([]);
});

test("TableDataExportDialog toggles XML vs delimited options and closes on Escape", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/tests/ui/power-and-export.html");
  await page.getByRole("button", { name: "Open Table Export" }).click();

  const dialog = page.getByRole("dialog", { name: "Export Table Data" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Excluded values")).toBeVisible();
  await expect(dialog.getByLabel("Decimal separator")).toBeVisible();
  await expect(dialog.getByText("Include column titles")).toBeVisible();

  await dialog.getByLabel("Format").selectOption("xml");
  await expect(dialog.getByText("Prism XML keeps column titles and marks excluded values.")).toBeVisible();
  await expect(dialog.getByLabel("Excluded values")).toBeHidden();

  await dialog.getByLabel("Format").selectOption("txt");
  await expect(dialog.getByLabel("Excluded values")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");
  expect(pageErrors).toEqual([]);
});
