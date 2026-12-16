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
  assert.throws(() =>
    inspectArtifact(slides, html.slice(html.indexOf("<section")), [], []),
  );
});
test("CSV quotes data, preserves Unicode and rejects inconsistent tables", () => {
  const doc = resolveTask({ id: "document" });
  const csv = inspectArtifact(
    doc,
    "<table><tr><th>城市</th><th>数据</th></tr><tr><td>杭,州</td><td>=1</td></tr></table>",
    [],
    [],
  );
  assert.equal(csv, `"城市","数据"\r\n"杭,州","'=1"`);
  assert.throws(() =>
    inspectArtifact(doc, "<table><tr><td>1</td></tr></table>", [], []),
  );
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
