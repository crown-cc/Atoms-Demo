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
