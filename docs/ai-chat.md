# Titer's AI sidebar

Titer has two ways to use an assistant. **AI Connections** configures the
local MCP server for external clients such as Antigravity, Claude, and
ChatGPT. **View → AI Chat** opens a conversation alongside the project, using
the model selected in the sidebar. It can explain pasted text or an explicitly
included analysis summary. Replies are suggestions. The sidebar has no tools
that edit projects or run analyses.

## Connect OpenRouter

Open **View → AI Chat**, select **OpenRouter**, and connect with your API
key. Choose any text model your account can use. Titer selects
`nvidia/nemotron-3-ultra-550b-a55b:free` when OpenRouter lists it. Choosing
`openrouter/free` lets OpenRouter pick a free model for each request. Titer
sends your messages and any summary you explicitly include to OpenRouter.

## Design

- **Conversation UI.** Keep the existing assistant-ui thread and composer with
  Titer's project-window session as its external store. LibreChat and Open
  WebUI are useful references for provider selection and connection states.
  Their standalone web-app deployments would add a server and a second user
  interface to maintain for this use case.
- **Connection and model choice.** Choose verified local Ollama, OpenAI,
  Anthropic, Gemini, OpenRouter, DeepSeek, Qwen (Alibaba Model Studio), Kimi
  (Moonshot), GLM (Zhipu Z.ai), or Muse (Meta Model API). Hosted providers use
  a provider API key. Select a text model from the returned catalog. On
  OpenRouter, both free and paid text models are eligible. Model access and
  charges depend on your provider account. Consumer ChatGPT and Claude
  sessions and Antigravity sign-in stay in their respective apps.
- **Custom providers.** Select **Custom (OpenAI-compatible)** and enter the
  provider's base URL and API key. For example, use
  `https://api.example.com/v1/` if the provider documents that address as its
  API base. You can also enter a model ID to select it at connect time.
  Titer requires HTTPS for remote addresses and accepts HTTP for loopback
  servers. The provider must expose a model list and streaming chat
  completions.
- **Credentials and routing.** Hosted connections, model selection, and consent
  are saved in the native application-data directory. Disconnect to remove the saved
  connection. Named providers use fixed destinations. The custom provider
  displays the validated URL as the destination. Native requests disable
  proxies and redirects and preserve the local Ollama cloud-disabled gate.
- **Data and consent.** Hosted chat requires explicit consent before sending
  text or history to the named provider. An analysis attachment is a one-turn,
  user-previewed snapshot. Clearing the chat, opening a different project, or
  switching providers clears prior messages and attachment consent. Providers
  may retain submitted content according to their own policies. Titer stores
  no credentials or transcripts in project files, preferences, or logs.
- **Proof.** Exercise provider routing and model filtering in Rust, and
  connection, consent, streaming, cancellation, and clearing in browser
  tests with synthetic data. Production smoke checks with real providers
  require authorized credentials and may incur API charges.

References

- [assistant-ui custom runtimes](https://www.assistant-ui.com/docs/runtimes/custom/overview)
- [Rust genai](https://github.com/jeremychone/rust-genai)
- [Open WebUI and LibreChat comparison](https://docs.openwebui.com/alternatives/librechat/)
- [OpenAI API billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)
- [Claude API billing](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan)
- [Gemini API keys](https://ai.google.dev/gemini-api/docs/api-key)
- [OpenRouter free models router](https://openrouter.ai/docs/guides/routing/routers/free-router)
