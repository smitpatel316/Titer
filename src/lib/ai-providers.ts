export const AI_CHAT_PROVIDERS = {
  "ollama-local": { label: "Ollama", destination: "Ollama on this computer" },
  openai: { label: "OpenAI", destination: "OpenAI API" },
  anthropic: { label: "Anthropic", destination: "Anthropic API" },
  gemini: { label: "Google Gemini", destination: "Gemini API" },
  openrouter: { label: "OpenRouter", destination: "OpenRouter and its model provider" },
} as const;

export type AiProviderId = keyof typeof AI_CHAT_PROVIDERS;
export type HostedAiProviderId = Exclude<AiProviderId, "ollama-local">;
