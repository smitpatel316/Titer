import { expect, test } from "./fixtures";

test("OrganoidSpheroidDialog computes volume, TGI, Matrigel domes, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/organoid-spheroid-calc.html");
  await expect(page.getByTestId("org-vol")).toHaveText("4.19 nL", { timeout: 25_000 });

  await page.getByTestId("org-len").fill("0");
  await expect(page.getByTestId("org-error")).toBeVisible();
  await page.getByTestId("org-len").fill("200");

  await page.getByTestId("org-tab-tgi").click();
  await expect(page.getByTestId("org-tgi")).toHaveText("50.0%");

  await page.getByTestId("org-tab-matrigel").click();
  await expect(page.getByTestId("org-matrigel")).toHaveText("660 µL");
  await page.getByTestId("org-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units");
});
