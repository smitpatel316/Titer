// Seq 462: the AI Chat panel, driven in a real browser against a mocked
// local Ollama — connect, pick a model, send, stream, stop, clear, and
// the read-only result-summary attachment with its preview + Include.
import { expect, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html");
});

test("AI Chat connects, sends, streams a reply, and starts a new chat", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await expect(panel.getByRole("button", { name: "Connect to local Ollama" })).toBeVisible();

  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  const model = panel.getByRole("combobox", { name: "Model", exact: true });
  await expect(model).toBeVisible();
  await model.selectOption("llama3.2:latest");
  await expect(model).toHaveValue("llama3.2:latest");

  await panel.getByLabel("Message").fill("What does this result mean?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("What does this result mean?")).toBeVisible();
  await expect(panel.getByText("Partial more")).toBeVisible();
  await expect(panel.getByText("Verify AI replies against your results.")).toHaveCount(1);

  await panel.getByRole("button", { name: "New chat" }).click();
  await expect(panel.getByText("What does this result mean?")).toBeHidden();
  await expect(panel.getByText("Partial more")).toBeHidden();
  // The old conversation is kept, not deleted: it waits in the
  // Conversations list under its first-message title.
  await panel.getByRole("button", { name: /Conversations/ }).click();
  await expect(panel.getByText("What does this result mean?")).toBeVisible();
});

test("AI Chat renders an assistant markdown reply, not raw markers", async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html?reply=markdown");
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");

  // The user message itself carries markdown markers and must stay
  // plain text.
  await panel.getByLabel("Message").fill("What is the **median**?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("What is the **median**?")).toBeVisible();

  await expect(panel.getByRole("heading", { name: "Answer", level: 3 })).toBeVisible();
  await expect(panel.locator("strong", { hasText: "24" })).toHaveCount(1);
  await expect(panel.locator("li", { hasText: "first" })).toBeVisible();
  await expect(panel.locator("li", { hasText: "second" })).toBeVisible();
  await expect(panel.locator("code", { hasText: "code" })).toBeVisible();
  await expect(panel.locator(".katex")).toHaveCount(2);
  await expect(panel.locator(".katex-display")).toBeVisible();

  // The user message above keeps its ** markers by design, so the
  // no-raw-markers check is scoped to the assistant reply.
  const assistantText = await panel.getByTestId("assistant-markdown").textContent();
  expect(assistantText).not.toContain("###");
  expect(assistantText).not.toContain("**");
  expect(assistantText).not.toContain("$");
});

test("AI Chat streams a markdown reply in chunks without breaking rendering", async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html?reply=markdown");
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");

  await panel.getByLabel("Message").fill("What is the median?");
  await panel.getByRole("button", { name: "Send" }).click();
  // The first chunk lands ~200ms after send and the stream does not
  // finish until ~1400ms, so a heading visible within 1s rendered
  // mid-stream — while the inline $math$ was still unclosed.
  await expect(panel.getByRole("heading", { name: "Answer", level: 3 })).toBeVisible({ timeout: 1000 });

  await expect(panel.locator(".katex-display")).toBeVisible();
  await expect(panel.locator("strong", { hasText: "24" })).toBeVisible();
  await expect(panel.locator("li", { hasText: "second" })).toBeVisible();
  const assistantText = await panel.getByTestId("assistant-markdown").textContent();
  expect(assistantText).not.toContain("###");
  expect(assistantText).not.toContain("**");
  expect(assistantText).not.toContain("$");
});

test("AI Chat stops a reply mid-stream and marks it stopped", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");

  await panel.getByLabel("Message").fill("Tell me everything.");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("Partial")).toBeVisible();
  await panel.getByRole("button", { name: "Stop" }).click();
  await expect(panel.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(panel.getByText("Partial more")).toBeHidden();
});

test("AI Chat previews the exact snapshot text and includes it explicitly", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");

  const addResult = panel.getByRole("button", { name: "Add result summary" });
  await addResult.focus();
  await addResult.press("Enter");
  const preview = panel.getByRole("group", { name: "Result summary preview" });
  await expect(preview).toBeFocused();
  await expect(panel.getByText("Ask about your analysis")).toBeHidden();
  await expect(preview.getByText(/In plain words: Group A scored higher than group B\./)).toBeVisible();
  await preview.getByRole("button", { name: "Include", exact: true }).click();
  const remove = panel.getByRole("button", { name: "Remove result summary" });
  await expect(remove).toBeVisible();
  await expect(preview).toBeHidden();
  await expect(panel.getByRole("textbox", { name: "Message", exact: true })).toBeFocused();

  await remove.click();
  await expect(addResult).toBeVisible();
});

