import {test} from "node:test";
import assert from "node:assert/strict";
import {conversationTitle,completedTitle} from "../src/project/title.js";
test("conversation titles remove request boilerplate and use delivered topic",()=>{
 assert.equal(conversationTitle("帮我做一个2048小游戏。"),"2048小游戏");
 assert.equal(conversationTitle("给我一份旅游攻略，预算三千"),"旅游攻略");
 assert.equal(conversationTitle("你好"),"你好");
 assert.equal(completedTitle("帮我做一个游戏","<title>2048 小游戏</title>"),"2048 小游戏");
 assert.equal(completedTitle("帮我做一个待办应用","<title>Vite</title>"),"待办应用");
});
