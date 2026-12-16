import {test} from "node:test";
import assert from "node:assert/strict";
import {validate,preparePage} from "../src/agent.js";
import {build} from "../src/agent.js";
import type {Project} from "@atoms/contracts";
test("no arbitrary size rejection, including legacy size configuration",()=>{
 const old=process.env.MAX_ARTIFACT_BYTES;
 try {
  process.env.MAX_ARTIFACT_BYTES="49152";
  const html="<!doctype html><html><body>"+"中".repeat(80000)+"</body></html>";
  assert.ok(Buffer.byteLength(html)>196608);
  assert.doesNotThrow(()=>validate(html));
  assert.doesNotThrow(()=>preparePage(html,[],()=>{},()=>{}));
  assert.throws(()=>validate("<!doctype html><html><script>unfinished"),/缺少结束标签/);
  assert.throws(()=>validate("<html>OK</html>"),/doctype/);
  assert.equal(preparePage("<html>OK</html>",[],()=>{},()=>{}).html,"<!doctype html><html>OK</html>");
 } finally {if(old===undefined)delete process.env.MAX_ARTIFACT_BYTES;else process.env.MAX_ARTIFACT_BYTES=old;}
});
test("a failed complete draft can be repaired by patching, without regenerating HTML",async t=>{
 process.env.DEEPSEEK_API_KEY="fixture";
 let n=0;
 const html="<!doctype html><html><script>let =</script><button>OK</button></html>";
 const p:Project={id:"repair",title:"Test",history:[{role:"user",text:"制作网页"}],versions:[],steps:[],status:"running"};
 t.mock.method(globalThis,"fetch",async(_url:string,init:RequestInit)=>{
  const body=JSON.parse(String(init.body));
  assert.equal(body.max_tokens,undefined);
  const name=n++===0?"generateHtml":"patchHtml";
  assert.ok(body.tools.some((tool:any)=>tool.function.name===name));
  const args=name==="generateHtml"?{html,summary:"draft"}:{summary:"fixed",edits:[{before:"let =",after:"let count=0;"}]};
  return Response.json({id:"repair-"+n,created:1,model:"deepseek-flash",choices:[{index:0,finish_reason:"tool_calls",message:{role:"assistant",content:null,tool_calls:[{id:"c"+n,type:"function",function:{name,arguments:JSON.stringify(args)}}]}}],usage:{prompt_tokens:10,completion_tokens:10,total_tokens:20}});
 });
 await build(p,AbortSignal.timeout(5000),()=>{});
 assert.equal(n,2);
 assert.match(p.candidate!.html,/let count=0;/);
});

import {createResearchTools} from "../src/agent/research/research-tools.js";
test("independent queries run concurrently under the existing query budget",async t=>{
 const original={...process.env};
 Object.assign(process.env,{SEARCH_API_KEY:"fixture",SEARCH_PROVIDER:"bocha",SEARCH_URL:"https://search.example.test",AGENT_MAX_SEARCH_CALLS:"4"});
 let inflight=0,peak=0,calls=0;
 t.mock.method(globalThis,"fetch",async(_url:string,init:RequestInit)=>{
  calls++;inflight++;peak=Math.max(peak,inflight);
  const query=JSON.parse(String(init.body)).query;
  await new Promise(resolve=>setTimeout(resolve,20));inflight--;
  return Response.json({data:{webPages:{value:[{url:"https://example.com/"+query,name:query}]}}});
 });
 try{
  const research=createResearchTools([],new AbortController().signal,()=>{});
  const result=await research.searchWeb.execute!({query:"a",additionalQueries:["b","c","d","e"]},{toolCallId:"batch",messages:[]});
  assert.ok(Array.isArray(result));assert.equal(result.length,4);assert.equal(calls,4);assert.equal(peak,4);
  await research.searchWeb.execute!({query:"a"},{toolCallId:"cached",messages:[]});assert.equal(calls,4);
 }finally{for(const k of ["SEARCH_API_KEY","SEARCH_PROVIDER","SEARCH_URL","AGENT_MAX_SEARCH_CALLS"]){if(original[k]===undefined)delete process.env[k];else process.env[k]=original[k];}}
});

test("HTML normalization accepts harmless optional wrappers, trailing comments and script data",()=>{
 const run=(html:string)=>preparePage(html,[],()=>{},()=>{});
 assert.doesNotThrow(()=>run('<!doctype html><html><body><script type="application/json">{"count":1}</script><script type="application/ld+json">{"name":"demo"}</script><script type="module">const n=await Promise.resolve(1);</script></body><!-- exported -->'));
 assert.doesNotThrow(()=>run('<html><body>正常页面</body>'));
 const comments=run('<!doctype html><html><head><!-- keep --></head><body><h1>正文保留</h1></body></html><!-- trailing -->');
 assert.match(comments.html,/正文保留/);
 assert.match(comments.html,/<!-- keep -->/);
 assert.throws(()=>run('<!doctype html><html><body><script>let =</script></body>'));
 assert.throws(()=>run('<!doctype html><html><script>unfinished'),/缺少结束标签/);
 assert.throws(()=>run('<!doctype html><html><iframe src="https://example.com"></iframe></html>'));
});

import {createArtifactTools} from "../src/agent/engineer/artifact-tools.js";
test("invalid artifact remains private recovery data rather than a published version",async()=>{
 const p:Project={id:"draft",title:"Draft",history:[],versions:[],steps:[],status:"running"};
 const tools=createArtifactTools(p,undefined,[],()=>{});
 const ctx={toolCallId:"draft",messages:[]};
 await tools.generateHtml.execute!({html:"<!doctype html><html><script>let =</script></html>",summary:"draft"},ctx);
 assert.equal(p.candidate,undefined);assert.equal(p.versions.length,0);
 assert.match(p.failedDraft!.issue,/脚本语法错误/);
 await tools.patchHtml.execute!({summary:"fixed",edits:[{before:"let =",after:"let count=0;"}]},ctx);
 assert.ok(p.candidate);assert.equal(p.failedDraft,undefined);
});
