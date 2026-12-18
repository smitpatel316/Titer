import { expect, test } from "./fixtures";

// Seq 951 axis-format remainders, rendered (mocked-bridge headless
// Chromium + local Plotly; no native or hosted-desktop claim):
//  #21 automatic axes write plain figures ("100000", not "100,000");
//  #12 Excel-thousands cells raise a banner whose convert strips the
//      separators (and whose dismiss leaves the text untouched).
test("automatic axis ticks render without thousands separators", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/tests/ui/seq951-axis.html");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  // Cold GraphView/Plotly transform under load can exceed the 5s default.
  await expect(plot).toBeVisible({ timeout: 30000 });

  // Plotly keeps a hidden duplicate tick layer; assert a visible label.
  await expect(page.getByText("100000", { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("20000", { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("100,000", { exact: true })).toHaveCount(0);
  await expect(page.getByText("20,000", { exact: true })).toHaveCount(0);
});

test("thousands-grouped cells offer a one-click convert that strips separators", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/tests/ui/seq951-thousands.html");

  const banner = page.getByTestId("thousands-banner");
  await expect(banner).toBeVisible({ timeout: 30000 });
  await expect(banner).toContainText("10,000");
  await expect(banner).toContainText("10000");

  await banner.getByRole("button", { name: "Remove separators" }).click();

  await expect(banner).toHaveCount(0);
  await expect(page.getByText("10000", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1234.5", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("10,000", { exact: true })).toHaveCount(0);
});

test("dismissing the thousands banner leaves the grouped text untouched", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/tests/ui/seq951-thousands.html");

  const banner = page.getByTestId("thousands-banner");
  await expect(banner).toBeVisible({ timeout: 30000 });
  await banner.getByRole("button", { name: "Dismiss thousands-separator notice" }).click();

  await expect(banner).toHaveCount(0);
  await expect(page.getByText("10,000", { exact: true }).first()).toBeVisible();
});
