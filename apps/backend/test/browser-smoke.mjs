// Runs only against a disposable database and a local model fixture.
// This tests the real application UI and sandbox, not the quality of model-generated designs.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {once} from "node:events";
import {cp,mkdir,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";

if(!process.env.DATABASE_URL || !/test/i.test(new URL(process.env.DATABASE_URL).pathname))
 throw Error("Use an isolated test database");
const require=createRequire(resolve(process.env.FORMA_PLAYWRIGHT_DIR||".","package.json"));
const {chromium}=require("playwright");
const root=resolve(import.meta.dirname,"../../..");
const webOrigin="http://127.0.0.1:4000";
let calls=0;
function artifact(version) {
 return '<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>计数工具</title><style>body{font:16px system-ui;margin:24px}button{padding:12px}output{display:block;font-size:24px}</style></head><body><nav><a href="#details">查看详情</a></nav><h1>计数工具 '+version+'</h1><output id="count">0</output><form id="counter"><button id="increment">增加</button></form><div style="height:1200px"></div><section id="details"><h2>详情</h2><a href="#top">返回顶部</a></section><div style="height:900px"></div><script type="application/json">{"fixture":true}</script><script>(async()=>{if(!innerWidth||!innerHeight)throw Error("invalid viewport");let count=(await window.appState.load())?.count||0;const render=()=>document.querySelector("#count").textContent=String(count);render();document.querySelector("#counter").onsubmit=(event)=>{event.preventDefault();count++;render();window.appState.save({count})}})()</script></body></html>';
}
const mock=createServer(async(req,res)=>{
 let body="";for await(const chunk of req)body+=chunk;
 const call=++calls;
 const office=body.includes("演示交付验收");
 const tool=office?"generateSlides":call===1?"loadSkill":call===2?"getIcons":"generateHtml";
 const args=office?{summary:"演示完成",deck:{title:"演示交付验收",theme:"business",slides:[{layout:"cover",title:"演示标题",subtitle:"正文"},{layout:"cards",title:"第二页",items:[{title:"内容",text:"可编辑文字"}]}]}}:call===1?{names:["frontend-design"]}:call===2?{names:["plus"]}:{html:artifact(call===3?1:2),summary:"计数工具已生成"};
 res.setHeader("Content-Type","text/event-stream");
 const event=(delta,finish_reason=null)=>res.write("data: "+JSON.stringify({id:"browser-"+call,model:"deepseek-flash",created:1,choices:[{index:0,delta,finish_reason}]})+"\n\n");
 event({role:"assistant",tool_calls:[{index:0,id:"tool-"+call,type:"function",function:{name:tool,arguments:JSON.stringify(args)}}]});
 event({},"tool_calls");res.end("data: [DONE]\n\n");
});
mock.listen(0,"127.0.0.1");await once(mock,"listening");
const children=[];
function start(cwd,args,env) {
 const p=spawn(process.execPath,args,{cwd,env:{...process.env,...env},stdio:["ignore","inherit","inherit"]});
 children.push(p);return p;
}
async function ready(url) {
 for(let i=0;i<120;i++){try{if((await fetch(url)).ok)return}catch{}await sleep(250)}
 throw Error("Service did not start: "+url);
}
let browser;
try {
 const standalone=resolve(root,"apps/web/.next/standalone/apps/web");
 await mkdir(resolve(standalone,".next"),{recursive:true});
 await cp(resolve(root,"apps/web/.next/static"),resolve(standalone,".next/static"),{recursive:true});
 start(resolve(root,"apps/backend"),["dist/main.js"],{PORT:"3090",NODE_ENV:"test",DEEPSEEK_API_KEY:"fixture",DEEPSEEK_BASE_URL:"http://127.0.0.1:"+mock.address().port,AGENT_MAX_STEPS:"8",AGENT_MAX_WRITE_ATTEMPTS:"3"});
 await ready("http://127.0.0.1:3090/api/health");
 start(standalone,["server.js"],{HOSTNAME:"127.0.0.1",PORT:"4000",NODE_ENV:"production"});
 await ready(webOrigin);
 browser=await chromium.launch({headless:true,channel:process.env.FORMA_BROWSER_CHANNEL});
 // Verify the actual preview runtime in Chromium with a deliberately unavailable remote asset.
 const {previewDocument}=await import("../../web/app/artifact-runtime.ts");
 const runtimeContext=await browser.newContext();
 try {
  const runtimePage=await runtimeContext.newPage();
  await runtimePage.route("https://fixture.invalid/**",route=>route.abort());
  const html='<!doctype html><html><body><h1>正常正文</h1><img data-asset-id="photo" alt="测试照片"><script>if(!innerWidth||!innerHeight)throw Error("invalid viewport")</script></body></html>';
  const doc=previewDocument({html,summary:"fixture",assets:[{id:"photo",title:"测试照片",url:"https://fixture.invalid/source",image:"https://fixture.invalid/photo.png"}]},"fixture-nonce","null","[]");
  await runtimePage.setContent('<iframe sandbox="allow-scripts" style="width:1024px;height:768px"></iframe>');
  await runtimePage.evaluate(doc=>{
   const frame=document.querySelector("iframe");
   window.receipts=[];
   addEventListener("message",e=>{if(e.source===frame.contentWindow&&e.data?.nonce==="fixture-nonce")window.receipts.push(e.data.type)});
   frame.srcdoc=doc;
  },doc);
  await runtimePage.waitForFunction(()=>window.receipts.includes("ready")&&window.receipts.includes("image"),{},{timeout:5000});
  assert.equal(await runtimePage.evaluate(()=>window.receipts.includes("error")),false);
  await runtimePage.frameLocator("iframe").getByText("测试照片（图片暂不可用）",{exact:true}).waitFor();
  await runtimePage.frameLocator("iframe").getByRole("heading",{name:"正常正文"}).waitFor();
 }finally{await runtimeContext.close();}
 const owner=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
 const page=await owner.newPage();
 page.setDefaultTimeout(25000);
 await page.goto(webOrigin);
 assert.equal(await page.getByRole("button",{name:"平台能力",exact:true}).count(),0);
 const input=page.locator("textarea");
 const fileInput=page.locator("input[type=file]");
 assert.equal(await fileInput.count(),1);
 await fileInput.setInputFiles({name:"requirements.txt",mimeType:"text/plain",buffer:Buffer.from("fixture requirements for counter")});
 await page.getByRole("button",{name:"移除 requirements.txt"}).waitFor();
 await page.getByRole("button",{name:"移除 requirements.txt"}).click();
 await fileInput.setInputFiles({name:"counter.txt",mimeType:"text/plain",buffer:Buffer.from("fixture requirements for counter")});
 await page.getByRole("button",{name:"移除 counter.txt"}).waitFor();
 await input.fill("创建可持久化计数工具");
 await input.press("Enter");
 await page.locator(".artifactWorkspace").waitFor({state:"visible"});
 await page.locator(".activityRow").filter({hasText:"加载专业技能"}).waitFor();
 const preview=page.frameLocator(".previewCanvas iframe");
 await preview.getByRole("heading",{name:"计数工具 1"}).waitFor();
 await page.getByText("附件 · counter.txt",{exact:true}).waitFor();
 await preview.getByRole("link",{name:"查看详情"}).click();
 await preview.locator("#details").waitFor({state:"visible"});
 await preview.locator("#details").evaluate(el=>{if(el.ownerDocument.defaultView.scrollY<500||el.getBoundingClientRect().top>100)throw Error("Preview fragment did not scroll")});
 await preview.getByRole("link",{name:"返回顶部"}).click();
 await preview.getByRole("button",{name:"增加"}).click();
 await preview.locator("#count").filter({hasText:"1"}).waitFor();
 await page.getByRole("button",{name:"刷新预览"}).click();
 await preview.locator("#count").filter({hasText:"1"}).waitFor();
 await page.getByRole("button",{name:"执行详情",exact:true}).click();
 await page.locator(".activityRow").filter({hasText:"加载专业技能"}).click();
 await page.locator(".activityDetail").getByText("加载专业技能",{exact:true}).waitFor();
 assert.match(await page.locator(".activityDetail").innerText(),/frontend-design/);
 await page.getByRole("button",{name:"预览",exact:true}).click();
 const downloadEvent=page.waitForEvent("download");
 await page.getByRole("link",{name:"下载 HTML",exact:true}).click();
 const download=await downloadEvent;
 assert.equal(download.suggestedFilename(),"计数工具.html");
 const temp=await mkdtemp(resolve(tmpdir(),"forma-export-"));
 try {
  const exported=resolve(temp,"artifact.html");await download.saveAs(exported);
  const file=await owner.newPage();await file.goto(pathToFileURL(exported).href);
  await file.getByRole("link",{name:"查看详情"}).click();
  await file.waitForFunction(()=>location.hash==="#details"&&scrollY>500);
  await file.getByRole("link",{name:"返回顶部"}).click();await file.waitForFunction(()=>scrollY===0);
  await file.close();
 }finally{await rm(temp,{recursive:true,force:true});}
 await page.getByRole("button",{name:"发布分享",exact:true}).click();
 await page.getByRole("button",{name:"7 天",exact:true}).click();
 await page.getByRole("button",{name:"生成并复制分享链接",exact:true}).click();
 const linkField=page.getByRole("textbox",{name:"公开链接"});
 await linkField.waitFor();
 const url=await linkField.inputValue();
 assert.match(url,/\/s\//);
 await page.getByRole("button",{name:"关闭分享"}).click();
 const guest=await browser.newContext();
 const visitor=await guest.newPage();
 await visitor.goto(url);
 const publicFrame=visitor.frameLocator('iframe[title="作品预览"]');
 await publicFrame.getByRole("heading",{name:"计数工具 1"}).waitFor();
 await publicFrame.locator("#count").filter({hasText:"0"}).waitFor();
 await publicFrame.getByRole("link",{name:"查看详情"}).click();
 await publicFrame.locator("#details").evaluate(el=>{if(el.ownerDocument.defaultView.scrollY<500||el.getBoundingClientRect().top>100)throw Error("Public fragment did not scroll")});
 assert.equal(visitor.url(),url);
 await publicFrame.getByRole("link",{name:"返回顶部"}).click();
 await publicFrame.getByRole("button",{name:"增加"}).click();
 await visitor.reload();
 await publicFrame.locator("#count").filter({hasText:"1"}).waitFor();
 await input.fill("修改标题，保留已有数据");
 await input.press("Enter");
 await preview.getByRole("heading",{name:"计数工具 2"}).waitFor();
 await preview.locator("#count").filter({hasText:"1"}).waitFor();
 await visitor.reload();
 await publicFrame.getByRole("heading",{name:"计数工具 1"}).waitFor();
 await page.reload();
 await preview.getByRole("heading",{name:"计数工具 2"}).waitFor();
 await page.getByRole("button",{name:"分享",exact:true}).click();
 await page.getByRole("button",{name:"更新并复制分享链接",exact:true}).click();
 await page.getByText("已发布版本 v2",{exact:true}).waitFor();
 assert.equal(await linkField.inputValue(),url);
 await visitor.reload();
 await publicFrame.getByRole("heading",{name:"计数工具 2"}).waitFor();
 await page.getByRole("button",{name:"取消发布",exact:true}).click();
 await linkField.waitFor({state:"hidden"});
 await visitor.reload();
 await visitor.getByText("应用不存在或暂时不可访问").waitFor();
 await page.getByRole("button",{name:"关闭分享"}).click();
 await page.getByRole("button",{name:"文件",exact:true}).click();
 assert.equal(await page.locator(".fileCard").count(),2);
 const officeId=await page.evaluate(async()=>{
  const post=(path,body)=>fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const p=await (await post("/api/projects",{text:"演示交付验收"})).json();
  const path="/api/projects/"+p.id+"/action";
  const stream=await (await post(path,{run:p.run,text:"演示交付验收"})).text();
  const result=JSON.parse(stream.trim().split("data: ").at(-1)).project;
  if(result.candidate?.format!=="pptx"||result.candidate.deck?.slides.length!==2)throw Error("Office fixture did not generate a PPTX version");
  const saved=await (await post(path,{run:result.run,kind:"preview",ok:true})).json();
  if(saved.versions[0]?.format!=="pptx")throw Error("PPTX version not saved");
  return p.id;
 });
 const officePage=await owner.newPage();
 await officePage.goto(webOrigin+"/#"+officeId);
 const officeFrame=officePage.frameLocator(".previewCanvas iframe");
 await officeFrame.getByRole("button",{name:"下一页"}).click();
 await officeFrame.locator("#count").getByText("2 / 2").waitFor();
 await officeFrame.getByRole("button",{name:"上一页"}).click();
 await officePage.getByRole("button",{name:"文件",exact:true}).click();
 await officePage.locator(".fileCard").getByText(/演示交付验收\.html/).waitFor();
 const officeDownload=officePage.waitForEvent("download");
 await officePage.locator(".fileCard").getByRole("link",{name:"下载 PPTX",exact:true}).click();
 const ppt=await officeDownload;
 assert.equal(ppt.suggestedFilename(),"演示交付验收.pptx");
 const htmlDownload=officePage.waitForEvent("download");
 await officePage.locator(".fileCard").getByRole("link",{name:"下载 HTML",exact:true}).click();
 assert.equal((await htmlDownload).suggestedFilename(),"演示交付验收.html");
 const mark=await officePage.request.get(webOrigin+"/icon.svg");assert.equal(mark.status(),200);assert.match(await mark.text(),/<svg/);
 await officePage.locator(".fileActions .iconButton").first().evaluate(el=>{const a=el.getBoundingClientRect(),b=el.querySelector("svg").getBoundingClientRect();if(Math.abs(a.x+a.width/2-b.x-b.width/2)>1||Math.abs(a.y+a.height/2-b.y-b.height/2)>1)throw Error("File action icon is not centered")});
 await officePage.close();
 await guest.close();await owner.close();
 console.log("PASS browser: capabilities, real tool event UI, interactive preview, persistence, download, version isolation, public share, update and revocation");
} finally {
 await browser?.close();
 for(const child of children)child.kill();
 mock.close();
}
