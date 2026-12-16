import type { Version } from "@atoms/contracts";
import { useEffect, useRef, useState } from "react";
import {previewDocument} from "./artifact-runtime";

export function Preview({
  v,
  id,
  check,
  readonly,
}: {
  v: Version;
  id: string;
  check?: (ok: boolean, issue?: string) => void;
  readonly: boolean;
}) {
  const [saved, status] = useState("");
  const [resourceWarning,setResourceWarning]=useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const el = frame.current!,
      key = "forma:" + id,
      nonce = crypto.randomUUID();
    status("");setResourceWarning(false);
    let done = false;
    function finish(ok: boolean, issue?: string) {
      if (done) return;
      done = true;
      check?.(ok, issue);
    }
    function receive(e: MessageEvent) {
      if (e.source !== el.contentWindow || e.data?.nonce !== nonce) return;
      if (e.data.type === "error") finish(false, "script");
      if (e.data.type === "image") setResourceWarning(true);
      if (e.data.type === "ready") finish(true);
      if (
        (e.data.type === "save" || e.data.type === "storage") &&
        !readonly &&
        !check &&
        typeof e.data.value === "string" &&
        e.data.value.length <= 65536
      ) {
        try {
          localStorage.setItem(
            e.data.type === "storage" ? key + ":storage" : key,
            e.data.value,
          );
          status("更改已保存");
        } catch {
          status("本地保存失败");
        }
      }
    }
    window.addEventListener("message", receive);
    const timer = setTimeout(() => finish(false,"timeout"), 10000);
    const stored = (name:string,fallback:string) => { try { const value=localStorage.getItem(name); if(value===null)return fallback; JSON.parse(value);return value; } catch { return fallback; } };
    const doc=previewDocument(v,nonce,stored(key,"null"),stored(key+":storage","[]"));
    const mount = setTimeout(() => {
      el.srcdoc = doc;
    }, 0);
    return () => {
      clearTimeout(mount);
      clearTimeout(timer);
      window.removeEventListener("message", receive);
    };
  }, [v, id, readonly, !!check]);
  return (
    <>
      {saved && !check && <small className="saved">{saved}</small>}
      {resourceWarning && !check && <small className="saved" role="status">部分图片暂不可用，已显示占位提示</small>}
      <iframe
        hidden={!!check}
        aria-hidden={!!check}
        style={check?{display:"block",position:"fixed",left:"-12000px",top:0,width:"1024px",height:"768px",visibility:"hidden",pointerEvents:"none"}:undefined}
        title="作品预览"
        sandbox="allow-scripts allow-forms"
        ref={frame}
      />
    </>
  );
}
