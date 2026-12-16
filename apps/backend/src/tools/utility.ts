import {tool} from "ai";
import {z} from "zod";
import {loadSkill,skillCatalog,type SkillId} from "../skills/index.js";

// Small original SVG primitives, bundled locally. No CDN, package or network call.
const shapes={
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  arrowRight:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  chevronDown:'<path d="m5 9 7 7 7-7"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  chart:'<path d="M4 4v16h16M8 16v-4m5 4V7m5 9v-6"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v6m4-6v6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/>',
  moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  heart:'<path d="M12 20 4.6 12.6a5 5 0 0 1 7.4-6.7 5 5 0 0 1 7.4 6.7Z"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2 2m8.8 8.8 2 2M5.6 18.4l2-2m8.8-8.8 2-2"/>',
} as const;
export const iconNames=Object.keys(shapes) as (keyof typeof shapes)[];
export function inlineIcon(name:string) {
 if(!Object.hasOwn(shapes,name))return undefined;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shapes[name as keyof typeof shapes]+'</svg>';
}
export function currentTime(timeZone="UTC",now=new Date()) {
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(now);
 const part=(key:string)=>parts.find(p=>p.type===key)?.value;
 return {iso:now.toISOString(),timeZone,date:part("year")+"-"+part("month")+"-"+part("day"),time:part("hour")+":"+part("minute")+":"+part("second")};
}
const optionalIds=skillCatalog.filter(s=>!s.required).map(s=>s.id);
export function createUtilityTools() {
 return {
  loadSkill:tool({description:"按需加载专业设计指南，可一次选择多个。仅在指南有助于产物时调用。可用："+optionalIds.join(", "),
   inputSchema:z.object({names:z.array(z.enum(optionalIds)).min(1).max(3)}),
   execute:async({names})=>({skills:[...new Set(names)].map(id=>({id,instructions:loadSkill(id as SkillId)}))})}),
  getCurrentTime:tool({description:"获取真实日期时间；用户指定时区时使用 IANA 时区，否则 UTC。",inputSchema:z.object({timeZone:z.string().max(80).optional()}),execute:async({timeZone})=>currentTime(timeZone)}),
  getIcons:tool({description:"批量获取本地内联 SVG 图标。将返回的 SVG 直接嵌入 HTML，图标按钮另设可访问名称。",inputSchema:z.object({names:z.array(z.enum(iconNames)).min(1).max(12)}),execute:async({names})=>({icons:[...new Set(names)].map(name=>({name,svg:inlineIcon(name)}))})}),
 };
}
