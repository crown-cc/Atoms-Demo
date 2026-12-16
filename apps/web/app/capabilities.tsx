"use client";
import {useEffect,useRef,useState} from "react";
import {Blocks,BookOpen,Wrench,X,RefreshCw} from "lucide-react";
type Item={id:string;name:string;description:string;required?:boolean;category?:string};
type Catalog={tools:Item[];skills:Item[]};
export function Capabilities({open,close}:{open:boolean;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [tab,setTab]=useState<"skills"|"tools">("skills");
 const [data,setData]=useState<Catalog>();
 const [error,setError]=useState(false);
 const [attempt,retry]=useState(0);
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();else if(!open&&dialog.current?.open)dialog.current.close()},[open]);
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();
  setError(false);
  fetch("/api/capabilities",{cache:"no-store",signal:controller.signal}).then(async r=>{
    if(!r.ok)throw Error("请求失败");
    const result:Catalog=await r.json();
    if(!Array.isArray(result.tools)||!Array.isArray(result.skills))throw Error("无效能力目录");
    if(!controller.signal.aborted)setData(result);
  }).catch(()=>{if(!controller.signal.aborted)setError(true)});
  return ()=>controller.abort();
 },[open,attempt]);
 return <dialog ref={dialog} className="shareDialog capabilityDialog" aria-labelledby="capability-title" onCancel={close} onClose={close}>
  <div className="dialogTitle"><div><h2 id="capability-title"><Blocks size={20}/> 平台能力</h2><small>Agent 按任务需要自动选择，不需要手动配置。</small></div><button className="iconButton" aria-label="关闭能力" onClick={close}><X size={20}/></button></div>
  <div className="validitySwitch">
   <button aria-pressed={tab==="skills"} onClick={()=>setTab("skills")}><BookOpen size={15}/> Skills{data?" · "+data.skills.length:""}</button>
   <button aria-pressed={tab==="tools"} onClick={()=>setTab("tools")}><Wrench size={15}/> Tools{data?" · "+data.tools.length:""}</button>
  </div>
  <p className="shareNote">{tab==="skills"?"专业指南与设计知识；基础规范始终生效，其余按需加载。":"Agent 可实际调用的工具；是否可用取决于运行阶段、预算和服务配置。"}</p>
  {error?<div className="inlineError"><span>无法加载能力目录</span><button className="iconButton" aria-label="重试" onClick={()=>retry(n=>n+1)}><RefreshCw size={16}/></button></div>:!data?<p role="status">正在加载…</p>:<div className="capabilityList">
   {data[tab].map(item=><div className="capabilityItem" key={item.id}>
    <div className="capabilityIcon">{tab==="skills"?<BookOpen size={19}/>:<Wrench size={19}/>}</div>
    <div className="capabilityText"><b>{item.name}</b><small>{item.id}</small><p>{item.description}</p></div>
    <span className="capabilityTag">{tab==="skills"?(item.required?"基础":"按需"):"内置"}</span>
   </div>)}
  </div>}
 </dialog>
}
