import { expect, test } from "./fixtures";

test("MantelHaenszelPanel computes common OR, Woolf homogeneity, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/mantel-haenszel.html");
  await expect(page.getByTestId("mh-or")).toHaveText("4.00", { timeout: 25_000 });
  await expect(page.getByTestId("mh-homog")).toHaveText("Homogeneous");

  await page.getByTestId("mh-create-table").click();
  await expect(page.locator("#created")).toHaveText("Stratum,a,b,c,d,n,OR");
});
