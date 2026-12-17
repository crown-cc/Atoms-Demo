import { BadRequestException, ConflictException } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Project } from "@atoms/contracts";
import { build, GenerationFailure } from "../agent.js";
import { owner, read, save } from "../project/project.repository.js";
import { reserveRun } from "./budget.js";
import { limits as policyLimits } from "../config/limits.js";
import type { Activity } from "@atoms/contracts";
import {resolveAttachments} from "../agent/context/attachments.js";
import {conversationTitle,summarizeTitle} from "../project/title.js";
import type {MessageAttachment} from "@atoms/contracts";

export const live = new Map<string, Project>();
export const active = new Map<string, AbortController>();
const limits = new Map<string, number[]>();
function archiveFailure(p:Project,message:string) {
 const activity=p.activity?.map(a=>a.status==="running"?{...a,status:"failed" as const,durationMs:Math.max(0,Date.now()-Date.parse(a.startedAt)),summary:"执行中断"}:a);
 if(activity?.length){p.history.push({role:"assistant",text:message,activity});delete p.activity;}
}
export async function runAction(req:Request,id:string,b:any,res:Response) {
    const policy=policyLimits();
    if (!b || typeof b !== "object") throw new BadRequestException();
    const key = owner(req),
      p = await read(id, key);
    if (p.run !== b.run) throw new ConflictException();
    if (b.kind === "preview" && (p.status !== "waiting_preview" || typeof b.ok !== "boolean")) throw new ConflictException();
    const previous = p.run!;
    if(b.kind==="retryDraft"&&(!p.failedDraft||active.has(id)||p.candidate))throw new ConflictException("没有可继续修复的草稿");
    const repair = b.kind==="retryDraft"&&p.failedDraft
      ? {draft:p.failedDraft.version,issue:p.failedDraft.issue}
      : b.kind === "preview" && b.ok === false && p.candidate && !p.repaired
        ? {
            draft: p.candidate,
            issue:
              b.issue === "image"
                ? "图片加载失败，移除失效图片，改用符合主题的内联 SVG 示意图。"
                : b.issue === "timeout"
                  ? "浏览器未在检查时间内报告启动完成，请检查初始化是否阻塞、计时器及异步依赖。"
                  : "浏览器启动时发生脚本异常，检查 DOM 初始化顺序、空值和存储读取。",
          }
        : undefined;
    if (!repair && (b.kind === "cancel" || b.kind === "preview")) {
      if (b.kind === "preview") {
        if (!p.candidate) throw new ConflictException();
        const event=p.activity?.find(a=>a.tool==="preview"&&a.status==="running");
        if(event){event.status=b.ok?"completed":"failed";event.durationMs=Math.max(0,Date.now()-Date.parse(event.startedAt));event.result=b.ok?"浏览器启动检查通过":"浏览器启动检查失败";}
        if (b.ok === true) {
          const firstPrompt=p.history.find(m=>m.role==="user")?.text;
          if(firstPrompt && p.versions.length===0 &&
            [conversationTitle(firstPrompt),firstPrompt.slice(0,26)].includes(p.title))
            p.title=await summarizeTitle(p,p.candidate.html,p.candidate.summary);
          p.steps.push("预览启动成功");
          p.candidate.steps = p.steps;
          p.versions.push(p.candidate);
          p.candidate.createdAt ??= new Date().toISOString();
          p.history.push({ role: "assistant", text: p.candidate.summary, activity:p.activity?.slice(), version:p.versions.length });
          delete p.activity;
          p.status = "idle";
          delete p.failedDraft;
        } else {
          p.failedDraft={version:p.candidate,issue:"浏览器启动检查未通过",failedAt:new Date().toISOString()};
          p.status = "自动修复后预览仍异常，草稿已保留";
        }
      } else {
        active.get(id)?.abort();
        p.status = "已停止";
      }
      if(p.status!=="idle")archiveFailure(p,p.status);
      delete p.question;
      delete p.fields;
      delete p.progress;
      delete p.candidate;
      p.run = randomUUID();
      await save(p, key, previous);
      return res.json(p);
    }
    if (active.has(id) || (p.candidate && !repair))
      throw new ConflictException();
    const text = z
      .string()
      .trim()
      .min(1)
      .max(policy.promptLength)
      .safeParse(repair ? "repair" : b.text);
    if (!text.success) throw new BadRequestException();
    let attachments:MessageAttachment[]=[];
    if(!repair){try{attachments=await resolveAttachments(p.id,b.attachments)}catch{throw new BadRequestException("附件不存在、格式无效或不属于当前项目")}}
    const options = z
      .object({
        model: z.enum(["deepseek-flash", "deepseek-v4-pro"]).optional(),
        effort: z.enum(["off", "low", "high", "max"]).optional(),
      })
      .safeParse(b);
    if (!options.success) throw new BadRequestException();
    p.model =
      options.data.model ??
      p.model ??
      (process.env.DEEPSEEK_MODEL === "deepseek-v4-pro"
        ? "deepseek-v4-pro"
        : "deepseek-flash");
    p.effort = options.data.effort ?? p.effort ?? "low";
    const ip = req.ip || key,
      now = Date.now(),
      recent = (limits.get(ip) || []).filter((t) => now - t < 60000);
    if (recent.length >= policy.requestRate) return res.status(429).send("请求过于频繁");
    limits.set(ip, [...recent, now]);
    if (repair) {
      const event=p.activity?.find(a=>a.tool==="preview"&&a.status==="running");
      if(event){event.status="failed";event.durationMs=Math.max(0,Date.now()-Date.parse(event.startedAt));event.result=repair.issue;}
      p.repaired = b.kind!=="retryDraft";
      p.failedDraft={version:repair.draft,issue:repair.issue,failedAt:new Date().toISOString()};
      delete p.candidate;
    } else {
      delete p.repaired;
      delete p.failedDraft;
      const index = b.baseIndex ?? p.versions.length - 1;
      if (!Number.isInteger(index) || index < -1 || index >= p.versions.length)
        throw new BadRequestException();
      p.baseIndex = index === -1 ? undefined : index;
      p.history.push({ role: "user", text: text.data, ...(attachments.length?{attachments}:{}) });
      p.steps = [];
      p.activity = [];
    }
    delete p.question;
    delete p.fields;
    delete p.progress;
    p.status = "running";
    p.run = randomUUID();
    const ac = new AbortController();
    const budget = reserveRun(key,active.size);
    if (budget) return res.status(429).send(budget);
    await save(p, key, previous);
    active.set(id, ac);
    live.set(id, p);
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Content-Encoding": "identity",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write(": " + " ".repeat(2048) + "\n\n");
    const send = (data: object) => {
      if (!res.destroyed && !res.writableEnded) res.write("data: " + JSON.stringify({runId:p.run,...data}) + "\n\n");
    };
    const timer = setInterval(() => { if (!res.destroyed && !res.writableEnded) res.write(": ping\n\n"); }, 10000);
    const signal = ac.signal;
    const abortRun = () => rejectAbort(signal.reason);
    let rejectAbort!: (reason: unknown) => void;
    const untilAborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
    signal.addEventListener("abort", abortRun, {once:true});
    try {
      send({ run: p.run });
      if (repair) {
        const text = b.kind==="retryDraft"?"继续修复已保留的草稿":"预览未通过，自动修复 1/1";
        p.steps.push(text);
        send({ text });
      }
      await Promise.race([untilAborted, build(
        p,
        signal,
        (text) => {
          if (signal.aborted) return;
          p.steps.push(text);
          send({ text });
        },
        repair,
        (patch) => {
          if (signal.aborted) return;
          p.progress = { ...p.progress, ...patch };
          send({ patch });
        },
        activity=>{
          if (signal.aborted) return;
          const events=p.activity??=[];
          const index=events.findIndex(a=>a.id===activity.id);
          if(index<0) events.push(activity);else events[index]={...events[index],...activity};
          send({activity});
        },
        (id,text)=>{
          if (signal.aborted) return;
          const activity=p.activity?.find(item=>item.id===id);
          if (!activity) return;
          activity.reasoningText=(activity.reasoningText??"")+text;
          send({reasoningPreview:{id,text}});
        },
      )]);
      signal.throwIfAborted();
      p.status = p.question ? "waiting_input" : "waiting_preview";
      if(p.candidate){const event:Activity={id:p.run+":runtime:preview",role:"runtime",tool:"preview",status:"running",startedAt:new Date().toISOString(),input:{filename:p.candidate.filename}};(p.activity??=[]).push(event);send({activity:event});}
      if (p.question) { p.history.push({ role: "assistant", text: p.question, activity:p.activity?.slice() }); delete p.activity; }
    } catch (e) {
      if(p.candidate)p.failedDraft={version:p.candidate,issue:"生成或检查中断",failedAt:new Date().toISOString()};
      delete p.candidate;
      delete p.question;
      p.status =
        e instanceof GenerationFailure
          ? e.message
          : e instanceof Error && "statusCode" in e && e.statusCode === 401
            ? "DeepSeek 鉴权失败（401），请核对后端 DEEPSEEK_API_KEY 和 DEEPSEEK_BASE_URL"
            : process.env.DEEPSEEK_API_KEY
              ? "生成中断，未发布本次修改"
              : "模型服务未配置，请检查服务端设置";
      archiveFailure(p,p.status);
    } finally {
      signal.removeEventListener("abort", abortRun);
      clearInterval(timer);
      delete p.progress;
      try {
        if (!ac.signal.aborted) {
          await save(p, key, p.run);
          send({ project: p });
        }
      } finally {
        active.delete(id);
        live.delete(id);
        res.end();
      }
    }
}
