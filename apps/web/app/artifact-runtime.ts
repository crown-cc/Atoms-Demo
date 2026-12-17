import type {Version} from "@atoms/contracts";

function imageOrigins(v:Version) {
 const origins=new Set<string>();
 for(const asset of v.assets){
   if(!asset.image)continue;
   try{const url=new URL(asset.image);if(url.protocol==="https:"||url.protocol==="http:")origins.add(url.origin)}catch{}
 }
 return [...origins].join(" ");
}

/** Build an opaque-origin sandbox document. Never enable allow-same-origin. */
export function previewDocument(v:Version,nonce:string,state:string,storage:string) {
    const script = `(()=>{
let value=JSON.parse(decodeURIComponent("${encodeURIComponent(state)}"))
const send=(type,value)=>parent.postMessage({nonce:"${nonce}",type,value},"*")
const entries=new Map(JSON.parse(decodeURIComponent("${encodeURIComponent(storage)}")))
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
const loaded=new WeakMap()
const failedImage=img=>{
 if(img.dataset.formaImageFailed)return
 img.dataset.formaImageFailed="1"
 img.hidden=true;img.style.display="none"
 const note=document.createElement("span")
 note.textContent=img.alt?img.alt+"（图片暂不可用）":"图片暂不可用"
 img.after(note)
 send("image")
}
function loadPhotos(){
document.querySelectorAll("img[data-asset-id]").forEach(img=>{
 if(loaded.get(img)===img.dataset.assetId)return
 loaded.set(img,img.dataset.assetId)
 img.loading="eager"
 let timer=setTimeout(()=>failedImage(img),8500)
 img.addEventListener("load",()=>{clearTimeout(timer);if(!img.naturalWidth)failedImage(img)},{once:true})
 img.addEventListener("error",()=>{clearTimeout(timer);failedImage(img)},{once:true})
 const src=images[img.dataset.assetId]
 if(src)img.src=src
 else{clearTimeout(timer);failedImage(img)}
})
}
loadPhotos()
new MutationObserver(loadPhotos).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["data-asset-id"]})
// DOM/script startup, not remote image availability, determines artifact readiness.
setTimeout(()=>send("ready"),350)
})
})()`;
    const csp =
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; img-src data: " +
      imageOrigins(v);
    const prefix='<meta http-equiv="Content-Security-Policy" content="'+csp+'"><meta name="referrer" content="no-referrer"><script>'+script+"</script>";
    // Always insert the policy before untrusted markup. Do not search for a head
    // tag in arbitrary HTML: a tag-shaped string in a comment could bypass CSP.
    return '<!doctype html>'+prefix+v.html.replace(/^\s*<!doctype html>/i,"");
}
