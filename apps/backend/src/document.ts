import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  WidthType,
  TextRun,
} from "docx";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import {exportTheme} from "./artifact/export-theme.js";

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

function inline(n:Node,style:{bold?:boolean;italics?:boolean}={}):TextRun[]{
 if("value" in n)return n.value?[new TextRun({text:n.value,...style})]:[];
 if("tagName" in n){
  if(ignored.has(n.tagName)||n.attrs.some(a=>a.name==="hidden"))return [];
  if(n.tagName==="br")return [new TextRun({break:1})];
  if(n.tagName==="img")return [new TextRun({text:n.attrs.find(a=>a.name==="alt")?.value??"",italics:true})];
  style={...style,...(["strong","b"].includes(n.tagName)?{bold:true}:{}),...(["em","i"].includes(n.tagName)?{italics:true}:{})};
 }
 return children(n).flatMap(c=>inline(c,style));
}
function rows(node: Node, accent:string): TableRow[] {
  if ("tagName" in node && node.tagName === "tr") {
    const cells = children(node).flatMap((cell) =>
      "tagName" in cell && ["th", "td"].includes(cell.tagName)
        ? [new TableCell({children:[new Paragraph({children:inline(cell,{bold:cell.tagName==="th"})})],...(cell.tagName==="th"?{shading:{fill:"EEF2F5"}}:{})})]
        : [],
    );
    return cells.length ? [new TableRow({ children: cells,tableHeader:children(node).some(c=>"tagName" in c&&c.tagName==="th") })] : [];
  }
  return children(node).flatMap(c=>rows(c,accent));
}

function blocks(node: Node,accent:string): Block[] {
  if ("value" in node)
    return node.value.trim() ? [new Paragraph(node.value.trim())] : [];
  if (!("tagName" in node)) return children(node).flatMap(c=>blocks(c,accent));
  const tag = node.tagName;
  if (ignored.has(tag) || node.attrs.some((a) => a.name === "hidden"))
    return [];
  if (tag === "table") {
    const tableRows = rows(node,accent);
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
            children:[...(tag==="li"?[new TextRun("• ")]:[]),...inline(node)],
            heading: heading ? headings[Number(heading[1]) - 1] : undefined,
          }),
        ]
      : [];
  }
  return children(node).flatMap(c=>blocks(c,accent));
}

export function wordDocument(html: string) {
  const theme=exportTheme(html);
  // Paper documents intentionally use a light canvas; apply accent only when readable on white.
  const accent=exportTheme('<meta name="forma:theme-accent" content="#'+theme.accent+'">').accent;
  return Packer.toBuffer(new Document({
    styles:{default:{
      document:{run:{font:"Microsoft YaHei",size:22,color:"202124"},paragraph:{spacing:{after:140,line:340}}},
      heading1:{run:{color:accent,size:36,bold:true},paragraph:{spacing:{before:280,after:180},keepNext:true}},
      heading2:{run:{color:accent,size:28,bold:true},paragraph:{spacing:{before:220,after:140},keepNext:true}},
    }},
    sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1080,bottom:1080,left:1080,right:1080}}},children:blocks(parse(html),accent)}]
  }));
}
