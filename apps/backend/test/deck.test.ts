import {test} from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {deckSchema,deckHtml,scenes,themes} from "../src/artifact/deck.js";
import {powerpoint,powerpointDeck} from "../src/presentation.js";
import {createArtifactTools} from "../src/agent/engineer/artifact-tools.js";
import {contextFor} from "../src/agent/context/context.js";
import type {DeckSpec,Project} from "@atoms/contracts";
const spec:DeckSpec={title:"统一渲染",theme:"business",slides:[{layout:"cover",title:"封面",subtitle:"测试"},{layout:"cards",title:"正文",items:[{title:"要点",text:"可编辑内容"}]},{layout:"chart",title:"图表",chart:{labels:["甲","乙"],values:[5,-2]}},{layout:"table",title:"表格",table:{headers:["项目","数值"],rows:[["收入","100"]]}}]};
test("shared scene drives HTML and native Office shapes across all themes",async()=>{
 for(const theme of Object.keys(themes) as DeckSpec["theme"][]){
  const deck={...spec,theme};const html=deckHtml(deck);
  assert.equal((html.match(/<section data-slide /g)||[]).length,4);
  assert.ok(html.includes("可编辑内容"));assert.equal(scenes(deck).length,4);
  const zip=await JSZip.loadAsync(await powerpointDeck(deck,[]));
  const page=await zip.file("ppt/slides/slide2.xml")!.async("string");
  assert.match(page,/可编辑内容/);assert.match(page,new RegExp(themes[theme].bg));
  assert.ok(zip.file("ppt/slides/slide4.xml"));
 }
});
test("schema rejects malformed chart and table instead of silently dropping content",()=>{
 assert.equal(deckSchema.safeParse({...spec,slides:[{layout:"chart",title:"坏数据",chart:{labels:["x"],values:[]}}]}).success,false);
 assert.equal(deckSchema.safeParse({...spec,slides:[{layout:"table",title:"坏数据",table:{headers:["x"],rows:[["x","y"]]}}]}).success,false);
});
test("structured deck retains metadata, selected theme and compact context",async()=>{
 const p:Project={id:"deck",title:"Deck",history:[],versions:[],steps:[],status:"running",task:{id:"slides",name:"幻灯片",deckTheme:"dark"}};
 const tools=createArtifactTools(p,undefined,[],()=>{});
 await tools.generateSlides.execute!({summary:"完成",deck:spec},{toolCallId:"deck",messages:[]});
 assert.equal(p.candidate?.deck?.theme,"dark");
 assert.equal(p.candidate?.format,"pptx");
 const current=contextFor(p,p.candidate).current;
 assert.ok(current&&"deck" in current);assert.ok(current&&!("html" in current));
});

test("structured versions cannot be patched as unrelated HTML",async()=>{
 const p:Project={id:"deck",title:"Deck",history:[],versions:[],steps:[],status:"running"};
 const base={deck:spec,html:deckHtml(spec),assets:[],summary:"",format:"pptx" as const};
 const tools=createArtifactTools(p,base,[],()=>{});
 const result=await tools.patchHtml.execute!({summary:"改色",edits:[{before:"F7F9FC",after:"FFFFFF"}]},{toolCallId:"patch",messages:[]});
 assert.match(String(result),/generateSlides/);assert.equal(p.candidate,undefined);
});

test("preview and editable PPTX share line breaks and image fallback",async()=>{
 const title="同一份内容在预览和下载后应当使用相同的断行方式".repeat(2);
 const deck:DeckSpec={title:"测试",theme:"dark",slides:[{layout:"image-text",title,imageId:"web",imageAlt:"配图说明"}]};
 const assets=[{id:"web",image:"https://example.org/a.jpg",title:"photo",url:""}];
 const html=deckHtml(deck,assets);
 const zip=await JSZip.loadAsync(await powerpointDeck(deck,assets));
 const xml=await zip.file("ppt/slides/slide1.xml")!.async("string");
 const heading=scenes(deck,assets)[0].elements.find(el=>el.kind==="text"&&el.text.includes("\n"));
 assert.ok(heading?.kind==="text");
 assert.ok(html.includes(heading.text));
 for(const line of heading.text.split("\n"))assert.ok(xml.includes("<a:t>"+line+"</a:t>"));
 assert.match(xml,/wrap="none"/);
 assert.match(html,/配图说明/);
 assert.match(xml,/配图说明/);
});

test("Office exports use a compatible Chinese face for all runs and theme defaults",async()=>{
 const files=[await powerpointDeck(spec,[]),await powerpoint("<section data-slide><h1>中文标题</h1><p>中文正文</p></section>")];
 for(const bytes of files){
  const zip=await JSZip.loadAsync(bytes);
  const slides=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide[0-9]+\.xml$/.test(n));
  for(const name of slides){
   const xml=await zip.file(name)!.async("string");
   assert.doesNotMatch(xml,/PingFang/);
   assert.match(xml,/<a:ea typeface="Microsoft YaHei"/);
  }
  const theme=await zip.file("ppt/theme/theme1.xml")!.async("string");
  assert.match(theme,/<a:latin typeface="Microsoft YaHei"/);
 }
});
