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
  ImageRun,
  AlignmentType,
  type ParagraphChild,
} from "docx";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import {exportTheme} from "./artifact/export-theme.js";
import {embeddedImage,contain,declarations,hexColor,fontPoints,attribute} from "./artifact/office-content.js";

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

type RunStyle={bold?:boolean;italics?:boolean;color?:string;size?:number};
function inline(n:Node,style:RunStyle={}):ParagraphChild[]{
 if("value" in n)return n.value?[new TextRun({text:n.value,...style})]:[];
 if("tagName" in n){
  if(ignored.has(n.tagName)||n.attrs.some(a=>a.name==="hidden"))return [];
  if(n.tagName==="br")return [new TextRun({break:1})];
  if(n.tagName==="img"){
   const image=embeddedImage(n);
   if(image){const size=contain(image,600,560);return [new ImageRun({type:image.type,data:image.data,transformation:{width:Math.max(1,Math.round(size.width)),height:Math.max(1,Math.round(size.height))}})]}
   const alt=attribute(n,"alt");return alt?[new TextRun({text:"[配图] "+alt,italics:true})]:[];
  }
  const css=declarations(attribute(n,"style")),color=hexColor(css.get("color")),size=fontPoints(css.get("font-size"));
  style={...style,...(["strong","b"].includes(n.tagName)||/^(bold|[6-9]00)$/.test(css.get("font-weight")??"")?{bold:true}:{}),...(["em","i"].includes(n.tagName)||css.get("font-style")==="italic"?{italics:true}:{}),...(color?{color}:{}),...(size?{size:Math.round(size*2)}:{})};
 }
 return children(n).flatMap(c=>inline(c,style));
}
function alignment(n:Node){
 if(!("tagName" in n))return undefined;
 const align=declarations(attribute(n,"style")).get("text-align");
 return align==="center"?AlignmentType.CENTER:align==="right"?AlignmentType.RIGHT:align==="justify"?AlignmentType.JUSTIFIED:undefined;
}
function positiveSpan(n:DefaultTreeAdapterMap["element"],name:string){
 const value=Number(attribute(n,name)??1);return Number.isInteger(value)&&value>1&&value<=100?value:undefined;
}
function rows(node: Node): TableRow[] {
  if ("tagName" in node && node.tagName === "tr") {
    const cells = children(node).flatMap((cell) =>
      "tagName" in cell && ["th", "td"].includes(cell.tagName)
        ? [new TableCell({children:[new Paragraph({children:inline(cell,{bold:cell.tagName==="th"}),alignment:alignment(cell)})],columnSpan:positiveSpan(cell,"colspan"),rowSpan:positiveSpan(cell,"rowspan"),...(hexColor(declarations(attribute(cell,"style")).get("background-color"))?{shading:{fill:hexColor(declarations(attribute(cell,"style")).get("background-color"))!}}:cell.tagName==="th"?{shading:{fill:"EEF2F5"}}:{})})]
        : [],
    );
    return cells.length ? [new TableRow({ children: cells,tableHeader:children(node).some(c=>"tagName" in c&&c.tagName==="th") })] : [];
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
  if(tag==="img"){const runs=inline(node);return runs.length?[new Paragraph({children:runs,alignment:alignment(node)})]:[];}
  const heading = /^h([1-6])$/.exec(tag);
  if (heading || ["p", "li", "blockquote", "figcaption", "pre"].includes(tag)) {
    const content = text(node).trim();
    const runs=inline(node);
    return content || runs.some(run=>run instanceof ImageRun)
      ? [
          new Paragraph({
            children:[...(tag==="li"?[new TextRun("• ")]:[]),...runs],
            heading: heading ? headings[Number(heading[1]) - 1] : undefined,
            alignment:alignment(node),
          }),
        ]
      : [];
  }
  // Keep adjacent inline children in one paragraph rather than splitting each span into its own line.
  const output:Block[]=[];let pending:ParagraphChild[]=[];
  const flush=()=>{if(pending.length)output.push(new Paragraph({children:pending,alignment:alignment(node)}));pending=[]};
  for(const child of children(node)){
    if("value" in child){if(child.value.trim()||pending.length)pending.push(...inline(child));continue;}
    if("tagName" in child&&["span","a","strong","b","em","i","small","mark","code","br"].includes(child.tagName)){pending.push(...inline(child));continue;}
    flush();output.push(...blocks(child));
  }
  flush();return output;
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
    sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1080,bottom:1080,left:1080,right:1080}}},children:blocks(parse(html))}]
  }));
}
