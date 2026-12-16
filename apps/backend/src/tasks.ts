import { extractSlides } from "./presentation.js";
import type { Preset, Task, Asset } from "@atoms/contracts";
import { parse } from "parse5";

export const presets: Preset[] = [
  {
    id: "research",
    name: "深度调研",
    examples: [
      "给我一份旅游攻略",
      "对比杭州、苏州和南京的周末旅行体验，按交通、预算和适合人群做成可筛选的对比表。",
    ],
  },
  {
    id: "document",
    name: "文档表格",
    examples: [
      "制作季度业务复盘，使用标明为示例的销售额、订单和转化率，列出环比、问题和行动项。",
      "给小团队制作产品上线检查表，包含负责人、截止时间和验收条件。",
    ],
  },
  {
    id: "slides",
    name: "幻灯片",
    examples: [
      "用 5 页介绍 AI 助手如何完成网页生成，涵盖需求澄清、工具调用、代码校验和迭代。",
      "做一份咖啡入门分享，从咖啡豆到手冲流程，每页突出一个重点。",
    ],
  },
  {
    id: "web",
    name: "交互网页",
    examples: [
      "为 Aero One 耳机设计苹果风格产品页，切换三种配色时同步更新产品图和颜色名称，可展开技术规格。",
      "做一个任务清单，支持回车新增、勾选完成、撤销、删除与筛选，显示进度并在刷新后保留数据。",
    ],
  },
  {
    id: "game",
    name: "小游戏",
    examples: [
      "设计一个星空主题的翻牌配对游戏，4 × 4 张卡片，统计翻牌次数和用时，全部配对后显示成绩。",
      "设计反应力小游戏，随机等待后圆点变绿，点击测反应时间，提前点击提示抢跑。",
      "用按键或轻触跳过沿途的障碍，速度逐渐增加，显示存活时间。",
    ],
  },
];
export function resolveTask(value: unknown): Task | undefined {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || !("id" in value))
    throw Error("未知分类");
  const preset = presets.find((t) => t.id === value.id);
  if (!preset) throw Error("未知分类");
  return { id: preset.id, name: preset.name };
}
const instructions: Record<Task["id"], string> = {
  research:
    "先确认必要范围。用 searchWeb 检索主题，交叉核对资料。报告逐条标记网页来源，区分事实、推断与待确认事项。检索无结果就写明局限。",
  document:
    "输出可打印的文档，用语义化标题、段落和列表组织内容，系统会导出 DOCX。需要表格时使用静态 HTML table，直接包含表头及数据行，每行列数一致，禁止合并单元格。没有数据时先询问或标注示例。表格另由系统导出 CSV。",
  slides:
    "按指定页数生成幻灯片，默认 5 页、16:9，每页一个静态 section data-slide 元素，含 h2 标题和可编辑文本正文。系统会生成可下载的 PPTX，请勿自行实现导出。使用 CSS aspect-ratio 匹配画幅。显示页码，提供上一页、下一页按钮与键盘方向键。",
  web: "围绕主要操作实现完整交互，覆盖空状态、成功反馈和刷新后的状态。",
  game: "根据玩法实现可玩的原创小游戏，显示规则、计分、结束反馈和重新开始按钮。兼顾触屏和键盘，暂停或重开时回收旧计时器。",
};
export function taskPrompt(t?: Task) {
  if (!t || !instructions[t.id]) return "";
  return (
    "交付类型为" +
    t.name +
    "。未指定的样式等细节自行选择，只追问缺少的关键条件。" +
    instructions[t.id]
  );
}
export function toolsFor(
  t: Task | undefined,
  state: { limit: boolean; ask: boolean; searched: boolean; existing: boolean },
) {
  type Name = "askUser" | "searchWeb" | "searchImages" | "generateHtml";
  const tools: Name[] = [];
  if (state.limit) return ["generateHtml"] as Name[];
  if (state.ask) tools.push("askUser");
  if (t?.id === "research" && !state.existing && !state.searched)
    return [...tools, "searchWeb" as const];
  if (t?.id !== "game") tools.push("searchWeb", "searchImages");
  tools.push("generateHtml");
  return tools;
}
export function inspectArtifact(
  task: Task | undefined,
  html: string,
  used: Asset[],
  available: Asset[],
  request = "",
) {
  if (!task) return;
  if (
    task.id === "research" &&
    available.some((a) => !a.image) &&
    !used.some((a) => !a.image)
  )
    throw Error(
      "请使用已检索的相关网页 ID 标注来源，无法核实的内容请明确标为待核实",
    );
  const rows: string[][] = [];
  let slides = 0,
    script = false;
  function content(n: any): string {
    return n.value ?? (n.childNodes ?? []).map(content).join("");
  }
  function walk(n: any) {
    if (n.attrs?.some((a: any) => a.name === "data-slide")) slides++;
    if (n.tagName === "script" && content(n).trim()) script = true;
    if (n.tagName === "tr")
      rows.push(
        n.childNodes
          .filter((c: any) => ["td", "th"].includes(c.tagName))
          .map((c: any) => content(c).trim()),
      );
    n.childNodes?.forEach(walk);
  }
  walk(parse(html));
  const pages = Number(request.match(/(?:^|[^0-9])([1-9]\d?)\s*页/)?.[1]);
  if (task.id === "slides" && (slides < 2 || (pages > 1 && slides !== pages)))
    throw Error(
      "每页需独立 data-slide 标记，当前检测到 " + slides + " 页，请核对页数",
    );
  if (task.id === "slides" && extractSlides(html).length !== slides)
    throw Error("请平铺各页，不要嵌套 data-slide");
  if (["game", "slides"].includes(task.id) && !script)
    throw Error("缺少交互脚本");
  if (task.id === "document" && rows.length) {
    if (
      rows.length < 2 ||
      rows[0].length < 2 ||
      rows.some((r) => r.length !== rows[0].length)
    )
      throw Error("请提供一个列数一致、包含表头和数据的静态表格");
    return rows
      .map((row) =>
        row
          .map(
            (cell) =>
              '"' +
              (/^[=+@-]/.test(cell) ? "'" : "") +
              cell.replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
  }
}
