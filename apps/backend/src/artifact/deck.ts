import {z} from "zod";
import type {DeckSpec,DeckSlide,DeckTheme,Asset} from "@atoms/contracts";
import {parseFragment} from "parse5";
import {embeddedImage} from "./office-content.js";
export const themes={
 business:{name:"商务简约",bg:"F7F9FC",fg:"193451",accent:"235F9B",surface:"E5EDF7"},
 dark:{name:"科技深色",bg:"111C2C",fg:"ECF4FF",accent:"79D4F1",surface:"23334A"},
 editorial:{name:"杂志风格",bg:"F7EFE3",fg:"3E3027",accent:"9A5033",surface:"EAD9C6"},
 minimal:{name:"现代极简",bg:"FFFFFF",fg:"202124",accent:"505C68",surface:"EFEFF0"},
 creative:{name:"活力创意",bg:"FFF7E7",fg:"382456",accent:"7446B2",surface:"EFDEF8"},
 academic:{name:"学术报告",bg:"F2F7F4",fg:"234638",accent:"306C54",surface:"DFEBE5"}
} satisfies Record<DeckTheme,{name:string;bg:string;fg:string;accent:string;surface:string}>;
const item=z.object({title:z.string(),text:z.string()});
export const deckSchema=z.object({
 title:z.string().min(1),theme:z.enum(["business","dark","editorial","minimal","creative","academic"]),
 slides:z.array(z.object({
  layout:z.enum(["cover","bullets","columns","cards","timeline","chart","table","image-text","closing"]),
  title:z.string().min(1),subtitle:z.string().optional(),items:z.array(item).optional(),
  imageId:z.string().optional(),imageAlt:z.string().optional(),
  chart:z.object({labels:z.array(z.string()),values:z.array(z.number().finite()),unit:z.string().optional()}).optional(),
  table:z.object({headers:z.array(z.string()).min(1),rows:z.array(z.array(z.string()))}).optional(),
  sourceIds:z.array(z.string()).optional()
 })).min(1)
}).superRefine((deck,ctx)=>{deck.slides.forEach((s,i)=>{
 const issue=(message:string)=>ctx.addIssue({code:"custom",path:["slides",i],message});
 if(s.layout==="chart"&&(!s.chart?.values.length||s.chart.values.length!==s.chart.labels.length))issue("图表必须包含数量一致的标签和数值");
 if(s.layout==="table"&&(!s.table||s.table.rows.some(r=>r.length!==s.table!.headers.length)))issue("表格每行必须与表头列数一致");
 if(s.layout==="image-text"&&!s.imageId)issue("图文版式需要有效图片 ID");
 if(s.layout==="table"&&s.items?.length)issue("表格补充说明请放在 subtitle，避免内容被忽略");
 });});
