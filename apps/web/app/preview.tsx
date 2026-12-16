import type { Version } from "@atoms/contracts";
import { useEffect, useRef, useState } from "react";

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
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const el = frame.current!,
      key = "forma:" + id,
      nonce = crypto.randomUUID();
    status("");
    let done = false;
    function finish(ok: boolean, issue?: string) {
      if (done) return;
      done = true;
      check?.(ok, issue);
    }
    function receive(e: MessageEvent) {
      if (e.source !== el.contentWindow || e.data?.nonce !== nonce) return;
      if (e.data.type === "error") finish(false, "script");
      if (e.data.type === "image") finish(false, "image");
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
    const timer = setTimeout(() => finish(false), 10000);
    const stored = (name:string,fallback:string) => { try { const value=localStorage.getItem(name); if(value===null)return fallback; JSON.parse(value);return value; } catch { return fallback; } };
    const script = `(()=>{
let value=JSON.parse(decodeURIComponent("${encodeURIComponent(stored(key,"null"))}"))
const send=(type,value)=>parent.postMessage({nonce:"${nonce}",type,value},"*")
const entries=new Map(JSON.parse(decodeURIComponent("${encodeURIComponent(stored(key+":storage","[]"))}")))
function persist(){send("storage",JSON.stringify(Array.from(entries)))}
Object.defineProperty(window,"localStorage",{value:{
get length(){return entries.size},key:i=>Array.from(entries.keys())[i]??null,
getItem:name=>entries.get(String(name))??null,
setItem(name,v){entries.set(String(name),String(v));persist()},
removeItem(name){entries.delete(String(name));persist()},
clear(){entries.clear();persist()}
}})
window.appState={load:async()=>value,save:x=>{value=x;send("save",JSON.stringify(x))}}
// srcdoc inherits the host base URL. Keep ordinary fragment navigation inside this document.
addEventListener("click",event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;
  if(!anchor||anchor.hasAttribute("download"))return;
  const target=anchor.getAttribute("target");
  if(target&&target.toLowerCase()!=="_self")return;
  const href=anchor.getAttribute("href")?.trim();
  if(!href||!href.startsWith("#"))return;
  event.preventDefault();
  let id;
  try{id=decodeURIComponent(href.slice(1))}catch{return}
  const element=document.getElementById(id)||Array.from(document.getElementsByName(id)).find(n=>n.tagName==="A");
  if(element)element.scrollIntoView({block:"start",inline:"nearest"});
  else if(!id||id.toLowerCase()==="top")window.scrollTo({top:0,left:0});
});
addEventListener("error",()=>send("error"))
addEventListener("unhandledrejection",()=>send("error"))
addEventListener("DOMContentLoaded",()=>{const images=${JSON.stringify(Object.fromEntries(v.assets.filter((a) => a.image).map((a) => [a.id, a.image]))).replaceAll("<", "\\u003c")};
const photos=Array.from(document.querySelectorAll("img[data-asset-id]"))
const loads=photos.map(img=>new Promise(resolve=>{
  img.loading="eager"
  img.onload=()=>resolve(img.naturalWidth>0)
  img.onerror=()=>{
    img.hidden=true;img.style.display="none"
    const note=document.createElement("span")
    note.textContent=img.alt||"图片暂不可用"
    img.after(note)
    resolve(false)
  }
  const src=images[img.dataset.assetId]
  if(src)img.src=src
  else img.onerror()
}))
if(photos.length)setTimeout(()=>send("image"),8500)
Promise.all(loads).then(results=>setTimeout(()=>send(results.every(Boolean)?"ready":"image"),350))
})
})()`;
    const csp =
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; img-src data: " +
      v.assets
        .filter((a) => a.image)
        .map((a) => new URL(a.image!).origin)
        .join(" ");
    const doc =
      '<!doctype html><meta http-equiv="Content-Security-Policy" content="' +
      csp +
      '"><meta name="referrer" content="no-referrer"><script>' +
      script +
      "</script>" +
      v.html.replace(/^<!doctype html>/i, "");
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
      {saved && <small className="saved">{saved}</small>}
      <iframe
        hidden={!!check}
        title="作品预览"
        sandbox="allow-scripts"
        ref={frame}
      />
    </>
  );
}
