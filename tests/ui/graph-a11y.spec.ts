import { expect, test } from "./fixtures";

// L5 graph-view accessibility pins. Keyboard-only paths (Tab loops, Enter,
// Space) with screen-reader semantics asserted on the DOM: the Plotly canvas
// must be a focusable, named image (graph name, type, series, row count),
// format-panel fields must carry accessible names, section buttons must
// expose aria-expanded, segmented choices must expose their pressed state,
// regeneration and empty states must announce through a polite live region,
// and the canvas plus resize sliders must keep a visible focus indicator at
// a 200%-zoom-sized viewport. Written against the unmodified base first:
// every test below failed there (canvas role=presentation + no tab stop,
// unnamed inputs, aria-expanded=null, no live region).

/** Press Tab (bounded) until the focused element matches `match`. */
async function tabUntil(
  page: import("@playwright/test").Page,
  match: (desc: { label: string | null; text: string }) => boolean,
  max = 45,
): Promise<{ label: string | null; text: string }> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const desc = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      return {
        label: e?.getAttribute("aria-label") ?? null,
        text: (e?.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 80),
      };
    });
    if (match(desc)) return desc;
  }
  throw new Error("tabUntil: no matching stop within bound");
}

const canvasName = /Group Comparison[\s\S]*Individual values[\s\S]*Ctrl[\s\S]*Treated/;

test("canvas is Tab-reachable before the resize sliders and names the graph, type, series and rows", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/tests/ui/graph-a11y.html", { waitUntil: "commit" });
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });

  const canvas = page.getByRole("img", { name: canvasName });
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute("aria-label", /4 (data )?rows/);

  // Exact keyboard path: Tab from the page top reaches the canvas, and the
  // canvas stop comes before the "Resize width" slider stop.
  const first = await tabUntil(page, (d) => (d.label ?? "").includes("Group Comparison"));
  expect(first.label).toMatch(canvasName);
  await expect(canvas).toBeFocused();
  const next = await tabUntil(page, (d) => d.label === "Resize width");
  expect(next.label).toBe("Resize width");
});

test("Text section Title field is reachable by Tab, named, and its typed title reaches the canvas name", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/tests/ui/graph-a11y.html", { waitUntil: "commit" });
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });

  // Expand the Text section with the keyboard, then Tab to its Title field.
  // (The drawing bar's Text tool button shares the name; the section button
  // is the one carrying aria-expanded.)
  const textSection = page.getByRole("button", { name: "Text", exact: true }).and(page.locator("[aria-expanded]"));
  await textSection.focus();
  await page.keyboard.press("Enter");
  await expect(textSection).toHaveAttribute("aria-expanded", "true");

  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await expect(title).toBeVisible();
  await tabUntil(page, (d) => d.label === "Title", 15);
  await expect(title).toBeFocused();
  await page.keyboard.type("Dose Response");
  await page.keyboard.press("Tab"); // blur leaves the field; the title applies
  await expect(page.getByRole("img", { name: /Dose Response/ }).first()).toBeVisible();
});

test("section buttons expose aria-expanded and segmented choices expose aria-pressed", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/tests/ui/graph-a11y.html", { waitUntil: "commit" });
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });

  const statistics = page.getByRole("button", { name: "Statistics", exact: true });
  await expect(statistics).toHaveAttribute("aria-expanded", "true"); // open by default
  const dataSection = page.getByRole("button", { name: "Data", exact: true });
  await expect(dataSection).toHaveAttribute("aria-expanded", "false");
  // Collapsed: the content div is not rendered, so aria-controls must not
  // dangle at a missing id (review fix: it pointed at a nonexistent node).
  await expect(dataSection).not.toHaveAttribute("aria-controls", /.+/);
  await dataSection.focus();
  await page.keyboard.press("Enter");
  await expect(dataSection).toHaveAttribute("aria-expanded", "true");
  // Expanded: aria-controls resolves to the rendered content element.
  const controlsId = await dataSection.getAttribute("aria-controls");
  expect(controlsId).toBeTruthy();
  await expect(page.locator(`[id="${controlsId}"]`)).toBeAttached();

  // Export ▸ Background segmented control: White starts pressed; Space on
  // Transparent (reached by Tab) moves the pressed state.
  const exportSection = page.getByRole("button", { name: "Export", exact: true });
  await exportSection.focus();
  await page.keyboard.press("Enter");
  const white = page.getByRole("button", { name: "White", exact: true });
  const transparent = page.getByRole("button", { name: "Transparent", exact: true });
  await expect(white).toHaveAttribute("aria-pressed", "true");
  await expect(transparent).toHaveAttribute("aria-pressed", "false");
  await tabUntil(page, (d) => d.text === "Transparent", 40);
  await expect(transparent).toBeFocused();
  await page.keyboard.press(" ");
  await expect(transparent).toHaveAttribute("aria-pressed", "true");
  await expect(white).toHaveAttribute("aria-pressed", "false");
});

test("regeneration after a data edit updates the canvas name and announces politely", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/tests/ui/graph-a11y.html", { waitUntil: "commit" });
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });

  const canvas = page.getByRole("img", { name: canvasName });
  await expect(canvas).toHaveAttribute("aria-label", /4 (data )?rows/);
  const status = page
    .getByRole("status")
    .filter({ hasText: /Graph updated/ })
    .first();
  await expect(status).toContainText(/4 (data )?rows/);

  // Keyboard: Tab to the fixture's edit button and press Enter.
  await tabUntil(page, (d) => d.text === "Add data row", 6);
  await page.keyboard.press("Enter");

  await expect(canvas).toHaveAttribute("aria-label", /5 (data )?rows/);
  await expect(status).toContainText(/5 (data )?rows/);
});

test("empty graph state is announced and carries status semantics", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/tests/ui/graph-a11y.html", { waitUntil: "commit" });
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });

  await tabUntil(page, (d) => d.text === "Show Empty Graph", 6);
  await page.keyboard.press("Enter");

  const empty = page.getByText("Enter numeric data in the source table to draw this graph.");
  await expect(empty).toBeVisible();
  // Single announcer (review fix): the visible message is plain text and the
  // sr-only polite live region below carries the announcement — two
  // role=status regions announced the empty state twice.
  const role = await empty.evaluate((el) => el.getAttribute("role"));
  expect(role).not.toBe("status");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /no data/i })
      .first(),
  ).toContainText(/no data/i);
});

test("at a 200% zoom viewport the canvas stays reachable and slider focus is visible", async ({ page }) => {
  test.setTimeout(120000);
  // Half of 1400x900: the layout a 200% browser zoom presents.
  await page.setViewportSize({ width: 700, height: 450 });
  await page.goto("/tests/ui/graph-a11y.html", { waitUntil: "commit" });
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible({ timeout: 120000 });

  const canvas = page.getByRole("img", { name: canvasName });
  await expect(canvas).toBeVisible();
  await tabUntil(page, (d) => (d.label ?? "").includes("Group Comparison"), 20);
  await expect(canvas).toBeFocused();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x + box!.width).toBeLessThanOrEqual(700);

  const sliderDesc = await tabUntil(page, (d) => d.label === "Resize width", 10);
  expect(sliderDesc.label).toBe("Resize width");
  const indicator = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { outline: cs.outlineStyle, shadow: cs.boxShadow };
  });
  // A keyboard focus indicator must show: an outline or a ring shadow
  // (a background tint alone failed this on the base).
  expect(indicator.outline === "none" ? indicator.shadow : indicator.outline).not.toBe("none");
  expect(indicator.shadow === "none" && indicator.outline === "none").toBe(false);
});