for (const [id, label, destination, model] of [
  ["openai", "OpenAI", "OpenAI API", "openai-text"],
  ["anthropic", "Anthropic", "Anthropic API", "anthropic-text"],
  ["gemini", "Google Gemini", "Gemini API", "gemini-text"],
  ["openrouter", "OpenRouter", "OpenRouter API", "openrouter/free"],
  ["deepseek", "DeepSeek", "DeepSeek API", "deepseek-text"],
  ["qwen", "Qwen (Alibaba)", "Qwen API (Alibaba Cloud Model Studio)", "qwen-text"],
  ["kimi", "Kimi (Moonshot)", "Moonshot API", "kimi-text"],
  ["glm", "GLM (Zhipu)", "GLM API (Zhipu Z.ai)", "glm-text"],
  ["muse", "Muse (Meta)", "Meta Model API", "muse-text"],
] as const) {
  test(`AI Chat connects to ${label}, requires consent, and streams the selected model`, async ({ page }) => {
    const panel = page.getByLabel("AI Chat");
    await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption(id);
    const key = panel.getByLabel(`${label} API key`, { exact: true });
    await key.fill("test-only-key");
    await panel.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(key).toBeHidden();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("test-only-key");
    await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption(model);
    const send = panel.getByRole("button", { name: "Send" });
    await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize this.");
    await expect(send).toBeDisabled();

    const consent = panel.getByRole("checkbox", {
      name: `Allow sending messages and conversation history to ${destination}`,
      exact: false,
    });
    await expect(consent).not.toBeChecked();
    await consent.check();
    await expect(send).toBeEnabled();
    await send.click();
    await expect(panel.getByText("Partial more")).toBeVisible();
    await expect(panel.getByText(model, { exact: true }).last()).toBeVisible();

    await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption("ollama-local");
    await expect(panel.getByText("Summarize this.")).toBeHidden();
    await expect(panel.getByRole("checkbox", { name: /Allow sending messages/ })).toBeHidden();
    await expect(panel.getByRole("button", { name: "Connect to local Ollama" })).toBeVisible();
  });
}

test("AI Chat restores a stored hosted connection without re-pasting the key", async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html?restore=consent");
  const panel = page.getByLabel("AI Chat");
  await expect(panel.getByRole("combobox", { name: "Provider", exact: true })).toHaveValue("openrouter");
  await expect(panel.getByLabel("OpenRouter API key", { exact: true })).toBeHidden();
  await expect(panel.getByRole("combobox", { name: "Model", exact: true })).toHaveValue("openrouter/free");
  const consent = panel.getByRole("checkbox", {
    name: "Allow sending messages and conversation history to OpenRouter",
    exact: false,
  });
  await expect(consent).toBeChecked();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("test-only-key");
  await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize this.");
  await expect(panel.getByRole("button", { name: "Send" })).toBeEnabled();
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("Partial more")).toBeVisible();
  await expect(panel.getByText("openrouter/free", { exact: true }).last()).toBeVisible();
});

test("AI Chat restores a stored hosted connection but still requires consent", async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html?restore=noconsent");
  const panel = page.getByLabel("AI Chat");
  await expect(panel.getByRole("combobox", { name: "Model", exact: true })).toHaveValue("openrouter/free");
  const consent = panel.getByRole("checkbox", {
    name: "Allow sending messages and conversation history to OpenRouter",
    exact: false,
  });
  await expect(consent).not.toBeChecked();
  await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize this.");
  await expect(panel.getByRole("button", { name: "Send" })).toBeDisabled();
  await consent.check();
  await expect(panel.getByRole("button", { name: "Send" })).toBeEnabled();
});

test("AI Chat rejects a bad hosted key at connect instead of showing Connected", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption("openrouter");
  await panel.getByLabel("OpenRouter API key", { exact: true }).fill("bad-key");
  await panel.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Could not connect. Check the provider API key, API access, and connection.");
  await expect(panel.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Connect", exact: true })).toBeVisible();
});

