"use client";
import { useState } from "react";
import { ExternalLink, Globe, Monitor, Smartphone, RefreshCw, GalleryVerticalEnd, LoaderCircle } from "lucide-react";
import type { Project } from "@atoms/contracts";
import { Preview } from "./preview";

export function ArtifactWorkspace({project, version, selectVersion, running}: {
  project: Project; version: number; selectVersion: (n: number) => void; running: boolean;
}) {
  const artifact = project.versions.at(version);
  const number = version === -1 ? project.versions.length : version + 1;
  const [mobile, setMobile] = useState(false);
  const [revision, setRevision] = useState(0);
  const [fileView, setFileView] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [share, setShare] = useState("");
  const [error, setError] = useState("");
  const path = "/api/projects/" + project.id + "/versions/" + number;
  async function publish() {
    setSharing(true); setError("");
    try {
      const response = await fetch("/api/projects/" + project.id + "/publication", {
        method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify({ version: number }),
      });
      if (!response.ok) throw Error("发布失败，请重试");
      const result: { slug: string } = await response.json();
      setShare(new URL("/s/" + result.slug, location.origin).href);
    } catch (e) { setError(e instanceof Error ? e.message : "发布失败"); }
    finally { setSharing(false); }
  }
  return <div className="work artifactWorkspace">
    <nav className="workspaceNav">
      <button className={!fileView ? "on" : ""} onClick={() => setFileView(false)}>预览</button>
      <button className={fileView ? "on" : ""} onClick={() => setFileView(true)}>文件</button>
      <div className="workspaceSpacer"/>
      {artifact && <button className="primary publishButton" disabled={sharing} onClick={publish}><Globe size={15}/>{sharing ? "发布中" : "发布 / 分享"}</button>}
    </nav>
    {artifact && <div className="workspaceToolbar">
      <select aria-label="选择作品版本" value={version} onChange={e=>selectVersion(+e.target.value)}>
        {project.versions.map((_,i)=><option key={i} value={i===project.versions.length-1?-1:i}>版本 {i+1}{i===project.versions.length-1?" · 最新":""}</option>)}
      </select>
      <div className="workspaceSpacer"/>
      <button aria-label="桌面预览" title="桌面预览" aria-pressed={!mobile} onClick={()=>setMobile(false)}><Monitor size={16}/></button>
      <button aria-label="手机预览" title="手机预览" aria-pressed={mobile} onClick={()=>setMobile(true)}><Smartphone size={16}/></button>
      <button aria-label="刷新预览" title="刷新预览" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/></button>
      {share && <a href={share} target="_blank" rel="noopener noreferrer" title="打开已发布应用"><ExternalLink size={16}/></a>}
    </div>}
    {(share || error) && <div className="sharePanel" role="status">
      {error ? <span>{error}</span> : <><small>公开链接 · 已发布所选版本，后续修改不会自动上线</small><div className="row"><input readOnly aria-label="公开链接" value={share} onFocus={e=>e.target.select()}/><button onClick={async()=>{try{await navigator.clipboard.writeText(share)}catch{setError("请手动复制链接")}}}>复制</button><a href={share} target="_blank" rel="noopener noreferrer">打开</a></div></>}
      <button onClick={()=>{setShare("");setError("")}}>关闭</button>
    </div>}
    {running && artifact && <div className="workspaceNotice"><LoaderCircle size={14}/> 正在构建新版本，保留当前可用作品</div>}
    {!artifact ? <div className="workspaceEmpty"><GalleryVerticalEnd size={38}/><b>{project.question ? "等待补充需求" : running ? "正在构建应用" : "应用工作区"}</b><small>{project.question ? "回答左侧问题后继续构建" : "生成并通过预览检查后，作品会显示在这里"}</small></div> : <>
      <div className={"view previewViewport " + (mobile ? "mobileViewport" : "")} hidden={fileView}>
        <div className="previewCanvas"><Preview key={revision} v={artifact} id={project.id} readonly={version !== -1}/></div>
      </div>
      {fileView && <div className="artifactFiles">
        <a href={path+"/index.html"} download>应用 HTML <span>下载</span></a>
        {project.task?.id === "slides" && <a href={path+"/slides.pptx"} download>演示文稿 PPTX <span>下载</span></a>}
        {project.task?.id === "document" && <a href={path+"/document.docx"} download>文档 DOCX <span>下载</span></a>}
        {artifact.csv && <a href={"data:text/csv;charset=utf-8,%EF%BB%BF"+encodeURIComponent(artifact.csv)} download="table.csv">表格 CSV <span>下载</span></a>}
      </div>}
    </>}
  </div>;
}
