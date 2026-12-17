import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const attachmentDir=await mkdtemp(join(tmpdir(),"forma-flow-"));
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const mock = createServer((_, res) => {
  res.setHeader("Content-Type","text/event-stream");
  const args=JSON.stringify({html:"<!doctype html><html><button>Test</button></html>",summary:"test"});
  const event=(delta,finish_reason=null)=>res.write("data: "+JSON.stringify({id:"fixture",model:"deepseek-flash",created:1,choices:[{index:0,delta,finish_reason}]})+"\n\n");
  event({role:"assistant",reasoning_content:"fixture private analysis"});
  event({tool_calls:[{index:0,id:"id1",type:"function",function:{name:"generateHtml",arguments:args}}]});
  event({},"tool_calls");
  res.end("data: [DONE]\n\n");
});
mock.listen(0, "127.0.0.1");
await once(mock, "listening");
const api = spawn(process.execPath, ["dist/main.js"], {
  env: {
    ...process.env,
    PORT: "13901",
    ATTACHMENT_LOCAL_DIR: attachmentDir,
    SUPABASE_URL: "https://unused.invalid",
    SUPABASE_ATTACHMENT_BUCKET: "unused",
    DEEPSEEK_API_KEY: "fixture",
    DEEPSEEK_BASE_URL: "http://127.0.0.1:" + mock.address().port,
  },
  stdio: ["ignore", "ignore", "inherit"],
});
try {
  const url = "http://127.0.0.1:13901/api/projects";
  let cookie = "";
  function post(path, body) {
    return fetch(url + path, {
      method: "POST",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  for (let i = 0; i < 40; i++) {
    await sleep(100);
    if (await fetch(url).catch(() => null)) break;
  }
  const r = await post("", { text: "fixture" });
  cookie = r.headers.get("set-cookie").split(";")[0];
  let p = await r.json();
  const path = "/" + p.id;
  assert.equal((await fetch(url + path)).status, 404);
  const uploaded=await fetch(url+path+"/attachments",{method:"POST",headers:{cookie,"Content-Type":"application/octet-stream","X-File-Name":"private.txt"},body:"local-only attachment"});
  assert.equal(uploaded.status,201);
  const file=await uploaded.json();
  assert.equal(await readFile(join(attachmentDir,p.id,file.id),"utf8"),"local-only attachment");
  assert.equal((await fetch(url+path+"/attachments/"+file.id)).status,404);
  assert.equal(await (await fetch(url+path+"/attachments/"+file.id,{headers:{cookie}})).text(),"local-only attachment");
  for (const ok of [true, false, true]) {
    const stream = await (
      await post(path + "/action", { run: p.run, text: "fixture", ...(p.versions.length===0?{attachments:[{name:"private.txt",content:"owner-only input"}]}:{}) })
    ).text();
    p = JSON.parse(stream.trim().split("data: ").at(-1)).project;
    assert.ok(p.candidate);
    const receipt = { kind: "preview", ok, run: p.run };
    assert.match(stream, /"run":/);
    assert.match(stream, /"project":/);
    assert.match(stream, /"reasoningPreview"/);
    assert.ok(p.activity.some(item=>item.reasoningText==="fixture private analysis"));
    const calls=p.activity.filter(a=>a.tool==="generateHtml");
    assert.equal(calls.at(-1)?.status,"completed");
    assert.equal(calls.at(-1)?.input?.html,undefined);
    const response=await post(path+"/action",receipt);
    if(ok)p=await response.json();
    else{
      p=JSON.parse((await response.text()).trim().split("data: ").at(-1)).project;
      assert.equal(p.repaired,true);
      assert.equal(p.versions.length,1);
      p=await (await post(path+"/action",{kind:"preview",ok:false,run:p.run})).json();
      assert.equal(p.versions.length,1);
      assert.ok(p.failedDraft?.version.html);
      assert.match(p.status,/草稿已保留/);
    }
    assert.equal((await post(path + "/action", receipt)).status, 409);
  }
  const reopened=await (await fetch(url+path,{headers:{cookie}})).json();
  assert.equal(reopened.versions.length,2);
  assert.equal(reopened.failedDraft,undefined);
  assert.equal(reopened.history[0].attachments[0].content,"owner-only input");
  assert.ok(reopened.history.some(message=>message.activity?.some(
    item=>item.reasoningText==="fixture private analysis")));
  // Published snapshot is accessible without the owner's cookie and contains no history.
  assert.equal((await (await fetch(url+path+"/publication",{headers:{cookie}})).json()).publication,null);
  const published=await post(path+"/publication",{version:1,validity:"7"});
  assert.equal(published.status,201);
  const first=await published.json();
  assert.ok(Date.parse(first.expires_at)>Date.now());
  const shareUrl="http://127.0.0.1:13901/api/publications/"+first.slug;
  const publicVersion=await (await fetch(shareUrl)).json();
  assert.equal(publicVersion.version,1);
  assert.ok(publicVersion.artifact.html);
  assert.equal(publicVersion.artifact.history,undefined);
  assert.doesNotMatch(JSON.stringify(publicVersion),/fixture private analysis|owner-only input/);
  assert.equal((await fetch(url+path+"/publication",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({version:2})})).status,404);
  const updated=await (await post(path+"/publication",{version:2})).json();
  assert.equal(updated.slug,first.slug);
  assert.equal((await (await fetch(shareUrl)).json()).version,2);
  await post(path+"/unpublish",{});
  assert.equal((await fetch(shareUrl)).status,404);
  assert.equal((await post(path+"/delete",{})).status,201);
  await assert.rejects(readFile(join(attachmentDir,p.id,file.id)),{code:"ENOENT"});
  console.log(
    "PASS isolation, SSE, preview, failed edit, stale receipt, reload, publication",
  );
} finally {
  api.kill();
  mock.close();
  await rm(attachmentDir,{recursive:true,force:true});
}
