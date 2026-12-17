import {positiveInt as cap} from "../config/limits.js";
// Concurrency always protects the single process. A daily cost ceiling is opt-in.
let global={day:"",total:0};
export function reserveRun(_owner:string, activeRuns:number, now=new Date()) {
 const day=now.toISOString().slice(0,10);
 if(global.day!==day)global={day,total:0};
 if(activeRuns>=cap("MAX_ACTIVE_RUNS",4))return "当前生成任务较多，请稍后重试";
 if(global.total>=cap("MAX_DAILY_RUNS",Infinity))return "今日公开演示生成额度已用完";
 global.total++;
}
