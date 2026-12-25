import { expect, test } from "./fixtures";

// Lane G (seq 415–421, 425): the drawing-object layer's keyboard paths —
// numeric placement, nudge, rotation, lock — plus marquee select and
// ruler guides, driven through the real GraphView.

test("numeric placement, nudge, rotation and lock move the selected object", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/layout-objects3.html");

  const text = page.getByRole("button", { name: "text object" });
  await expect(text).toBeVisible();
  await text.click();

  const xInput = page.getByLabel("X (px)");
  await expect(xInput).toHaveValue("40");
  await xInput.fill("123");
  await xInput.press("Enter");
  await expect(xInput).toHaveValue("123");

  // Keyboard nudge: one ArrowRight is one sheet px (416/421).
  await text.focus();
  await page.keyboard.press("ArrowRight");
  await expect(xInput).toHaveValue("124");

  // Rotation field turns the object about its centre (417).
  const rotation = page.getByLabel("Rotation (°)");
  await rotation.fill("30");
  await rotation.press("Enter");
  await expect(text).toHaveAttribute("style", /rotate\(30deg\)/);

  // Locked: nudge no longer moves it (419).
  await page.getByLabel("Lock object").check();
  await text.focus();
  await page.keyboard.press("ArrowRight");
  await expect(xInput).toHaveValue("124");
});

test("marquee mode selects by drag and a ruler drag adds a guide", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/layout-objects3.html");

  await expect(page.getByRole("button", { name: "text object" })).toBeVisible();
  await page.getByLabel("Marquee select mode").check();

  const textBox = await page.getByRole("button", { name: "text object" }).boundingBox();
  const rectBox = await page.getByRole("button", { name: "rect object" }).boundingBox();
  expect(textBox && rectBox).toBeTruthy();
  await page.mouse.move(textBox!.x - 24, textBox!.y - 16);
  await page.mouse.down();
  await page.mouse.move(rectBox!.x + rectBox!.width + 24, rectBox!.y + rectBox!.height + 16, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "text object, selected" })).toBeVisible();
  await expect(page.getByRole("button", { name: "rect object, selected" })).toBeVisible();

  await page.getByLabel("Rulers", { exact: true }).check();
  const ruler = page.getByLabel(/Horizontal ruler/);
  await expect(ruler).toBeVisible();
  const rulerBox = await ruler.boundingBox();
  expect(rulerBox).toBeTruthy();
  await page.mouse.move(rulerBox!.x + 120, rulerBox!.y + 4);
  await page.mouse.down();
  await page.mouse.move(rulerBox!.x + 170, rulerBox!.y + 4, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('[aria-label^="Vertical guide at"]')).toHaveCount(1);
});

test("sweep170 marquee Escape and pointercancel leave the selection untouched", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });

  for (const cancel of ["Escape", "pointercancel"] as const) {
    await page.goto("/tests/ui/layout-objects3.html");
    await expect(page.getByRole("button", { name: "text object" })).toBeVisible();
    // Pre-select the text object: a cancelled marquee must neither
    // clear it nor add the rect the rectangle covers.
    await page.getByRole("button", { name: "text object" }).click();
    await expect(page.getByRole("button", { name: "text object, selected" })).toBeVisible();
    await page.getByLabel("Marquee select mode").check();

    const textBox = await page.getByRole("button", { name: "text object, selected" }).boundingBox();
    const rectBox = await page.getByRole("button", { name: "rect object" }).boundingBox();
    expect(textBox && rectBox).toBeTruthy();
    await page.mouse.move(textBox!.x - 24, textBox!.y - 16);
    await page.mouse.down();
    await page.mouse.move(rectBox!.x + rectBox!.width + 24, rectBox!.y + rectBox!.height + 16, { steps: 8 });
    if (cancel === "Escape") await page.keyboard.press("Escape");
    else await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointercancel")));
    await page.mouse.move(rectBox!.x + rectBox!.width + 40, rectBox!.y + rectBox!.height + 24, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "text object, selected" })).toBeVisible();
    await expect(page.getByRole("button", { name: "rect object, selected" })).toHaveCount(0);
  }
});

test("sweep170 ruler-guide Escape and pointercancel commit no guide; normal drag still adds one", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });

  for (const cancel of ["Escape", "pointercancel"] as const) {
    await page.goto("/tests/ui/layout-objects3.html");
    await expect(page.getByRole("button", { name: "text object" })).toBeVisible();
    await page.getByLabel("Rulers", { exact: true }).check();
    const ruler = page.getByLabel(/Horizontal ruler/);
    await expect(ruler).toBeVisible();
    const rulerBox = await ruler.boundingBox();
    expect(rulerBox).toBeTruthy();

    await page.mouse.move(rulerBox!.x + 120, rulerBox!.y + 4);
    await page.mouse.down();
    await page.mouse.move(rulerBox!.x + 170, rulerBox!.y + 4, { steps: 5 });
    await expect(page.locator('[aria-label^="Vertical guide at"]')).toHaveCount(1); // preview
    if (cancel === "Escape") await page.keyboard.press("Escape");
    else await page.evaluate(() => window.dispatchEvent(new PointerEvent("pointercancel")));
    await expect(page.locator('[aria-label^="Vertical guide at"]')).toHaveCount(0); // preview dropped
    await page.mouse.move(rulerBox!.x + 220, rulerBox!.y + 4, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('[aria-label^="Vertical guide at"]')).toHaveCount(0);

    // A normal ruler drag afterwards still places a guide.
    const box2 = await ruler.boundingBox();
    await page.mouse.move(box2!.x + 120, box2!.y + 4);
    await page.mouse.down();
    await page.mouse.move(box2!.x + 170, box2!.y + 4, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('[aria-label^="Vertical guide at"]')).toHaveCount(1);
  }
});
