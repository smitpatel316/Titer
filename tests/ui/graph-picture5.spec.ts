import { expect, test } from "./fixtures";

// Visual proof for the plane5 graph-picture fix (stacked on #154): the
// export-prepare pass bakes crop+rotation into the picture's pixels and
// the merged Plotly layout — the one every export format consumes —
// draws the turned, cropped picture. Before: whole and unrotated.
test("rotated + cropped picture exports turned, in its bounding box", async ({ page }) => {
  await page.goto("/tests/ui/graph-picture5.html");
  await expect(page.getByTestId("ready")).toBeVisible();

  const result = await page.evaluate(async () => {
    const w = window as unknown as { __picSrc: string; __prep?: unknown };
    // Variable specifiers: Vite serves these src modules in dev; a literal
    // would also have to satisfy tsc's extension rules.
    const dyn = (s: string) => import(/* @vite-ignore */ s);
    const m = await dyn("../../src/lib/drawing-object-export.ts");
    const p = await dyn("../../src/views/graphs/plotly.ts");
    const Plotly = await p.loadPlotly();
    const pic = {
      id: "p1",
      kind: "picture",
      x: 220,
      y: 180,
      width: 200,
      height: 100,
      src: w.__picSrc,
      rotation: 90,
      crop: { left: 0, top: 0, width: 0.5, height: 1 },
    };
    const prep = await m.prepareDrawingObjects({ objects: [pic], sheet: { width: 640, height: 460 } });
    const layout = m.withDrawingObjects({ width: 640, height: 460, paper_bgcolor: "#ffffff" }, prep, {
      width: 640,
      height: 460,
    }) as { images?: Record<string, unknown>[] };
    w.__prep = {
      changed: prep.objects[0].src !== pic.src,
      rotation: prep.objects[0].rotation,
      image: layout.images?.[0],
    };
    const el = document.createElement("div");
    el.id = "export-preview";
    el.style.cssText = "width:640px;height:460px";
    document.body.appendChild(el);
    await Plotly.react(el, [], layout, { displayModeBar: false });
    return w.__prep as { changed: boolean; rotation: number; image: Record<string, unknown> };
  });

  expect(result.changed, "pixels were re-encoded (crop+rotation baked)").toBe(true);
  expect(result.rotation, "rotation baked out of the placement").toBe(0);
  // Turned 200×100 box → 100×200 bounding box on a 640×460 sheet.
  expect(Math.abs((result.image.sizex as number) - 100 / 640)).toBeLessThan(1e-9);
  expect(Math.abs((result.image.sizey as number) - 200 / 460)).toBeLessThan(1e-9);

  await page.locator("#export-preview").screenshot({ path: "/tmp/plane5-graph-picture.png" });
});
