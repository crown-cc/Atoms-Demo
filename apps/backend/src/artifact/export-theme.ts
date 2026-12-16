import {parse,type DefaultTreeAdapterMap} from "parse5";
type Node=DefaultTreeAdapterMap["node"];
const defaults={background:"FFFFFF",foreground:"202124",accent:"315D87"};
function color(value:string|undefined) {
 const m=/^#?([0-9a-f]{6})$/i.exec(value?.trim()??"");
 return m?.[1].toUpperCase();
}
function luminance(hex:string){
 const v=hex.match(/../g)!.map(s=>parseInt(s,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
 return v[0]*.2126+v[1]*.7152+v[2]*.0722;
}
function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
export function exportTheme(html:string){
 const values=new Map<string,string>();
 function walk(n:Node){
  if("tagName" in n&&n.tagName==="meta"){
   const name=n.attrs.find(a=>a.name==="name")?.value;
   const value=n.attrs.find(a=>a.name==="content")?.value;
   if(name&&value&&name.startsWith("forma:theme-")&&!values.has(name))values.set(name,value);
  }
  if("childNodes" in n)n.childNodes.forEach(walk);
 }
 walk(parse(html));
 const background=color(values.get("forma:theme-background"))??defaults.background;
 let foreground=color(values.get("forma:theme-foreground"))??defaults.foreground;
 if(contrast(background,foreground)<4.5)foreground=contrast(background,"000000")>=4.5?"000000":"FFFFFF";
 let accent=color(values.get("forma:theme-accent"))??defaults.accent;
 if(contrast(background,accent)<4.5)accent=foreground;
 return {background,foreground,accent};
}
