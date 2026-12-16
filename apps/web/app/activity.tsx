"use client";
import { CheckCircle2, Clock3, FileCode2, Image as ImageIcon, ListChecks, MessageCircleQuestion, Search, LoaderCircle, AlertCircle, ChevronRight, Wrench, ExternalLink, BookOpen, Shapes } from "lucide-react";
import type { Activity } from "@atoms/contracts";
import { useEffect, useState } from "react";

const tools:Record<string,{title:string;icon:typeof Search}> = {
 searchWeb:{title:"联网检索",icon:Search},searchImages:{title:"搜索配图",icon:ImageIcon},
 askUser:{title:"需求澄清",icon:MessageCircleQuestion},submitPlan:{title:"制定应用方案",icon:ListChecks},
 generateHtml:{title:"生成应用文件",icon:FileCode2},patchHtml:{title:"修改应用文件",icon:FileCode2},
 loadSkill:{title:"加载专业技能",icon:BookOpen},getIcons:{title:"获取图标",icon:Shapes},getCurrentTime:{title:"获取当前时间",icon:Clock3},
 preview:{title:"检查应用预览",icon:CheckCircle2},model:{title:"模型执行",icon:Clock3},modelStep:{title:"模型回合",icon:Clock3},reasoning:{title:"模型推理",icon:Clock3},modelNote:{title:"执行说明",icon:MessageCircleQuestion},
};
export function activityLabel(a:Activity){if(a.tool==="model")return a.role==="product"?"分析需求与规划":"构建与迭代应用";return tools[a.tool]?.title??a.tool;}
function short(a:Activity) {
 if(a.tool==="modelStep"){const round=(a.input as {round?:number}|undefined)?.round;return "第 "+(round??"—")+" 轮 · "+(a.durationMs===undefined?(a.summary||"等待模型响应"):duration(a.durationMs));}
 const input=a.input as Record<string,unknown>|undefined;
 const result=a.result as Record<string,unknown>|undefined;
 if(a.tool==="modelNote"&&typeof a.result==="string")return a.result;
 if((a.tool==="searchWeb"||a.tool==="searchImages")&&typeof input?.query==="string")return input.query+(Array.isArray(input.additionalQueries)&&input.additionalQueries.length?" 等 "+(input.additionalQueries.length+1)+" 项":"")+(a.summary?" · "+a.summary:"");
 if(a.tool==="submitPlan"&&typeof input?.goal==="string")return input.goal+(a.status==="completed"?" · 已保存":"");
 if(a.tool==="loadSkill"&&Array.isArray(result?.loaded))return result.loaded.join(" · ");
 if(a.tool==="getIcons"&&Array.isArray(result?.icons))return result.icons.length+" 个图标";
 if(a.tool==="getCurrentTime"&&typeof result?.date==="string")return result.date+" "+String(result.time??"")+" "+String(result.timeZone??"");
 return (a.status==="failed"&&typeof a.result==="string"?a.result:undefined) || a.summary || (typeof a.result==="string"?a.result:undefined) || (typeof input?.query==="string"?input.query:undefined) || (typeof input?.goal==="string"?input.goal:undefined) || "";
}
function duration(ms?:number) {
 if(ms===undefined)return "执行中";
 return ms<1000?ms+" ms":(ms/1000).toFixed(1)+" 秒";
}
export function ActivityTimeline({events,selected,onSelect}:{events:Activity[];selected?:string;onSelect:(id:string)=>void}) {
 if(!events.length)return null;
 return <div className="activityTimeline">
   <div className="activityHeading"><Clock3 size={14}/>执行过程 <span>{events.length} 项</span></div>
   {events.map(a=>{
     const Icon=tools[a.tool]?.icon??Wrench;
     return <button key={a.id} className={"activityRow "+(selected===a.id?"activeActivity":"")} onClick={()=>onSelect(a.id)}>
       <Icon size={16}/><span><b>{activityLabel(a)}</b><small>{short(a)|| (a.status==="running"?"正在执行":"已结束")}</small></span>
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
export function ActivityDetail({activity,events,select}:{activity?:Activity;events:Activity[];select:(id:string)=>void}) {
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{if(activity?.status!=="running")return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[activity?.id,activity?.status]);
 if(!activity)return <div className="workspaceEmpty"><Clock3 size={34}/><b>执行过程</b><small>工具调用开始后，会在这里显示真实输入和返回结果。</small></div>;
 const index=events.findIndex(a=>a.id===activity.id);
 return <div className="activityDetail">
   <div className="detailHeader"><div><small>{activity.role==="product"?"Product Agent":activity.role==="runtime"?"Runtime":"Engineer Agent"} · {activity.tool}</small><h2>{activityLabel(activity)}</h2></div><span className={"activityStatus "+activity.status}>{activity.status==="running"?"执行中":activity.status==="failed"?"未通过":"已完成"}</span></div>
   <div className="detailMeta"><Clock3 size={15}/>{duration(activity.durationMs??(activity.status==="running"?Math.max(0,now-Date.parse(activity.startedAt)):undefined))} <span>步骤 {index+1} / {events.length}</span></div>
   <div className="detailSection"><h3>{activity.tool==="reasoning"||activity.tool==="modelStep"?"执行信息":"业务输入"}</h3><Data value={activity.input}/></div>
   <div className="detailSection"><h3>{activity.tool==="modelNote"?"任务说明":activity.tool==="reasoning"||activity.tool==="modelStep"?"运行指标":"工具返回"}</h3><Data value={activity.result}/></div>
   <div className="detailNavigation"><button disabled={index<=0} onClick={()=>select(events[index-1].id)}>上一步</button><button disabled={index<0||index>=events.length-1} onClick={()=>select(events[index+1].id)}>下一步</button><button disabled={index===events.length-1} onClick={()=>select(events.at(-1)!.id)}>回到最新</button></div>
 </div>;
}
