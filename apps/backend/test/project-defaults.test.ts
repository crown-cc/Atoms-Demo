import {test} from "node:test";
import assert from "node:assert/strict";
import {conversationTitle,completedTitle,summarizeTitle} from "../src/project/title.js";
import type {Project} from "@atoms/contracts";
test("conversation titles remove request boilerplate and use delivered topic",()=>{
 assert.equal(conversationTitle("帮我做一个2048小游戏。"),"2048小游戏");
 assert.equal(conversationTitle("给我一份旅游攻略，预算三千"),"旅游攻略");
 assert.equal(conversationTitle("你好"),"你好");
 assert.equal(completedTitle("帮我做一个游戏","<title>2048 小游戏</title>"),"2048 小游戏");
 assert.equal(completedTitle("帮我做一个待办应用","<title>Vite</title>"),"待办应用");
});
test("AI titles preserve distinguishing context and failures retain a usable title",async()=>{
 const p:Project={id:"title",title:"2048",history:[{role:"user",text:"帮我做一个2048小游戏，要像素风格"}],steps:[],versions:[],status:"idle"};
 assert.equal(await summarizeTitle(p,"<title>2048</title>","像素风2048",async context=>{
  assert.match(context,/像素风格/);return "像素风2048合成游戏";
 }),"像素风2048合成游戏");
 assert.equal(await summarizeTitle(p,"<title>2048</title>","",async()=>{throw Error("offline");}),"2048");
 assert.equal(await summarizeTitle(p,"<title>2048</title>","",async()=>"title\nexplanation"),"2048");
});
