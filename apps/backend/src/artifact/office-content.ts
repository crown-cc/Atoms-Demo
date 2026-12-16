import {parse,serialize,type DefaultTreeAdapterMap} from "parse5";
import type {Version} from "@atoms/contracts";
type Element=DefaultTreeAdapterMap["element"];
export type OfficeImage={data:Buffer;uri:string;type:"png"|"jpg";width:number;height:number;alt:string};
export const attribute=(n:Element,key:string)=>n.attrs.find(a=>a.name===key)?.value;
export function hexColor(value:string|undefined){
 const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value?.trim()??"");
 if(!m)return undefined;
 return (m[1].length===3?[...m[1]].map(c=>c+c).join(""):m[1]).toUpperCase();
}
export function declarations(value:string|undefined){
 const styles=new Map<string,string>();
 for(const part of (value??"").split(";")){
  const at=part.indexOf(":");if(at<0)continue;
  styles.set(part.slice(0,at).trim().toLowerCase(),part.slice(at+1).trim());
 }
 return styles;
}
export function fontPoints(value:string|undefined){
 const m=/^(\d+(?:\.\d+)?)(px|pt)$/i.exec(value??"");if(!m)return undefined;
 const pt=Number(m[1])*(m[2].toLowerCase()==="px"?.75:1);
 return pt>=6&&pt<=96?pt:undefined;
}
// Only validated inline raster data. No arbitrary URL fetches, SVG execution, or decompression.
export function embeddedImage(n:Element):OfficeImage|undefined{
 const src=attribute(n,"src")??"";
 const match=/^data:image\/(png|jpeg|jpg);base64,([a-z0-9+/=\s]+)$/i.exec(src);if(!match)return;
 const data=Buffer.from(match[2],"base64");let width=0,height=0;
 const type=match[1].toLowerCase()==="png"?"png":"jpg";
 if(type==="png"){
  if(data.length<33||!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||data.toString("ascii",12,16)!=="IHDR")return;
  width=data.readUInt32BE(16);height=data.readUInt32BE(20);
 }else{
  if(data.length<4||data[0]!==255||data[1]!==216)return;
  for(let pos=2;pos+4<data.length;){
   if(data[pos++]!==255)return;
   while(data[pos]===255)pos++;
   const marker=data[pos++];if(marker===217||marker===218)break;
   if(marker===1||(marker>=208&&marker<=215))continue;
   if(pos+2>data.length)return;
   const len=data.readUInt16BE(pos);if(len<2||pos+len>data.length)return;
   if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&len>=7){
    height=data.readUInt16BE(pos+3);width=data.readUInt16BE(pos+5);break;
   }
   pos+=len;
  }
 }
 if(!width||!height||width>32768||height>32768)return;
 return {data,type,width,height,uri:"data:image/"+(type==="jpg"?"jpeg":"png")+";base64,"+data.toString("base64"),alt:attribute(n,"alt")??""};
}
export function contain(image:{width:number;height:number},w:number,h:number){
 const scale=Math.min(w/image.width,h/image.height);
 return {width:image.width*scale,height:image.height*scale};
}

// Resolve the same immutable embedded assets as the preview. Never fetch arbitrary URLs.
export function officeHtml(v:Version){
 const doc=parse(v.html);
 const assets=new Map(v.assets.filter(a=>a.image?.startsWith("data:image/")).map(a=>[a.id,a.image!]));
 function walk(n:DefaultTreeAdapterMap["node"]){
  if("tagName" in n&&n.tagName==="img"){
   const id=attribute(n,"data-asset-id"),src=id&&assets.get(id);
   if(src){n.attrs=n.attrs.filter(a=>a.name!=="src"&&a.name!=="srcset");n.attrs.push({name:"src",value:src});}
  }
  if("childNodes" in n)n.childNodes.forEach(walk);
 }
 walk(doc);return serialize(doc);
}
