import {test} from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {deckSchema,deckHtml,scenes,themes} from "../src/artifact/deck.js";
import {powerpointDeck} from "../src/presentation.js";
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
