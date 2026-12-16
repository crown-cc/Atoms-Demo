import { test } from "node:test";
import assert from "node:assert/strict";
import { build, validate } from "../src/agent.js";
import type { Project } from "@atoms/contracts";
test("reject broken HTML and JS", () => {
  assert.throws(() => validate("<html>"));
  assert.throws(() => validate("<!doctype html><script>var =</script></html>"));
});
test("clarify then generate through DeepSeek adapter", async (t) => {
  process.env.DEEPSEEK_API_KEY = "fixture";
  let tool = "askUser";
  const html = "<!doctype html><html><button>OK</button></html>";
  const sent: {
    model: string;
    thinking: { type: string };
    reasoning_effort?: string;
  }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({
        id: "test",
        created: 1,
        model: "deepseek-flash",
        choices: [
          {
            index: 0,
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call_1",
                  type: "function",
                  function: {
                    name: tool,
                    arguments: JSON.stringify(
                      tool === "askUser"
                        ? { question: "去哪？" }
                        : { html, summary: "完成" },
                    ),
                  },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 20, completion_tokens: 25, total_tokens: 45 },
      });
    },
  );
  const p: Project = {
    id: "demo",
    model: "deepseek-flash",
    effort: "high",
    title: "旅游",
    history: [{ role: "user", text: "旅游攻略" }],
    versions: [],
    steps: [],
    status: "running",
  };
  const run = () => build(p, AbortSignal.timeout(5000), () => {});
  await run();
  assert.equal(p.question, "去哪？");
  assert.equal(sent.at(-1)?.model, "deepseek-flash");
  assert.equal(sent.at(-1)?.thinking.type, "enabled");
  assert.equal(sent.at(-1)?.reasoning_effort, "high");
  p.model = "deepseek-v4-pro";
  p.effort = "off";
  delete p.question;
  p.history.push({ role: "user", text: "杭州" });
  tool = "generateHtml";
  await run();
  assert.equal(p.candidate?.html, html);
  assert.equal(sent.at(-1)?.model, "deepseek-v4-pro");
  assert.equal(sent.at(-1)?.thinking.type, "disabled");
  assert.equal(sent.at(-1)?.reasoning_effort, undefined);
});

test("both search tools share configured endpoint, auth and cache", async (t) => {
  Object.assign(process.env, {
    DEEPSEEK_API_KEY: "fixture",
    SEARCH_API_KEY: "test-only",
    SEARCH_PROVIDER: "bocha",
    SEARCH_URL: "https://search.example.test/v1/web-search",
  });
  let hits = 0,
    idx = 0;
  const steps: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (String(url) === process.env.SEARCH_URL) {
      hits++;
      assert.equal(
        new Headers(init.headers).get("authorization"),
        "Bearer test-only",
      );
      return Response.json({
        data: {
          webPages: { value: [{ url: "https://example.com" }] },
          images: {
            value: [
              {
                hostPageUrl: "https://example.com",
                contentUrl: "https://example.com/img.png",
              },
            ],
          },
        },
      });
    }
    const name = ["searchWeb", "searchImages", "generateHtml"][idx++];
    return Response.json({
      id: "mock",
      created: 1,
      model: "deepseek-flash",
      choices: [
        {
          index: 0,
          finish_reason: "tool_calls",
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "id" + idx,
                type: "function",
                function: {
                  name,
                  arguments: JSON.stringify(
                    idx === 3
                      ? {
                          html: "<!doctype html><html>OK</html>",
                          summary: "done",
                        }
                      : { query: "杭州" },
                  ),
                },
              },
            ],
          },
        },
      ],
    });
  });
  await build(
    {
      id: "test",
      title: "杭州",
      status: "running",
      versions: [],
      history: [],
      steps: [],
    },
    AbortSignal.timeout(5000),
    (s) => steps.push(s),
  );
  assert.equal(hits, 1);
  assert.equal(steps.filter((x) => x === "找到 1 条结果").length, 2);
});

import { skillsFor } from "../src/skills/index.js";

test("UI skill follows user design and enforces asset types", () => {
  const p: Project = {
    id: "ui",
    title: "测试",
    history: [
      { role: "user", text: "旅游攻略" },
      { role: "user", text: "杭州" },
    ],
    versions: [],
    steps: [],
    status: "running",
  };
  const skill = skillsFor(p);
  assert.match(skill.instructions, /按需求自主设计/);
  p.plan={goal:"应用",features:[],design:"高对比度紫色主题",acceptance:[]};
  assert.match(skillsFor(p).instructions, /高对比度紫色主题/);
  const assets = [
    { id: "ref", url: "https://example.com", title: "来源" },
    {
      id: "photo",
      title: "湖",
      url: "https://example.com",
      image: "https://example.com/a.jpg",
    },
  ];
  const check = (body: string) =>
    validate("<!doctype html><html>" + body + "</html>", (n) =>
      skill.check(n, assets),
    );
  for (const invalid of [
    '<img data-asset-id="ref" alt="">',
    '<img data-asset-id="photo">',
    '<img src="https://example.com/a.jpg" alt="">',
    '<sup data-source-id="photo">1</sup>',
    '<script src="external.js"></script>',
  ])
    assert.throws(() => check(invalid));
  check(
    '<img data-asset-id="photo" alt="湖"><sup data-source-id="ref">1</sup>',
  );
});

