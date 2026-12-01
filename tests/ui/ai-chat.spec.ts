// Seq 462: the AI Chat panel, driven in a real browser against a mocked
// local Ollama — connect, pick a model, send, stream, stop, clear, and
// the read-only result-summary attachment with its preview + Include.
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/tests/ui/ai-chat.html");
});

test("AI Chat connects, sends, streams a reply, and clears", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await expect(panel.getByRole("button", { name: "Connect to local Ollama" })).toBeVisible();

  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  const model = panel.getByLabel("Model");
  await expect(model).toBeVisible();
  await model.selectOption("llama3.2:latest");
  await expect(
    panel.getByText("To: Ollama on this computer · Model: llama3.2:latest · Attachment: none"),
  ).toBeVisible();

  await panel.getByLabel("Message").fill("What does this result mean?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("What does this result mean?")).toBeVisible();
  await expect(panel.getByText("Partial more")).toBeVisible();
  await expect(panel.getByText(/AI suggestion — verify against your analysis before acting/)).toBeVisible();

  await panel.getByRole("button", { name: "Clear chat" }).click();
  await expect(panel.getByText("What does this result mean?")).toBeHidden();
  await expect(panel.getByText("Partial more")).toBeHidden();
});

test("AI Chat stops a reply mid-stream and marks it stopped", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByLabel("Model").selectOption("llama3.2:latest");

  await panel.getByLabel("Message").fill("Tell me everything.");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("Partial")).toBeVisible();
  await panel.getByRole("button", { name: "Stop" }).click();
  await expect(panel.getByText(/\(Stopped\.\)/)).toBeVisible();
  await expect(panel.getByText("Partial more")).toBeHidden();
});

test("AI Chat previews the exact snapshot text and includes it explicitly", async ({ page }) => {
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  await panel.getByLabel("Model").selectOption("llama3.2:latest");

  await panel.getByRole("button", { name: /Include result summary/ }).click();
  await expect(panel.getByText("In plain words: Group A scored higher than group B.")).toBeVisible();
  await panel.getByRole("button", { name: "Include", exact: true }).click();
  await expect(panel.getByText("Included: Compare two groups (result summary)")).toBeVisible();
  await expect(panel.getByText(/Attachment: included/)).toBeVisible();

  await panel.getByRole("button", { name: "Remove" }).click();
  await expect(panel.getByText(/Attachment: none/)).toBeVisible();
});

for (const [id, label, destination, model] of [
  ["openai", "OpenAI", "OpenAI API", "openai-text"],
  ["anthropic", "Anthropic", "Anthropic API", "anthropic-text"],
  ["gemini", "Google Gemini", "Gemini API", "gemini-text"],
  ["openrouter", "OpenRouter", "OpenRouter and its model provider", "openrouter/free"],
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
    await expect(panel.getByText(`To: ${destination} · Model: ${model} · Attachment: none`)).toBeVisible();
    const send = panel.getByRole("button", { name: "Send" });
    await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize this.");
    await expect(send).toBeDisabled();

    await panel.getByRole("checkbox", { name: /Allow sending messages/ }).check();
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
