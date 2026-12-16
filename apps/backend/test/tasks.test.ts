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
