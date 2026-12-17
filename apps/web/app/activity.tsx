"use client";
import { CheckCircle2, ChevronDown, Clock3, FileCode2, Image as ImageIcon, ListChecks, MessageCircleQuestion, Search, LoaderCircle, AlertCircle, ChevronRight, Wrench, ExternalLink, BookOpen, Shapes } from "lucide-react";
import type { Activity } from "@atoms/contracts";
import { useEffect, useState } from "react";
import { ReasoningText } from "./reasoning-text";

const tools:Record<string,{title:string;icon:typeof Search}> = {
 searchWeb:{title:"联网检索",icon:Search},searchImages:{title:"搜索配图",icon:ImageIcon},
 askUser:{title:"需求澄清",icon:MessageCircleQuestion},submitPlan:{title:"制定应用方案",icon:ListChecks},
 generateHtml:{title:"生成应用文件",icon:FileCode2},generateSlides:{title:"生成幻灯片",icon:FileCode2},patchHtml:{title:"修改应用文件",icon:FileCode2},
 loadSkill:{title:"加载专业技能",icon:BookOpen},readAttachment:{title:"读取附件",icon:BookOpen},getIcons:{title:"获取图标",icon:Shapes},getCurrentTime:{title:"获取当前时间",icon:Clock3},
 preview:{title:"检查应用预览",icon:CheckCircle2},model:{title:"模型执行",icon:Clock3},modelStep:{title:"模型回合",icon:Clock3},reasoning:{title:"模型推理",icon:Clock3},modelNote:{title:"执行说明",icon:MessageCircleQuestion},
};
export function activityLabel(a:Activity){if(a.tool==="model")return a.role==="product"?"分析需求与规划":"构建与迭代应用";return tools[a.tool]?.title??a.tool;}
function reasoningProgress(a: Activity) {
 return a.status === "running" ? "正在分析当前任务" : a.summary;
}
function sourceDomains(a: Activity) {
 const domains = new Set<string>();
 if (a.tool !== "searchWeb" || !Array.isArray(a.result)) return [];
 for (const result of a.result) {
   try {
     const url = new URL(result.url);
     if (url.protocol === "https:") domains.add(url.hostname);
   } catch {}
 }
 return [...domains].slice(0, 6);
}
function short(a:Activity) {
 if(a.tool==="reasoning" && a.status==="running")return reasoningProgress(a);
 if(a.tool==="modelStep"){const round=(a.input as {round?:number}|undefined)?.round;return "第 "+(round??"—")+" 轮 · "+(a.durationMs===undefined?(a.summary||"等待模型响应"):duration(a.durationMs));}
 const input=a.input as Record<string,unknown>|undefined;
 const result=a.result as Record<string,unknown>|undefined;
 if(a.tool==="modelNote"&&typeof a.result==="string")return a.result;
 if((a.tool==="searchWeb"||a.tool==="searchImages")&&typeof input?.query==="string")return input.query+(Array.isArray(input.additionalQueries)&&input.additionalQueries.length?" 等 "+(input.additionalQueries.length+1)+" 项":"")+(a.status==="failed"&&typeof a.result==="string"?" · "+a.result:a.summary?" · "+a.summary:"");
 if(a.tool==="submitPlan"&&typeof input?.goal==="string")return input.goal+(a.status==="completed"?" · 已保存":"");
 if(a.tool==="readAttachment"&&typeof result?.name==="string")return result.name+" · "+String(result.offset??0)+" 起"+(result.nextOffset===null?" · 已读至末尾":"");
 if(a.tool==="loadSkill"&&Array.isArray(result?.loaded))return result.loaded.join(" · ");
 if(a.tool==="getIcons"&&Array.isArray(result?.icons))return result.icons.length+" 个图标";
 if(a.tool==="getCurrentTime"&&typeof result?.date==="string")return result.date+" "+String(result.time??"")+" "+String(result.timeZone??"");
 return (a.status==="failed"&&typeof a.result==="string"?a.result:undefined) || a.summary || (typeof a.result==="string"?a.result:undefined) || (typeof input?.query==="string"?input.query:undefined) || (typeof input?.goal==="string"?input.goal:undefined) || "";
}
function duration(ms?:number) {
 if(ms===undefined)return "执行中";
 return ms<1000?ms+" ms":(ms/1000).toFixed(1)+" 秒";
}
export function ActivityTimeline({events,selected,onSelect,liveReasoning}:{events:Activity[];selected?:string;onSelect:(id:string)=>void;liveReasoning?:Record<string,string>}) {
 const reasoningRounds = new Set(events.filter(event=>event.tool==="reasoning").map(event=>event.id.replace(/:reasoning$/,"")));
 const notesByRound = new Map<string, Activity[]>();
 for (const event of events) {
   if(event.tool!=="modelNote" || typeof event.result!=="string" || !event.result.trim()) continue;
   const round=event.id.replace(/:note:\d+$/,"");
   if(!reasoningRounds.has(round)) continue;
   const notes=notesByRound.get(round)??[];
   notes.push(event);
   notesByRound.set(round,notes);
 }
 const active = events.findLast(a=>a.status==="running");
 const [now,setNow]=useState(Date.now());
 const [expanded,setExpanded]=useState(true);
 const [reasoningOpen,setReasoningOpen]=useState<Record<string,boolean>>({});
 useEffect(()=>{
   if(!active)return;
   setNow(Date.now());
   const timer=setInterval(()=>setNow(Date.now()),1000);
   return ()=>clearInterval(timer);
 },[active?.id]);
 if(!events.length)return null;
 return <div className="activityTimeline">
   <button type="button" className="activityHeading" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
     <Clock3 size={14}/>执行过程 · 已用时 {duration(Math.max(0,(active?now:Math.max(...events.map(a=>Date.parse(a.startedAt)+(a.durationMs??0))))-Date.parse(events[0].startedAt)))}
     <ChevronDown size={14} className={expanded?"activityExpanded":undefined}/>
   </button>
   {expanded && events.map((a,index)=>{
     if (a.tool==="model" || a.tool==="modelStep") {
       // Keep the waiting state visible before the provider sends its first output.
       const awaiting = a.tool==="modelStep" && a.status==="running" &&
         !events.slice(index+1).some(item=>item.role===a.role);
       if (!awaiting && a.status!=="failed") return null;
     }
     if(a.tool==="modelNote" && reasoningRounds.has(a.id.replace(/:note:\d+$/,""))) return null;
     if(a.tool==="reasoning") {
       const notes=notesByRound.get(a.id.replace(/:reasoning$/,""))??[];
       const preview=liveReasoning?.[a.id] ?? a.reasoningText;
       const hasNotes=notes.length>0 || !!preview;
       const open=reasoningOpen[a.id]??(a.status==="running" || notes.some(note=>note.status==="running"));
       const elapsed=a.durationMs??Math.max(0,now-Date.parse(a.startedAt));
       const label=(a.status==="running"?"正在分析 · ":a.status==="failed"?"分析中断 · ":"已分析 ")+duration(elapsed);
       return <div key={a.id} className="activityReasoning">
         {hasNotes ? <button type="button" className="activityRow" aria-expanded={open}
           onClick={()=>setReasoningOpen(items=>({...items,[a.id]:!open}))}>
           <Clock3 size={15}/><span>{label}</span>
           <ChevronDown size={14} className={open?"activityExpanded":undefined}/>
         </button> : <div className="activityRow"><Clock3 size={15}/><span>{label}</span>{a.status==="running"&&<LoaderCircle size={14} className="spin"/>}</div>}
         {hasNotes && open && <div className="activityReasoningSummary" aria-label={preview?"本轮模型推理":"本轮公开分析说明"}>
           {preview && <ReasoningText text={preview}/>}
           {notes.map(note=><ReasoningText key={note.id} text={String(note.result)}/>)}
         </div>}
       </div>;
     }
     const domains=sourceDomains(a);
     const Icon=tools[a.tool]?.icon??Wrench;
     return <button key={a.id} className={"activityRow "+(a.tool==="modelNote"?"activityNote ":"")+(selected===a.id?"activeActivity":"")} onClick={()=>onSelect(a.id)}>
       <Icon size={16}/><span><b>{activityLabel(a)}</b><small>{short(a)|| (a.status==="running"?"正在执行":"已结束")}{a.id===active?.id?" · 已用 "+duration(Math.max(0,now-Date.parse(a.startedAt))):""}</small>{domains.length>0&&<span className="activitySources">{domains.map(domain=><span key={domain}>{domain}</span>)}</span>}</span>
       {a.status==="running"?<LoaderCircle size={15} className="spin"/>:a.status==="failed"?<AlertCircle size={15} className="activityFailed"/>:<CheckCircle2 size={15} className="activityDone"/>}
       <ChevronRight size={14}/>
     </button>
   })}
 </div>;
}
function Data({value}:{value:unknown}) {
 if(value===undefined||value===null)return <small>暂无返回</small>;
 if(Array.isArray(value))return <div className="toolResults">{value.map((item,i)=>{
   const v=item as Record<string,unknown>;
   const url=typeof v.url==="string"&&v.url.startsWith("https://")?v.url:undefined;
   const image=typeof v.image==="string"&&v.image.startsWith("https://")?v.image:undefined;
   return <div key={i} className="toolResult">
     {image&&<img src={image} alt="" referrerPolicy="no-referrer" loading="lazy"/>}
     <div>{url?<a href={url} target="_blank" rel="noreferrer">{String(v.title??"来源")}<ExternalLink size={12}/></a>:<b>{String(v.title??v.id??"结果")}</b>}
     {typeof v.summary==="string"&&v.summary&&<small>{v.summary}</small>}</div>
   </div>;
 })}</div>;
 if(typeof value==="string")return <p>{value}</p>;
 return <pre className="toolJson">{JSON.stringify(value,null,2)}</pre>;
}
export function ActivityDetail({activity,events,select}:{activity?:Activity;events:Activity[];select:(id:string | undefined)=>void}) {
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{if(activity?.status!=="running")return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[activity?.id,activity?.status]);
 if(!activity)return <div className="workspaceEmpty"><Clock3 size={34}/><b>执行过程</b><small>工具调用开始后，会在这里显示真实输入和返回结果。</small></div>;
 const index=events.findIndex(a=>a.id===activity.id);
 const modelEvent=["model","modelStep","reasoning"].includes(activity.tool);
 const result=activity.result;
 const summary=activity.tool==="reasoning"?reasoningProgress(activity):
   activity.tool==="modelStep"?short(activity):
   typeof result==="string"?result:
   Array.isArray(result)?activity.tool==="searchImages"?"找到 "+result.length+" 张候选图片":"返回 "+result.length+" 条结果":
   short(activity)||(activity.status==="running"?"等待结果":activity.status==="failed"?"此步骤未完成":"此步骤已完成");
 return <div className="activityDetail">
   <div className="detailHeader"><div><small>{activity.role==="product"?"Product Agent":activity.role==="runtime"?"Runtime":"Engineer Agent"} · {activity.tool}</small><h2>{activityLabel(activity)}</h2></div><span className={"activityStatus "+activity.status}>{activity.status==="running"?"执行中":activity.status==="failed"?"未通过":"已完成"}</span></div>
   <div className="detailMeta"><Clock3 size={15}/>{duration(activity.durationMs??(activity.status==="running"?Math.max(0,now-Date.parse(activity.startedAt)):undefined))} <span>步骤 {index+1} / {events.length}</span></div>
   <div className="detailSection"><h3>结果摘要</h3><Data value={summary}/></div>
   {!modelEvent&&activity.input!==undefined&&<details key={activity.id+":input"} className="detailSection">
     <summary>业务输入</summary><Data value={activity.input}/>
   </details>}
   {activity.tool!=="reasoning"&&result!==undefined&&typeof result!=="string"&&
     <details key={activity.id+":result"} className="detailSection" open={Array.isArray(result)}>
       <summary>{modelEvent?"运行指标":"工具返回"}</summary><Data value={result}/>
     </details>}
   {events.length>1&&<label className="activityScrubber">
     <input type="range" min={0} max={events.length-1} value={index}
       aria-label="定位执行步骤" onChange={event=>select(events[Number(event.target.value)].id)}/>
   </label>}
   <div className="detailNavigation"><button disabled={index<=0} onClick={()=>select(events[index-1].id)}>上一步</button><button disabled={index<0||index>=events.length-1} onClick={()=>select(events[index+1].id)}>下一步</button><button onClick={()=>select(undefined)}>回到最新</button></div>
 </div>;
}
