// Single-process demo protection, not a billing-grade distributed quota.
type Counter = {day:string;total:number};
const sessions = new Map<string,Counter>();
let global:Counter={day:"",total:0};
function cap(name:string, fallback:number) {
 const v=Number(process.env[name]);return Number.isSafeInteger(v)&&v>0?v:fallback;
}
export function reserveRun(owner:string, activeRuns:number, now=new Date()) {
 const day=now.toISOString().slice(0,10);
 if(global.day!==day){global={day,total:0};sessions.clear()}
 const session=sessions.get(owner)??{day,total:0};
 if(activeRuns>=cap("MAX_ACTIVE_RUNS",4))return "当前生成任务较多，请稍后重试";
 if(global.total>=cap("MAX_DAILY_RUNS",100))return "今日公开演示生成额度已用完";
 if(session.total>=cap("MAX_SESSION_DAILY_RUNS",20))return "今日个人生成额度已用完";
 global.total++;session.total++;sessions.set(owner,session);
}
