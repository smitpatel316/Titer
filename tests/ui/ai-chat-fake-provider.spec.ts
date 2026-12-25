// Lane F remainder (docs/headless-e2e.md "Still open"): AI-chat
// provider round-trip with a fake provider. Unlike ai-chat.spec.ts
// (injected MockAiTransport), this drives the production
// TauriAiTransport over the mocked bridge against the scripted
// provider backend in ai-chat-fake-provider-fixture.tsx, and asserts
// both halves of the round-trip: what the panel rendered AND the exact
// commands/args the provider received (provider, model, messages,
// consent, stop/confirm answers).
import { expect, test, type Page } from "./fixtures";

interface FakeCall {
  command: string;
  args: Record<string, any>;
}

async function fakeCalls(page: Page, command?: string): Promise<FakeCall[]> {
  const calls = await page.evaluate(
    () => (window as unknown as { __FAKE_PROVIDER__: { calls: FakeCall[] } }).__FAKE_PROVIDER__.calls,
  );
  return command ? calls.filter((c) => c.command === command) : calls;
}

async function connectLocal(page: Page) {
  await page.goto("/tests/ui/ai-chat-fake-provider.html");
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("button", { name: "Connect to local Ollama" }).click();
  const model = panel.getByRole("combobox", { name: "Model", exact: true });
  await expect(model).toBeVisible();
  return { panel, model };
}

