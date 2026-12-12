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

/** Effort levels for reasoning models (OpenAI `reasoning_effort`):
 * Low / Medium / High. The API takes more values (none, xhigh, max)
 * but the panel offers the three Smit asked for; Medium is the API
 * default for gpt-6-luna too (OpenAI reasoning guide). */
export type AiChatEffort = "low" | "medium" | "high";
export const AI_CHAT_EFFORTS: readonly AiChatEffort[] = ["low", "medium", "high"];
export const AI_CHAT_EFFORT_DEFAULT: AiChatEffort = "medium";
export const AI_CHAT_EFFORT_LABELS: Record<AiChatEffort, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

/** An OpenAI reasoning-model name: the gpt-5 / gpt-6 families and the
 *  o-series (`o1`, `o3-mini`, …). A fine-tune prefix (`ft:…`) does not
 *  change the family. Verified against OpenAI's reasoning guide:
 *  gpt-6-luna takes none/low/medium/high/xhigh/max, default medium. */
function isReasoningModelName(name: string): boolean {
  const base = name.startsWith("ft:") ? name.slice(3) : name;
  return base.startsWith("gpt-5") || base.startsWith("gpt-6") || /^o\d/.test(base);
}

/** Whether the selected model offers an effort level — the Effort
 *  selector shows only then. OpenAI and the generic endpoint use the
 *  model name; OpenRouter rides the OpenAI adapter, so only its
 *  `openai/` vendor ids qualify. Muse Ember supports every effort
 *  level (seq 697), so `muse-ember*` qualifies on the Muse provider;
 *  Spark/Wonder effort support is unverified and stays out. Every
 *  other provider's reasoning control is a different parameter
 *  (Anthropic thinking, Gemini thinking level) and is out of scope
 *  here. Mirrors `supports_reasoning_effort` in ai_provider.rs. */
export function modelSupportsEffort(provider: AiProviderId, model: string): boolean {
  switch (provider) {
    case "openai":
    case "custom-openai":
      return isReasoningModelName(model);
    case "muse":
      return model.startsWith("muse-ember");
    case "openrouter": {
      const slash = model.indexOf("/");
      if (slash <= 0) return false;
      return model.slice(0, slash) === "openai" && isReasoningModelName(model.slice(slash + 1));
    }
    default:
      return false;
  }
}
