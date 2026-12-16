"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import type { Version } from "@atoms/contracts";
import { Preview } from "../../preview";

export default function SharedApplication() {
  const {slug} = useParams<{slug:string}>();
  const [result,setResult] = useState<{version:number;artifact:Version}>();
  const [error,setError] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/publications/"+encodeURIComponent(slug),{cache:"no-store",signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(setResult).catch(()=>{if(!controller.signal.aborted)setError(true)});
    return ()=>controller.abort();
  },[slug]);
  return <div style={{height:"100dvh",display:"flex",flexDirection:"column",position:"relative",background:"white"}}>
    {result ? <Preview v={result.artifact} id={"public:"+slug} readonly={false}/> : <div className="workspaceEmpty" role="status">{error?"应用不存在或暂时不可访问":"正在加载应用…"}</div>}
  </div>;
}
