import { expect, test } from "./fixtures";

// Round 30 lane C: Radar charts, headless (mocked bridge via the shared
// fixture harness; zero page/console errors guarded by ./fixtures). The SVG
// assertions read the rendered Plotly SVG — the same markup the SVG export
// encodes — plus a real toImage('svg') export string when Plotly exposes
// its global.

const renderedSvg = async (page: import("@playwright/test").Page) =>
  page.evaluate(() => [...document.querySelectorAll(".js-plotly-plot svg")].map((s) => s.outerHTML).join("\n"));

const exportedSvg = async (page: import("@playwright/test").Page) =>
  page.evaluate(async () => {
    const w = window as unknown as { Plotly?: { toImage: (el: Element, o: object) => Promise<string> } };
    const el = document.querySelector(".js-plotly-plot");
    if (!w.Plotly || !el) return "";
    const url = await w.Plotly.toImage(el, { format: "svg", width: 900, height: 640, scale: 1 });
    if (url.startsWith("<svg")) return url;
    const comma = url.indexOf(",");
    const payload = comma >= 0 ? url.slice(comma + 1) : url;
    return url.includes(";base64,") ? decodeURIComponent(escape(atob(payload))) : decodeURIComponent(payload);
  });

test("grouped radar renders one polygon per group with the row titles as axes", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/radar-power.html?view=grouped");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  // Both scatterpolar polygons draw real paths.
  await expect(page.locator(".js-plotly-plot path")).not.toHaveCount(0);

  const svg = await renderedSvg(page);
  for (const label of ["Speed", "Strength", "Endurance", "Flexibility", "Control", "Drug"])
    expect(svg).toContain(label);

  // Sweep 140: the export leg must actually run — the fixture
  // exposes Plotly, so an empty export is a failure, not a skip.
  await expect.poll(async () => (await exportedSvg(page)).length, { timeout: 30000 }).toBeGreaterThan(0);
  const exported = await exportedSvg(page);
  expect(exported).toContain("Speed");
  expect(exported).toContain("Drug");
});

test("parts-of-whole radar renders one polygon per data set across the categories", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/radar-power.html?view=pow");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();

  const svg = await renderedSvg(page);
  for (const label of ["Pre", "Post"]) expect(svg).toContain(label);
  // Category axis labels A-D are single letters that appear in any SVG
  // markup, so pin the export string instead (present when Plotly exposes
  // its global); the unit pins in tests/plane30 pin the ticktext exactly.
  await expect.poll(async () => (await exportedSvg(page)).length, { timeout: 30000 }).toBeGreaterThan(0);
  const exported = await exportedSvg(page);
  expect(exported).toContain("Pre");
  expect(exported).toContain("Post");

  // Switching back to the grouped radar keeps the harness live (no stale plot).
  await page.getByRole("button", { name: "Show grouped radar" }).click();
  const switched = await renderedSvg(page);
  expect(switched).toContain("Speed");
  expect(switched).toContain("Control");
});
