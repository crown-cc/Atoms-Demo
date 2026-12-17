import { extractSlides } from "./presentation.js";
import type { Preset, Task, Asset } from "@atoms/contracts";
import { parse } from "parse5";

export const presets: Preset[] = [
  {
    id: "research",
    name: "深度调研",
    examples: [
      "帮我调研 2026 年 AI Agent 的落地场景与代表产品，对比架构和商业模式，生成一份注明来源的调研报告。",
    ],
  },
  {
    id: "document",
    name: "文档表格",
    examples: [
      "帮我制作一份可填写的个人成长年度总结与计划，包含成果回顾、能力复盘和来年目标。",
    ],
  },
  {
    id: "slides",
    name: "幻灯片",
    examples: ["帮我做一份旅游攻略。"],
  },
  {
    id: "web",
    name: "交互网页",
    examples: [
      "帮我为 Aero One 耳机制作一个苹果风格的产品介绍页，突出产品卖点，支持配色切换并可直接预览。",
    ],
  },
  {
    id: "game",
    name: "小游戏",
    examples: [
      "帮我做一个星空主题的 4×4 翻牌配对游戏，支持计时、步数统计和通关后重玩。",
    ],
  },
];
export function resolveTask(value: unknown): Task | undefined {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || !("id" in value))
    throw Error("未知分类");
  const preset = presets.find((t) => t.id === value.id);
  if (!preset) throw Error("未知分类");
  const theme="deckTheme" in value?value.deckTheme:undefined;
  if(theme!==undefined&&(preset.id!=="slides"||typeof theme!=="string"||!["business","dark","editorial","minimal","creative","academic"].includes(theme)))throw Error("未知幻灯片主题");
  return { id: preset.id, name: preset.name, ...(theme?{deckTheme:theme as NonNullable<Task["deckTheme"]>}: {}) };
}
const instructions: Record<Task["id"], string> = {
  research:
    "先确认必要范围。用 searchWeb 检索主题，交叉核对资料。报告逐条标记网页来源，区分事实、推断与待确认事项。检索无结果就写明局限。",
  document:
    "输出可打印的文档，用语义化标题、段落和列表组织内容，系统会导出 DOCX。需要表格时使用静态 HTML table，直接包含表头及数据行，每行列数一致，禁止合并单元格。没有数据时先询问或标注示例。首张可独立导出的数据表由系统生成 CSV。",
  slides:
    "优先使用 generateSlides 生成结构化幻灯片，主题由用户指定或 AI 选择；按指定页数或页数范围生成幻灯片；范围内任意页数均可，默认 5 页、16:9，每页一个静态 section data-slide 元素，含 h2 标题和可编辑文本正文。系统会生成可下载的 PPTX，请勿自行实现导出。使用 CSS aspect-ratio 匹配画幅。显示页码，提供上一页、下一页按钮与键盘方向键。",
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
  // Presets guide output format; tool choices follow the actual request, not a topic whitelist.
  tools.push("searchWeb", "searchImages");
  tools.push("generateHtml");
  return tools;
}
// Validate explicit total counts or ranges, not references to an individual slide.
export function slidePageRange(request: string): { min: number; max: number } | undefined {
  const text = request.normalize("NFKC");
  let range: { min: number; max: number } | undefined;
  for (const match of text.matchAll(/(?<!\d)([1-9]\d*)(?:\s*(?:页\s*)?[-–—−~至到]\s*([1-9]\d*))?\s*页/g)) {
    const prefix = text.slice(0, match.index);
    if (/第\s*$/.test(prefix)) continue;
    const min = Number(match[1]);
    const max = Number(match[2] ?? match[1]);
    if (Number.isSafeInteger(min) && Number.isSafeInteger(max) && max >= min)
      range = { min, max };
  }
  return range;
}

export function inspectArtifact(
  task: Task | undefined,
  html: string,
  used: Asset[],
  available: Asset[],
  request = "",
  warn: (message:string)=>void = ()=>{},
) {
  if (!task) return;
  let csvRows: string[][] | undefined;
  function tableRows(table: any): string[][] | undefined {
    const rows: string[][] = [];
    let hasHeader = false;
    for (const section of table.childNodes ?? []) {
      const candidates = ["thead", "tbody", "tfoot"].includes(section.tagName)
        ? (section.childNodes ?? [])
        : [section];
      for (const row of candidates) {
        if (row.tagName !== "tr") continue;
        const cells = row.childNodes.filter((cell: any) =>
          ["td", "th"].includes(cell.tagName),
        );
        if (!cells.length) continue;
        if (
          cells.some((cell: any) =>
            cell.attrs?.some(
              (attr: any) =>
                ["rowspan", "colspan"].includes(attr.name) &&
                attr.value !== "1",
            ),
          )
        )
          return;
        if (!rows.length)
          hasHeader = cells.some((cell: any) => cell.tagName === "th");
        rows.push(cells.map((cell: any) => content(cell).trim()));
      }
    }
    return hasHeader &&
      rows.length >= 2 &&
      rows.every((row) => row.length === rows[0].length)
      ? rows
      : undefined;
  }
  let slides = 0,
    script = false;
  function content(n: any): string {
    return n.value ?? (n.childNodes ?? []).map(content).join("");
  }
  function walk(n: any) {
    if (n.attrs?.some((a: any) => a.name === "data-slide")) slides++;
    if (n.tagName === "script" && content(n).trim()) script = true;
    if (task?.id === "document" && n.tagName === "table" && !csvRows)
      csvRows = tableRows(n);
    n.childNodes?.forEach(walk);
  }
  walk(parse(html));
  if (task.id === "slides") {
    if (slides < 1) throw Error("未检测到幻灯片，每页需独立 data-slide 标记");
    const range = slidePageRange(request);
    if (range && (slides < range.min || slides > range.max)) {
      const expected = range.min === range.max ? String(range.min) : range.min + "–" + range.max;
      throw Error("幻灯片页数不符：要求 " + expected + " 页，实际 " + slides + " 页");
    }
  }
  if (task.id === "slides" && extractSlides(html).length !== slides)
    throw Error("请平铺各页，不要嵌套 data-slide");
  if (["game", "slides"].includes(task.id) && !script)
    warn("未检测到 JavaScript 交互脚本；可能使用原生 HTML/CSS 交互，请实际体验确认");
  if (csvRows) {
    return csvRows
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
