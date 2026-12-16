import {test} from "node:test";
import assert from "node:assert/strict";
import {validate,preparePage} from "../src/agent.js";
import {build} from "../src/agent.js";
import {limits} from "../src/config/limits.js";
import type {Project} from "@atoms/contracts";
test("accept ordinary artifacts larger than old 48 KiB limit and report exact failure",()=>{
 const old=process.env.MAX_ARTIFACT_BYTES;
 try {
  delete process.env.MAX_ARTIFACT_BYTES;
  const html="<!doctype html><html><body>"+"中".repeat(22000)+"</body></html>";
  assert.ok(Buffer.byteLength(html)>49152);
  assert.doesNotThrow(()=>validate(html));
  assert.throws(()=>validate("<!doctype html><html><script>unfinished"),/缺少结束标签/);
  assert.throws(()=>validate("<html>OK</html>"),/doctype/);
  assert.equal(preparePage("<html>OK</html>",[],()=>{},()=>{}).html,"<!doctype html><html>OK</html>");
  process.env.MAX_ARTIFACT_BYTES="49152";
  assert.throws(()=>validate(html),/实际 .* KiB，上限 48 KiB/);
 } finally {if(old===undefined)delete process.env.MAX_ARTIFACT_BYTES;else process.env.MAX_ARTIFACT_BYTES=old;}
});
test("a failed complete draft can be repaired by patching, without regenerating HTML",async t=>{
 process.env.DEEPSEEK_API_KEY="fixture";
 let n=0;
 const html="<!doctype html><html><script>let =</script><button>OK</button></html>";
 const p:Project={id:"repair",title:"Test",history:[{role:"user",text:"制作网页"}],versions:[],steps:[],status:"running"};
 t.mock.method(globalThis,"fetch",async(_url:string,init:RequestInit)=>{
  const body=JSON.parse(String(init.body));
  assert.equal(body.max_tokens,limits().outputTokens);
  const name=n++===0?"generateHtml":"patchHtml";
  assert.ok(body.tools.some((tool:any)=>tool.function.name===name));
  const args=name==="generateHtml"?{html,summary:"draft"}:{summary:"fixed",edits:[{before:"let =",after:"let count=0;"}]};
  return Response.json({id:"repair-"+n,created:1,model:"deepseek-flash",choices:[{index:0,finish_reason:"tool_calls",message:{role:"assistant",content:null,tool_calls:[{id:"c"+n,type:"function",function:{name,arguments:JSON.stringify(args)}}]}}],usage:{prompt_tokens:10,completion_tokens:10,total_tokens:20}});
 });
 await build(p,AbortSignal.timeout(5000),()=>{});
 assert.equal(n,2);
 assert.match(p.candidate!.html,/let count=0;/);
});
