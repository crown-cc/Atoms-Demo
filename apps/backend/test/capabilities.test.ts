import {test} from "node:test";
import assert from "node:assert/strict";
import {capabilities,createEngineerTools} from "../src/tools/registry.js";
import {currentTime,inlineIcon} from "../src/tools/utility.js";
import {loadSkill,skillsFor} from "../src/skills/index.js";
import {activityTracker} from "../src/agent/core/activity.js";
import type {Activity,Project,Version} from "@atoms/contracts";
const project:Project={id:"test",title:"Test",history:[],versions:[],steps:[],status:"idle"};
test("catalog exposes distinct skills and tools; registry follows runtime policy",()=>{
 const catalog=capabilities();
 assert.ok(catalog.skills.some(s=>s.id==="frontend-design"));
 const r=createEngineerTools(project,undefined,[],new AbortController().signal,()=>{},undefined,false);
 for(const name of Object.keys(r.tools))assert.ok(catalog.tools.some(t=>t.id===name));
 assert.ok(r.activeTools(0).includes("loadSkill"));
 assert.ok(r.activeTools(0).includes("getIcons"));
 assert.deepEqual(r.activeTools(100),["generateHtml","stageFile","finishProject","generateSlides"]);
 const base:Version={html:"<!doctype html><html></html>",summary:"",assets:[]};
 const repair=createEngineerTools(project,base,[],new AbortController().signal,()=>{},undefined,true);
 assert.deepEqual(repair.activeTools(0),["generateHtml","stageFile","finishProject","patchHtml"]);
});
test("trusted skills load on demand without changing baseline checks",()=>{
 assert.match(loadSkill("frontend-design"),/视觉方向/);
 assert.match(loadSkill("ui-ux"),/可选配色参考/);
 assert.throws(()=>loadSkill("../secret" as never));
 assert.doesNotMatch(skillsFor(project).instructions,/高信息密度应用/);
});
test("time and SVG resources are local and deterministic",()=>{
 const time=currentTime("Asia/Tokyo",new Date("2026-01-01T16:00:00Z"));
 assert.equal(time.date,"2026-01-02");assert.equal(time.time,"01:00:00");
 assert.throws(()=>currentTime("invalid"));
 assert.match(inlineIcon("check")!,/<svg /);assert.equal(inlineIcon("constructor"),undefined);
});
test("capability trace hides full instructions and SVG source",()=>{
 const events:Activity[]=[];const trace=activityTracker("engineer",e=>events.push(e));
 trace.consume({type:"tool-call",toolCallId:"1",toolName:"loadSkill",input:{names:["frontend-design"]}});
 trace.consume({type:"tool-result",toolCallId:"1",toolName:"loadSkill",output:{skills:[{id:"frontend-design",instructions:"PRIVATE"}]}});
 assert.deepEqual(events.at(-1)?.result,{loaded:["frontend-design"]});
 assert.doesNotMatch(JSON.stringify(events),/PRIVATE/);
});

test("explicit document and slide tasks load only their format-specific baseline",()=>{
 const slide=skillsFor({...project,task:{id:"slides",name:"幻灯片"}});
 assert.ok(slide.names.includes("presentation"));
 assert.match(slide.instructions,/静态 section data-slide/);
 const document=skillsFor({...project,task:{id:"document",name:"文档表格"}});
 assert.ok(document.names.includes("document"));
 assert.match(document.instructions,/DOCX 导出器/);
 assert.deepEqual(skillsFor(project).names,["UI"]);
});

test("office tasks use bundled format guidance without a separate skill tool call",()=>{
 const doc={...project,task:{id:"document" as const,name:"文档表格"}};
 const slide={...project,task:{id:"slides" as const,name:"幻灯片"}};
 const active=(p:Project)=>createEngineerTools(p,undefined,[],new AbortController().signal,()=>{},undefined,false).activeTools(0);
 for(const task of [doc,slide]) {
   assert.equal(active(task).includes("generateHtml"),task===doc);
   assert.equal(active(task).includes("generateSlides"),task===slide);
   assert.ok(active(task).includes("searchWeb"));
   assert.ok(!active(task).includes("loadSkill"));
 }
 assert.ok(!active(doc).includes("getIcons"));
 assert.ok(active(slide).includes("getIcons"));
});
