export const AI_CHAT_PROVIDERS = {
  "ollama-local": { label: "Ollama", destination: "Ollama on this computer" },
  openai: { label: "OpenAI", destination: "OpenAI API" },
  anthropic: { label: "Anthropic", destination: "Anthropic API" },
  gemini: { label: "Google Gemini", destination: "Gemini API" },
  muse: { label: "Muse (Meta)", destination: "Meta Model API" },
  openrouter: { label: "OpenRouter", destination: "OpenRouter API" },
  deepseek: { label: "DeepSeek", destination: "DeepSeek API" },
  qwen: { label: "Qwen (Alibaba)", destination: "Qwen API (Alibaba Cloud Model Studio)" },
  kimi: { label: "Kimi (Moonshot)", destination: "Moonshot API" },
  glm: { label: "GLM (Zhipu)", destination: "GLM API (Zhipu Z.ai)" },
  // The generic provider: any OpenAI-compatible API. Its destination
  // is the user-supplied base URL, shown in the panel once connected —
  // this is only the not-yet-connected fallback.
  "custom-openai": { label: "Custom (OpenAI-compatible)", destination: "Custom endpoint" },
} as const;

export type AiProviderId = keyof typeof AI_CHAT_PROVIDERS;
export type HostedAiProviderId = Exclude<AiProviderId, "ollama-local">;
/** Hosted providers with a single fixed key page. The generic
 *  provider has none — its key comes from whoever runs that address. */
export type KeyPageAiProviderId = Exclude<HostedAiProviderId, "custom-openai">;
