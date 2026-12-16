// L4 a11y: the AI Chat panel driven keyboard-only — transcript live
// semantics, tool-confirmation announcement + Run/Cancel reach,
// result-preview Escape, composer hints, Send-button focus retention,
// error Retry, copy confirmation, and conversation-row controls.
// Boots exactly like ai-chat.spec.ts (mock Ollama, no network).
import { expect, test, type Page } from "./fixtures";

async function connectLocal(page: Page) {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");
  return panel;
}

/** Press Tab (or Shift+Tab) until `locator` holds focus, bounded. */
async function tabUntil(page: Page, locator: ReturnType<Page["locator"]>, key: string, max = 8) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    const focused = await locator
      .evaluate((el) => el === document.activeElement)
      .catch(() => false);
    if (focused) return true;
  }
  return false;
}

/** The combined text of the elements a control's aria-describedby names. */
async function describedByText(page: Page, locator: ReturnType<Page["locator"]>) {
  const describedBy = await locator.getAttribute("aria-describedby");
  expect(describedBy, "composer should name its hint via aria-describedby").toBeTruthy();
  const texts: string[] = [];
  for (const id of (describedBy ?? "").split(/\s+/).filter(Boolean)) {
    texts.push((await page.locator(`#${id}`).textContent()) ?? "");
  }
  return texts.join(" ");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html");
});

test("transcript is a polite log: streaming stays silent, completion announced once", async ({ page }) => {
  const panel = await connectLocal(page);
  const log = panel.getByRole("log", { name: "Conversation" });
  await expect(log).toHaveAttribute("aria-live", "polite");

  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("What does this result mean?");
  await page.keyboard.press("Enter");
  await expect(panel.getByText("What does this result mean?")).toBeVisible();

  // The streaming text itself must never be a live region: per-chunk
  // announcements would spam a screen reader token by token.
  const markdown = panel.getByTestId("assistant-markdown");
  await expect(panel.getByText("Partial")).toBeVisible();
  await expect(markdown).toHaveAttribute("aria-live", "off");
  const announcer = panel.getByTestId("chat-announcer");
  await expect(announcer).toHaveText("");

  await expect(panel.getByText("Partial more")).toBeVisible();
  await expect(announcer).toHaveText("");

  // Done (~3s in the mock): exactly one completion announcement.
  await expect(announcer).toContainText("Assistant reply finished.");
  await expect(announcer).toHaveText("Assistant reply finished.");

  // A second reply ends with the identical announcement text. The
  // announcer must clear while it streams, or writing the same text
  // over itself leaves the live region unchanged and a screen reader
  // never re-announces the completion.
  await composer.focus();
  await page.keyboard.type("What does this result mean?");
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(announcer).toHaveText("");
  await expect(announcer).toHaveText("Assistant reply finished.");
});

test("tool confirmation is announced and Run is reachable by keyboard from the composer", async ({ page }) => {
  const panel = await connectLocal(page);
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("tool-confirm please");
  await page.keyboard.press("Enter");

  const row = panel.locator("div", { hasText: "List sheets in the project" }).last();
  // Status word for assistive tech (the ✓/✗/? mark is aria-hidden).
  // The row reads "running" until the mock's confirm lands (~400ms).
  await expect.poll(() => row.evaluate((el) => el.textContent)).toContain("Waiting for confirmation");
  // The confirmation request itself must be announced, once, without
  // the per-second countdown re-announcing inside the alert.
  const alert = panel.getByRole("alert");
  await expect(alert).toContainText("Waiting for confirmation");
  await expect(alert).toContainText("List sheets in the project");
  // The visible summary line, asserted only once the alert exists:
  // the sr-only alert repeats the summary, so a bare getByText for it
  // matches both and trips strict mode. The summary renders in a <p>;
  // the alert is a <span>.
  await expect(panel.locator("p", { hasText: "List sheets in the project" })).toBeVisible();
  const alertText = await alert.textContent();
  await page.waitForTimeout(1300);
  expect(await panel.getByRole("alert").textContent()).toBe(alertText);

  const run = panel.getByRole("button", { name: "Run", exact: true });
  await expect(run).toBeVisible();
  await composer.focus();
  expect(await tabUntil(page, run, "Shift+Tab", 8)).toBe(true);
  await page.keyboard.press("Enter");

  // #95: the raw result hides behind the row's expand control.
  await panel.getByRole("button", { name: /Show details: List sheets/ }).click();
  await expect(panel.getByText("Listed 2 sheets")).toBeVisible();
  await expect.poll(() => row.evaluate((el) => el.textContent)).toContain("Completed");
  await expect(panel.getByRole("alert")).toHaveCount(0);
});