test("fake provider: local verification drops cloud/embedding models, chat round-trips and persists", async ({ page }) => {
  const { panel, model } = await connectLocal(page);

  // Verification asked the provider for status, tags, and capabilities,
  // and only the local chat-capable model is offered.
  const commands = (await fakeCalls(page)).map((c) => c.command);
  expect(commands).toContain("ai_status");
  expect(commands).toContain("ai_list_models");
  expect(commands).toContain("ai_model_capabilities");
  const options = await model.locator("option").allTextContents();
  expect(options.join(" ")).toContain("fake-llama:latest");
  expect(options.join(" ")).not.toContain("gemma4:cloud");
  expect(options.join(" ")).not.toContain("embed-only");

  await model.selectOption("fake-llama:latest");
  await panel.getByLabel("Message").fill("What tables do I have?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("Fake provider reply via fake-llama:latest.")).toBeVisible();

  const starts = await fakeCalls(page, "ai_chat_start");
  expect(starts).toHaveLength(1);
  expect(starts[0].args.provider).toBe("ollama-local");
  expect(starts[0].args.model).toBe("fake-llama:latest");
  expect(starts[0].args.allowHosted).toBe(false);
  const sent = starts[0].args.messages as { role: string; content: string }[];
  expect(sent[sent.length - 1]).toEqual({ role: "user", content: "What tables do I have?" });

  // The finished turn persists through the provider backend as a thread.
  await expect.poll(async () => (await fakeCalls(page, "ai_chat_save_thread")).length).toBeGreaterThan(0);
});

test("fake provider: hosted connect, consent gate, and consented chat round-trip", async ({ page }) => {
  await page.goto("/tests/ui/ai-chat-fake-provider.html");
  const panel = page.getByLabel("AI Chat");
  await panel.getByRole("combobox", { name: "Provider", exact: true }).selectOption("openrouter");
  await panel.getByLabel("OpenRouter API key", { exact: true }).fill("test-only-key");
  await panel.getByRole("button", { name: "Connect", exact: true }).click();

  const connects = await fakeCalls(page, "ai_connect_hosted");
  expect(connects).toHaveLength(1);
  expect(connects[0].args.provider).toBe("openrouter");
  expect(connects[0].args.apiKey).toBe("test-only-key");
  // The key never lands in web storage.
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("test-only-key");

  const model = panel.getByRole("combobox", { name: "Model", exact: true });
  await expect(model).toBeVisible();
  await model.selectOption("fake-hosted-1");
  await panel.getByRole("textbox", { name: "Message", exact: true }).fill("Summarize this.");
  const send = panel.getByRole("button", { name: "Send" });
  // No consent, no send — and nothing reached the provider.
  await expect(send).toBeDisabled();
  expect(await fakeCalls(page, "ai_chat_start")).toEqual([]);

  await panel.getByRole("checkbox", { name: /Allow sending messages/ }).check();
  await expect(send).toBeEnabled();
  await send.click();
  await expect(panel.getByText("Fake provider reply via fake-hosted-1.")).toBeVisible();

  const consents = await fakeCalls(page, "ai_set_hosted_consent");
  expect(consents.map((c) => c.args.allowHosted)).toContain(true);
  const starts = await fakeCalls(page, "ai_chat_start");
  expect(starts).toHaveLength(1);
  expect(starts[0].args.provider).toBe("openrouter");
  expect(starts[0].args.model).toBe("fake-hosted-1");
  expect(starts[0].args.allowHosted).toBe(true);
});

test("fake provider: gated tool call waits for Run, answer round-trips to the provider", async ({ page }) => {
  const { panel, model } = await connectLocal(page);
  await model.selectOption("fake-llama:latest");
  await panel.getByLabel("Message").fill("tool-confirm please");
  await panel.getByRole("button", { name: "Send" }).click();

  const run = panel.getByRole("button", { name: "Run", exact: true });
  await expect(run).toBeVisible();
  // Nothing has been approved yet.
  expect(await fakeCalls(page, "ai_chat_tool_confirm")).toEqual([]);
  await run.click();
  await expect(panel.getByText("You have 2 tables.")).toBeVisible();

  const confirms = await fakeCalls(page, "ai_chat_tool_confirm");
  expect(confirms).toHaveLength(1);
  expect(confirms[0].args.toolCallId).toBe("call-1");
  expect(confirms[0].args.approved).toBe(true);
  const starts = await fakeCalls(page, "ai_chat_start");
  expect(confirms[0].args.requestId).toBe(starts[0].args.requestId);
});

test("fake provider: declining a gated tool call round-trips approved=false", async ({ page }) => {
  const { panel, model } = await connectLocal(page);
  await model.selectOption("fake-llama:latest");
  await panel.getByLabel("Message").fill("tool-confirm please");
  await panel.getByRole("button", { name: "Send" }).click();

  const decline = panel.getByRole("button", { name: /Decline|Cancel/ }).first();
  await expect(decline).toBeVisible();
  await decline.click();
  await expect(panel.getByText("Okay, I won't run that.")).toBeVisible();
  const confirms = await fakeCalls(page, "ai_chat_tool_confirm");
  expect(confirms).toHaveLength(1);
  expect(confirms[0].args.approved).toBe(false);
});

test("fake provider: Stop mid-stream sends ai_chat_stop for the in-flight request", async ({ page }) => {
  const { panel, model } = await connectLocal(page);
  await model.selectOption("fake-llama:latest");
  await panel.getByLabel("Message").fill("slow-stream please");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText("Fake provider")).toBeVisible();
  await panel.getByRole("button", { name: "Stop" }).click();
  await expect(panel.getByText("Stopped", { exact: true })).toBeVisible();
  await expect(panel.getByText(/reply via/)).toBeHidden();

  const stops = await fakeCalls(page, "ai_chat_stop");
  const starts = await fakeCalls(page, "ai_chat_start");
  expect(stops).toHaveLength(1);
  expect(stops[0].args.requestId).toBe(starts[0].args.requestId);
});

test("fake provider: a terminal provider error surfaces instead of hanging", async ({ page }) => {
  const { panel, model } = await connectLocal(page);
  await model.selectOption("fake-llama:latest");
  await panel.getByLabel("Message").fill("provider-error please");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByRole("alert")).toContainText("rejected the API key (401 Unauthorized)");
  // The composer is usable again after the error.
  await expect(panel.getByRole("button", { name: "Send" })).toBeVisible();
});
