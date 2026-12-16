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
 assert.doesNotThrow(()=>parseAttachments([{name:"big.txt",content:"x".repeat(50000)}]));
});

import JSZip from "jszip";
import {localExtract} from "../src/attachment/extract.js";
test("read Office text and spreadsheet cells without sending whole files to a model",async()=>{
 const zip=new JSZip();zip.file("word/document.xml",'<w:document><w:p><w:r><w:t>真实 &amp; 内容</w:t></w:r></w:p></w:document>');
 assert.equal(await localExtract("a.docx",await zip.generateAsync({type:"nodebuffer"})),"真实 & 内容");
 const x=new JSZip();x.file("xl/sharedStrings.xml","<sst><si><t>销售</t></si></sst>");x.file("xl/worksheets/sheet1.xml",'<worksheet><row><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row></worksheet>');
 assert.match((await localExtract("a.xlsx",await x.generateAsync({type:"nodebuffer"})))!,/A1=销售\tB1=42/);
});