export type Box={x:number;y:number;w:number;h:number};
type Text=Box&{kind:"text";text:string;size:number;color:string;bold?:boolean;align?:"left"|"center"|"right"};
type Shape=Box&{kind:"rect";color:string};
type Photo=Box&{kind:"image";id:string;alt:string};
export type Element=Text|Shape|Photo;
export type Scene={background:string;elements:Element[]};
export const W=1280,H=720;
export const deckFont="PingFang SC", lineHeight=1.18;
// Resolve line breaks once so browser and Office do not reflow independently.
function wrapText(value:string,width:number,size:number){
 const result:string[]=[];
 for(const paragraph of value.split("\n")){
  let line="",used=0;
  for(const token of paragraph.match(/[a-zA-Z0-9]+|./gu)??[]){
   const units=(part:string)=>Array.from(part).reduce((sum,c)=>sum+(/[MW@]/.test(c)?1:/[\u0000-\u00ff]/.test(c)?.65:1),0)*size;
   for(const part of units(token)>width?Array.from(token):[token]){
    const length=units(part);
    if(line&&used+length>width){result.push(line);line="";used=0;}
    line+=part;used+=length;
   }
  }
  result.push(line);
 }
 return result;
}
export function scenes(deck:DeckSpec,assets:Asset[]=[]):Scene[]{
 const t=themes[deck.theme];
 return deck.slides.map((s,index)=>{
  const e:Element[]=[];
  const rect=(x:number,y:number,w:number,h:number,color=t.surface)=>e.push({kind:"rect",x,y,w,h,color});
  const text=(value:string,x:number,y:number,w:number,h:number,size=25,color=t.fg,bold=false,align:Text["align"]="left")=>{
   if(!value)return;
   if(w<=0||h<=0)throw Error("第 "+(index+1)+" 页文字空间不足，请调整版式");
   let lines=wrapText(value,w,size);
   while(size>12&&lines.length*size*lineHeight>h){
    size=Math.max(12,size-1);
    lines=wrapText(value,w,size);
   }
   if(lines.length*size*lineHeight>h)throw Error("第 "+(index+1)+" 页内容超出版面，请精简或调整布局");
   e.push({kind:"text",text:lines.join("\n"),x,y,w,h,size,color,bold,align});
  };
  const items=s.items??[];
  const cover=s.layout==="cover"||s.layout==="closing";
  const footer=s.sourceIds?.map(id=>assets.find(a=>a.id===id&&!a.image)?.title??"来源待核实").join(" · ")??"";
  rect(0,0,W,8,t.accent);
  text(deck.title,62,32,1050,30,17,t.accent,true);
  text(String(index+1).padStart(2,"0")+" / "+deck.slides.length,1120,32,100,30,17,t.accent,true,"right");
  text(s.title,62,cover?140:89,1156,cover?170:86,cover?54:38,t.fg,true);
  let y=cover?325:188;
  if(s.subtitle){text(s.subtitle,62,y,1156,65,26);y+=70;}
  const bottom=footer?641:660;
  function blocks(list:typeof items,x:number,top:number,w:number,h:number,columns:number){
   const rows=Math.max(1,Math.ceil(list.length/columns)),gap=16,cw=(w-(columns-1)*gap)/columns,ch=(h-(rows-1)*gap)/rows;
   list.forEach((it,i)=>{
    const bx=x+(i%columns)*(cw+gap),by=top+Math.floor(i/columns)*(ch+gap);
    if(ch<=0||cw<=0)throw Error("页面内容过密，请调整版式或拆页");
    rect(bx,by,cw,ch);
    const head=it.title?Math.min(45,ch*.35):0;
    text(it.title,bx+18,by+12,cw-36,Math.max(1,head-8),Math.min(26,head*.7),t.accent,true);
    text(it.text,bx+18,by+head+12,cw-36,Math.max(1,ch-head-24),22);
   });
  }
  if(s.layout==="image-text"&&s.imageId){
   blocks(items,62,y,540,bottom-y,1);
   if(sceneImage(s.imageId,assets))e.push({kind:"image",id:s.imageId,alt:s.imageAlt??"",x:630,y,w:588,h:bottom-y});
   else{text(s.imageAlt||"配图待补充",630,y,588,bottom-y,20,t.fg,false,"center");}
  }else if(s.layout==="chart"&&s.chart&&s.chart.labels.length===s.chart.values.length&&s.chart.values.length){
   const {labels,values,unit}=s.chart;
   const chartW=items.length?770:1156,chartH=bottom-y-55;
   const lo=Math.min(0,...values),hi=Math.max(0,...values),span=hi-lo||1;
   const zero=y+28+hi/span*(chartH-45);
   rect(62,zero,chartW,2,t.accent);
   const cw=chartW/values.length;
   values.forEach((v,i)=>{
    const bh=Math.abs(v)/span*(chartH-45),bx=62+i*cw+cw*.23;
    rect(bx,v>=0?zero-bh:zero,cw*.54,Math.max(1,bh),t.accent);
    text(String(v)+(unit??""),62+i*cw,v>=0?zero-bh-26:zero+bh+3,cw,24,18,t.fg,true,"center");
    text(labels[i],62+i*cw,bottom-30,cw,28,17,t.fg,false,"center");
   });
   if(items.length)blocks(items,860,y,358,bottom-y,1);
  }else if(s.layout==="table"&&s.table){
   const rows=[s.table.headers,...s.table.rows],cw=1156/s.table.headers.length,rh=(bottom-y)/rows.length;
   rows.forEach((r,i)=>s.table!.headers.forEach((_,j)=>{
    const x=62+j*cw,by=y+i*rh;
    rect(x,by,cw-2,rh-2,i===0?t.accent:t.surface);
    text(r[j]??"",x+10,by+5,cw-20,Math.max(1,rh-10),Math.min(22,rh*.54),i===0?t.bg:t.fg,i===0);
   }));
  }else{
   const cols=s.layout==="columns"?2:s.layout==="cards"?3:s.layout==="timeline"?Math.min(4,Math.max(1,items.length)):1;
   blocks(items,62,y,1156,bottom-y,cols);
  }
  if(footer)text("来源："+footer,62,651,1156,55,13,t.accent);
  return {background:t.bg,elements:e};
 });
}
const esc=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function deckHtml(deck:DeckSpec,assets:Asset[]=[]){
 const scene=scenes(deck,assets);
 const pages=scene.map((page,i)=>'<section data-slide aria-label="第 '+(i+1)+' 页" '+(i?'hidden':'')+'><div class="canvas" style="background:#'+page.background+'"><h2 class="sr">'+esc(deck.slides[i].title)+'</h2>'+(deck.slides[i].sourceIds??[]).filter(id=>assets.some(a=>a.id===id&&!a.image)).map(id=>'<sup class="sr" data-source-id="'+esc(id)+'">来源</sup>').join("")+''+page.elements.map(el=>{
  const pos='position:absolute;left:'+el.x+'px;top:'+el.y+'px;width:'+el.w+'px;height:'+el.h+'px;';
  if(el.kind==="rect")return '<div style="'+pos+'background:#'+el.color+'"></div>';
  if(el.kind==="image")return '<img data-asset-id="'+esc(el.id)+'" alt="'+esc(el.alt)+'" style="'+pos+'object-fit:contain">';
  return '<div style="'+pos+'color:#'+el.color+';font-size:'+el.size+'px;font-weight:'+(el.bold?700:400)+';text-align:'+(el.align??"left")+';line-height:'+lineHeight+';white-space:pre;overflow:hidden">'+esc(el.text)+'</div>';
 }).join("")+'</div></section>').join("");
 return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(deck.title)+'</title><style>*{box-sizing:border-box}body{margin:0;background:#24262b;font-family:"'+deckFont+'","Microsoft YaHei",Arial,sans-serif}main{height:calc(100dvh - 56px);display:grid;place-items:center;overflow:hidden}section{position:relative;width:min(100vw,calc((100dvh - 56px)*16/9));aspect-ratio:16/9;overflow:hidden}section[hidden]{display:none}.canvas{width:1280px;height:720px;transform-origin:top left;position:absolute}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}nav{height:56px;display:flex;gap:18px;align-items:center;justify-content:center;color:white}button{padding:8px 18px;border:0;border-radius:7px;cursor:pointer}button:disabled{opacity:.4;cursor:default}@media print{body{background:white}main{display:block;height:auto;overflow:visible}section,section[hidden]{display:block;width:100%;break-after:page;aspect-ratio:16/9}nav{display:none}}</style></head><body><main>'+pages+'</main><nav><button id="prev">上一页</button><span id="count"></span><button id="next">下一页</button></nav><script>(()=>{const pages=[...document.querySelectorAll("section[data-slide]")];let i=0;const prev=document.getElementById("prev"),next=document.getElementById("next"),count=document.getElementById("count");function resize(){pages.forEach(p=>{if(!p.hidden)p.firstElementChild.style.transform="scale("+p.clientWidth/1280+")"})}function show(n){i=Math.max(0,Math.min(pages.length-1,n));pages.forEach((p,j)=>p.hidden=i!==j);prev.disabled=i===0;next.disabled=i===pages.length-1;count.textContent=(i+1)+" / "+pages.length;resize()}prev.onclick=()=>show(i-1);next.onclick=()=>show(i+1);addEventListener("keydown",e=>{if(e.key==="ArrowRight")show(i+1);if(e.key==="ArrowLeft")show(i-1)});addEventListener("resize",resize);show(0)})();</script></body></html>';
}
export function sceneImage(id:string,assets:Asset[]){
 const a=assets.find(a=>a.id===id&&a.image?.startsWith("data:image/"));
 if(!a)return;
 const n=parseFragment('<img src="'+esc(a.image!)+'">').childNodes[0];
 return "tagName" in n?embeddedImage(n):undefined;
}
