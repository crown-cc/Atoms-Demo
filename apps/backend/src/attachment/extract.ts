import JSZip from "jszip";
import {db} from "../db.js";
import {attachmentBytes,extension,getAttachment} from "./storage.js";

function decodeXml(s:string){
 return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,v:string)=>{
  const entities:Record<string,string>={amp:"&",lt:"<",gt:">",quot:'"',apos:"'"};
  if(v[0]!=="#")return entities[v]??"";
  const cp=v[1]?.toLowerCase()==="x"?parseInt(v.slice(2),16):Number(v.slice(1));
  return Number.isInteger(cp)&&cp>=0&&cp<=0x10ffff?String.fromCodePoint(cp):"";
 });
}
function xmlText(xml:string,tag:string){return [...xml.matchAll(new RegExp("<"+tag+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+tag+">","g"))].map(m=>decodeXml(m[1].replace(/<[^>]*>/g,""))).join("");}
async function zipText(zip:JSZip,name:string,quota:{left:number}){
 const item=zip.file(name);if(!item)return "";
 // JSZip returns a legacy readable stream; its internal stream helper supports bounded consumption.
 const stream=item.internalStream("nodebuffer");const chunks:Buffer[]=[];
 return new Promise<string>((resolve,reject)=>{
  let done=false;
  stream.on("data",(chunk:Uint8Array)=>{
   if(done)return;
   const part=Buffer.from(chunk);quota.left-=part.length;
   if(quota.left<0){done=true;stream.pause();reject(Error("Office 文件解压资源超出配额"));return;}
   chunks.push(part);
  }).on("error",(error:Error)=>{if(!done){done=true;reject(error);}})
    .on("end",()=>{if(!done){done=true;resolve(Buffer.concat(chunks).toString("utf8"));}});
  stream.resume();
 });
}
export async function localExtract(name:string,bytes:Buffer):Promise<string|undefined>{
 const ext=extension(name);
 if(["txt","md","csv","tsv","json","log"].includes(ext)){
  if(bytes[0]===255&&bytes[1]===254)return new TextDecoder("utf-16le").decode(bytes);
  if(bytes[0]===254&&bytes[1]===255)return new TextDecoder("utf-16be").decode(bytes);
  try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return new TextDecoder("gb18030",{fatal:true}).decode(bytes);}
 }
 if(!["docx","pptx","xlsx"].includes(ext))return undefined;
 const zip=await JSZip.loadAsync(bytes),quota={left:128*1024*1024};
 if(ext==="docx"){
  const xml=await zipText(zip,"word/document.xml",quota);if(!xml)throw Error("无效 Word 文件");
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(m=>xmlText(m[0],"w:t")).filter(Boolean).join("\n");
 }
 const ordered=(pattern:RegExp)=>Object.keys(zip.files).filter(k=>pattern.test(k)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 if(ext==="pptx"){
  const names=ordered(/^ppt\/slides\/slide\d+\.xml$/);if(!names.length)throw Error("无效 PowerPoint 文件");
  const sections=[];for(const [i,n] of names.entries()){const xml=await zipText(zip,n,quota);sections.push("## 第 "+(i+1)+" 页\n"+[...xml.matchAll(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g)].map(m=>xmlText(m[0],"a:t")).filter(Boolean).join("\n"));}
  return sections.join("\n\n");
 }
 const shared=await zipText(zip,"xl/sharedStrings.xml",quota);
 const strings=[...shared.matchAll(/<si(?:\s[^>]*)?>[\s\S]*?<\/si>/g)].map(m=>xmlText(m[0],"t"));
 const names=ordered(/^xl\/worksheets\/sheet\d+\.xml$/);if(!names.length)throw Error("无效 Excel 文件");
 const sections=[];
 for(const [i,n] of names.entries()){
  const xml=await zipText(zip,n,quota);const rows=[];
  for(const row of xml.matchAll(/<row(?:\s[^>]*)?>[\s\S]*?<\/row>/g)){
   const cells=[];for(const cell of row[0].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)){
    const t=cell[1].match(/\bt="([^"]+)"/)?.[1],address=cell[1].match(/\br="([^"]+)"/)?.[1]??"";
    const value=xmlText(cell[2],"v");const content=t==="s"?strings[Number(value)]??"":t==="inlineStr"?xmlText(cell[2],"t"):value;
    if(content)cells.push(address+"="+content);
   }
   if(cells.length)rows.push(cells.join("\t"));
  }
  sections.push("## 工作表 "+(i+1)+"\n"+rows.join("\n"));
 }
 return sections.join("\n\n");
}
export async function recognize(name:string,mime:string,bytes:Buffer,signal?:AbortSignal){
 const explicit=process.env.DEEPSEEK_OCR_URL;
 const base=process.env.DEEPSEEK_BASE_URL;
 if(process.env.ATTACHMENT_OCR_ENABLED==="false"||(!explicit&&base&&!/^https:\/\/api\.deepseek\.com(?:\/|$)/.test(base))||!process.env.DEEPSEEK_API_KEY)throw Error("此附件需要 OCR，请配置 DEEPSEEK_OCR_URL 和模型服务密钥");
 const url=explicit||"https://api.deepseek.com/v1/tools/ocr";
 if(!url.startsWith("https://"))throw Error("OCR 服务需使用 HTTPS");
 const form=new FormData();form.append("purpose","text_recognition");form.append("file",new Blob([new Uint8Array(bytes)],{type:mime}),name);
 const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+process.env.DEEPSEEK_API_KEY},body:form,redirect:"error",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(185000)]):AbortSignal.timeout(185000)});
 const result=await r.json();
 if(!r.ok||result.error||!Array.isArray(result.pages))throw Error("OCR 解析失败（HTTP "+r.status+"）");
 return result.pages.map((page:any,i:number)=>"## 第 "+(Number(page.index??i)+1)+" 页"+(page.finish_reason==="length"?"（识别不完整）":"")+"\n"+String(page.text??"")).join("\n\n");
}
const pending=new Map<string,Promise<string>>();
export async function extractedText(projectId:string,id:string,signal?:AbortSignal){
 const row=await getAttachment(projectId,id);if(!row)throw Error("附件不存在");
 if(row.extracted!==null)return row.extracted;
 const key=projectId+":"+id;
 if(!pending.has(key)){
  const job=(async()=>{
   const bytes=await attachmentBytes(row,signal);
   let text=await localExtract(row.name,bytes);
   if(text===undefined||(!text.trim()&&/\.(docx|pptx)$/i.test(row.name)))text=await recognize(row.name,row.mime,bytes,signal);
   const clean=(text??"").replaceAll("\u0000","");
   await db.query("UPDATE atoms_attachments SET extracted=$1 WHERE project_id=$2 AND id=$3",[clean,projectId,id]);
   return clean;
  })();pending.set(key,job);void job.finally(()=>pending.delete(key)).catch(()=>{});
 }
 return pending.get(key)!;
}
