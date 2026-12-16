import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  WidthType,
} from "docx";
import { parse, type DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["node"];
type Block = Paragraph | Table;
const ignored = new Set([
  "head",
  "script",
  "style",
  "svg",
  "template",
  "button",
  "nav",
  "input",
  "select",
]);
const headings = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
] as const;

function children(node: Node): Node[] {
  return "childNodes" in node ? node.childNodes : [];
}

function text(node: Node): string {
  if ("value" in node) return node.value;
  if ("tagName" in node) {
    if (ignored.has(node.tagName)) return "";
    if (node.tagName === "img")
      return node.attrs.find((a) => a.name === "alt")?.value ?? "";
    if (node.tagName === "br") return "\n";
  }
  return children(node).map(text).join("");
}

function rows(node: Node): TableRow[] {
  if ("tagName" in node && node.tagName === "tr") {
    const cells = children(node).flatMap((cell) =>
      "tagName" in cell && ["th", "td"].includes(cell.tagName)
        ? [new TableCell({ children: [new Paragraph(text(cell).trim())] })]
        : [],
    );
    return cells.length ? [new TableRow({ children: cells })] : [];
  }
  return children(node).flatMap(rows);
}

function blocks(node: Node): Block[] {
  if ("value" in node)
    return node.value.trim() ? [new Paragraph(node.value.trim())] : [];
  if (!("tagName" in node)) return children(node).flatMap(blocks);
  const tag = node.tagName;
  if (ignored.has(tag) || node.attrs.some((a) => a.name === "hidden"))
    return [];
  if (tag === "table") {
    const tableRows = rows(node);
    return tableRows.length
      ? [
          new Table({
            rows: tableRows,
            width: { size: 100, type: WidthType.PERCENTAGE },
          }),
        ]
      : [];
  }
  const heading = /^h([1-6])$/.exec(tag);
  if (heading || ["p", "li", "blockquote", "figcaption", "pre"].includes(tag)) {
    const content = text(node).trim();
    return content
      ? [
          new Paragraph({
            text: tag === "li" ? "• " + content : content,
            heading: heading ? headings[Number(heading[1]) - 1] : undefined,
          }),
        ]
      : [];
  }
  return children(node).flatMap(blocks);
}

export function wordDocument(html: string) {
  return Packer.toBuffer(
    new Document({ sections: [{ children: blocks(parse(html)) }] }),
  );
}
