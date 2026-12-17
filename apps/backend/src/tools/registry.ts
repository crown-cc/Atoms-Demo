import type {Project,Asset,Progress} from "@atoms/contracts";
import {createResearchTools} from "../agent/research/research-tools.js";
import {createArtifactTools} from "../agent/engineer/artifact-tools.js";
import {clarificationTool} from "../agent/product/clarification.js";
import {createUtilityTools} from "./utility.js";
import {skillCatalog} from "../skills/index.js";
import {limits} from "../config/limits.js";
import {attachmentsFor,readAttachmentTool} from "../agent/context/attachments.js";

export const toolCatalog = [
 {id:"askUser",name:"需求澄清",description:"补充决定交付结果的信息",category:"interaction"},
 {id:"submitPlan",name:"制定计划",description:"保存结构化需求和验收目标",category:"planning"},
 {id:"searchWeb",name:"联网检索",description:"检索事实和引用来源",category:"research"},
 {id:"searchImages",name:"图片检索",description:"查找真实相关的配图",category:"research"},
 {id:"loadSkill",name:"加载技能",description:"按需读取内置设计指南",category:"knowledge"},
 {id:"getCurrentTime",name:"当前时间",description:"获取日期、时间和时区",category:"utility"},
 {id:"readAttachment",name:"读取附件",description:"按范围读取当前项目的文本资料",category:"knowledge"},
 {id:"getIcons",name:"SVG 图标",description:"批量返回本地矢量图标",category:"utility"},
 {id:"generateSlides",name:"生成幻灯片",description:"共享布局引擎生成 HTML 与可编辑 PPTX",category:"artifact"},
 {id:"generateHtml",name:"生成 HTML",description:"构建和校验完整单文件应用",category:"artifact"},
 {id:"patchHtml",name:"修改 HTML",description:"精准替换已有应用代码",category:"artifact"},
] as const;
export function capabilities(){return {tools:toolCatalog,skills:skillCatalog};}
export function createEngineerTools(p:Project,base:Project["candidate"],assets:Asset[],signal:AbortSignal,step:(s:string)=>void,update:((patch:Progress)=>void)|undefined,repair:boolean) {
 const policy=limits();
 const research=createResearchTools(assets,signal,step,update);
 const office=p.task?.id==="document" || p.task?.id==="slides";
 const artifact=createArtifactTools(p,base,assets,step);
 const tools={
  askUser:clarificationTool(p,repair),
  searchWeb:research.searchWeb,searchImages:research.searchImages,
  generateHtml:artifact.generateHtml,generateSlides:artifact.generateSlides,patchHtml:artifact.patchHtml,
  readAttachment:readAttachmentTool(p,signal),
  ...createUtilityTools(),
 };
 type Name=keyof typeof tools;
 function activeTools(stepNumber:number):Name[] {
  const names:Name[]=["generateHtml"];
  if(p.task?.id==="slides"||base?.format==="pptx"||(!p.task&&!repair&&stepNumber<Math.max(0,policy.maxSteps-policy.maxWrites)))names.push("generateSlides");
  if(artifact.canPatchDraft||(base&&artifact.writes===0))names.push("patchHtml");
  if(repair||artifact.writes>0||stepNumber>=Math.max(0,policy.maxSteps-policy.maxWrites))return names;
  if(base||p.history.filter(m=>m.role==="assistant").length<2)names.push("askUser");
  if(research.searches<policy.maxSearches)names.push("searchWeb","searchImages");
  else if(research.hasCachedPhotosToInspect)names.push("searchImages");
  // Office tasks already receive their format guide automatically.
  if(!office) names.push("loadSkill");
  if(attachmentsFor(p).length)names.push("readAttachment");
  names.push("getCurrentTime");
  if(p.task?.id!=="document") names.push("getIcons");
  return names;
 }
 return {tools,activeTools,get writes(){return artifact.writes},get failure(){return artifact.failure}};
}