test("a failed tool row names its failed status to assistive tech", async ({ page }) => {
  const panel = await connectLocal(page);
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("tool-error please");
  await page.keyboard.press("Enter");

  await expect(panel.getByText("Table unavailable")).toBeVisible();
  const row = panel.locator("div", { hasText: "Summarize the first table" }).last();
  expect(await row.evaluate((el) => el.textContent)).toContain("Failed");
});

test("result preview closes on Escape and returns focus to its invoker", async ({ page }) => {
  const panel = await connectLocal(page);
  const addResult = panel.getByRole("button", { name: "Add result summary" });
  await addResult.focus();
  await page.keyboard.press("Enter");
  const preview = panel.getByRole("group", { name: "Result summary preview" });
  await expect(preview).toBeFocused();
  // Safest first stop is Cancel, never the accent Include.
  await page.keyboard.press("Tab");
  await expect(panel.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(addResult).toBeFocused();
});

test("composer describes Enter vs Shift+Enter and why Send is blocked", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });

  // Before connecting, the only explanation for the disabled Send is
  // the placeholder — a screen reader needs it via aria-describedby.
  expect(await describedByText(page, composer)).toContain("Connect a provider");

  await connectLocal(page);
  const hint = await describedByText(page, composer);
  expect(hint).toContain("Enter to send");
  expect(hint).toContain("Shift+Enter");
});

test("Shift+Enter inserts a newline instead of sending", async ({ page }) => {
  const panel = await connectLocal(page);
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("first line");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("second line");
  await expect(composer).toHaveValue("first line\nsecond line");
  await page.keyboard.press("Enter");
  await expect(panel.getByText("first line", { exact: false })).toBeVisible();
});

test("activating Send by keyboard keeps focus in the composer", async ({ page }) => {
  const panel = await connectLocal(page);
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("Focus check");
  const send = panel.getByRole("button", { name: "Send" });
  expect(await tabUntil(page, send, "Tab", 4)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(panel.getByText("Partial")).toBeVisible();
  // Send unmounts for Stop mid-run; focus must not drop to <body>.
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? null))
    .toBe("Message");
  // Stop is labelled and reachable while running.
  await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
});

test("stream error offers a keyboard-reachable Retry that resends the turn", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption("openrouter");
  await panel.getByLabel("OpenRouter API key", { exact: true }).fill("test-only-key");
  await panel.getByRole("button", { name: "Connect", exact: true }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("openrouter/free");
  await panel.getByRole("checkbox", { name: /Allow sending messages/ }).check();
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("Trigger the auth-failure probe.");
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("alert")).toContainText("rejected the API key (401 Unauthorized)");

  const retry = panel.getByRole("button", { name: "Retry", exact: true });
  await expect(retry).toBeVisible();
  await retry.focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByText("Partial more")).toBeVisible();
});

test("copy confirmation is announced politely", async ({ page }) => {
  const panel = await connectLocal(page);
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("What does this result mean?");
  await page.keyboard.press("Enter");
  await expect(panel.getByText("Partial more")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Send" })).toBeVisible();

  const copy = panel.getByRole("button", { name: "Copy reply" });
  await copy.focus();
  await page.keyboard.press("Enter");
  await expect(panel.locator("span[role='status']", { hasText: "Copied" }).first()).toContainText("Copied");
});

test("conversation rename and delete controls are visible without hover or focus", async ({ page }) => {
  const panel = await connectLocal(page);
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.focus();
  await page.keyboard.type("What does this result mean?");
  await page.keyboard.press("Enter");
  await expect(panel.getByText("Partial more")).toBeVisible();
  await panel.getByRole("button", { name: "New chat" }).click();
  await panel.getByRole("button", { name: /Conversations/ }).click();
  const rename = panel.getByRole("button", { name: /Rename / });
  await expect(rename).toBeVisible();
  await page.mouse.move(0, 0);
  await expect
    .poll(() => rename.evaluate((el) => getComputedStyle(el).opacity))
    .toBe("1");
  const del = panel.getByRole("button", { name: /Delete / });
  await expect.poll(() => del.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
});

test("Tab from Provider reaches the Model combobox", async ({ page }) => {
  const panel = await connectLocal(page);
  const provider = panel.getByRole("combobox", { name: "Provider", exact: true });
  const model = panel.getByRole("combobox", { name: "Model", exact: true });
  await provider.focus();
  await page.keyboard.press("Tab");
  await expect(model).toBeFocused();
});

test("composer and Send stay reachable at a narrow (200% zoom proxy) width", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 800 });
  const panel = await connectLocal(page);
  await expect(panel.getByRole("textbox", { name: "Message", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Send" })).toBeInViewport();
});
