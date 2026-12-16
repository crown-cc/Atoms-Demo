import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAttachments,readAttachmentTool} from "../src/agent/context/attachments.js";
import {contextFor} from "../src/agent/context/context.js";
import type {Project} from "@atoms/contracts";
test("attachment index excludes full large text and reads exact ranges only when requested",async()=>{
 const content="开头"+"A".repeat(3000)+"末尾";
 const p:Project={id:"p",title:"test",history:[{role:"user",text:"读附件",attachments:parseAttachments([{name:"data.txt",content}])}],versions:[],steps:[],status:"idle"};
 const context=contextFor(p);
 assert.equal(context.attachments[0].complete,false);
 assert.doesNotMatch(JSON.stringify(context),/末尾/);
 const read=readAttachmentTool(p);
 const result=await read.execute!({id:"0:0",offset:3002,length:5},{toolCallId:"read",messages:[]});
 assert.deepEqual(result,{id:"0:0",name:"data.txt",offset:3002,content:"末尾",nextOffset:null,totalLength:3004});
 assert.throws(()=>parseAttachments([{name:"bad.pdf",content:"not text"}]));
 assert.throws(()=>parseAttachments([{name:"big.txt",content:"x".repeat(50000)}]));
});
