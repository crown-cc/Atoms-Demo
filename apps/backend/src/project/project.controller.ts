import { Controller, Get, Post, Req, Res, Body, Param, BadRequestException, NotFoundException } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Project } from "@atoms/contracts";
import { wordDocument } from "../document.js";
import { powerpoint } from "../presentation.js";
import { resolveTask, presets } from "../tasks.js";
import { standaloneHtml } from "../artifact/standalone.js";
import { limits } from "../config/limits.js";
import { capabilities } from "../tools/registry.js";
import { attachment, filenameFor } from "../artifact/metadata.js";
import { db } from "../db.js";
import { owner, read, save } from "./project.repository.js";
import { runAction, live, active } from "../run/run.service.js";
@Controller("api")
export class ProjectController {
  @Get("health") async health() {
    await db.query("select 1");
    return { ok: true };
  }
  @Get("capabilities") capabilities() { return capabilities(); }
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
    if((v.format??(p.task?.id==="slides"?"pptx":"html"))!=="pptx")throw new NotFoundException();
    const file = await powerpoint(v.html);
    res
      .set({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition":
          attachment(filenameFor(v,p.title,"pptx")),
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
            attachment(filenameFor(v,p.title,"html")),
        })
        .send(standaloneHtml(v, p.id));
      return;
    }
    if (filename !== "document.docx" || (v.format??(p.task?.id==="document"?"docx":"html")) !== "docx")
      throw new NotFoundException();
    res
      .set({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition":
          attachment(filenameFor(v,p.title,"docx")),
      })
      .send(await wordDocument(v.html));
  }
  @Post("projects") async create(@Req() req: Request, @Body() body: any) {
    const title = z.string().trim().min(1).max(limits().promptLength).safeParse(body?.text);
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
      p.task = resolveTask(body.task);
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
    return runAction(req,id,b,res);
  }
}
