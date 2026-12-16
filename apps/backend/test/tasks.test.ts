import { test } from "node:test";
import assert from "node:assert/strict";
import {
  inspectArtifact,
  presets,
  resolveTask,
  toolsFor,
} from "../src/tasks.js";
test("server owns task names and validates categories", () => {
  for (const preset of presets)
    assert.equal(
      resolveTask({ id: preset.id, name: "other" })?.name,
      preset.name,
    );
  assert.equal(presets.length, 5);
  assert.throws(() => resolveTask({ id: "other" }));
  assert.equal(resolveTask(undefined), undefined);
});
test("tool budget and clarification follow task requirements", () => {
  const state = { limit: false, ask: true, searched: false, existing: false };
  const report = resolveTask({ id: "research" });
  assert.deepEqual(toolsFor(report, state), ["askUser","searchWeb","searchImages","generateHtml"]);
  assert.ok(
    toolsFor(report, { ...state, searched: true }).includes("generateHtml"),
  );
  assert.deepEqual(
    toolsFor(resolveTask({ id: "game" }), { ...state, ask: false }),
    ["searchWeb","searchImages","generateHtml"],
  );
  assert.deepEqual(toolsFor(undefined, { ...state, limit: true }), [
    "generateHtml",
  ]);
  assert.doesNotThrow(()=>inspectArtifact(report,"",[],[{id:"web1",title:"unrelated",url:"https://example.org"}]));
});
test("slides enforce explicit page count and interaction", () => {
  const slides = resolveTask({ id: "slides" });
  const html =
    "<script>void 0</script>" +
    "<section data-slide><h2>咖啡</h2></section>".repeat(3);
  inspectArtifact(slides, html, [], [], "用 3 页介绍咖啡");
  assert.throws(() => inspectArtifact(slides, html, [], [], "做 4 页"));
  const warnings:string[]=[];
  assert.doesNotThrow(() => inspectArtifact(slides, html.slice(html.indexOf("<section")), [], [],"",s=>warnings.push(s)));
  assert.match(warnings[0],/未检测到 JavaScript/);
});
test("CSV quotes data, preserves Unicode and skips tables without a header", () => {
  const doc = resolveTask({ id: "document" });
  const csv = inspectArtifact(
    doc,
    "<table><tr><th>城市</th><th>数据</th></tr><tr><td>杭,州</td><td>=1</td></tr></table>",
    [],
    [],
  );
  assert.equal(csv, `"城市","数据"\r\n"杭,州","'=1"`);
  assert.equal(inspectArtifact(doc,"<table><tr><td>1</td></tr></table>",[],[]),undefined);
});

import { extractSlides, powerpoint } from "../src/presentation.js";
test("PPTX export preserves headings and body, omits controls and handles legacy slides", async () => {
  const page =
    '<section class="slide on"><h2>第一<em>页</em></h2><p>测试正文</p><button>下一页</button><script>ignored()</script></section>';
  assert.deepEqual(extractSlides(page), [
    { title: "第一页", lines: ["测试正文"] },
  ]);
  const file = await powerpoint(page + page);
  assert.equal(file.readUInt32LE(0), 0x04034b50);
  assert.ok(file.includes(Buffer.from("ppt/slides/slide2.xml")));
  assert.ok(!file.includes(Buffer.from("ppt/slides/slide3.xml")));
  assert.throws(() => extractSlides("<section data-slide></section>"));
});

import {exportTheme} from "../src/artifact/export-theme.js";
import {wordDocument} from "../src/document.js";
test("native export theme is validated and layout metadata remains optional",async()=>{
 const html='<meta name="forma:theme-background" content="#141A25"><meta name="forma:theme-foreground" content="#FFFFFF"><meta name="forma:theme-accent" content="#F5BC60"><section data-slide data-slide-layout="two-column"><h2>主题</h2><div data-slide-column>左栏</div><div data-slide-column>右栏</div></section>';
 assert.deepEqual(exportTheme(html),{background:"141A25",foreground:"FFFFFF",accent:"F5BC60"});
 assert.deepEqual(extractSlides(html)[0].columns,["左栏","右栏"]);
 assert.equal((await powerpoint(html)).readUInt32LE(0),0x04034b50);
 assert.deepEqual(exportTheme('<meta name="forma:theme-background" content="invalid">'),exportTheme(""));
 assert.equal((await wordDocument('<h1>报告</h1><p><strong>重点</strong><em>强调</em></p><table><tr><th>标题</th></tr><tr><td>内容</td></tr></table>')).readUInt32LE(0),0x04034b50);
});

test("partial two-column markup falls back without dropping text",()=>{
 const slide=extractSlides('<section data-slide data-slide-layout="two-column"><h2>结论</h2><p>必读摘要</p><div data-slide-column>A</div><div data-slide-column>B</div></section>')[0];
 assert.equal(slide.layout,undefined);assert.ok(slide.lines.includes("必读摘要"));
});

