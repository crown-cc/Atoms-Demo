import { tool } from "ai";
import { z } from "zod";
import type { Project, Asset, Version, ArtifactFormat } from "@atoms/contracts";
import { preparePage } from "../qa/validation.js";
import { inspectArtifact } from "../../tasks.js";
import { skillsFor } from "../../skills/index.js";
import { artifactFilename } from "../../artifact/metadata.js";
import { limits } from "../../config/limits.js";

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
  const policy=limits();
  const skills=skillsFor(p);
  const generateHtml=tool({
        onInputStart() {
          step("正在编写网页");
        },
        inputSchema: z.object({ summary: z.string(), html: z.string(), format:z.enum(["html","pptx","docx"]).optional().describe("明确请求演示文稿用 pptx，Word 文档用 docx，普通交互网页用 html。未要求改变格式的修改可省略。") }),
        execute: async ({ html, summary,format }) => commit(html, summary,format),
      });
  function commit(html:string, summary:string, requested?:ArtifactFormat) {
          const format=p.task?.id==="slides"?"pptx":p.task?.id==="document"?"docx":requested??base?.format??"html";
          const task=format==="pptx"?{id:"slides" as const,name:"幻灯片"}:format==="docx"?{id:"document" as const,name:"文档表格"}:p.task;
          if (p.question || p.candidate) return "结束";
          step("校验网页");
          try {
            const page = preparePage(
              html,
              assets,
              (node) => skills.check(node, assets),
              step,
              writes >= policy.maxWrites-1,
            );
            const csv = inspectArtifact(
              task,
              page.html,
              page.assets,
              assets,
              p.history.filter(m=>m.role==="user").map(m=>m.text).join("\n"),
            );
            p.candidate = { ...page, format, csv, summary, parent: p.baseIndex, filename: artifactFilename(page.html,p.title) };
            step("网页结构与脚本语法通过检查");
          } catch (e) {
            failure =
              e instanceof SyntaxError
                ? "脚本语法错误 " +
                  (("loc" in e ? (e.loc as { line: number }).line : "") || "") +
                  " 行"
                : e instanceof Error
                  ? e.message
                  : "网页格式异常";
            step("校验未通过 · " + failure.slice(0, 100));
            if (++writes < policy.maxWrites) step("正在修复 " + writes + "/" + (policy.maxWrites-1));
            return "请保留原有内容并修正后重新生成：" + failure;
          }
          return "等待预览";
  }
  const patchHtml=tool({
    description:"局部修改当前版本；before 必须在当前源码中唯一存在。失败后可使用 generateHtml。",
    inputSchema:z.object({summary:z.string(),edits:z.array(z.object({before:z.string().min(1),after:z.string()})).min(1).max(8)}),
    execute:async ({summary,edits})=>{
      if(!base || p.question || p.candidate) return "没有可修改的基准版本";
      try{return commit(applyExactPatch(base.html,edits),summary)}
      catch(e){failure=e instanceof Error?e.message:"补丁失败";writes++;return failure}
    }
  });
  return {generateHtml,patchHtml,get failure(){return failure},get writes(){return writes}};
}
