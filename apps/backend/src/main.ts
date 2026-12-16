import { wordDocument } from "./document.js";
import { powerpoint } from "./presentation.js";
import { resolveTask, presets } from "./tasks.js";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import {
  Controller,
  Module,
  Get,
  Post,
  Req,
  Res,
  Body,
  Param,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID, createHash } from "node:crypto";
import { db } from "./db.js";
import { build, GenerationFailure } from "./agent.js";
import type { Project } from "@atoms/contracts";
import { z } from "zod";
const live = new Map<string, Project>();
const active = new Map<string, AbortController>();
const limits = new Map<string, number[]>();
function owner(req: Request) {
  const cookie =
    req.headers.cookie?.match(/(?:^|; )atoms=([a-f0-9-]{36})/)?.[1] ||
    randomUUID();
  req.res!.cookie("atoms", cookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 86400000 * 60,
  });
  req.res!.set("Cache-Control", "no-store");
  return createHash("sha256").update(cookie).digest("hex");
}
async function read(id: string, key: string): Promise<Project> {
  if (!z.uuid().safeParse(id).success) throw new NotFoundException();
  const p = (
    await db.query("select body from atoms_projects where id=$1 and owner=$2", [
      id,
      key,
    ])
  )[0]?.body;
  if (!p) throw new NotFoundException();
  return p;
}
async function save(p: Project, key: string, run: string) {
  const [, n] = await db.query(
    "update atoms_projects set body=$1,updated=now() where id=$2 and owner=$3 and body->>'run'=$4",
    [p, p.id, key, run],
  );
  if (!n) throw new ConflictException();
}
@Controller("api")
class Api {
  @Get("health") async health() {
    await db.query("select 1");
    return { ok: true };
  }
  @Get("presets") presets() {
    return presets;
  }
  @Get("projects") list(@Req() req: Request) {
    return db.query(
      "select id,body->>'title' as title,body->>'status' as status from atoms_projects where owner=$1 order by updated desc limit 40",
      [owner(req)],
    );
  }
  @Get("projects/:id") async project(
    @Param("id") id: string,
    @Req() req: Request,
  ) {
    const key = owner(req),
      p = await read(id, key);
    const snapshot = live.get(id);
    if (
      p.status === "running" &&
      snapshot?.run === p.run &&
      snapshot?.status === "running"
    )
      return {
        ...snapshot,
        candidate: undefined,
        question: undefined,
        fields: undefined,
      };
    if (p.status === "running" && !active.has(p.id)) {
      p.status = "执行中断，请重试";
      await save(p, key, p.run!);
    }
    return p;
  }
  @Get("projects/:id/versions/:version/slides.pptx")
  async slides(
    @Req() req: Request,
    @Res() res: Response,
    @Param("id") id: string,
    @Param("version") version: string,
  ) {
    const p = await read(id, owner(req));
    const v = p.versions[Number(version) - 1];
    if (!/^[1-9]\d*$/.test(version) || !v) throw new NotFoundException();
    const file = await powerpoint(v.html);
    res
      .set({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition":
          'attachment; filename="Forma-v' + version + '.pptx"',
      })
      .send(file);
  }
  @Get("projects/:id/versions/:version/:filename")
  async download(
    @Req() req: Request,
    @Res() res: Response,
    @Param("id") id: string,
    @Param("version") version: string,
    @Param("filename") filename: string,
  ) {
    const p = await read(id, owner(req));
    const v = p.versions[Number(version) - 1];
    if (!/^[1-9]\d*$/.test(version) || !v) throw new NotFoundException();
    if (filename === "index.html") {
      res
        .set({
          "Content-Type": "application/octet-stream",
          "Content-Disposition":
            'attachment; filename="Forma-v' + version + '.html"',
        })
        .send(v.html);
      return;
    }
    if (filename !== "document.docx" || p.task?.id !== "document")
      throw new NotFoundException();
    res
      .set({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition":
          'attachment; filename="Forma-v' + version + '.docx"',
      })
      .send(await wordDocument(v.html));
  }
  @Post("projects") async create(@Req() req: Request, @Body() body: any) {
    const title = z.string().trim().min(1).max(3000).safeParse(body?.text);
    if (!title.success) throw new BadRequestException();
    const p: Project = {
      id: randomUUID(),
      title: title.data.slice(0, 26),
      versions: [],
      history: [],
      steps: [],
      status: "idle",
      run: "",
    };
    try {
      p.task = resolveTask(
        body.task ??
          (/pptx?|幻灯片|演示文稿/i.test(title.data)
            ? { id: "slides" }
            : undefined),
      );
    } catch {
      throw new BadRequestException("无效的任务分类或选项");
    }
    await db.query(
      "insert into atoms_projects(id,owner,body) values($1,$2,$3)",
      [p.id, owner(req), p],
    );
    return p;
  }
  @Post("projects/:id/action") async action(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() b: any,
    @Res() res: Response,
  ) {
    const key = owner(req),
      p = await read(id, key);
    if (p.run !== b.run) throw new ConflictException();
    const previous = p.run!;
    const repair =
      b.kind === "preview" && b.ok === false && p.candidate && !p.repaired
        ? {
            draft: p.candidate,
            issue:
              b.issue === "image"
                ? "图片加载失败，移除失效图片，改用符合主题的内联 SVG 示意图。"
                : "脚本异常或启动超时，检查 DOM 初始化顺序、空值、存储读取和外部依赖。",
          }
        : undefined;
    if (!repair && (b.kind === "cancel" || b.kind === "preview")) {
      if (b.kind === "preview") {
        if (!p.candidate) throw new ConflictException();
        if (b.ok === true) {
          p.steps.push("预览启动成功");
          p.candidate.steps = p.steps;
          p.versions.push(p.candidate);
          p.history.push({ role: "assistant", text: p.candidate.summary });
          p.status = "idle";
        } else p.status = "自动修复后预览仍异常，本次修改未发布";
      } else {
        active.get(id)?.abort();
        p.status = "已停止";
      }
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
      .max(3000)
      .safeParse(repair ? "repair" : b.text);
    if (!text.success) throw new BadRequestException();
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
    p.effort = options.data.effort ?? p.effort ?? "high";
    const ip = req.ip || key,
      now = Date.now(),
      recent = (limits.get(ip) || []).filter((t) => now - t < 60000);
    if (recent.length >= 8) return res.status(429).send("请求过于频繁");
    limits.set(ip, [...recent, now]);
    if (repair) {
      p.repaired = true;
      delete p.candidate;
    } else {
      delete p.repaired;
      const index = b.baseIndex ?? p.versions.length - 1;
      if (!Number.isInteger(index) || index < -1 || index >= p.versions.length)
        throw new BadRequestException();
      p.baseIndex = index === -1 ? undefined : index;
      p.history.push({ role: "user", text: text.data });
      p.steps = [];
    }
    delete p.question;
    delete p.fields;
    delete p.progress;
    p.status = "running";
    p.run = randomUUID();
    const ac = new AbortController();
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
    const send = (data: object) =>
      res.write("data: " + JSON.stringify(data) + "\n\n");
    const timer = setInterval(() => res.write(": ping\n\n"), 10000);
    try {
      if (repair) {
        const text = "预览未通过，自动修复 1/1";
        p.steps.push(text);
        send({ text });
      }
      send({ run: p.run });
      await build(
        p,
        AbortSignal.any([ac.signal, AbortSignal.timeout(210000)]),
        (text) => {
          p.steps.push(text);
          send({ text });
        },
        repair,
        (patch) => {
          p.progress = { ...p.progress, ...patch };
          send({ patch });
        },
      );
      p.status = p.question ? "waiting_input" : "waiting_preview";
      if (p.question) p.history.push({ role: "assistant", text: p.question });
    } catch (e) {
      delete p.candidate;
      delete p.question;
      p.status =
        e instanceof GenerationFailure
          ? e.message
          : e instanceof Error && "statusCode" in e && e.statusCode === 401
            ? "DeepSeek 鉴权失败（401），请核对后端 DEEPSEEK_API_KEY 和 DEEPSEEK_BASE_URL"
            : process.env.DEEPSEEK_API_KEY
              ? "生成中断，未发布本次修改"
              : String(e);
    } finally {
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
}
@Module({ controllers: [Api] })
class App {}
await db.initialize();
const app = await NestFactory.create(App);
app.use((req: Request, res: Response, next: () => void) => {
  if (
    req.method === "POST" &&
    (!req.is("application/json") ||
      req.headers["sec-fetch-site"] === "cross-site")
  )
    return res.sendStatus(403);
  next();
});
await app.listen(Number(process.env.PORT || 3090));
