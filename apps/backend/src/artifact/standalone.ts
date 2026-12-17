import type { Version } from "@atoms/contracts";
import { parse, parseFragment, serialize, defaultTreeAdapter } from "parse5";

// The downloaded artifact runs locally, independently from the Forma preview bridge.
export function standaloneHtml(v: Version, id: string) {
  const images = JSON.stringify(Object.fromEntries(v.assets.filter(a=>a.image).map(a=>[a.id,a.image]))).replaceAll("<","\\u003c");
  const key = JSON.stringify("forma-export:"+id).replaceAll("<","\\u003c");
  const runtime = `<script>(()=>{const key=${key};let value=null;try{value=JSON.parse(localStorage.getItem(key)||"null")}catch{};window.appState={load:async()=>value,save:x=>{value=x;try{localStorage.setItem(key,JSON.stringify(x))}catch{}}};addEventListener("DOMContentLoaded",()=>{const images=${images};const load=()=>document.querySelectorAll("img[data-asset-id]").forEach(img=>{const src=images[img.dataset.assetId];if(src&&img.getAttribute("src")!==src)img.src=src});load();new MutationObserver(load).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["data-asset-id"]})})})();</script>`;
  // Parse the document before inserting the bridge: do not place script before <html>.
  const doc=parse(v.html);
  const root=doc.childNodes.find(n=>"tagName" in n&&n.tagName==="html");
  if(!root||!("childNodes" in root))throw Error("HTML 缺少根节点");
  const head=root.childNodes.find(n=>"tagName" in n&&n.tagName==="head");
  if(!head||!("tagName" in head))throw Error("HTML 缺少 head");
  const script=parseFragment(runtime).childNodes[0];
  // Keep an explicit charset as the first child, before the bridge.
  const firstScript=head.childNodes.find(n=>"tagName" in n&&n.tagName==="script");
  if(firstScript)defaultTreeAdapter.insertBefore(head,script,firstScript);
  else defaultTreeAdapter.appendChild(head,script);
  return serialize(doc);
}