test("AI Chat surfaces a stream auth error instead of a generic interruption", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption("openrouter");
  await panel.getByLabel("OpenRouter API key", { exact: true }).fill("test-only-key");
  await panel.getByRole("button", { name: "Connect", exact: true }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("openrouter/free");
  await panel.getByRole("checkbox", { name: /Allow sending messages/ }).check();
  await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Trigger the auth-failure probe.");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByRole("alert")).toContainText("rejected the API key (401 Unauthorized)");
  await expect(panel.getByText("The provider interrupted the reply.")).toHaveCount(0);
  // Seq 752: the failure is an error entry on the turn itself, naming
  // provider + model, with a Retry that re-runs the user turn.
  await expect(panel.getByRole("alert")).toContainText("OpenRouter · openrouter/free");
  await expect(panel.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Send" })).toBeVisible();
});

test("AI Chat fits the inspector at a narrow width with a result preview open", async ({ page }) => {
  await page.setViewportSize({ width: 220, height: 600 });
  const panel = page.getByRole("region", { name: "AI Chat" });
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("button", { name: "Add result summary" }).click();
  const heading = panel.getByRole("heading", { name: "AI Chat" });
  expect(await heading.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await heading.evaluate((element) => element.clientWidth),
  );
  await expect(panel.getByRole("button", { name: "Include", exact: true })).toBeInViewport();
  await expect(panel.getByRole("button", { name: "Send" })).toBeInViewport();
  expect(await panel.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(220);
});

test("AI Chat confirms the canonical custom destination before sending", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption("custom-openai");
  await panel.getByLabel("Custom (OpenAI-compatible) API key", { exact: true }).fill("test-only-key");
  const connect = panel.getByRole("button", { name: "Connect", exact: true });
  await expect(connect).toBeDisabled();
  await panel.getByLabel("Base URL", { exact: true }).fill("https://provider.example/v1");
  await panel.getByLabel("Model ID (optional)", { exact: true }).fill("acme-chat");
  await connect.click();
  await expect(panel.getByRole("combobox", { name: "Model", exact: true })).toHaveValue("acme-chat");
  await expect(panel.getByText(/To: https:\/\/provider\.example\/v1\//)).toBeVisible();
  const consent = panel.getByRole("checkbox", { name: /Allow sending messages.*https:\/\/provider\.example\/v1\// });
  await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize this.");
  const send = panel.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();
  await consent.check();
  await send.click();
  await expect(panel.getByText("Partial more")).toBeVisible();
});

test("AI Chat can select and send to a paid OpenRouter text model", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption("openrouter");
  await panel.getByLabel("OpenRouter API key", { exact: true }).fill("test-only-key");
  await panel.getByRole("button", { name: "Connect", exact: true }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("fixture/paid-text");
  await panel.getByRole("checkbox", { name: /Allow sending messages.*OpenRouter API/ }).check();
  await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize this.");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("Partial more")).toBeVisible();
});

// The AI Chat sidebar stays docked and its composer stays reachable
// after a long reply: the panel is a flex sibling the sheet reflows
// around (Bug B), and the Send button stays above the status bar
// (Bug A). Regression: WithInspector claimed `h-full` of main — the
// TabBar + save strip's 76px — so a long reply's min-content let it
// overflow the window by that much, pushing the composer under the
// status bar. The AppShell fixture reproduces the app's height chain
// (row + status bar, main with TabBar + save strip + WithInspector).
test("AI Chat composer stays visible and the panel stays docked after a long reply", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.setViewportSize({ width: 1120, height: 720 });
  await page.goto("/tests/ui/ai-chat-appshell.html?reply=long&restore=consent");
  // The region, not getByLabel: the panel header's "Hide AI Chat" button
  // also matches that label and breaks strict mode on boundingBox().
  const panel = page.getByRole("region", { name: "AI Chat" });
  await panel.getByRole("textbox", { name: "Message", exact: true }).fill("What tools can you use?");
  await expect(panel.getByRole("button", { name: "Send" })).toBeEnabled();
  await panel.getByRole("button", { name: "Send" }).click();
  // The long reply's last section: the stream is done.
  await expect(panel.getByRole("heading", { name: "Utilities & Diagnostics", level: 3 })).toBeVisible();
  await expect(panel.getByText("Ask me to run any of these")).toBeVisible();
  // Bug A: the composer + Send stay inside the window, above the status bar.
  // (Playwright boxes are x/y/width/height; bottom = y + height.) The
  // viewport is 720 tall and the status bar is h-7 (28px), so the bar
  // starts at y=692 — compare against its box, not the viewport bottom,
  // or a composer ending at e.g. y=710 would overlap the bar and pass.
  const statusBox = await page.getByTestId("statusbar").boundingBox();
  expect(statusBox).not.toBeNull();
  await expect(panel.getByRole("button", { name: "Send" })).toBeInViewport();
  const sendBox = await panel.getByRole("button", { name: "Send" }).boundingBox();
  expect(sendBox).not.toBeNull();
  expect(sendBox!.y + sendBox!.height).toBeLessThanOrEqual(statusBox!.y);
  const panelBox = await panel.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(statusBox!.y);
  // Bug B: the panel docks — the sheet ends where the panel begins.
  const sheetBox = await page.getByTestId("sheet").boundingBox();
  const asideBox = await page.locator("aside").boundingBox();
  expect(sheetBox).not.toBeNull();
  expect(asideBox).not.toBeNull();
  expect(Math.abs(sheetBox!.x + sheetBox!.width - asideBox!.x)).toBeLessThanOrEqual(1);
  expect(asideBox!.y + asideBox!.height).toBeLessThanOrEqual(statusBox!.y);
  expect(pageErrors).toEqual([]);
});

// Seq 752 (Dec 14, 2026): Smit's turn completed after 8 tool calls,
// but the final reply landed below the fold and the generation gap
// after the tools showed nothing — the conversation looked silently
// dead. The panel must show a generating indicator during the gap
// and auto-scroll the final text into view on completion.
test("AI Chat shows generating after tool calls and auto-scrolls to the final reply (seq 752)", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 560 });
  await page.goto("/tests/ui/ai-chat.html?reply=tools-gap");
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");
  await panel.getByLabel("Message").fill("Which table is the viability one?");
  await panel.getByRole("button", { name: "Send" }).click();
  // Tool rows land, then the gap: the indicator names the state.
  await expect(panel.getByText(/List tables/)).toBeVisible();
  await expect(panel.getByText("Tools finished — generating reply…")).toBeVisible();
  // The final text arrives below where the fold was; completion
  // scrolls it into view without the user touching the scrollbar.
  const finalLine = panel.getByText("Which table should I use, t-viab or t-panc?");
  await expect(finalLine).toBeVisible();
  await expect(finalLine).toBeInViewport();
  await expect(panel.getByText(/generating reply/)).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Send" })).toBeVisible();
});

test("AI Chat auto-scroll respects a user who scrolled up to read (seq 752)", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 560 });
  await page.goto("/tests/ui/ai-chat.html?reply=tools-gap");
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");
  // First turn fills the transcript past the fold.
  await panel.getByLabel("Message").fill("Which table is the viability one?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("Which table should I use, t-viab or t-panc?")).toBeInViewport();
  // Second turn: scroll to the top during the generation gap — the
  // completion must not yank the user away from what they are reading.
  await panel.getByLabel("Message").fill("And the pancreas one?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText(/generating reply/)).toBeVisible();
  const viewport = panel.locator("div.overflow-y-auto").first();
  await viewport.evaluate((element) => {
    element.scrollTop = 0;
    element.dispatchEvent(new Event("scroll"));
  });
  await expect(panel.getByText("Which table should I use, t-viab or t-panc?")).toHaveCount(2);
  await expect(panel.getByRole("button", { name: "Send" })).toBeVisible();
  const scrollTop = await viewport.evaluate((element) => element.scrollTop);
  expect(scrollTop).toBeLessThan(40);
});

