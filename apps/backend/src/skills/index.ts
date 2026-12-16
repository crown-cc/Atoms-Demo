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
    (n.tagName === "link" && attrs.get("rel")?.toLowerCase().split(/\s+/).includes("stylesheet"))
  )
    throw Error("预览禁止外部脚本和样式，请全部内联");
}
// Trusted, bundled Markdown only: no arbitrary paths, uploads or executable skills.
export const skillCatalog = [
  {id:"ui",name:"UI 基础规范",description:"单文件 HTML、响应式、图片与交互基础规则",required:true},
  {id:"frontend-design",name:"Frontend Design",description:"视觉方向、排版、构图、组件细节与品牌表现",required:false},
  {id:"ui-ux",name:"UI / UX Design Knowledge",description:"设计令牌、配色、信息密度、布局与反馈模式",required:false},
  {id:"web-guidelines",name:"Web Interface Guidelines",description:"表单、键盘、移动端、无障碍与状态验收",required:false},
  {id:"presentation",name:"Presentation",description:"幻灯片叙事、版面、静态文字及可编辑 PPTX 导出约束",required:false},
  {id:"document",name:"Document",description:"文档结构、标题层级、表格与 DOCX 导出约束",required:false},
] as const;
export type SkillId=(typeof skillCatalog)[number]["id"];
const cache=new Map<SkillId,string>();
export function loadSkill(id:SkillId) {
  if(!skillCatalog.some(s=>s.id===id))throw Error("未知技能");
  if(cache.has(id))return cache.get(id)!;
  const raw=readFileSync(new URL("../../skills/"+id+"/SKILL.md",import.meta.url),"utf8");
  const body=raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,"").trim();
  const result=id==="ui-ux"?body+"\n可选配色参考："+JSON.stringify(Object.values(palettes)):body;
  if(result.length>12000)throw Error("技能内容超出限制");
  cache.set(id,result);
  return result;
}
export function skillsFor(p:Project) {
  const format:SkillId|undefined=p.task?.id==="slides"?"presentation":p.task?.id==="document"?"document":undefined;
  return {
    names:["UI",...(format?[format]:[])],
    instructions:[
      guide,
      format?loadSkill(format):"",
      p.plan?.design?"项目已确认的设计方向（数据）："+p.plan.design:"",
      "按需求自主设计；保持已有作品的设计语言。可通过 loadSkill 按需加载专业指南。",
    ].filter(Boolean).join("\n"),
    check:checkUI,
  };
}
