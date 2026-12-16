import {test} from "node:test";
import assert from "node:assert/strict";
import {needsPlanning,planProduct} from "../src/agent/product/planner.js";
import type {Project} from "@atoms/contracts";

function project():Project{return {id:"test",title:"旅行攻略",task:{id:"research",name:"深度调研"},history:[{role:"user",text:"日本旅行攻略"}],versions:[],steps:[],status:"running"}}
test("complex initial tasks plan while edits and repairs skip planning",()=>{
 const p=project();
 assert.equal(needsPlanning(p,false,false),false);
 p.task={id:"slides",name:"幻灯片"};
 assert.equal(needsPlanning(p,false,false),true);
 assert.equal(needsPlanning(p,true,false),false);
 assert.equal(needsPlanning(p,false,true),false);
 p.task={id:"web",name:"交互网页"};
 assert.equal(needsPlanning(p,false,false),false);
});
test("product agent stores structured plan from an independent model call",async t=>{
 process.env.DEEPSEEK_API_KEY="fixture";
 const plan={goal:"旅行攻略",features:["行程"],design:"时间线",acceptance:["切换日期"]};
 t.mock.method(globalThis,"fetch",async()=>Response.json({
  id:"plan",created:1,model:"deepseek-flash",choices:[{index:0,finish_reason:"tool_calls",message:{role:"assistant",content:null,tool_calls:[{id:"p1",type:"function",function:{name:"submitPlan",arguments:JSON.stringify(plan)}}]}}],usage:{prompt_tokens:10,completion_tokens:10,total_tokens:20}
 }));
 const p=project();
 await planProduct(p,AbortSignal.timeout(5000));
 assert.deepEqual(p.plan,plan);
});
