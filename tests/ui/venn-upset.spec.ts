import { expect, test } from "./fixtures";

// Seq 939: Venn + UpSet from a grouped membership table, headless (mocked
// bridge via the shared fixture harness; zero page/console errors guarded by
// ./fixtures). The SVG assertions read the rendered main-svg — the same
// shapes/texts Plotly's SVG export encodes — plus, when the Plotly global is
// present, a real toImage('svg') export string.

// Plotly splits layers across sibling <svg> elements (annotations are not in
// main-svg), so the rendered SVG text is every svg's markup joined.
const renderedSvg = async (page: import("@playwright/test").Page) =>
  page.evaluate(() => [...document.querySelectorAll(".js-plotly-plot svg")].map((s) => s.outerHTML).join("\n"));

test("Venn renders three labelled circles from a grouped table", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/venn-upset.html?view=venn");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  await expect(page.locator(".js-plotly-plot .shapelayer path")).toHaveCount(3);

  const svg = await renderedSvg(page);
  for (const label of ["Alpha", "Beta", "Gamma", "3"]) expect(svg).toContain(label);

  // A real SVG export string, when Plotly exposes its global.
  const exported = await page.evaluate(async () => {
    const w = window as unknown as { Plotly?: { toImage: (el: Element, o: object) => Promise<string> } };
    const el = document.querySelector(".js-plotly-plot");
    if (!w.Plotly || !el) return "";
    const url = await w.Plotly.toImage(el, { format: "svg", width: 900, height: 640, scale: 1 });
    // toImage returns a data URL for SVG: decode before searching it.
    if (url.startsWith("<svg")) return url;
    const comma = url.indexOf(",");
    const payload = comma >= 0 ? url.slice(comma + 1) : url;
    return url.includes(";base64,") ? decodeURIComponent(escape(atob(payload))) : decodeURIComponent(payload);
  });
  // Sweep 140: fixture exposes Plotly; empty export fails, never skips.
  expect(exported).not.toBe("");
  expect(exported).toContain("Alpha");
  expect(exported).toContain("Gamma");
});

test("UpSet renders intersection bars, set bars and the matrix from the same table", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/venn-upset.html?view=upset");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  // Both bar traces draw real bar paths.
  await expect(page.locator(".js-plotly-plot .barlayer path")).not.toHaveCount(0);

  const svg = await renderedSvg(page);
  for (const label of ["Alpha", "Beta", "Gamma", "Intersection", "Intersection size", "Set size"]) expect(svg).toContain(label);

  // The Format panel offers the intersection order for this graph kind
  // (its DATA section starts collapsed, as in the app).
  await page.getByRole("button", { name: "Data" }).click();
  await expect(page.getByText("Intersection order").first()).toBeVisible();

  const exported = await page.evaluate(async () => {
    const w = window as unknown as { Plotly?: { toImage: (el: Element, o: object) => Promise<string> } };
    const el = document.querySelector(".js-plotly-plot");
    if (!w.Plotly || !el) return "";
    const url = await w.Plotly.toImage(el, { format: "svg", width: 900, height: 640, scale: 1 });
    if (url.startsWith("<svg")) return url;
    const comma = url.indexOf(",");
    const payload = comma >= 0 ? url.slice(comma + 1) : url;
    return url.includes(";base64,") ? decodeURIComponent(escape(atob(payload))) : decodeURIComponent(payload);
  });
  expect(exported).not.toBe("");
  expect(exported).toContain("Alpha");
  expect(exported).toContain("Intersection size");

  // Switching back to the Venn keeps the harness live (no stale plot).
  await page.getByRole("button", { name: "Show Venn" }).click();
  await expect(page.locator(".js-plotly-plot .shapelayer path")).toHaveCount(3);
});
