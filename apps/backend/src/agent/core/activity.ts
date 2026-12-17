import {randomUUID} from "node:crypto";
import type { Activity } from "@atoms/contracts";

export type ReasoningPreviewSink = (id: string, text: string) => void;
export type ActivitySink = (event: Activity) => void;
type Chunk = {type:string;id?:string;toolCallId?:string;toolName?:string;input?:unknown;output?:unknown;error?:unknown;finishReason?:unknown;usage?:unknown;text?:unknown;delta?:unknown};

// Trace public business data only. Never forward raw prompts, HTML, reasoning,
// model errors or arbitrary tool payloads to the browser.
function safeText(value:unknown, length=500) { return typeof value==="string" ? value.slice(0,length):undefined; }
function data(value:unknown):Record<string,unknown> { return value && typeof value==="object" ? value as Record<string,unknown> : {}; }
function publicInput(tool:string,value:unknown) {
 const v=data(value);
 if(tool==="searchWeb"||tool==="searchImages") return {query:safeText(v.query,160),...(Array.isArray(v.additionalQueries)?{additionalQueries:v.additionalQueries.slice(0,20).map(q=>safeText(q,160))}:{})};
 if(tool==="loadSkill"||tool==="getIcons")return {names:Array.isArray(v.names)?v.names.slice(0,12).map(n=>safeText(n,80)):[]};
 if(tool==="getCurrentTime")return {timeZone:safeText(v.timeZone,80)??"UTC"};
 if(tool==="readAttachment")return {id:safeText(v.id,80),offset:v.offset,length:v.length};
 if(tool==="askUser") return {question:safeText(v.question),fields:Array.isArray(v.fields)?v.fields.slice(0,3):[]};
 if(tool==="submitPlan") return {goal:safeText(v.goal),features:v.features,design:safeText(v.design),acceptance:v.acceptance};
 if(tool==="generateSlides")return {summary:safeText(v.summary),theme:safeText(data(v.deck).theme,80),slides:Array.isArray(data(v.deck).slides)?(data(v.deck).slides as unknown[]).length:undefined};
 if(tool==="generateHtml"||tool==="patchHtml") return {summary:safeText(v.summary),...(Array.isArray(v.edits)?{edits:v.edits.length}:{}),...(typeof v.html==="string"?{htmlBytes:Buffer.byteLength(v.html)}:{})};
 return undefined;
}
function publicResult(tool:string,value:unknown) {
 if((tool==="searchWeb"||tool==="searchImages") && Array.isArray(value)) return value.slice(0,10).map(item=>{
  const v=data(item);return {id:safeText(v.id,32),title:safeText(v.title),summary:safeText(v.summary),url:safeText(v.url,2048),image:safeText(v.image,2048)};
 });
 if(tool==="readAttachment"){const v=data(value);return {id:safeText(v.id,80),name:safeText(v.name,180),offset:v.offset,nextOffset:v.nextOffset,totalLength:v.totalLength,error:safeText(v.error)};}
 if(tool==="loadSkill")return {loaded:(Array.isArray(data(value).skills)?data(value).skills as unknown[]:[]).map(s=>safeText(data(s).id,80))};
 if(tool==="getIcons")return {icons:(Array.isArray(data(value).icons)?data(value).icons as unknown[]:[]).map(s=>safeText(data(s).name,80))};
 if(tool==="getCurrentTime"){const v=data(value);return {iso:safeText(v.iso),timeZone:safeText(v.timeZone),date:safeText(v.date),time:safeText(v.time)};}
 return safeText(value,800);
}
export function activityTracker(role:Activity["role"],sink?:ActivitySink,now=()=>Date.now(),runId:string=randomUUID(),preview?:ReasoningPreviewSink) {
 const prefix=runId+":"+role+":";
 const calls=new Map<string,Activity>();
 // SDK start-step arrives with the first stream chunk. Keep request and
 // execution clocks separate from streamed tool argument assembly.
 const starts:number[]=[];
 const execution=new Map<string,{start:number;end?:number}>();
 type ToolEvent={toolCall:{toolCallId:string}};
 const timing={
   onStepStart(){starts.push(now());},
   onToolExecutionStart({toolCall}:ToolEvent){execution.set(toolCall.toolCallId,{start:now()});},
   onToolExecutionEnd({toolCall}:ToolEvent){
     const clock=execution.get(toolCall.toolCallId);
     if(clock)clock.end=now();
   },
 };
 function emit(a:Activity){calls.set(a.id,a);sink?.({...a});}
 let round=0, roundKey:string|undefined;
 let reasoningKey:string|undefined, firstOutput:number|undefined, lastTick=0, deltas=0;
 let noteKey:string|undefined,note="",noteCount=0,noteTick=0;
 function finishNote(){if(!noteKey)return;const a=calls.get(noteKey);if(a?.status==="running")emit({...a,status:"completed",durationMs:Math.max(0,now()-Date.parse(a.startedAt)),result:note});noteKey=undefined;note="";}
 let previewBuffer="", previewTick=0;
 function flushPreview(){
   if(reasoningKey && previewBuffer)preview?.(reasoningKey,previewBuffer);
   previewBuffer="";
 }
 function finishReasoning(){if(!reasoningKey)return;flushPreview();previewTick=0;const a=calls.get(reasoningKey);if(a?.status==="running")emit({...a,status:"completed",durationMs:Math.max(0,now()-Date.parse(a.startedAt)),summary:"模型推理阶段结束"});reasoningKey=undefined;}
 function consume(part:Chunk) {
  if(part.type==="start-step") {
    roundKey=prefix+"step:"+(++round);firstOutput=undefined;deltas=0;lastTick=0;
    emit({id:roundKey,role,tool:"modelStep",status:"running",startedAt:new Date(starts.shift()??now()).toISOString(),input:{round}});
    return;
  }
  if(roundKey&&["reasoning-start","reasoning-delta","text-start","text-delta","tool-input-start","tool-call"].includes(part.type)){
    const a=calls.get(roundKey);
    if(firstOutput===undefined){firstOutput=now();if(a)emit({...a,summary:"模型已开始输出",result:{firstOutputMs:Math.max(0,firstOutput-Date.parse(a.startedAt))}});}
  }
  if(roundKey&&(part.type==="reasoning-start"||part.type==="reasoning-delta")){
    if(!reasoningKey){reasoningKey=roundKey+":reasoning";emit({id:reasoningKey,role,tool:"reasoning",status:"running",startedAt:new Date(now()).toISOString(),summary:"模型正在推理"});lastTick=now();}
    if(part.type==="reasoning-delta"){
      const text=typeof part.text==="string"?part.text:typeof part.delta==="string"?part.delta:"";
      if(preview && text){
        previewBuffer+=text;
        if(now()-previewTick>=250){flushPreview();previewTick=now();}
      }
      deltas++;if(now()-lastTick>=1500){const a=calls.get(reasoningKey)!;emit({...a,result:{receivedChunks:deltas},summary:"正在接收推理输出"});lastTick=now();}}
    return;
  }
  if(part.type==="reasoning-end"){finishReasoning();return;}
  // Only the model\u2019s public text channel may supply a user-facing execution note.
  // Never use reasoning-delta or tool argument deltas as text.
  if(roundKey&&part.type==="text-delta"){
    finishReasoning();
    const text=typeof part.text==="string"?part.text:typeof part.delta==="string"?part.delta:"";
    if(!text)return;
    if(!noteKey){noteKey=roundKey+":note:"+(++noteCount);note="";noteTick=0;emit({id:noteKey,role,tool:"modelNote",status:"running",startedAt:new Date(now()).toISOString()});}
    note=(note+text).slice(0,800);
    if(now()-noteTick>=500){const a=calls.get(noteKey)!;emit({...a,result:note});noteTick=now();}
    return;
  }
  if(part.type==="text-end"){finishNote();return;}
  if(part.type==="tool-input-start"||part.type==="tool-call")finishNote();
  if(part.type==="tool-input-start"||part.type==="text-start"||part.type==="tool-call")finishReasoning();
  if(part.type==="finish-step"&&roundKey){
    finishReasoning();finishNote();
    const a=calls.get(roundKey);const usage=data(part.usage);
    if(a)emit({...a,status:part.finishReason==="length"||part.finishReason==="error"?"failed":"completed",durationMs:Math.max(0,now()-Date.parse(a.startedAt)),result:{...(firstOutput===undefined?{}:{firstOutputMs:Math.max(0,firstOutput-Date.parse(a.startedAt))}),finishReason:safeText(part.finishReason,80),inputTokens:typeof usage.inputTokens==="number"?usage.inputTokens:undefined,outputTokens:typeof usage.outputTokens==="number"?usage.outputTokens:undefined},summary:"模型回合 "+round});
    roundKey=undefined;return;
  }
  const id=part.toolCallId??part.id;
  if(!id || !part.toolName && !calls.has(prefix+id))return;
  const key=prefix+id;
  const previous=calls.get(key);
  if(part.type==="tool-input-delta"&&previous?.status==="running"&&now()-lastTick>=1500){emit({...previous,summary:previous.tool==="generateHtml"?"正在接收应用文件":"正在接收工具参数"});lastTick=now();return;}
  if(part.type==="tool-input-start"||part.type==="tool-call") {
   emit({...previous,id:key,role,tool:part.toolName??previous!.tool,status:"running",startedAt:previous?.startedAt??new Date(now()).toISOString(),...(part.type==="tool-call"?{input:publicInput(part.toolName??previous!.tool,part.input)}:{})});
  }
  if(part.type==="tool-result"||part.type==="tool-error") {
   const tool=part.toolName??previous!.tool;
   const clock=execution.get(id);
   const startedAt=clock?new Date(clock.start).toISOString():previous?.startedAt??new Date(now()).toISOString();
   const result=part.type==="tool-error" ? "工具未能完成，执行将根据已有结果继续或结束。" : publicResult(tool,part.output);
   const failed=part.type==="tool-error" || (typeof result==="string" && /检索失败|搜索未配置|请保留原有内容并修正|补丁定位不唯一|补丁失败/.test(result));
   emit({id:key,role,tool,input:previous?.input,status:failed?"failed":"completed",startedAt,durationMs:Math.max(0,(clock?.end??now())-Date.parse(startedAt)),result,summary:failed?"工具执行未通过":Array.isArray(result)?("返回 "+result.length+" 条结果"):undefined});
  }
 }
 function finish(){flushPreview();for(const a of calls.values())if(a.status==="running")emit({...a,status:"failed",durationMs:Math.max(0,now()-Date.parse(a.startedAt)),summary:"执行中断"});}
 return {consume,finish,timing};
}

export async function trackPhase<T>(role:Activity["role"],tool:string,runId:string|undefined,sink:ActivitySink|undefined,fn:()=>Promise<T>) {
 const start=Date.now();
 const event:Activity={id:(runId??randomUUID())+":"+role+":"+tool,role,tool,status:"running",startedAt:new Date(start).toISOString()};
 sink?.(event);
 try { const result=await fn();sink?.({...event,status:"completed",durationMs:Date.now()-start});return result; }
 catch(e){sink?.({...event,status:"failed",durationMs:Date.now()-start,summary:"执行中断"});throw e;}
}
