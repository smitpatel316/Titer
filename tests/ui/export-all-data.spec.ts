import { expect, test } from "./fixtures";

// Seq 946 (plane28 lane A): bulk table-data export dialog + the new axis
// number formats drawn live. Mocked-bridge evidence: headless Chromium over
// the fixture's ProjectProvider store, native writes stubbed by the shared
// tauri-internals mock (never edited here); the axis probes draw real
// Plotly through the real applyNumberFormats path. Observed-state waits only.
test("ExportAllDataDialog previews sheets, skips oversize tables, exports one workbook", async ({ page }) => {
  await page.goto("/tests/ui/export-all-data.html");
  await page.getByRole("button", { name: "Open Export All Data" }).click();

  const dialog = page.getByRole("dialog", { name: "Export All Table Data" });
  await expect(dialog).toBeVisible();
  // xlsx preview: one workbook, three planned sheets (Wide is too wide for
  // a sheet — skipped by name with the column reason, Bigcell planned).
  await expect(dialog.getByText(/All tables\.xlsx · 3 sheets/)).toBeVisible();
  await expect(dialog.getByText(/Wide.*columns/)).toBeVisible();

  await dialog.getByRole("textbox", { name: "Export folder" }).fill("/tmp/out");
  await dialog.getByRole("button", { name: "Export", exact: true }).click();
  // Bigcell's over-long cell skips at batch time: 2 exported, 2 skipped.
  await expect(dialog.getByText(/Exported 2 tables to one workbook/)).toBeVisible();
  await expect(dialog.getByText(/\/tmp\/out\/All tables\.xlsx/)).toBeVisible();
  await expect(dialog.getByText(/skipped 2/)).toBeVisible();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("active-selector")).toHaveText("none");
});

test("ExportAllDataDialog CSV writes one file per table, Wide included", async ({ page }) => {
  await page.goto("/tests/ui/export-all-data.html");
  await page.getByRole("button", { name: "Open Export All Data" }).click();

  const dialog = page.getByRole("dialog", { name: "Export All Table Data" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Format").selectOption("csv");
  await expect(dialog.getByText(/4 files/)).toBeVisible();

  await dialog.getByRole("textbox", { name: "Export folder" }).fill("/tmp/out");
  await dialog.getByRole("button", { name: "Export", exact: true }).click();
  await expect(dialog.getByText(/Exported 4 files to “\/tmp\/out”/)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");
});

test("axis power and E formats draw as powers of 10 and uppercase E", async ({ page }) => {
  await page.goto("/tests/ui/export-all-data.html");
  const power = page.getByTestId("axis-power").locator(".xtick text");
  const scientificE = page.getByTestId("axis-scientifice").locator(".xtick text");
  await power.first().waitFor();
  await scientificE.first().waitFor();

  const powerTicks = await power.allTextContents();
  expect(powerTicks.some((t) => t.includes("×10"))).toBe(true);
  expect(powerTicks.some((t) => t.includes("1×10"))).toBe(true);
  expect(powerTicks.some((t) => /E\+/.test(t))).toBe(false);

  const eTicks = await scientificE.allTextContents();
  expect(eTicks).toContain("1E+6");
  expect(eTicks.every((t) => t === "0" || /E\+\d+$/.test(t))).toBe(true);
  expect(eTicks.some((t) => /(?<![A-Z])e\+/.test(t))).toBe(false);
});
