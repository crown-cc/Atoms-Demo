import { parse } from "parse5";
import type { Version } from "@atoms/contracts";
export function artifactFilename(html:string,fallback:string) {
 const doc=parse(html);
 function title(n:any):string|undefined {
  if(n.tagName==="title")return (n.childNodes??[]).map((c:any)=>c.value??"").join("");
  for(const c of n.childNodes??[]){const value=title(c);if(value?.trim())return value;}
 }
 const name=(title(doc)||fallback||"application").normalize("NFKC").replace(/[<>:"/\\|?*\u0000-\u001f]/g,"-").replace(/\s+/g," ").trim().replace(/^[. ]+|[. ]+$/g,"").slice(0,80)||"application";
 return name.replace(/\.html?$/i,"")+".html";
}
export function filenameFor(v:Version,title:string,extension:string) {
 const name=(v.filename||artifactFilename(v.html,title)).replace(/\.html?$/i,"");
 return name+"."+extension;
}
export function attachment(filename:string) {
 return "attachment; filename=\"download."+filename.split(".").at(-1)+"\"; filename*=UTF-8''"+encodeURIComponent(filename).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
}
