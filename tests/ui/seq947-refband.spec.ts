import { expect, test } from "./fixtures";

// Seq 947: a reference line gains a band from the Format panel — a typed
// ± amount first, then a group spread — and Plotly draws the shaded rect
// under the line. Headless mocked-bridge evidence (the fixture page over
// the real GraphView + store): UI gesture → stored refLines → drawn shapes.

type BandShape = { type?: string; y0?: number; y1?: number; x0?: number; x1?: number; fillcolor?: string };

type RefLineLike = { value: number; band?: { kind?: string; group?: string; amount?: number } };

async function refLines(page: import("./fixtures").Page): Promise<RefLineLike[] | null> {
  return page.evaluate(
    () => (window as unknown as { __seq947RefLines?: unknown }).__seq947RefLines ?? null,
  ) as Promise<RefLineLike[] | null>;
}

async function bandRects(page: import("./fixtures").Page): Promise<BandShape[]> {
  return page.evaluate(() => {
    const el = document.querySelector(".js-plotly-plot") as
      | (HTMLElement & { _fullLayout?: { shapes?: BandShape[] }; layout?: { shapes?: BandShape[] } })
      | null;
    const shapes = el?._fullLayout?.shapes ?? el?.layout?.shapes ?? [];
    return shapes.filter((s) => s.type === "rect");
  });
}

async function openAxes(page: import("./fixtures").Page) {
  const axes = page.getByRole("button", { name: "Axes", exact: true }).and(page.locator("[aria-expanded]"));
  await expect(axes).toBeVisible({ timeout: 120000 });
  if ((await axes.getAttribute("aria-expanded")) !== "true") await axes.click();
  await expect(axes).toHaveAttribute("aria-expanded", "true");
}

test("a typed ± band on a new reference line draws its rect under the line", async ({ page }) => {
  await page.goto("/tests/ui/seq947-refband.html", { waitUntil: "commit" });
  await openAxes(page);
  await expect(page.getByRole("button", { name: "Add Reference Line" })).toBeVisible();
  await page.getByRole("button", { name: "Add Reference Line" }).click();

  await expect.poll(async () => (await refLines(page))?.length).toBe(1);
  const line = (await refLines(page)) as { value: number }[];
  const at = line[0].value;

  const bandSelect = page.getByRole("group", { name: "Band" }).locator("select");
  await bandSelect.selectOption("plusminus");
  await expect.poll(async () => ((await refLines(page)) as { band?: { kind?: string } }[])?.[0]?.band?.kind).toBe("plusminus");

  const amount = page.getByRole("spinbutton", { name: "Band ±" });
  await amount.fill("2");
  await amount.press("Tab");
  await expect
    .poll(async () => ((await refLines(page)) as { band?: { amount?: number } }[])?.[0]?.band?.amount)
    .toBe(2);

  await expect
    .poll(async () => {
      const rects = await bandRects(page);
      return rects.length === 1 && Math.abs((rects[0]!.y0 ?? NaN) - (at - 2)) < 1e-9 && Math.abs((rects[0]!.y1 ?? NaN) - (at + 2)) < 1e-9;
    })
    .toBe(true);
  const [rect] = await bandRects(page);
  expect(rect!.fillcolor).toContain("rgba(");
});

test("a group SD band spans the sham group's own spread", async ({ page }) => {
  await page.goto("/tests/ui/seq947-refband.html", { waitUntil: "commit" });
  await openAxes(page);
  await page.getByRole("button", { name: "Add Reference Line" }).click();
  await expect.poll(async () => (await refLines(page))?.length).toBe(1);
  const at = ((await refLines(page)) as { value: number }[])[0].value;

  await page.getByRole("group", { name: "Band" }).locator("select").selectOption("sd");
  await expect
    .poll(async () => ((await refLines(page)) as { band?: { kind?: string; group?: string } }[])?.[0]?.band?.group)
    .toBe("Sham");

  // Sham is [10, 11, 12, 13, 14]: SD = sqrt(2.5).
  const sd = Math.sqrt(2.5);
  await expect
    .poll(async () => {
      const rects = await bandRects(page);
      return rects.length === 1 && Math.abs((rects[0]!.y0 ?? NaN) - (at - sd)) < 1e-9 && Math.abs((rects[0]!.y1 ?? NaN) - (at + sd)) < 1e-9;
    })
    .toBe(true);
});
