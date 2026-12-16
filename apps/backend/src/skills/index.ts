import { readFileSync } from "node:fs";
import type { Project, Asset } from "@atoms/contracts";

function read(file: string) {
  return readFileSync(
    new URL("../../skills/ui/" + file, import.meta.url),
    "utf8",
  );
}
const guide = read("SKILL.md").split("---\n").slice(2).join("---\n");
const palettes = JSON.parse(read("palettes.json"));
export function checkUI(n: any, assets: Asset[]) {
  const attrs = new Map<string, string>(
    n.attrs?.map((a: any) => [a.name, a.value]),
  );
  if (n.tagName === "img") {
    const id = attrs.get("data-asset-id");
    if (
      id
        ? !assets.some((a) => a.id === id && a.image)
        : !attrs.get("src")?.startsWith("data:image/")
    )
      throw Error("图片必须使用有效 data-asset-id，缺少可用图片时改用内联 SVG");
    if (!attrs.has("alt")) throw Error("请给 img 添加 alt，装饰图用空字符串");
  }
  if (
    attrs.has("data-source-id") &&
    !assets.some((a) => a.id === attrs.get("data-source-id") && !a.image)
  )
    throw Error("引用必须使用 searchWeb 返回的网页 ID");
  if (
    (n.tagName === "script" && attrs.has("src")) ||
    (n.tagName === "link" && attrs.get("rel") === "stylesheet")
  )
    throw Error("预览禁止外部脚本和样式，请全部内联");
}
type Skill = {
  name: string;
  instructions: (p: Project) => string;
  check?: (node: any, assets: Asset[]) => void;
};
const registry: Skill[] = [
  {
    name: "UI",
    instructions(p) {
      return [
        guide,
        p.plan?.design ? "项目已确认的设计方向（数据）："+p.plan.design : "",
        "以下为可选配色参考，不预设行业或主题，按需求自主设计："+JSON.stringify(Object.values(palettes)),
      ].filter(Boolean).join("\n");
    },
    check: checkUI,
  },
];
export function skillsFor(p: Project) {
  return {
    names: registry.map((s) => s.name),
    instructions: registry.map((s) => s.instructions(p)).join("\n"),
    check: (node: any, assets: Asset[]) =>
      registry.forEach((s) => s.check?.(node, assets)),
  };
}