import { preparePage } from "../src/agent.js";
test("normalizes exact photo references without guessing or retaining unused assets", () => {
  const assets = [
    { id: "web1", title: "a", url: "https://a.com" },
    { id: "web10", title: "b", url: "https://b.com" },
    {
      id: "img2",
      title: "c",
      url: "https://c.com",
      image: "https://c.com/photo.jpg",
    },
  ];
  const run = (body: string) =>
    preparePage(
      "<!doctype html><html>" + body + "</html>",
      assets,
      () => {},
      () => {},
    );
  const page = run(
    '<img src="https://c.com/photo.jpg"><sup data-source-id=" web10 ">1</sup>',
  );
  assert.deepEqual(
    page.assets.map((a) => a.id),
    ["web10", "img2"],
  );
  assert.match(page.html, /data-asset-id="img2"/);
  assert.match(page.html, /alt=""/);
  const unavailable=run('<sup data-source-id="img2">1</sup><img data-asset-id="missing" alt="湖">');
  assert.match(unavailable.html,/待核实/);
  assert.match(unavailable.html,/data:image\/svg\+xml/);
  assert.deepEqual(unavailable.assets,[]);
  assert.throws(() => run('<img src="img2"><script>let =</script>'));
});

import { contextFor, matchesSubject } from "../src/agent.js";
test("search evidence must include the subject, not only the weather", () => {
  assert.equal(matchesSubject("札幌 冬季 暴雪", "黄冈暴雪与寒潮"), false);
  assert.equal(matchesSubject("札幌 冬季 暴雪", "北海道札幌冬季交通"), true);
});
test("context keeps original preferences and selected artifact, excludes trace and raw assets", () => {
  const p: Project = {
    id: "a",
    title: "a",
    history: Array.from({ length: 16 }, (_, i) => ({
      role: i % 2 ? "assistant" : "user",
      text: String(i),
    })),
    steps: ["private logs"],
    versions: [],
    status: "running",
  };
  const ctx = contextFor(p, {
    html: "selected",
    summary: "x",
    assets: [
      {
        id: "web1",
        title: "a",
        url: "https://example.com",
        summary: "irrelevant",
      },
    ],
    steps: ["private logs"],
  });
  assert.equal(ctx.initial[0].text, "0");
  assert.equal(ctx.history.length, 6);
  assert.equal(ctx.current?.html, "selected");
  assert.doesNotMatch(JSON.stringify(ctx), /private logs|irrelevant/);
});

test("generation can select Office output without a preset and retain it during edits",async t=>{
 process.env.DEEPSEEK_API_KEY="fixture";
 const html='<!doctype html><html><body><h1>报告</h1><p>正文</p></body></html>';
 let n=0;
 t.mock.method(globalThis,"fetch",async()=>Response.json({id:"format",created:1,model:"deepseek-flash",choices:[{index:0,finish_reason:"tool_calls",message:{role:"assistant",content:null,tool_calls:[{id:"f"+n,type:"function",function:{name:"generateHtml",arguments:JSON.stringify({html,summary:"完成",...(n++===0?{format:"docx"}:{})})}}]}}],usage:{prompt_tokens:10,completion_tokens:10,total_tokens:20}}));
 const p:Project={id:"format",title:"报告",history:[{role:"user",text:"生成 Word 报告"}],versions:[],steps:[],status:"running"};
 await build(p,AbortSignal.timeout(5000),()=>{});
 assert.equal(p.candidate?.format,"docx");
 p.versions.push(p.candidate!);delete p.candidate;
 p.history.push({role:"user",text:"修改排版"});
 await build(p,AbortSignal.timeout(5000),()=>{});
 assert.equal(p.candidate?.format,"docx");
});

test("unavailable resources are normalized in the first validation pass, without relaxing the asset allowlist",()=>{
 const warnings:string[]=[];
 const p:Project={id:"assets",title:"assets",history:[],versions:[],steps:[],status:"running"};
 const html='<!doctype html><html><img src="https://unapproved.example/photo.jpg" alt="风景"><a data-source-id="unknown" href="https://unknown.example">资料</a><h1>完整内容</h1></html>';
 const page=preparePage(html,[],n=>skillsFor(p).check(n,[]),s=>warnings.push(s));
 assert.match(page.html,/完整内容/);assert.match(page.html,/待核实/);assert.match(page.html,/data:image\/svg\+xml/);
 assert.doesNotMatch(page.html,/unapproved\.example|unknown\.example/);
 assert.ok(warnings.length>=2);
 assert.throws(()=>preparePage('<!doctype html><html><script src="external.js"></script></html>',[],n=>skillsFor(p).check(n,[]),()=>{}));
});
