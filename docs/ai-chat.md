# Titer's AI sidebar

Titer has two ways to use an assistant. **AI Connections** configures the
local MCP server for external clients such as Antigravity, Claude, and
ChatGPT. **View → AI Chat** opens a conversation alongside the project, using
the model selected in the sidebar. It can explain pasted text or an explicitly
included analysis summary. Replies are suggestions. The sidebar has no tools
that edit projects or run analyses.

## OpenRouter on the Mac

Choose **View → AI Chat → OpenRouter**, connect with your own API key,
and pick `openrouter/free` or a named `:free` model. The router can
select different providers and models across turns. Titer sends messages
and any explicitly included summary to OpenRouter for routing. Use public or
synthetic data for release testing.

## Design

- **Conversation UI.** Keep the existing assistant-ui thread and composer with
  Titer's project-window session as its external store. LibreChat and Open
  WebUI are useful references for provider selection and connection states.
  Their standalone web-app deployments would add a server and a second user
  interface to maintain for this use case.
- **Connection and model choice.** Keep verified local Ollama as the default.
  Add OpenAI API, Anthropic API, Gemini API, and OpenRouter through the existing Rust genai
  client. A user supplies their own provider API key and chooses from the
  text models returned by that provider. API access and charges follow the
  provider's terms. Consumer ChatGPT and Claude sessions and Antigravity
  sign-in stay in their respective apps.
- **Credentials and routing.** Keep hosted API keys in native memory for the
  current project window. Closing the window, disconnecting, or switching
  providers discards the key. Native commands use fixed service URLs and typed
  provider IDs, disable proxies and redirects, and stream over a caller-scoped
  Tauri channel. They preserve the existing local Ollama cloud-disabled gate.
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
