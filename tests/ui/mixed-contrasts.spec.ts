import { expect, test } from "./fixtures";

test("mixed-effects post-hoc contrasts table renders Adjusted P, t, df, and 95% CI", async ({ page }) => {
  await page.goto("/tests/ui/mixed-contrasts.html");
  const tab = page.getByRole("tab", { name: "Post-hoc contrasts across T — Tukey (Kenward-Roger DF)" });
  await expect(tab).toBeVisible();
  await tab.click();
  await expect(page.getByRole("columnheader", { name: "95% CI", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "t", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "df", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Adjusted P value", exact: true })).toBeVisible();
  await expect(page.getByText("T0 vs. T1")).toBeVisible();
  await expect(page.getByText("12.34").first()).toBeVisible();
});
