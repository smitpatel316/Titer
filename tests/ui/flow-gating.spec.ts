import { expect, test } from "@playwright/test";

test("sample view creates, edits, reparents and undoes gates", async ({ page }) => {
  await page.goto("/tests/ui/flow-gating.html");
  const tree = page.getByRole("region", { name: "Gating tree" });
  await tree.getByRole("textbox", { name: "New population name" }).fill("CD4 high");
  await tree.getByRole("button", { name: "Add population" }).click();
  await tree.getByRole("button", { name: "CD4 high" }).click();
  await page.getByRole("spinbutton", { name: "Minimum" }).fill("25");
  await page.getByRole("spinbutton", { name: "Maximum" }).fill("20");
  await expect(page.getByRole("button", { name: "Save range gate" })).toBeDisabled();
  await page.getByRole("spinbutton", { name: "Maximum" }).fill("50");
  await page.getByRole("button", { name: "Save range gate" }).click();
  await expect(tree.getByText("CD4 25–50")).toBeVisible();

  await tree.getByRole("textbox", { name: "New population name" }).fill("Parent");
  await tree.getByRole("button", { name: "Add population" }).click();
  await tree.getByRole("combobox", { name: "Parent of CD4 high" }).selectOption({ label: "Parent" });
  await expect(tree.getByRole("combobox", { name: "Parent of CD4 high" }).locator("option:checked")).toHaveText(
    "Parent",
  );
  await page.getByRole("button", { name: "Undo gate edit" }).click();
  await expect(tree.getByRole("combobox", { name: "Parent of CD4 high" })).toHaveValue("");
  await expect(tree.getByText("CD4 25–50")).toBeVisible();
});

test("sample view edits 2-D geometry and rejects a dependent Boolean cycle", async ({ page }) => {
  await page.goto("/tests/ui/flow-gating.html");
  const tree = page.getByRole("region", { name: "Gating tree" });
  for (const name of ["Geometry", "Complement"]) {
    await tree.getByRole("textbox", { name: "New population name" }).fill(name);
    await tree.getByRole("button", { name: "Add population" }).click();
  }
  await tree.getByRole("button", { name: "Geometry" }).click();
  await page.getByRole("combobox", { name: "Gate shape" }).selectOption("rect");
  for (const [label, value] of [
    ["X minimum", "1"],
    ["X maximum", "2"],
    ["Y minimum", "3"],
    ["Y maximum", "4"],
  ]) {
    await page.getByRole("spinbutton", { name: label }).fill(value);
  }
  await page.getByRole("button", { name: "Save gate", exact: true }).click();
  await expect(tree.getByText("rect CD4 1–2, CD8 3–4")).toBeVisible();

  await page.getByRole("combobox", { name: "Gate shape" }).selectOption("polygon");
  await page.getByRole("textbox", { name: /Vertices/ }).fill("0,0\n1,0\n1,1");
  await page.getByRole("button", { name: "Save gate", exact: true }).click();
  await expect(tree.getByText("polygon CD4 × CD8 (3 vertices)")).toBeVisible();

  await page.getByRole("combobox", { name: "Gate shape" }).selectOption("ellipse");
  for (const [label, value] of [
    ["Center X", "1"],
    ["Center Y", "2"],
    ["Radius X", "3"],
    ["Radius Y", "4"],
  ]) {
    await page.getByRole("spinbutton", { name: label }).fill(value);
  }
  await page.getByRole("button", { name: "Save gate", exact: true }).click();
  await expect(tree.getByText("ellipse CD4 × CD8")).toBeVisible();

  await page.getByRole("combobox", { name: "Gate shape" }).selectOption("quadrant");
  await page.getByRole("spinbutton", { name: "X threshold" }).fill("1");
  await page.getByRole("spinbutton", { name: "Y threshold" }).fill("2");
  await page.getByRole("combobox", { name: "Quadrant", exact: true }).selectOption("Q4");
  await page.getByRole("button", { name: "Save gate", exact: true }).click();
  await expect(tree.getByText("Q4 (CD4 ≥ 1, CD8 < 2)")).toBeVisible();

  await tree.getByRole("button", { name: "Complement" }).click();
  await page.getByRole("combobox", { name: "Gate shape" }).selectOption("boolean");
  await page.getByRole("combobox", { name: "Boolean operation" }).selectOption("not");
  await page.getByRole("checkbox", { name: "Geometry" }).check();
  await page.getByRole("button", { name: "Save gate", exact: true }).click();
  await expect(tree.getByText(/^not \(pop-/)).toBeVisible();
  await tree.getByRole("combobox", { name: "Parent of Geometry" }).selectOption({ label: "Complement" });
  await expect(page.getByRole("alert")).toContainText("Gating cycle");
  await expect(tree.getByRole("combobox", { name: "Parent of Geometry" })).toHaveValue("");
});
