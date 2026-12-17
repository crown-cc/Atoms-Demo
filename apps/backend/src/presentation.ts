import { parse, type DefaultTreeAdapterMap } from "parse5";
import { createRequire } from "node:module";
import {exportTheme} from "./artifact/export-theme.js";
import type {DeckSpec,Asset} from "@atoms/contracts";
import {scenes,sceneImage,lineHeight} from "./artifact/deck.js";
import {embeddedImage,contain,declarations,hexColor,type OfficeImage} from "./artifact/office-content.js";
const PptxGenJS: typeof import("pptxgenjs").default = createRequire(
  import.meta.url,
)("pptxgenjs");

// Use an Office-compatible CJK face rather than the browser-only macOS font.
const officeFont = "Microsoft YaHei";
function officeTheme(deck: InstanceType<typeof PptxGenJS>) {
  deck.theme = { headFontFace: officeFont, bodyFontFace: officeFont };
}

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
    if (n.tagName === "img") return embeddedImage(n) ? "" : (attr(n, "alt") ? "[配图] "+attr(n,"alt") : "");
    if(n.tagName==="td"||n.tagName==="th")return n.childNodes.map(c=>textOf(c,omit)).join("")+" | ";
    if (n.tagName === "br") return "\n";
  }
  const body = n.childNodes.map((c) => textOf(c, omit)).join("");
  return "tagName" in n &&
    /^(div|p|li|tr|section|article|h[1-6]|header|footer)$/.test(n.tagName)
    ? "\n" + body + "\n"
    : body;
}
type SlideContent={title:string;lines:string[];layout?:"cover"|"two-column";columns?:string[];images?:OfficeImage[];background?:string;foreground?:string};
export function extractSlides(html: string):SlideContent[] {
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
    const layout=attr(node,"data-slide-layout");
    const columns=elements(node,n=>attr(n,"data-slide-column")!==undefined).map(c=>textOf(c,heading).trim());
    const normalize=(value:string)=>value.replace(/\s+/g," ").trim();
    // Do not lose text that sits outside the explicit column containers.
    const complete=columns.length===2&&normalize(columns.join(" "))===normalize(lines.join(" "));
    const images=elements(node,n=>n.tagName==="img").flatMap(n=>{const image=embeddedImage(n);return image?[image]:[]});
    const style=declarations(attr(node,"style"));
    const background=hexColor(style.get("background-color")??style.get("background"));
    const foreground=hexColor(style.get("color"));
    return {title,lines,...(layout==="cover"?{layout:"cover" as const}:layout==="two-column"&&complete?{layout:"two-column" as const,columns}:{}),...(images.length?{images}:{}),...(background?{background}:{}),...(foreground?{foreground}:{})};
  });
}
export async function powerpoint(html: string) {
  const pages = extractSlides(html);
  if (!pages.length) throw Error("未识别到静态幻灯片");
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  officeTheme(deck);
  deck.author = "Forma";
  deck.title = pages[0].title;
  const width = 13.333;
  const theme=exportTheme(html);
  pages.forEach(({ title, lines, layout, columns,images,background,foreground }, index) => {
    const page = deck.addSlide();
    const local=exportTheme('<meta name="forma:theme-background" content="#'+(background??theme.background)+'"><meta name="forma:theme-foreground" content="#'+(foreground??theme.foreground)+'"><meta name="forma:theme-accent" content="#'+theme.accent+'">');
    const fg=local.foreground, accent=local.accent;
    page.background={color:local.background};
    const cover=layout==="cover";
    const hasImages=!!images?.length;
    const twoColumns=!hasImages&&layout==="two-column"&&columns?.length===2;
    const base = {
      fontFace: officeFont,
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
    page.addText(String(index + 1).padStart(2, "0") + " / " + String(pages.length).padStart(2,"0"), {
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
      y: cover?1.6:0.97,
      w: 11.8,
      h: 1.32,
      fontSize: cover?(title.length>26?34:42):(title.length>26?27:34),
      bold: true,
      color: fg,
    });
    page.addShape(deck.ShapeType.line, {
      x: 0.8,
      y: cover?3.12:2.5,
      w: 11.7,
      h: 0,
      line: { color: accent, width: 1 },
    });
    const body = lines.join("\n");
    if(twoColumns && columns){
      columns.forEach((column,i)=>page.addText(column,{
        ...base,x:0.8+i*6.05,y:2.77,w:5.65,h:3.92,valign:"top",
        fontSize:column.length>150?15:19,paraSpaceAfter:6,color:fg
      }));
    }else{
      page.addText(body,{
        ...base,x:0.8,y:cover?3.5:2.77,w:hasImages?5.4:11.7,h:cover?2.9:3.92,valign:"top",
        fontSize:lines.length>8||body.length>200?15:19,paraSpaceAfter:6,color:fg
      });
    }
    if(images?.length){
      const cols=images.length>1?2:1,rows=Math.ceil(images.length/cols),areaH=cover?2.9:3.92,areaY=cover?3.5:2.77;
      const cellW=6.1/cols,cellH=areaH/rows;
      images.forEach((image,i)=>{const size=contain(image,Math.max(.01,cellW-.1),Math.max(.01,cellH-.1));page.addImage({data:image.uri,x:6.45+(i%cols)*cellW+(cellW-size.width)/2,y:areaY+Math.floor(i/cols)*cellH+(cellH-size.height)/2,w:size.width,h:size.height,altText:image.alt});});
    }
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

export async function powerpointDeck(spec:DeckSpec,assets:Asset[]){
 const deck=new PptxGenJS();officeTheme(deck);deck.layout="LAYOUT_WIDE";deck.author="Forma";deck.title=spec.title;
 const scale=96;
 for(const scene of scenes(spec,assets)){
  const slide=deck.addSlide();slide.background={color:scene.background};
  for(const el of scene.elements){
   const box={x:el.x/scale,y:el.y/scale,w:el.w/scale,h:el.h/scale};
   if(el.kind==="rect")slide.addShape(deck.ShapeType.rect,{...box,fill:{color:el.color},line:{transparency:100}});
   else if(el.kind==="text")slide.addText(el.text,{...box,fontFace:officeFont,lang:"zh-CN",fontSize:el.size*.75,color:el.color,bold:el.bold,align:el.align??"left",valign:"top",margin:0,wrap:false,lineSpacing:el.size*.75*lineHeight,paraSpaceBefore:0,paraSpaceAfter:0});
   else{
    const image=sceneImage(el.id,assets);
    if(image){const size=contain(image,box.w,box.h);slide.addImage({data:image.uri,x:box.x+(box.w-size.width)/2,y:box.y+(box.h-size.height)/2,w:size.width,h:size.height,altText:el.alt});}
    else slide.addText(el.alt||"配图暂不可用",{...box,fontFace:officeFont,lang:"zh-CN",color:"777777",fontSize:16,align:"center",valign:"middle"});
   }
  }
 }
 return Buffer.from(await deck.write({outputType:"nodebuffer",compression:true}) as Uint8Array);
}
