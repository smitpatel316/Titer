import { expect, test } from "./fixtures";

// Plane31 lane A: Venn + UpSet from a Multiple Variables table (each
// variable a set), headless (mocked bridge via the shared fixture
// harness; zero page/console errors guarded by ./fixtures) — simulated/
// local only, honestly labelled: this is the mocked-bridge browser leg,
// not a native leg. The SVG assertions read the rendered main-svg — the
// same shapes/texts Plotly's SVG export encodes — plus, when the Plotly
// global is present, a real toImage('svg') export string.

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

test("Venn renders three labelled circles from a Multiple Variables table", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/plane31-venn-upset.html?view=venn");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  await expect(page.locator(".js-plotly-plot .shapelayer path")).toHaveCount(3);

  const svg = await renderedSvg(page);
  for (const label of ["Alpha", "Beta", "Gamma", "3"]) expect(svg).toContain(label);

  const exported = await exportedSvg(page);
  if (exported) {
    expect(exported).toContain("Alpha");
    expect(exported).toContain("Gamma");
  }
});

test("UpSet renders from the same Multiple Variables table and switching keeps the harness live", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto("/tests/ui/plane31-venn-upset.html?view=upset");

  const plot = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(plot).toBeVisible();
  await expect(page.locator(".js-plotly-plot .barlayer path")).not.toHaveCount(0);

  const svg = await renderedSvg(page);
  for (const label of ["Alpha", "Beta", "Gamma", "Intersection", "Intersection size", "Set size"])
    expect(svg).toContain(label);

  const exported = await exportedSvg(page);
  if (exported) {
    expect(exported).toContain("Alpha");
    expect(exported).toContain("Intersection size");
  }

  await page.getByRole("button", { name: "Show Venn" }).click();
  await expect(page.locator(".js-plotly-plot .shapelayer path")).toHaveCount(3);
});
