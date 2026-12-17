import {test} from "node:test";
import assert from "node:assert/strict";
import {limits,attachmentLimits} from "../src/config/limits.js";
import {reserveRun} from "../src/run/budget.js";

test("execution and attachment policy has useful defaults and ignores stale tuning variables",()=>{
 const previous=process.env.AGENT_MAX_STEPS;
 try { process.env.AGENT_MAX_STEPS="1"; assert.equal(limits().maxSteps,24); assert.equal(limits().promptLength,20000); assert.equal(attachmentLimits().file,64*1024*1024); }
 finally { if(previous===undefined)delete process.env.AGENT_MAX_STEPS;else process.env.AGENT_MAX_STEPS=previous; }
});

test("daily run quota is opt-in and concurrency remains guarded",()=>{
 const prev=process.env.MAX_DAILY_RUNS, active=process.env.MAX_ACTIVE_RUNS;
 try{
  delete process.env.MAX_DAILY_RUNS;delete process.env.MAX_ACTIVE_RUNS;
  const now=new Date("2030-01-01T00:00:00Z");
  for(let i=0;i<120;i++)assert.equal(reserveRun("owner",0,now),undefined);
  assert.match(reserveRun("owner",4,now)!,/任务较多/);
  process.env.MAX_DAILY_RUNS="2";
  const tomorrow=new Date("2030-01-02T00:00:00Z");
  assert.equal(reserveRun("owner",0,tomorrow),undefined);
  assert.equal(reserveRun("other",0,tomorrow),undefined);
  assert.match(reserveRun("owner",0,tomorrow)!,/额度/);
 }finally{
  if(prev===undefined)delete process.env.MAX_DAILY_RUNS;else process.env.MAX_DAILY_RUNS=prev;
  if(active===undefined)delete process.env.MAX_ACTIVE_RUNS;else process.env.MAX_ACTIVE_RUNS=active;
 }
});
