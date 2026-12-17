import { expect, test } from "./fixtures";

// Sweep 137 Lane A: ⌘F search (lib/search.ts, driven by ProjectSearch)
// finds floating-note text. On base e5b6824b the "zebra" search returned
// no results (floating notes were never searched); on head the hit
// appears as a "Floating note" line under its sheet and opens it.
test("ProjectSearch finds floating-note text and opens its sheet", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/plane23-search.html");

  await expect(page.getByTestId("active-node")).toHaveText("Plate Protocol");

  const searchInput = page.getByLabel("Search project");
  await searchInput.fill("zebra");
  await expect(page.getByTestId("search-count")).toHaveText("1 result");

  const hit = page.getByRole("button", { name: /zebra check pH/ }).first();
  await expect(hit).toBeVisible();
  await expect(hit).toContainText("Floating note");

  await hit.click();
  await expect(page.getByTestId("active-node")).toHaveText("Dose Groups");
  await expect(page.getByTestId("table-placeholder")).toBeVisible();
  expect(pageErrors).toEqual([]);
});