test("different document table widths do not block delivery or mix CSV schemas",()=>{
 const doc=resolveTask({id:"document"});
 const layout='<table><tr><td colspan="2">摘要</td></tr></table>';
 const first='<table><caption>进度</caption><thead><tr><th>阶段</th><th>进度</th></tr></thead><tbody><tr><td>一</td><td>完成</td></tr></tbody></table>';
 const second='<table><tr><th>编号</th><th>项</th><th>值</th></tr><tr><td>1</td><td>A</td><td>B</td></tr></table>';
 assert.equal(inspectArtifact(doc,layout+first+second,[],[]),'"阶段","进度"\r\n"一","完成"');
});

test("Markdown document preserves heading, list, table and literal fenced code",async()=>{
 const {markdownDocument}=await import("../src/artifact/markdown.js");
 const md=markdownDocument('<h1>复盘</h1><p>一段<strong>重点</strong></p><ol start="3"><li>下一步</li></ol><table><tr><th>指标</th><th>数值</th></tr><tr><td>订单</td><td>1200</td></tr></table><pre>&lt;main&gt;</pre><script>ignoreMe()</script>');
 assert.match(md,/# 复盘/);
 assert.match(md,/\*\*重点\*\*/);
 assert.match(md,/3\. 下一步/);
 assert.match(md,/\| 指标 \| 数值 \|/);
 assert.match(md,/```\n<main>\n```/);
 assert.doesNotMatch(md,/ignoreMe/);
});

test("slide clarification page ranges accept all valid counts and reject only out-of-range totals",()=>{
 const task=resolveTask({id:"slides"});
 const html=(n:number)=>"<script>void 0</script>"+"<section data-slide><h2>标题</h2><p>正文</p></section>".repeat(n);
 for(const length of ["10-12 页","10–12 页","10—12页","10～12页","10 至 12 页","10页到12页","１０－１２ 页"]){
  const request="做一份PPT给我\n主题/用途 工作汇报/项目进展\n篇幅 标准（"+length+"）\n风格 商务简约";
  for(const n of [10,11,12])assert.doesNotThrow(()=>inspectArtifact(task,html(n),[],[],request));
  assert.throws(()=>inspectArtifact(task,html(9),[],[],request),/要求 10–12 页，实际 9 页/);
  assert.throws(()=>inspectArtifact(task,html(13),[],[],request),/要求 10–12 页，实际 13 页/);
 }
 assert.doesNotThrow(()=>inspectArtifact(task,html(10),[],[],"做 10 页\n修改第 3 页的标题"));
 assert.doesNotThrow(()=>inspectArtifact(task,html(8),[],[],"做 10–12 页\n改为 8 页"));
 assert.throws(()=>inspectArtifact(task,html(10),[],[],"做 10–12 页\n改为 8 页"),/要求 8 页，实际 10 页/);
 assert.throws(()=>inspectArtifact(task,"<script>void 0</script>",[],[],"10–12 页"),/未检测到幻灯片/);
});

import {embeddedImage,contain,fontPoints,hexColor} from "../src/artifact/office-content.js";
import {parseFragment} from "parse5";
test("Office exports preserve inline raster images and explicit slide colors",async()=>{
 const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4f0AAAAASUVORK5CYII=";
 const img='<img src="data:image/png;base64,'+png+'" alt="图例">';
 const el=parseFragment(img).childNodes[0];
 assert.ok("tagName" in el);
 const image=embeddedImage(el)!;
 assert.equal(image.width,1);assert.equal(image.height,1);
 assert.deepEqual(contain(image,4,2),{width:2,height:2});
 assert.equal(hexColor("#abc"),"AABBCC");assert.equal(fontPoints("20px"),15);
 const html='<section data-slide style="background:#123456;color:#fff"><h2>图文</h2><p>可编辑正文</p>'+img+'</section>';
 const slide=extractSlides(html)[0];assert.equal(slide.background,"123456");assert.equal(slide.foreground,"FFFFFF");
 assert.equal(slide.images?.length,1);assert.deepEqual(slide.lines,["可编辑正文"]);
 const ppt=await powerpoint(html);assert.ok(ppt.includes(Buffer.from("ppt/media/")));
 const doc=await wordDocument('<h1>报告</h1><div><span>完整</span><strong>段落</strong></div><p style="text-align:center">'+img+'</p>');
 assert.ok(doc.includes(Buffer.from("word/media/")));
 const external=extractSlides('<section data-slide><h2>图文</h2><img src="https://example.test/a.png" alt="示意"></section>')[0];
 assert.equal(external.images,undefined);assert.ok(external.lines.some(line=>line.includes("示意")));
});

import {officeHtml} from "../src/artifact/office-content.js";
test("Office export resolves embedded preview asset IDs without network access",async()=>{
 const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4f0AAAAASUVORK5CYII=";
 const v={html:'<section data-slide><h2>图片</h2><img data-asset-id="upload-photo" alt="产品"></section>',summary:"test",assets:[{id:"upload-photo",title:"产品",url:"",image:"data:image/png;base64,"+png}]};
 const html=officeHtml(v);
 assert.equal(extractSlides(html)[0].images?.length,1);
 assert.ok((await powerpoint(html)).includes(Buffer.from("ppt/media/")));
 assert.ok((await wordDocument(html)).includes(Buffer.from("word/media/")));
});
