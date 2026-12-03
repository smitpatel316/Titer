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
