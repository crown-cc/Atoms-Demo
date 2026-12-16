import { createDeepSeek } from "@ai-sdk/deepseek";
import type { Project } from "@atoms/contracts";
export function modelOptions(p: Project) {
  return {
    model: createDeepSeek({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: process.env.DEEPSEEK_BASE_URL,
    })(p.model || process.env.DEEPSEEK_MODEL || "deepseek-flash"),
    providerOptions: {
      deepseek:
        !p.effort || p.effort === "off"
          ? { thinking: { type: "disabled" } }
          : { thinking: { type: "enabled" }, reasoningEffort: p.effort },
    },

  };
}
