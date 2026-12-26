import { expect, test } from "./fixtures";

test("AncovaSuitePanel computes F, common slope, homogeneity check, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/ancova-suite.html");
  await expect(page.getByTestId("anc-fgroup")).toHaveText("37.50", { timeout: 25_000 });
  await expect(page.getByTestId("anc-slope")).toHaveText("2.000");
  await expect(page.getByTestId("anc-slopes-ok")).toHaveText("Pass");

  await page.getByTestId("anc-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Group,n,Raw Mean Y,Mean X,Adjusted Mean,Adj SE,95% CI Low,95% CI High",
  );
});
