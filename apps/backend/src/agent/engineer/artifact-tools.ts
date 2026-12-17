import { tool } from "ai";
import { z } from "zod";
import type { Project, Asset, Version, ArtifactFormat } from "@atoms/contracts";
import { preparePage } from "../qa/validation.js";
import { inspectArtifact } from "../../tasks.js";
import { checkUI } from "../../skills/index.js";
import { artifactFilename } from "../../artifact/metadata.js";
import { limits } from "../../config/limits.js";
import {deckSchema,deckHtml} from "../../artifact/deck.js";
import type {DeckSpec} from "@atoms/contracts";
import {hydrateUploadedAssets} from "../context/attachments.js";

export function applyExactPatch(html:string, edits:{before:string;after:string}[]) {
  for(const {before,after} of edits) {
    const at=html.indexOf(before);
    if(!before || at<0 || html.indexOf(before,at+1)>=0) throw Error("补丁定位不唯一或不存在，请重新读取原文");
    html=html.slice(0,at)+after+html.slice(at+before.length);
  }
  return html;
}
export function createArtifactTools(p:Project, base:Version|undefined, assets:Asset[], step:(s:string)=>void) {
  let failure="", writes=0;
  let failedDraft: {html:string;format:ArtifactFormat;deck?:DeckSpec}|undefined;
  const policy=limits();
  const generateHtml=tool({
        onInputStart() {
          step("正在编写网页");
        },
        inputSchema: z.object({ summary: z.string().describe("简洁准确的交付摘要"), html: z.string().describe("完整单文件 HTML，避免无关功能和重复代码"), format:z.enum(["html","pptx","docx"]).optional().describe("明确请求演示文稿用 pptx，Word 或 Markdown 文档用 docx（均提供 Markdown 导出），普通交互网页用 html。未要求改变格式的修改可省略。") }),
        execute: async ({ html, summary,format }) => commit(html, summary,format),
      });
  const generateSlides=tool({description:"生成结构化演示文稿。主题与版式由共享引擎渲染，HTML 与 PPTX 使用相同坐标，不需要编写 CSS。",inputSchema:z.object({summary:z.string(),deck:deckSchema}),execute:async({summary,deck})=>{try{if(p.task?.deckTheme&&!base)deck={...deck,theme:p.task.deckTheme};return await commit(deckHtml(deck,assets),summary,"pptx",deck)}catch(e){failure=e instanceof Error?e.message:"幻灯片布局异常";writes++;return "请保留原有内容并修正："+failure}}});
  async function commit(html:string, summary:string, requested?:ArtifactFormat, deck?:DeckSpec) {
          const format=p.task?.id==="slides"?"pptx":p.task?.id==="document"?"docx":requested??base?.format??"html";
          const task=format==="pptx"?{id:"slides" as const,name:"幻灯片"}:format==="docx"?{id:"document" as const,name:"文档表格"}:p.task;
          if (p.question || p.candidate) return "结束";
          step("校验网页");
          try {
            const page = preparePage(
              html,
              assets,
              (node) => checkUI(node, assets),
              step,
              writes >= policy.maxWrites-1,
            );
            const csv = inspectArtifact(
              task,
              page.html,
              page.assets,
              assets,
              p.history.filter(m=>m.role==="user").map(m=>m.text).join("\n"),
              step,
            );
            p.candidate = { ...page, assets:await hydrateUploadedAssets(p,page.assets), format, ...(deck?{deck}:{}), csv, summary, parent: p.baseIndex, filename: artifactFilename(page.html,p.title) };
            failedDraft=undefined;
            delete p.failedDraft;
            step("网页结构与脚本语法通过检查 · "+(Buffer.byteLength(page.html)/1024).toFixed(1)+" KiB");
          } catch (e) {
            failure =
              e instanceof SyntaxError
                ? "脚本语法错误 " +
                  (("loc" in e ? (e.loc as { line: number }).line : "") || "") +
                  " 行"
                : e instanceof Error
                  ? e.message
                  : "网页格式异常";
            failedDraft=/<\/html>\s*$/i.test(html)?{html,format,...(deck?{deck}:{})}:undefined;
            // The unverified draft is private recovery data, never a published version.
            if(failedDraft||!p.failedDraft)p.failedDraft={version:{html,format,summary,assets:[...assets],parent:p.baseIndex,...(deck?{deck}:{})},issue:failure,failedAt:new Date().toISOString()};
            step("校验未通过 · " + failure.slice(0, 160));
            if (++writes < policy.maxWrites) step("正在修复 " + writes + "/" + (policy.maxWrites-1));
            return "请保留原有内容并修正：" + failure+(failedDraft?"。优先调用 patchHtml 对刚才失败的草稿进行精准修复，勿重复输出全文。":"。重新生成精简且完整的 HTML。");
          }
          return "等待预览";
  }
  const patchHtml=tool({
    description:"局部修改最近一次校验失败的完整草稿（优先）或当前版本；before 必须在对应源码中唯一存在。",
    inputSchema:z.object({summary:z.string(),edits:z.array(z.object({before:z.string().min(1),after:z.string()})).min(1).max(8)}),
    execute:async ({summary,edits})=>{
      const source=failedDraft??base;
      if(!source || p.question || p.candidate) return "没有可修改的基准版本";
      if(source.deck)return "请使用 generateSlides 修改结构化演示文稿，避免 HTML 与 PPTX 不一致";
      try{return await commit(applyExactPatch(source.html,edits),summary,source.format)}
      catch(e){failure=e instanceof Error?e.message:"补丁失败";writes++;return failure}
    }
  });
  return {generateHtml,generateSlides,patchHtml,get failure(){return failure},get writes(){return writes},get canPatchDraft(){return !!failedDraft}};
}
