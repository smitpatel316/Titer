// Plane30 lane D headless E2E (mocked bridge, simulated file path —
// the native Open panel/drag-drop legs are shell behaviour pinned in
// tests/plane30/d.ts; this spec drives the real ImportDialog and
// AnalysisWizard components in a browser).
import { expect, test } from "./fixtures";

test("plate import dialog previews the well mapping and confirms it", async ({ page }) => {
  await page.goto("/tests/ui/plate-agreement.html");
  await page.getByRole("button", { name: "Open plate import" }).click();
  const dialog = page.getByRole("dialog", { name: "Import and Paste Special Choices" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("tab", { name: "View" }).click();
  await expect(dialog.getByText(/Microplate grid detected \(4×12\)/)).toBeVisible();
  await expect(dialog.getByText(/Plate info from the file header goes to a new info sheet/)).toBeVisible();
  await expect(dialog.getByText("Absorbance (450 nm)", { exact: true })).toBeVisible();
  await expect(dialog.getByText("A1", { exact: true })).toBeVisible();
  await expect(dialog.getByText("0.052", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toBeHidden();
  const confirmed = JSON.parse((await page.getByTestId("confirmed-rows").textContent()) ?? "[]") as string[][];
  expect(confirmed[0]).toEqual(["Well", "Absorbance (450 nm)"]);
  expect(confirmed[1]).toEqual(["A1", "0.052"]);
  // Sweep 175 A13: restore the full-shape pin (was weakened to the
  // first rows): header + all 48 wells, last well D12 included.
  expect(confirmed).toHaveLength(49);
  expect(confirmed[12]).toEqual(["A12", "0.050"]);
  expect(confirmed[48]).toEqual(["D12", "0.052"]);
});

test("ICC wizard offers the rater columns and creates the analysis", async ({ page }) => {
  await page.goto("/tests/ui/plate-agreement.html");
  await page.getByRole("button", { name: "Open ICC wizard" }).click();
  const dialog = page.getByRole("dialog", { name: "Intraclass correlation (ICC)" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Which columns are the raters, methods or occasions/)).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "J1" })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "J2" })).toBeChecked();
  await dialog.getByRole("button", { name: "Run" }).click();
  await expect(dialog).toBeHidden();
  const created = JSON.parse((await page.getByTestId("analyses-json").textContent()) ?? "[]") as {
    analysisType: string;
    analysisParams: { sets?: string[] };
  }[];
  expect(created).toHaveLength(1);
  expect(created[0]?.analysisType).toBe("icc");
  expect(created[0]?.analysisParams.sets).toEqual(["J1", "J2", "J3"]);
});
