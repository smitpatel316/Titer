import { expect, test } from "./fixtures";

test("PlateLayoutDialog switches 96/384, excludes edges, fills standards, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/plate-layout-dialog.html");
  await expect(page.getByTestId("pl-total")).toHaveText("96", { timeout: 25_000 });

  await page.getByTestId("pl-exclude-edges").check();
  await expect(page.getByTestId("pl-excluded")).toHaveText("36");

  await page.getByTestId("pl-fill-std").click();
  await expect(page.getByTestId("pl-standards")).toHaveText("16");

  // Switching format with wells assigned asks first (sweep 176 C3).
  page.once("dialog", (d) => void d.accept());
  await page.getByTestId("pl-format-384").click();
  await expect(page.getByTestId("pl-total")).toHaveText("384");
  await expect(page.getByTestId("pl-excluded")).toHaveText("76");

  await page.getByTestId("pl-fill-std").click();
  await page.getByTestId("pl-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "384:Well,Row,Col,Role,Label,Concentration,Replicate,Excluded",
  );
});
