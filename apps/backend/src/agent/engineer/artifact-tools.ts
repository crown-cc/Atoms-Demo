import { compileReact, isReactProject } from "../../artifact/react-project.js";
import { bundle, splitInline } from "../../artifact/web-project.js";
import { tool } from "ai";
import { z } from "zod";
import type { Project, Asset, Version, ArtifactFormat } from "@atoms/contracts";
import { preparePage } from "../qa/validation.js";
import { inspectArtifact } from "../../tasks.js";
import { checkUI } from "../../skills/index.js";
import { artifactFilename } from "../../artifact/metadata.js";
import { limits } from "../../config/limits.js";
import { deckSchema, deckHtml } from "../../artifact/deck.js";
import type { DeckSpec } from "@atoms/contracts";
import { hydrateUploadedAssets } from "../context/attachments.js";

export function applyExactPatch(
  html: string,
  edits: { before: string; after: string }[],
) {
  for (const { before, after } of edits) {
    const at = html.indexOf(before);
    if (!before || at < 0 || html.indexOf(before, at + 1) >= 0)
      throw Error("补丁定位不唯一或不存在，请重新读取原文");
    html = html.slice(0, at) + after + html.slice(at + before.length);
  }
  return html;
}
export function createArtifactTools(
  p: Project,
  base: Version | undefined,
  assets: Asset[],
  step: (s: string) => void,
  publishWorkspace?: (
    workspace: NonNullable<import("@atoms/contracts").Progress["workspace"]>,
  ) => void,
) {
  let failure = "",
    writes = 0;
  let failedDraft:
    | {
        html: string;
        format: ArtifactFormat;
        deck?: DeckSpec;
        files?: Version["files"];
      }
    | undefined;
  const policy = limits();
  const initial = base?.files?.some((file) => /\.[jt]sx$/.test(file.path))
    ? base.files
    : [
        {
          path: "index.html",
          content:
            '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
        },
        {
          path: "src/main.tsx",
          content:
            'import {createRoot} from "react-dom/client";\nimport App from "./App";\nimport "./styles.css";\ncreateRoot(document.getElementById("root")!).render(<App />);\n',
        },
        {
          path: "src/App.tsx",
          content: "export default function App(){return <main />;}\n",
        },
        { path: "src/styles.css", content: "" },
      ];
  let staged = base && p.failedDraft?.version===base && base.files?.some(file=>/\.[jt]sx$/.test(file.path)) ? base.files : undefined;
  const workspaceFiles = () => staged ?? initial;
  const stageFile = tool({
    description:
      "逐个写入或替换 React 工程文件。默认入口 /src/main.tsx，系统自动创建 index.html。每次只写一个完整文件。",
    inputSchema: z.object({ path: z.string(), content: z.string() }),
    execute: async ({ path, content }, { abortSignal }) => {
      abortSignal?.throwIfAborted();
      if (
        path !== "index.html" &&
        !/^src\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:[jt]sx?|css|json)$/.test(
          path,
        )
      )
        return "无效工程路径";
      const files = workspaceFiles();
      if (
        content.length > 32000 ||
        (!files.some((file) => file.path === path) && files.length >= 30)
      )
        return "文件过大或数量过多，请缩小单个模块";
      staged = files.some((file) => file.path === path)
        ? files.map((file) => (file.path === path ? { path, content } : file))
        : [...files, { path, content }];
      publishWorkspace?.({ files: staged, activePath: path });
      return "已写入 " + path;
    },
  });
  async function finalizeProject(summary:string){
    return staged
      ? commit(staged.find(file=>file.path==="index.html")!.content,summary,"html",undefined,staged)
      : "请先逐个写入文件";
  }
  const finishProject = tool({
    description: "所有 React 源文件写完后，编译和验证工程。",
    inputSchema: z.object({ summary: z.string() }),
    execute: async ({summary})=>finalizeProject(summary),
  });
  const generateHtml = tool({
    onInputStart() {
      step("正在编写网页");
    },
    inputSchema: z.object({
      summary: z.string().describe("简洁准确的交付摘要"),
      html: z.string().describe("index.html 完整入口"),
      files: z
        .array(z.object({ path: z.string(), content: z.string() }))
        .optional()
        .describe(
          "网页应用默认 Vite + React。提供 src/main.jsx、src/App.jsx、src/styles.css 等源码，可用 TSX。仅相对导入、react、react-dom/client。系统提供 package.json 和 Vite 配置，勿重复提交入口 HTML。兼容原生 CSS/JS 工程。",
        ),
      format: z
        .enum(["html", "pptx", "docx"])
        .optional()
        .describe(
          "演示文稿请改用 generateSlides，Word 或 Markdown 文档用 docx（均提供 Markdown 导出），普通交互网页用 html。未要求改变格式的修改可省略。",
        ),
    }),
    execute: async ({ html, summary, format, files }) =>
      commit(
        html,
        summary,
        format,
        undefined,
        files?.length
          ? [{ path: "index.html", content: html }, ...files]
          : undefined,
      ),
  });
  const generateSlides = tool({
    description:
      "生成结构化演示文稿。主题与版式由共享引擎渲染，HTML 与 PPTX 使用相同坐标，不需要编写 CSS。",
    inputSchema: z.object({ summary: z.string(), deck: deckSchema }),
    execute: async ({ summary, deck }) => {
      try {
        if (p.task?.deckTheme && !base)
          deck = { ...deck, theme: p.task.deckTheme };
        const ids = new Set(deck.slides.map((slide) => slide.imageId));
        const ready = await hydrateUploadedAssets(
          p,
          assets.filter((asset) => !asset.image || ids.has(asset.id)),
        );
        return await commit(
          deckHtml(deck, ready),
          summary,
          "pptx",
          deck,
          undefined,
          ready,
        );
      } catch (e) {
        failure = e instanceof Error ? e.message : "幻灯片布局异常";
        writes++;
        return "请保留原有内容并修正：" + failure;
      }
    },
  });
  async function commit(
    html: string,
    summary: string,
    requested?: ArtifactFormat,
    deck?: DeckSpec,
    files?: Version["files"],
    resources = assets,
  ) {
    const format =
      p.task?.id === "slides"
        ? "pptx"
        : p.task?.id === "document"
          ? "docx"
          : (requested ?? base?.format ?? "html");
    if (format === "pptx" && !deck) {
      writes++;
      failure = "请调用 generateSlides 提交完整 deck";
      return failure;
    }
    const task =
      format === "pptx"
        ? { id: "slides" as const, name: "幻灯片" }
        : format === "docx"
          ? { id: "document" as const, name: "文档表格" }
          : p.task;
    if (p.question || p.candidate) return "结束";
    step("校验网页");
    try {
      let preview = html;
      const react = files && isReactProject(files);
      if (files) {
        if (react) step("正在编译 React 工程");
        preview = react ? await compileReact(files) : bundle(files);
      }
      const page = preparePage(
        preview,
        resources,
        (node) => checkUI(node, resources),
        step,
        writes >= policy.maxWrites - 1,
      );
      if (react && files) {
        const sources = files;
        page.assets = resources.filter(
          (asset) =>
            page.assets.includes(asset) ||
            sources.some((file) => file.content.includes(asset.id)),
        );
      }
      const csv = inspectArtifact(
        task,
        page.html,
        page.assets,
        assets,
        p.history
          .filter((m) => m.role === "user")
          .map((m) => m.text)
          .join("\n"),
        step,
      );
      if (
        !files &&
        format === "html" &&
        (!p.task || p.task.id === "web" || p.task.id === "game")
      ) {
        const split = splitInline(page.html);
        if (split && bundle(split) === page.html) files = split;
      }
      p.candidate = {
        ...page,
        assets: await hydrateUploadedAssets(p, page.assets),
        format,
        ...(deck ? { deck } : {}),
        ...(files ? { files } : {}),
        csv,
        summary,
        parent: p.baseIndex,
        filename: artifactFilename(page.html, p.title),
      };
      failedDraft = undefined;
      delete p.failedDraft;
      step(
        "网页结构与脚本语法通过检查 · " +
          (Buffer.byteLength(page.html) / 1024).toFixed(1) +
          " KiB",
      );
    } catch (e) {
      failure =
        e instanceof SyntaxError
          ? "脚本语法错误 " +
            (("loc" in e ? (e.loc as { line: number }).line : "") || "") +
            " 行"
          : e instanceof Error
            ? e.message
            : "网页格式异常";
      failedDraft = /<\/html>\s*$/i.test(html)
        ? {
            html,
            format,
            ...(deck ? { deck } : {}),
            ...(files ? { files } : {}),
          }
        : undefined;
      // The unverified draft is private recovery data, never a published version.
      if (failedDraft || !p.failedDraft)
        p.failedDraft = {
          version: {
            html,
            format,
            summary,
            assets: [...assets],
            parent: p.baseIndex,
            ...(deck ? { deck } : {}),
            ...(files ? { files } : {}),
          },
          issue: failure,
          failedAt: new Date().toISOString(),
        };
      step("校验未通过 · " + failure.slice(0, 160));
      if (++writes < policy.maxWrites)
        step("正在修复 " + writes + "/" + (policy.maxWrites - 1));
      return (
        "请保留原有内容并修正：" +
        failure +
        (files && isReactProject(files)
          ? "。保留 React 多文件工程，使用 stageFile 修正源码后调用 finishProject 重新编译；不要改成单 HTML 或调用 patchHtml。"
          : failedDraft
          ? "。优先调用 patchHtml 对刚才失败的草稿进行精准修复，勿重复输出全文。"
          : "。重新生成精简且完整的 HTML。")
      );
    }
    return "等待预览";
  }
  function patchPreview(edits: unknown[]) {
    const source = failedDraft ?? base;
    if (!source || source.deck) return;
    const files = source.files ?? [
      { path: "index.html", content: source.html },
    ];
    const drafts = new Map(files.map((file) => [file.path, file.content]));
    let writing: { path: string; content: string } | undefined;
    for (const edit of edits) {
      if (!edit || typeof edit !== "object") break;
      const path =
        "path" in edit && typeof edit.path === "string"
          ? edit.path
          : "index.html";
      const content = drafts.get(path);
      if (content === undefined) break;
      writing = { path, content };
      if (
        !("before" in edit) ||
        typeof edit.before !== "string" ||
        !edit.before ||
        !("after" in edit) ||
        typeof edit.after !== "string"
      )
        break;
      try {
        writing.content = applyExactPatch(content, [
          { before: edit.before, after: edit.after },
        ]);
      } catch {
        break;
      }
      drafts.set(path, writing.content);
    }
    if (writing)
      return {
        files: files.map((file) => ({
          path: file.path,
          content: drafts.get(file.path)!,
        })),
        writing,
      };
  }
  const patchHtml = tool({
    description:
      "局部修改最近一次校验失败的完整草稿（优先）或当前版本；before 必须在对应源码中唯一存在。",
    inputSchema: z.object({
      summary: z.string(),
      edits: z
        .array(
          z.object({
            path: z
              .string()
              .optional()
              .describe("工程文件路径，默认 index.html"),
            before: z.string().min(1),
            after: z.string(),
          }),
        )
        .min(1)
        .max(8),
    }),
    execute: async ({ summary, edits }) => {
      const source = failedDraft ?? base;
      if (!source || p.question || p.candidate) return "没有可修改的基准版本";
      if (source.deck)
        return "请使用 generateSlides 修改结构化演示文稿，避免 HTML 与 PPTX 不一致";
      try {
        if (!source.files) {
          const html = applyExactPatch(source.html, edits);
          publishWorkspace?.({
            files: [{ path: "index.html", content: html }],
            activePath: "index.html",
          });
          return await commit(html, summary, source.format);
        }
        const files = source.files.map((file) => ({ ...file }));
        for (const edit of edits) {
          const file = files.find(
            (f) => f.path === (edit.path ?? "index.html"),
          );
          if (!file) throw Error("找不到文件 " + edit.path);
          file.content = applyExactPatch(file.content, [edit]);
        }
        publishWorkspace?.({
          files,
          activePath: edits.at(-1)?.path ?? "index.html",
        });
        return await commit(
          files.find((file) => file.path === "index.html")!.content,
          summary,
          source.format,
          undefined,
          files,
        );
      } catch (e) {
        failure = e instanceof Error ? e.message : "补丁失败";
        writes++;
        return failure;
      }
    },
  });
  return {
    finalizeProject,
    workspaceFiles,
    patchPreview,
    stageFile,
    finishProject,
    get staged() {
      return staged;
    },
    generateHtml,
    generateSlides,
    patchHtml,
    get failure() {
      return failure;
    },
    get writes() {
      return writes;
    },
    get canPatchDraft() {
      return !!failedDraft;
    },
  };
}
