import type { Version } from "@atoms/contracts";

// The downloaded artifact runs locally, independently from the Forma preview bridge.
export function standaloneHtml(v: Version, id: string) {
  const images = JSON.stringify(Object.fromEntries(v.assets.filter(a=>a.image).map(a=>[a.id,a.image]))).replaceAll("<","\\u003c");
  const key = JSON.stringify("forma-export:"+id);
  const runtime = `<script>(()=>{const key=${key};let value=null;try{value=JSON.parse(localStorage.getItem(key)||"null")}catch{};window.appState={load:async()=>value,save:x=>{value=x;try{localStorage.setItem(key,JSON.stringify(x))}catch{}}};addEventListener("DOMContentLoaded",()=>{const images=${images};document.querySelectorAll("img[data-asset-id]").forEach(img=>{const src=images[img.dataset.assetId];if(src)img.src=src})})})();</script>`;
  return v.html.replace(/^<!doctype html>/i, match=>match+runtime);
}
