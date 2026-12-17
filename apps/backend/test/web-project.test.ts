import { compileReact } from "../src/artifact/react-project.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  bundle,
  projectZip,
  splitInline,
} from "../src/artifact/web-project.js";
import { createArtifactTools } from "../src/agent/engineer/artifact-tools.js";
import type { Project } from "@atoms/contracts";

const html =
  '<!doctype html><html><head><link rel="stylesheet" href="./css/main.css"></head><body><button>Go</button><script src="a.js"></script><script src="b.js"></script></body></html>';
const files = [
  { path: "css/main.css", content: "button{color:red}" },
  { path: "a.js", content: "let count=1;" },
  { path: "b.js", content: "count++;" },
];
const ctx = { toolCallId: "test", messages: [] };
test("React build failures retain sources and request a React repair", async () => {
  const p: Project = { id: "repair", title: "test", versions: [], history: [], steps: [], status: "running" };
  const tools = createArtifactTools(p, undefined, [], () => {});
  await tools.stageFile.execute!({ path: "src/App.tsx", content: "export default function App(){ return <main>" }, ctx);
  const result = await tools.finishProject.execute!({ summary: "test" }, ctx);
  assert.match(String(result), /stageFile.*finishProject/);
  assert.match(String(result), /不要改成单 HTML/);
  assert.ok(p.failedDraft?.version.files?.some(file => file.path === "src/App.tsx"));
  assert.equal(p.candidate, undefined);
});
test("project generation, revision and standalone archive preserve paths and order", async () => {
  const p: Project = {
    id: "x",
    title: "test",
    versions: [],
    history: [],
    steps: [],
    status: "running",
  };
  await createArtifactTools(p, undefined, [], () => {}).generateHtml.execute!(
    { html, files, summary: "test" },
    ctx,
  );
  const base = p.candidate!;
  assert.match(base.html, /let count=1;.*count\+\+;/);
  delete p.candidate;
  await createArtifactTools(p, base, [], () => {}).patchHtml.execute!(
    {
      summary: "edit",
      edits: [{ path: "a.js", before: "count=1", after: "count=2" }],
    },
    ctx,
  );
  const updated = (p as Project).candidate!;
  assert.match(updated.html, /count=2/);
  assert.equal(base.files?.[2].content, "let count=1;");
  const zip = await JSZip.loadAsync(await projectZip(updated, p.id));
  assert.match(
    await zip.file("index.html")!.async("string"),
    /window.appState/,
  );
  assert.equal(await zip.file("a.js")!.async("string"), "let count=2;");
  assert.ok(zip.file("css/main.css"));
});
test("project references are local, complete and unambiguous", () => {
  const entry = { path: "index.html", content: html };
  assert.throws(() => bundle([entry, ...files.slice(1)]), /缺少/);
  assert.throws(() => bundle([entry, ...files, files[0]]), /重复/);
  assert.throws(
    () => bundle([entry, ...files, { path: "../x.js", content: "" }]),
    /路径/,
  );
  const inline =
    "<!doctype html><html><style>p{color:red}</style><script>let n=1</script></html>";
  assert.equal(bundle(splitInline(inline)!), inline);
});

const reactEntry = {
  path: "index.html",
  content:
    '<!doctype html><html><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
};
const reactFiles = [
  reactEntry,
  {
    path: "src/main.tsx",
    content:
      'import {createRoot} from "react-dom/client"; import App from "./components/App"; import "./style.css"; createRoot(document.getElementById("root")!).render(<App/>);',
  },
  {
    path: "src/components/App.tsx",
    content:
      'import {useState} from "react";export default function App(){const [n,setN]=useState<number>(0);return <button onClick={()=>setN(n+1)}>计数{n}</button>}',
  },
  { path: "src/style.css", content: "button{color:red}" },
];
test("React compiles TSX, resolves components and exports a runnable Vite project", async () => {
  const html = await compileReact(reactFiles);
  assert.match(html, /button\{color:red\}/);
  assert.doesNotMatch(html, /<script[^>]* src=/);
  const zip = await JSZip.loadAsync(
    await projectZip(
      { html, files: reactFiles, summary: "", assets: [] },
      "test",
    ),
  );
  const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
  assert.equal(pkg.scripts.build, "vite build");
  assert.ok(zip.file("vite.config.js"));
  assert.equal(
    await zip.file("src/components/App.tsx")!.async("string"),
    reactFiles[2].content,
  );
});
test("React imports stay inside the version and approved runtime", async () => {
  for (const path of ["../package.json", "nonexistent-package", "./missing"]) {
    await assert.rejects(
      compileReact([
        reactEntry,
        { path: "src/main.tsx", content: 'import "' + path + '";' },
      ]),
      /找不到|仅支持/,
    );
  }
});

test("file edits expose the active file and preserve unchanged files before preview", async () => {
  const html = await compileReact(reactFiles);
  const base = { html, files: reactFiles, summary: "", assets: [] };
  const project: Project = {
    id: "edit",
    title: "edit",
    history: [],
    versions: [base],
    steps: [],
    status: "running",
  };
  const updates: string[] = [];
  const tools = createArtifactTools(
    project,
    base,
    [],
    () => {},
    (workspace) => {
      if (workspace.activePath) updates.push(workspace.activePath);
    },
  );
  const path = "src/components/App.tsx";
  assert.equal(tools.patchPreview([{ path }])?.writing.path, path);
  const edits = [{ path, before: "计数", after: "总数" }];
  assert.match(tools.patchPreview(edits)!.writing.content, /总数/);
  await tools.patchHtml.execute!({ summary: "edit", edits }, ctx);
  assert.deepEqual(updates, [path]);
  assert.equal(
    project.candidate?.files?.find((file) => file.path === "src/style.css")
      ?.content,
    "button{color:red}",
  );
  assert.match(project.candidate!.files!.find(file=>file.path===path)!.content,/总数/);
  assert.notEqual(project.candidate!.html,html);
  assert.match(reactFiles[2].content, /计数/);
});
