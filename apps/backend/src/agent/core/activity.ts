import {randomUUID} from "node:crypto";
import type { Activity } from "@atoms/contracts";

export type ActivitySink = (event: Activity) => void;
type Chunk = {type:string;id?:string;toolCallId?:string;toolName?:string;input?:unknown;output?:unknown;error?:unknown;finishReason?:unknown;usage?:unknown};

// Trace public business data only. Never forward raw prompts, HTML, reasoning,
// model errors or arbitrary tool payloads to the browser.
function safeText(value:unknown, length=500) { return typeof value==="string" ? value.slice(0,length):undefined; }
function data(value:unknown):Record<string,unknown> { return value && typeof value==="object" ? value as Record<string,unknown> : {}; }
function publicInput(tool:string,value:unknown) {
 const v=data(value);
 if(tool==="searchWeb"||tool==="searchImages") return {query:safeText(v.query,160),...(Array.isArray(v.additionalQueries)?{additionalQueries:v.additionalQueries.slice(0,20).map(q=>safeText(q,160))}:{})};
 if(tool==="loadSkill"||tool==="getIcons")return {names:Array.isArray(v.names)?v.names.slice(0,12).map(n=>safeText(n,80)):[]};
 if(tool==="getCurrentTime")return {timeZone:safeText(v.timeZone,80)??"UTC"};
 if(tool==="askUser") return {question:safeText(v.question),fields:Array.isArray(v.fields)?v.fields.slice(0,3):[]};
 if(tool==="submitPlan") return {goal:safeText(v.goal),features:v.features,design:safeText(v.design),acceptance:v.acceptance};
 if(tool==="generateHtml"||tool==="patchHtml") return {summary:safeText(v.summary),...(Array.isArray(v.edits)?{edits:v.edits.length}:{}),...(typeof v.html==="string"?{htmlBytes:Buffer.byteLength(v.html)}:{})};
 return undefined;
}
function publicResult(tool:string,value:unknown) {
 if((tool==="searchWeb"||tool==="searchImages") && Array.isArray(value)) return value.slice(0,10).map(item=>{
  const v=data(item);return {id:safeText(v.id,32),title:safeText(v.title),summary:safeText(v.summary),url:safeText(v.url,2048),image:safeText(v.image,2048)};
 });
 if(tool==="loadSkill")return {loaded:(Array.isArray(data(value).skills)?data(value).skills as unknown[]:[]).map(s=>safeText(data(s).id,80))};
 if(tool==="getIcons")return {icons:(Array.isArray(data(value).icons)?data(value).icons as unknown[]:[]).map(s=>safeText(data(s).name,80))};
 if(tool==="getCurrentTime"){const v=data(value);return {iso:safeText(v.iso),timeZone:safeText(v.timeZone),date:safeText(v.date),time:safeText(v.time)};}
 return safeText(value,800);
}
export function activityTracker(role:Activity["role"],sink?:ActivitySink,now=()=>Date.now(),runId:string=randomUUID()) {
 const prefix=runId+":"+role+":";
 const calls=new Map<string,Activity>();
 function emit(a:Activity){calls.set(a.id,a);sink?.({...a});}
 let round=0, roundKey:string|undefined;
 function consume(part:Chunk) {
  if(part.type==="start-step") {
    roundKey=prefix+"step:"+(++round);
    emit({id:roundKey,role,tool:"modelStep",status:"running",startedAt:new Date(now()).toISOString(),input:{round}});
    return;
  }
  if(part.type==="finish-step"&&roundKey){
    const a=calls.get(roundKey);const usage=data(part.usage);
    if(a)emit({...a,status:part.finishReason==="length"||part.finishReason==="error"?"failed":"completed",durationMs:Math.max(0,now()-Date.parse(a.startedAt)),result:{finishReason:safeText(part.finishReason,80),inputTokens:typeof usage.inputTokens==="number"?usage.inputTokens:undefined,outputTokens:typeof usage.outputTokens==="number"?usage.outputTokens:undefined},summary:"模型回合 "+round});
    roundKey=undefined;return;
  }
  const id=part.toolCallId??part.id;
  if(!id || !part.toolName && !calls.has(prefix+id))return;
  const key=prefix+id;
  const previous=calls.get(key);
  if(part.type==="tool-input-start"||part.type==="tool-call") {
   emit({...previous,id:key,role,tool:part.toolName??previous!.tool,status:"running",startedAt:previous?.startedAt??new Date(now()).toISOString(),...(part.type==="tool-call"?{input:publicInput(part.toolName??previous!.tool,part.input)}:{})});
  }
  if(part.type==="tool-result"||part.type==="tool-error") {
   const tool=part.toolName??previous!.tool;
   const startedAt=previous?.startedAt??new Date(now()).toISOString();
   const result=publicResult(tool,part.output);
   const failed=part.type==="tool-error" || (typeof result==="string" && /检索失败|搜索未配置|请保留原有内容并修正|补丁定位不唯一|补丁失败/.test(result));
   emit({id:key,role,tool,input:previous?.input,status:failed?"failed":"completed",startedAt,durationMs:Math.max(0,now()-Date.parse(startedAt)),result,summary:failed?"工具执行未通过":Array.isArray(result)?("返回 "+result.length+" 条结果"):undefined});
  }
 }
 function finish(){for(const a of calls.values())if(a.status==="running")emit({...a,status:"failed",durationMs:Math.max(0,now()-Date.parse(a.startedAt)),summary:"执行中断"});}
 return {consume,finish};
}

export async function trackPhase<T>(role:Activity["role"],tool:string,runId:string|undefined,sink:ActivitySink|undefined,fn:()=>Promise<T>) {
 const start=Date.now();
 const event:Activity={id:(runId??randomUUID())+":"+role+":"+tool,role,tool,status:"running",startedAt:new Date(start).toISOString()};
 sink?.(event);
 try { const result=await fn();sink?.({...event,status:"completed",durationMs:Date.now()-start});return result; }
 catch(e){sink?.({...event,status:"failed",durationMs:Date.now()-start,summary:"执行中断"});throw e;}
}