test("AI Chat collapses tool rows to plain labels; raw JSON expands, errors stay visible", async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html?reply=tools");
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption("llama3.2:latest");
  await panel.getByLabel("Message").fill("Read the viability graph");
  await panel.getByRole("button", { name: "Send" }).click();

  // Assistant text is primary; the done row is just check + label.
  await expect(panel.getByText("The viability graph is an XY scatter.")).toBeVisible();
  const row = panel.getByRole("button", { name: "Show details: Read g-viab graph" });
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("aria-expanded", "false");
  await expect(panel.getByText(/xy-scatter/)).toBeHidden();
  await expect(panel.getByText(/"graph_type"/)).toBeHidden();

  // The error outcome is visible without expanding anything, and it
  // is part of the expand control's accessible name.
  await expect(panel.getByText(/Read g-missing graph — Failed: no such graph/)).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Show details: Read g-missing graph — Failed: no such graph" }),
  ).toBeVisible();

  // Expanding reveals the raw JSON; collapsing hides it again.
  await row.click();
  await expect(panel.getByRole("button", { name: "Hide details: Read g-viab graph" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(panel.getByText(/"graph_type":"xy-scatter"/)).toBeVisible();
  await panel.getByRole("button", { name: "Hide details: Read g-viab graph" }).click();
  await expect(panel.getByText(/"graph_type"/)).toBeHidden();
});
