import { parse, type DefaultTreeAdapterMap } from "parse5";
import { createRequire } from "node:module";
const PptxGenJS: typeof import("pptxgenjs").default = createRequire(
  import.meta.url,
)("pptxgenjs");

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
const attr = (node: Element, name: string) =>
  node.attrs.find((a) => a.name === name)?.value;
function elements(node: Node, match: (e: Element) => boolean): Element[] {
  if ("tagName" in node && match(node)) return [node];
  return "childNodes" in node
    ? node.childNodes.flatMap((c) => elements(c, match))
    : [];
}
function textOf(n: Node, omit?: Node): string {
  if (n === omit) return "";
  if ("value" in n) return n.value;
  if (!("childNodes" in n)) return "";
  if ("tagName" in n) {
    if (
      ["style", "script", "svg", "button", "nav", "template"].includes(
        n.tagName,
      )
    )
      return "";
    if (n.tagName === "img") return attr(n, "alt") || "";
    if (n.tagName === "br") return "\n";
  }
  const body = n.childNodes.map((c) => textOf(c, omit)).join("");
  return "tagName" in n &&
    /^(div|p|li|tr|section|article|h[1-6]|header|footer)$/.test(n.tagName)
    ? "\n" + body + "\n"
    : body;
}
export function extractSlides(html: string) {
  const root = parse(html);
  let nodes = elements(root, (n) => attr(n, "data-slide") !== undefined);
  if (!nodes.length)
    nodes = elements(
      root,
      (n) =>
        attr(n, "class")?.split(/\s+/).includes("slide") ||
        attr(n, "aria-roledescription") === "幻灯片",
    );
  if (!nodes.length) nodes = elements(root, (n) => n.tagName === "section");
  return nodes.map((node, i) => {
    const [heading] = elements(node, (n) => /^h[1-3]$/.test(n.tagName));
    const lines = textOf(node, heading)
      .split(/\n+/)
      .map((l) => l.trim().replace(/\s+/g, " "))
      .filter(Boolean);
    const title = (heading && textOf(heading).trim()) || lines.shift() || "";
    if (!title)
      throw Error(
        "第 " + (i + 1) + " 页缺少可导出的文字，请使用静态标题和正文",
      );
    return { title, lines };
  });
}
export async function powerpoint(html: string) {
  const pages = extractSlides(html);
  if (!pages.length) throw Error("未识别到静态幻灯片");
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.author = "Forma";
  deck.title = pages[0].title;
  const width = 13.333;
  pages.forEach(({ title, lines }, index) => {
    const page = deck.addSlide();
    const dark = index === 0;
    const fg = dark ? "F4FBFA" : "122C31",
      accent = dark ? "81E6C3" : "08795D";
    page.background = { color: dark ? "102E33" : "F8FBFA" };
    const base = {
      fontFace: "Microsoft YaHei",
      lang: "zh-CN",
      margin: 0,
      fit: "shrink" as const,
    };
    page.addShape(deck.ShapeType.rect, {
      x: 0,
      y: 0,
      w: width,
      h: 0.09,
      fill: { color: accent },
      line: { transparency: 100 },
    });
    page.addText("FORMA    /    " + String(index + 1).padStart(2, "0"), {
      ...base,
      x: 0.8,
      y: 0.48,
      w: 5,
      h: 0.32,
      fontSize: 13,
      bold: true,
      color: accent,
    });
    page.addText(title, {
      ...base,
      x: 0.78,
      y: 0.97,
      w: 11.8,
      h: 1.32,
      fontSize: title.length > 26 ? 27 : 34,
      bold: true,
      color: fg,
    });
    page.addShape(deck.ShapeType.line, {
      x: 0.8,
      y: 2.5,
      w: 11.7,
      h: 0,
      line: { color: accent, width: 1 },
    });
    const body = lines.join("\n");
    page.addText(body, {
      ...base,
      x: 0.8,
      y: 2.77,
      w: 11.7,
      h: 3.92,
      valign: "top",
      fontSize: lines.length > 8 || body.length > 200 ? 15 : 19,
      paraSpaceAfter: 6,
      color: fg,
    });
    page.addText(index + 1 + " / " + pages.length, {
      ...base,
      x: 10.5,
      y: 6.85,
      w: 2,
      h: 0.32,
      align: "right",
      fontSize: 12,
      color: accent,
    });
  });
  return Buffer.from(
    (await deck.write({
      outputType: "nodebuffer",
      compression: true,
    })) as Uint8Array,
  );
}
