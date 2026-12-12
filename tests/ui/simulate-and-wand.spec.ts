import { expect, test } from "@playwright/test";

test("SimulateDataDialog updates distribution fields, validates inputs, switches table types, and closes on Escape", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.goto("/tests/ui/simulate-and-wand.html");
  await page.getByRole("button", { name: "Open Simulate" }).click();

  const dialog = page.getByRole("dialog", { name: "Simulate data" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Mean", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Standard deviation", { exact: true })).toBeVisible();

  await dialog.getByRole("radio", { name: /Poisson/ }).check();
  await expect(dialog.getByText("Lambda (mean)")).toBeVisible();

  await dialog.getByRole("radio", { name: /XY table/ }).check();
  await expect(dialog.getByText("Y series", { exact: true })).toBeVisible();

  // Setting n=1 triggers client-side validation and disables the Simulate button.
  const nInput = dialog.locator('input:not([type="radio"])').nth(1);
  await nInput.fill("1");
  await expect(dialog.getByText("Values per dataset must be a whole number of at least 2.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Simulate" })).toBeDisabled();

  await nInput.fill("25");
  await expect(dialog.getByRole("button", { name: "Simulate" })).toBeEnabled();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");
  expect(pageErrors).toEqual([]);
});

test("WandDialog previews copied sheets, applies analysis and graph onto target table, and closes cleanly on Escape", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  const dialogs: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("dialog", async (d) => {
    dialogs.push(d.message());
    await d.accept();
  });

  await page.goto("/tests/ui/simulate-and-wand.html");
  await page.getByRole("button", { name: "Open Wand" }).click();

  const dialog = page.getByRole("dialog", { name: "Use Wand" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("1 analysis, 1 graph will be copied.")).toBeVisible();

  await dialog.getByLabel("Prefix for new sheets").fill("Batch2 ");
  await dialog.getByRole("button", { name: "Apply Wand" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("active-selector")).toHaveText("none");

  const copied = JSON.parse((await page.getByTestId("target-children").textContent()) ?? "[]") as {
    type: string;
    name: string;
  }[];
  expect(copied).toHaveLength(2);
  expect(copied.some((c) => c.type === "analysis" && c.name.startsWith("Batch2 "))).toBe(true);
  expect(copied.some((c) => c.type === "graph" && c.name.startsWith("Batch2 "))).toBe(true);
  expect(dialogs.some((msg) => msg.includes("Wand applied"))).toBe(true);

  // Re-open and dismiss with Escape without creating duplicates.
  await page.getByRole("button", { name: "Open Wand" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const afterEscape = JSON.parse((await page.getByTestId("target-children").textContent()) ?? "[]") as unknown[];
  expect(afterEscape).toHaveLength(2);
  expect(pageErrors).toEqual([]);
});
