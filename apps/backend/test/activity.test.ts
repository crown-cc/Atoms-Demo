import {test} from "node:test";
import assert from "node:assert/strict";
import {activityTracker} from "../src/agent/core/activity.js";
import {artifactFilename,attachment} from "../src/artifact/metadata.js";
import type {Activity} from "@atoms/contracts";
test("tool activity is correlated, timed, and omits raw source",()=>{
 let now=1000;
 const events:Activity[]=[];
 const tracker=activityTracker("engineer",a=>events.push(a),()=>now,"run");
 tracker.consume({type:"tool-input-start",id:"call",toolName:"generateHtml"});
 now+=400;
 tracker.consume({type:"tool-call",toolCallId:"call",toolName:"generateHtml",input:{html:"PRIVATE RAW SOURCE",summary:"Created app"}});
 now+=200;
 tracker.consume({type:"tool-result",toolCallId:"call",toolName:"generateHtml",output:"等待预览"});
 assert.equal(events[0].id,events.at(-1)?.id);
 assert.equal(events.at(-1)?.durationMs,600);
 assert.equal(events.at(-1)?.status,"completed");
 assert.doesNotMatch(JSON.stringify(events),/PRIVATE RAW SOURCE/);
});
test("HTML filenames are derived and safe for downloads",()=>{
 const filename=artifactFilename("<html><head><title>产品/发布</title></head></html>","fallback");
 assert.equal(filename,"产品-发布.html");
 assert.match(attachment(filename),/filename\*=UTF-8''/);
 assert.doesNotMatch(attachment(filename),/[\r\n]/);
});

test("model step telemetry separates round duration from tool logs",()=>{
 let now=1000;const events:Activity[]=[];const trace=activityTracker("engineer",a=>events.push(a),()=>now);
 trace.consume({type:"start-step"});now+=1200;
 trace.consume({type:"finish-step",finishReason:"tool-calls",usage:{inputTokens:80,outputTokens:30}});
 const event=events.at(-1)!;assert.equal(event.tool,"modelStep");assert.equal(event.durationMs,1200);assert.deepEqual(event.result,{finishReason:"tool-calls",inputTokens:80,outputTokens:30});
});

test("streamed reasoning activity never exposes raw reasoning and reports first output",()=>{
 let now=1000;const events:Activity[]=[];const trace=activityTracker("engineer",a=>events.push(a),()=>now);
 trace.consume({type:"start-step"});now+=500;
 trace.consume({type:"reasoning-start",id:"r"});now+=1600;
 const chunk={type:"reasoning-delta",id:"r",text:"PRIVATE THOUGHT"};trace.consume(chunk);now+=200;
 trace.consume({type:"reasoning-end",id:"r"});trace.consume({type:"finish-step",finishReason:"tool-calls",usage:{inputTokens:50,outputTokens:20}});
 assert.equal(events.filter(e=>e.tool==="reasoning").at(-1)?.status,"completed");
 assert.equal((events.at(-1)?.result as {firstOutputMs:number}).firstOutputMs,500);
 assert.doesNotMatch(JSON.stringify(events),/PRIVATE THOUGHT/);
});

test("public task notes stream independently of private reasoning",()=>{
 let now=1000;const events:Activity[]=[];const trace=activityTracker("engineer",a=>events.push(a),()=>now);
 trace.consume({type:"start-step"});
 trace.consume({type:"reasoning-delta",text:"PRIVATE"});
 trace.consume({type:"reasoning-end"});now+=600;
 trace.consume({type:"text-delta",text:"先整理内容与版式。"});now+=600;
 trace.consume({type:"text-end"});trace.consume({type:"finish-step",finishReason:"tool-calls"});
 assert.equal(events.filter(e=>e.tool==="modelNote").at(-1)?.result,"先整理内容与版式。");
 assert.doesNotMatch(JSON.stringify(events),/PRIVATE/);
});
