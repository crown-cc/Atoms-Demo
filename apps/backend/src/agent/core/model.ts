import { createDeepSeek } from "@ai-sdk/deepseek";
import type { Project } from "@atoms/contracts";

export function modelOptions(project: Project) {
  const effort = project.effort ?? "low";
  const enabled = effort !== "off";
  const deepseek: Record<string, string | { type: string }> = {
    thinking: { type: enabled ? "enabled" : "disabled" },
  };
  if (enabled) deepseek.reasoningEffort = effort;

  return {
    model: createDeepSeek({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: process.env.DEEPSEEK_BASE_URL,
    })(project.model || process.env.DEEPSEEK_MODEL || "deepseek-flash"),
    providerOptions: { deepseek },
  };
}
