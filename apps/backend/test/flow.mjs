import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const mock = createServer((_, res) => {
  res.setHeader("Content-Type","text/event-stream");
  const args=JSON.stringify({html:"<!doctype html><html><button>Test</button></html>",summary:"test"});
  const event=(delta,finish_reason=null)=>res.write("data: "+JSON.stringify({id:"fixture",model:"deepseek-flash",created:1,choices:[{index:0,delta,finish_reason}]})+"\n\n");
  event({role:"assistant",tool_calls:[{index:0,id:"id1",type:"function",function:{name:"generateHtml",arguments:args}}]});
  event({},"tool_calls");
  res.end("data: [DONE]\n\n");
});
mock.listen(0, "127.0.0.1");
await once(mock, "listening");
const api = spawn(process.execPath, ["dist/main.js"], {
  env: {
    ...process.env,
    PORT: "13901",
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
  for (const ok of [true, false, true]) {
    const stream = await (
      await post(path + "/action", { run: p.run, text: "fixture" })
    ).text();
    p = JSON.parse(stream.trim().split("data: ").at(-1)).project;
    assert.ok(p.candidate);
    const receipt = { kind: "preview", ok, run: p.run };
    assert.match(stream, /"run":/);
    assert.match(stream, /"project":/);
    const response=await post(path+"/action",receipt);
    if(ok)p=await response.json();
    else{
      p=JSON.parse((await response.text()).trim().split("data: ").at(-1)).project;
      assert.equal(p.repaired,true);
      assert.equal(p.versions.length,1);
      p=await (await post(path+"/action",{kind:"preview",ok:false,run:p.run})).json();
      assert.equal(p.versions.length,1);
    }
    assert.equal((await post(path + "/action", receipt)).status, 409);
  }
  assert.equal(
    (await (await fetch(url + path, { headers: { cookie } })).json()).versions
      .length,
    2,
  );
  console.log(
    "PASS isolation, SSE, preview, failed edit, stale receipt, reload",
  );
} finally {
  api.kill();
  mock.close();
}
