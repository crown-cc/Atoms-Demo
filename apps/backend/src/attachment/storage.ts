import { randomUUID } from "node:crypto";
import { mkdir,readFile,rename,rm } from "node:fs/promises";
import { createReadStream,createWriteStream } from "node:fs";
import { resolve,dirname } from "node:path";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import type {Request} from "express";
import {BadRequestException,PayloadTooLargeException,ServiceUnavailableException,TooManyRequestsException} from "@nestjs/common";
import {db} from "../db.js";
import type {AttachmentRef} from "@atoms/contracts";
type Row=AttachmentRef & {project_id:string;storage:string;object_key:string;extracted:string|null};
function integer(name:string,fallback:number){const v=Number(process.env[name]);return Number.isSafeInteger(v)&&v>0?v:fallback;}
export const attachmentLimits=()=>({file:integer("ATTACHMENT_MAX_BYTES",50*1024*1024),project:integer("ATTACHMENT_PROJECT_MAX_BYTES",512*1024*1024),concurrent:integer("ATTACHMENT_UPLOAD_CONCURRENCY",2),readChars:integer("ATTACHMENT_READ_CHARS",16000)});
const extTypes:Record<string,string>={
 txt:"text/plain",md:"text/markdown",csv:"text/csv",tsv:"text/tab-separated-values",json:"application/json",log:"text/plain",
 pdf:"application/pdf",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
 ppt:"application/vnd.ms-powerpoint",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",
 xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
 png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",
};
export const extension=(name:string)=>name.split(".").at(-1)?.toLowerCase()??"";
export function mimeFor(name:string){return extTypes[extension(name)];}
function config(){
 const url=process.env.SUPABASE_URL?.replace(/\/+$/,""),key=process.env.SUPABASE_SERVICE_ROLE_KEY,bucket=process.env.SUPABASE_ATTACHMENT_BUCKET;
 if(!url&&!key&&!bucket)return undefined;
 if(!url||!key||!bucket||!/^https:\/\//i.test(url)||!/^[a-zA-Z0-9_.-]+$/.test(bucket))throw new ServiceUnavailableException("附件存储配置不完整");
 return {url,key,bucket};
}
function localPath(key:string){if(!/^[a-f0-9-]+\/[a-f0-9-]+$/.test(key))throw Error("无效存储路径");return resolve(process.env.ATTACHMENT_LOCAL_DIR||resolve(tmpdir(),"forma-attachments"),key);}
function endpoint(bucket:string,key:string,authenticated=false){
 const c=config();if(!c)throw new ServiceUnavailableException("Supabase 存储尚未配置");
 if(!/^[a-zA-Z0-9_.-]+$/.test(bucket))throw Error("无效存储桶");
 return {url:c.url+"/storage/v1/object/"+(authenticated?"authenticated/":"")+encodeURIComponent(bucket)+"/"+key.split("/").map(encodeURIComponent).join("/"),headers:{Authorization:"Bearer "+c.key,apikey:c.key}};
}
export async function getAttachment(projectId:string,id:string):Promise<Row|undefined>{
 if(!/^[a-f0-9-]{36}$/i.test(id))return undefined;
 const [row]=await db.query("SELECT id,project_id,name,mime,size,storage,object_key,extracted FROM atoms_attachments WHERE project_id=$1 AND id=$2",[projectId,id]);
 return row?{...row,size:Number(row.size)}:undefined;
}
export const publicRef=(r:Row):AttachmentRef=>({id:r.id,name:r.name,mime:r.mime,size:r.size});
export async function attachmentBytes(row:Row,signal?:AbortSignal){
 if(row.storage==="local")return readFile(localPath(row.object_key),{signal});
 const e=endpoint(row.storage,row.object_key,true);
 const response=await fetch(e.url,{headers:e.headers,redirect:"error",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(120000)]):AbortSignal.timeout(120000)});
 if(!response.ok)throw Error("读取附件失败，请检查存储服务");
 if(Number(response.headers.get("content-length")||0)>row.size)throw Error("附件大小不一致");
 const data=Buffer.from(await response.arrayBuffer());
 if(data.length!==row.size)throw Error("附件大小不一致");
 return data;
}
export async function deleteObject(row:Pick<Row,"storage"|"object_key">){
 if(row.storage==="local"){await rm(localPath(row.object_key),{force:true});return;}
 const e=endpoint(row.storage,row.object_key);
 const r=await fetch(e.url,{method:"DELETE",headers:e.headers,redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!r.ok&&r.status!==404)throw Error("附件清理失败");
}
const uploads=new Set<string>();
export async function uploadAttachment(projectId:string,name:string,req:Request):Promise<AttachmentRef>{
 const mime=mimeFor(name);
 if(!mime||!name.trim()||name.length>240||/[\x00-\x1f\/\\]/.test(name))throw new BadRequestException("不支持的文件类型或文件名");
 const policy=attachmentLimits();
 if(Number(req.headers["content-length"]||0)>policy.file)throw new PayloadTooLargeException("附件超过服务端单文件上传配额");
 if(uploads.has(projectId)||uploads.size>=policy.concurrent)throw new TooManyRequestsException("附件上传繁忙，请稍后重试");
 uploads.add(projectId);
 const id=randomUUID(),object_key=projectId+"/"+id,tmp=resolve(tmpdir(),"forma-upload-"+id);
 let stored:Pick<Row,"storage"|"object_key">|undefined;
 try{
  const [usage]=await db.query("SELECT coalesce(sum(size),0) AS total FROM atoms_attachments WHERE project_id=$1",[projectId]);
  const remaining=Math.min(policy.file,policy.project-Number(usage.total));
  if(remaining<=0)throw new PayloadTooLargeException("项目附件存储配额已满");
  let size=0;
  await pipeline(req,new Transform({transform(chunk,_encoding,cb){size+=chunk.length;if(size>remaining)cb(new PayloadTooLargeException("附件超过可用存储配额"));else cb(null,chunk);}}),createWriteStream(tmp,{flags:"wx",mode:0o600}));
  if(!size)throw new BadRequestException("附件为空");
  const c=config();
  if(c){
   const e=endpoint(c.bucket,object_key);
   const body=createReadStream(tmp);
   try{
    const response=await fetch(e.url,{method:"POST",headers:{...e.headers,"Content-Type":mime,"Content-Length":String(size),"x-upsert":"false"},body:body as any,duplex:"half",redirect:"error",signal:AbortSignal.timeout(180000)} as RequestInit);
    if(!response.ok)throw new ServiceUnavailableException("上传到对象存储失败（HTTP "+response.status+"）");
   }finally{body.destroy();}
   stored={storage:c.bucket,object_key};
  }else{
   const path=localPath(object_key);await mkdir(dirname(path),{recursive:true,mode:0o700});await rename(tmp,path);stored={storage:"local",object_key};
  }
  await db.query("INSERT INTO atoms_attachments(id,project_id,name,mime,size,storage,object_key) VALUES($1,$2,$3,$4,$5,$6,$7)",[id,projectId,name,mime,size,stored.storage,object_key]);
  return {id,name,mime,size};
 }catch(e){if(stored)await deleteObject(stored).catch(()=>{});throw e;}
 finally{uploads.delete(projectId);await rm(tmp,{force:true}).catch(()=>{});}
}
export async function cleanupProjectFiles(projectId:string){
 const rows=await db.query("SELECT storage,object_key FROM atoms_attachments WHERE project_id=$1",[projectId]);
 // The caller deletes the owning project only after its optimistic concurrency check.
 return async()=>{for(const row of rows)await deleteObject(row).catch(()=>{});};
}
