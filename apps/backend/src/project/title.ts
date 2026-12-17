import { parse } from "parse5";

export function conversationTitle(prompt: string) {
  const text = prompt.trim()
    .replace(/^(?:你好[，,！!。\s]*)?(?:请问|请|麻烦)?\s*(?:帮我|给我|为我)?\s*(?:制作|创建|生成|设计|开发|做|写|调研)?\s*(?:一份|一个|一款|个)?\s*/, "")
    .split(/[，,。！？!?；;\n]/)[0].trim();
  return Array.from(text || prompt.trim() || "新对话").slice(0, 24).join("");
}

export function completedTitle(prompt: string, html: string) {
  const doc = parse(html);
  function find(node: any): string | undefined {
    if (node.tagName === "title" || /^h1$/.test(node.tagName ?? ""))
      return (node.childNodes ?? []).map((c: any) => c.value ?? "").join("").trim() || undefined;
    for (const child of node.childNodes ?? []) {
      const value = find(child);
      if (value) return value;
    }
  }
  const title = find(doc);
  return title && !/^(?:Vite|React|App|application|forma-app)$/i.test(title)
    ? conversationTitle(title)
    : conversationTitle(prompt);
}
