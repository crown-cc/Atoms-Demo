"use client";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, Globe, Monitor, Smartphone, RefreshCw, GalleryVerticalEnd, LoaderCircle, FileCode2, FileText, Presentation, Table2, Share2, Download, Eye, Link2, X, Check, Clock3, Pencil, AlertCircle } from "lucide-react";
import type { Project, Activity, Version } from "@atoms/contracts";
import { SourceView } from "./source-view";
import { Preview } from "./preview";
import { ActivityDetail } from "./activity";
import {artifactFormat,artifactName,artifactDownload} from "./artifact-format";

export type WorkspaceMode = "preview" | "source" | "files" | "activity";
type Publication={slug:string;source?:boolean;version:number;expires_at?:string|null};
type Validity="7"|"30"|"forever";
async function responseJson<T>(response:Response):Promise<T> {
 if(!response.ok) {
  const body=await response.json().catch(()=>null);
  const message=Array.isArray(body?.message)?body.message.join("；"):body?.message;
  throw Error((typeof message==="string"&&message)||("请求失败（HTTP "+response.status+"）"));
 }
 return response.json();
}
function nameOf(v:Version, project:Project){return v.filename || project.title.replace(/[<>:"/\\|?*]/g,"-")+".html";}
function projectType(v:Version){
 return v.files?.some(file=>/\.[jt]sx$/.test(file.path))?"Vite + React":"HTML";
}
function sizeOf(v:Version){return (new Blob([v.html]).size/1024).toFixed(1)+" KB";}
export function ArtifactWorkspace({project,version,selectVersion,running,mode,setMode,activities,activityId,setActivityId,editVersion}:{
 project:Project;version:number;selectVersion:(n:number)=>void;running:boolean;
 mode:WorkspaceMode;setMode:(m:WorkspaceMode)=>void;activities:Activity[];activityId?:string;setActivityId:(id:string | undefined)=>void;editVersion:(index:number)=>void;
}) {
 const artifact=project.versions.at(version), number=version===-1?project.versions.length:version+1;
 const savedDraft=project.failedDraft?.version.files;
 const workspace=running?project.progress?.workspace:savedDraft?.length?{files:savedDraft,writing:undefined,activePath:undefined}:undefined;
 const draftFiles=workspace?.writing?[...workspace.files.filter(file=>file.path!==workspace.writing?.path),workspace.writing]:workspace?.files;
 const format=artifact?artifactFormat(artifact,project):"html";
 const [mobile,setMobile]=useState(false),[revision,setRevision]=useState(0);
 const [publication,setPublication]=useState<Publication|null>(null);
 const [validity,setValidity]=useState<Validity>("forever"),[sharing,setSharing]=useState(false),[copied,setCopied]=useState(false),[error,setError]=useState("");
 const [includeSource,setIncludeSource]=useState(false);
 const [shareOpen,setShareOpen]=useState(false);
 const modal=useRef<HTMLDialogElement>(null);
 const share=publication?"/s/"+publication.slug:"";
 const expired=!!publication?.expires_at&&Date.parse(publication.expires_at)<=Date.now();
 const activeActivity=activities.find(a=>a.id===activityId)??activities.at(-1);
 const path="/api/projects/"+project.id+"/versions/"+number;
 useEffect(()=>{
  const controller=new AbortController();
  fetch("/api/projects/"+project.id+"/publication",{cache:"no-store",signal:controller.signal})
   .then(r=>responseJson<{publication:Publication|null}>(r)).then(result=>{if(!controller.signal.aborted)setPublication(result.publication)})
   .catch(e=>{if(!controller.signal.aborted)setError(String(e.message||e))});
  return ()=>controller.abort();
 },[project.id]);
 useEffect(()=>{if(shareOpen&&!modal.current?.open)modal.current?.showModal();else if(!shareOpen&&modal.current?.open)modal.current.close()},[shareOpen]);
 function openShare(){setCopied(false);setIncludeSource(!!publication?.source&&publication.version===number&&!expired);setError("");setCopied(false);setShareOpen(true);}
 async function copy(link:string){try{await navigator.clipboard.writeText(new URL(link,location.origin).href);setCopied(true)}catch{setError("无法自动复制，请手动复制链接")}}
 async function publish(){
  setSharing(true);setError("");setCopied(false);
  try {
   const result=await responseJson<Publication>(await fetch("/api/projects/"+project.id+"/publication",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({version:number,validity,source:!!artifact?.files?.length&&includeSource})}));
   setPublication(result);await copy("/s/"+result.slug);
  }catch(e){setError(e instanceof Error?e.message:"发布失败")}finally{setSharing(false)}
 }
 async function unpublish(){
  setSharing(true);setError("");
  try{await responseJson(await fetch("/api/projects/"+project.id+"/unpublish",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}));setPublication(null);setIncludeSource(false);setCopied(false)}
  catch(e){setError(e instanceof Error?e.message:"取消发布失败")}finally{setSharing(false)}
 }
 function openVersion(i:number){selectVersion(i===project.versions.length-1?-1:i);setMode("preview")}
 return <div className="work artifactWorkspace">
  <nav className="workspaceNav">
   <button className={"workTab "+(mode==="preview"?"current":"")} onClick={()=>setMode("preview")}><Eye size={16}/>预览</button>
   <button className={"workTab "+(mode==="activity"?"current":"")} onClick={()=>setMode("activity")}><Clock3 size={16}/>执行详情</button>
   <button className={"workTab "+(mode==="files"?"current":"")} onClick={()=>setMode("files")}><FileText size={16}/>文件</button>
   {(artifact?.files||!!draftFiles?.length)&&<button className={"workTab "+(mode==="source"?"current":"")} onClick={()=>setMode("source")}><FileCode2 size={16}/>源码</button>}
   <div className="workspaceSpacer"/>
   {artifact&&<button className="actionButton primaryAction" onClick={openShare}><Share2 size={16}/>{publication&&!expired?"分享":"发布分享"}</button>}
  </nav>
  {artifact&&mode==="preview"&&<div className="workspaceToolbar">
   <div className="artifactTitle"><Globe size={17}/><span>{artifactName(artifact,project)}</span></div>
   <select aria-label="选择作品版本" value={version} onChange={e=>selectVersion(+e.target.value)}>
    {project.versions.map((_,i)=><option key={i} value={i===project.versions.length-1?-1:i}>v{i+1}{i===project.versions.length-1?" · 当前":""}</option>)}
   </select>
   <div className="workspaceSpacer"/>
   <div className="deviceSwitch">
    <button className="iconButton" aria-label="桌面预览" title="桌面预览" aria-pressed={!mobile} onClick={()=>setMobile(false)}><Monitor size={17}/></button>
    <button className="iconButton" aria-label="手机预览" title="手机预览" aria-pressed={mobile} onClick={()=>setMobile(true)}><Smartphone size={17}/></button>
   </div>
   <button className="iconButton" aria-label="刷新预览" title="刷新预览" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/></button>
   {artifact.files&&<a className="actionButton primaryAction" href={path+"/project.zip"} download><Download size={16}/>下载工程 ZIP</a>}
   <a className="iconButton" href={path+"/index.html"} title="下载 HTML" aria-label="下载 HTML" download><Download size={16}/></a>
   {format==="docx"&&<a className="iconButton" href={path+"/document.md"} title="下载 Markdown" aria-label="下载 Markdown" download><FileCode2 size={16}/></a>}
   {format!=="html"&&<a className="iconButton" href={path+artifactDownload(format)} title={"下载 "+format.toUpperCase()} aria-label={"下载 "+format.toUpperCase()} download>{format==="pptx"?<Presentation size={16}/>:<FileText size={16}/>}</a>}
   {publication&&!expired&&<a className="iconButton" href={share} target="_blank" rel="noreferrer" title="打开已发布应用" aria-label="打开已发布应用"><ExternalLink size={16}/></a>}
  </div>}
  {error&&!shareOpen&&<div className="inlineError" role="alert"><AlertCircle size={16}/><span>{error}</span><button className="iconButton" aria-label="关闭错误" onClick={()=>setError("")}><X size={16}/></button></div>}
  {running&&artifact&&mode==="preview"&&<div className="workspaceNotice"><LoaderCircle size={14} className="spin"/>正在构建新版本，保留当前作品</div>}
  {mode==="activity"&&<ActivityDetail activity={activeActivity} events={activities} select={setActivityId}/>}
  {mode==="preview"&&!artifact&&<div className="workspaceEmpty"><GalleryVerticalEnd size={38}/><b>{project.question?"等待补充需求":running?"正在构建应用":"应用工作区"}</b><small>{project.question?"回答左侧问题后继续构建":"生成并通过预览检查后，作品会显示在这里"}</small>{running&&<button className="actionButton" onClick={()=>setMode("activity")}><Clock3 size={15}/>查看执行详情</button>}</div>}
  {artifact&&<div className={"view previewViewport "+(mobile?"mobileViewport":"")} hidden={mode!=="preview"}><div className="previewCanvas"><Preview key={revision} v={artifact} id={project.id} readonly={version!==-1}/></div></div>}
  {mode==="source"&&!artifact&&!workspace&&<div className="workspaceEmpty">暂无可查看的源码</div>}
  {(mode==="source"||(mode==="files"&&workspace&&running))&&(artifact||workspace)&&<SourceView key={workspace?project.run+(running?"":"-draft"):number} files={draftFiles??artifact?.files} html={artifact?.html??""} activePath={workspace?.writing?.path??workspace?.activePath} writing={workspace?.writing?.path} download={workspace?undefined:path+(artifact?.files?"/project.zip":"/index.html")}/>}
  {mode==="files"&&(!workspace||!running)&&<div className="artifactFiles">
   <div className="filesHeading"><h2>生成文件</h2><small>{project.versions.length} 个版本</small></div>
   {!artifact&&<div className="workspaceEmpty"><FileText size={32}/><b>暂无文件</b><small>应用完成后将在此展示</small></div>}
   {project.versions.map((v,i)=>{
    const base="/api/projects/"+project.id+"/versions/"+(i+1);
    const kind=artifactFormat(v,project);
    return <div className="fileCard" key={i}>
     <div className="fileIcon"><FileCode2 size={24}/></div>
     <div className="fileInfo"><b>{artifactName(v,project)} <span>v{i+1}</span></b><small>{projectType(v)} · {sizeOf(v)}{kind!=="html"?" · 支持 "+kind.toUpperCase()+" 导出":""}{v.createdAt?" · "+new Date(v.createdAt).toLocaleString():""}{i===project.versions.length-1?" · 当前版本":""}</small></div>
     <div className="fileActions">
     <button className="iconButton" title="预览此版本" aria-label="预览此版本" onClick={()=>openVersion(i)}><Eye size={17}/></button>
     <button className="iconButton" title="基于此版本修改" aria-label="基于此版本修改" disabled={running} onClick={()=>editVersion(i===project.versions.length-1?-1:i)}><Pencil size={17}/></button>
     {v.files&&<a className="fileDownload" href={base+"/project.zip"} download title="下载工程 ZIP"><Download size={15}/><span>ZIP · {v.files.length} 源文件</span></a>}
     <a className="fileDownload" href={base+"/index.html"} download title="下载 HTML" aria-label="下载 HTML"><Download size={15}/><span>{v.files?"独立 HTML":"HTML"}</span></a>
     {kind==="docx"&&<a className="fileDownload" href={base+"/document.md"} download title="下载 Markdown" aria-label="下载 Markdown"><FileCode2 size={15}/><span>MD</span></a>}
     {kind!=="html"&&<a className="fileDownload" href={base+artifactDownload(kind)} download title={"下载 "+kind.toUpperCase()} aria-label={"下载 "+kind.toUpperCase()}>{kind==="pptx"?<Presentation size={15}/>:<FileText size={15}/>}<span>{kind.toUpperCase()}</span></a>}
     {v.csv&&<a className="iconButton" href={"data:text/csv;charset=utf-8,%EF%BB%BF"+encodeURIComponent(v.csv)} download={nameOf(v,project).replace(/\.html$/i,".csv")} title="下载 CSV" aria-label="下载 CSV"><Table2 size={17}/></a>}
     </div>
    </div>;
   }).reverse()}
  </div>}
  <dialog ref={modal} className="shareDialog" onCancel={()=>setShareOpen(false)} onClose={()=>setShareOpen(false)}>
   <div className="dialogTitle"><div><h2>分享{artifact?.files?"应用":"作品"}</h2><small>{artifact?artifactName(artifact,project):project.title} · v{number}</small></div><button className="iconButton" aria-label="关闭分享" onClick={()=>setShareOpen(false)}><X size={20}/></button></div>
   {artifact?.files&&<label className="shareSource"><input type="checkbox" checked={includeSource} disabled={sharing} onChange={e=>setIncludeSource(e.target.checked)}/>允许访客查看并下载工程源码</label>}
   <label className="shareLabel">链接有效期</label>
   <div className="validitySwitch">{([{id:"7",label:"7 天"},{id:"30",label:"30 天"},{id:"forever",label:"永久"}] as const).map(item=><button key={item.id} aria-pressed={validity===item.id} onClick={()=>setValidity(item.id)}>{item.label}</button>)}</div>
   <p className="shareNote">持有链接的人可直接运行 v{number}。{includeSource?"原链接的持有人也能查看并下载全部工程源码。":"链接仅提供运行页面。"}对话和其他版本保持私有。后续修改需重新发布才会更新链接内容。</p>
   {publication&&!expired&&<div className="existingLink"><small>已发布版本 v{publication.version} · {publication.source?"含工程源码":"仅运行页面"} · {publication.expires_at?new Date(publication.expires_at).toLocaleDateString()+" 到期":"永久"}</small><input readOnly aria-label="公开链接" value={typeof window==="undefined"?share:new URL(share,location.origin).href} onFocus={e=>e.target.select()}/><div className="linkActions"><button className="actionButton" onClick={()=>copy(share)}>{copied?<Check size={15}/>:<Link2 size={15}/>}复制链接</button><a className="actionButton" href={share} target="_blank" rel="noreferrer"><ExternalLink size={15}/>打开</a><button className="dangerAction" disabled={sharing} onClick={unpublish}>取消发布</button></div></div>}
   {error&&<div className="inlineError" role="alert"><AlertCircle size={16}/>{error}</div>}
   <button className="actionButton primaryAction fullButton" disabled={sharing||!artifact} onClick={publish}>{sharing?<LoaderCircle size={16} className="spin"/>:<Link2 size={16}/>} {sharing?"正在生成链接":publication&&!expired?"更新并复制分享链接":"生成并复制分享链接"}</button>
   {typeof window!=="undefined"&&["localhost","127.0.0.1","::1"].includes(location.hostname)&&<small className="localNote">当前为本地环境。外部访客需要部署后的公开域名，localhost 链接仅能在本机访问。</small>}
  </dialog>
 </div>;
}
