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
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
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
    }),
  );
  const p: Project = {
    id: "demo",
    title: "旅游",
    history: [{ role: "user", text: "旅游攻略" }],
    versions: [],
    steps: [],
    status: "running",
  };
  const run = () => build(p, AbortSignal.timeout(5000), () => {});
  await run();
  assert.equal(p.question, "去哪？");
  delete p.question;
  p.history.push({ role: "user", text: "杭州" });
  tool = "generateHtml";
  await run();
  assert.equal(p.candidate?.html, html);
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

test("UI skill keeps scene through follow-ups and enforces asset types", () => {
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
  assert.match(skill.instructions, /Travel\/Tourism/);
  p.history.push({ role: "user", text: "改成任务清单" });
  assert.match(skillsFor(p).instructions, /Productivity Tool/);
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
