import { expect, test } from "./fixtures";

// Visual proof for the plane5 Y-title fix (stacked on #148): at the axis
// extremes the relocated title stays whole inside the sheet — the frame
// proof's screenshots showed its tail/top clipped off the edge.
for (const loc of ["0", "1"] as const) {
  test(`Y title at location ${loc} renders whole inside the sheet`, async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(`/tests/ui/graph-ytitle5.html?loc=${loc}`);

    const plot = page.locator(".js-plotly-plot svg.main-svg").first();
    await expect(plot).toBeVisible();

    const title = page.getByText("My Y Axis Title", { exact: true }).first();
    await expect(title).toBeVisible();
    const box = await title.boundingBox();
    const plotBox = await plot.boundingBox();
    expect(box).not.toBeNull();
    expect(plotBox).not.toBeNull();
    // Whole title within the figure's own box (the clipped cases fell outside).
    expect(box!.x).toBeGreaterThanOrEqual(plotBox!.x);
    expect(box!.y).toBeGreaterThanOrEqual(plotBox!.y);
    expect(box!.x + box!.width).toBeLessThanOrEqual(plotBox!.x + plotBox!.width + 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(plotBox!.y + plotBox!.height + 1);

    await page.screenshot({ path: `/tmp/plane5-ytitle-${loc === "0" ? "low" : "high"}.png` });
  });
}
