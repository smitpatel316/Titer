import { expect, test } from "./fixtures";

test("PlateImportDialog loads 96-well ELISA example, applies reference subtraction, and imports XY table", async ({ page }) => {
  await page.goto("/tests/ui/plate-import-dialog.html");
  await expect(page.getByRole("heading", { name: "Import Microplate with Plate Map" })).toBeVisible();
  await page.getByRole("button", { name: "Load 96-well ELISA example" }).click();
  await page.getByLabel("Reference wavelength:").selectOption("1");
  await expect(page.getByText(/Preview \(XY/)).toBeVisible();
  await page.getByRole("button", { name: "Import Table" }).click();
  await expect(page.locator("#imported")).not.toHaveText("none");
  const data = JSON.parse((await page.locator("#imported").textContent())!) as {
    tableType: string;
    rows: number;
    notes: string[];
  };
  expect(data.tableType).toBe("xy");
  expect(data.rows).toBeGreaterThanOrEqual(5);
  expect(data.notes.some((n) => n.includes("OD570"))).toBe(true);
});
