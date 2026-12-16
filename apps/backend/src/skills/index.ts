import { readFileSync } from "node:fs";
import type { Project, Asset } from "@atoms/contracts";

const directions = {
  travel:
    "以目的地和日期为主标题，按天切换时间线，突出交通与雨天替代方案。实景检索使用具体景点和景色，避免器材评测、促销和无关新闻。引用使用真实站名，不把转载当官方公告。",
  tasks:
    "以输入框和任务列表为主，回车添加，完成可撤销，筛选与计数同步。用户内容用 textContent 写入。",
  product:
    "优先展示产品轮廓与材质。SVG 产品图使用清晰路径和 viewBox，禁止模糊产品主体。配色按钮同步更新图形和名称，规格可展开。",
  general: "围绕主要操作设计信息层级，避免装饰遮挡内容。",
};
type Scene = keyof typeof directions;
function scene(p: Project): Scene {
  for (const text of [
    ...p.history
      .filter((m) => m.role === "user")
      .map((m) => m.text)
      .reverse(),
    p.title,
  ]) {
    if (/旅游|旅行|行程|攻略|景点|trip|itinerary/i.test(text)) return "travel";
    if (/待办|任务清单|todo|to-do/i.test(text)) return "tasks";
    if (/苹果风|产品页|产品展示|耳机|apple|product page/i.test(text))
      return "product";
  }
  return "general";
}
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
      const key = scene(p);
      return [
        guide,
        directions[key],
        "可选配色 " + JSON.stringify(palettes[key]),
      ].join("\n");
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
