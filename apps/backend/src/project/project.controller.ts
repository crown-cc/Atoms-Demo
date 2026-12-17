import {viteScaffold} from "../artifact/react-project.js";
import {conversationTitle} from "./title.js";
import { projectZip } from "../artifact/web-project.js";
import { Controller, Get, Post, Req, Res, Body, Param, BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Project } from "@atoms/contracts";
import { markdownDocument } from "../artifact/markdown.js";
import { wordDocument } from "../document.js";
import { powerpoint,powerpointDeck } from "../presentation.js";
import {officeHtml} from "../artifact/office-content.js";
import { resolveTask, presets } from "../tasks.js";
import { standaloneHtml } from "../artifact/standalone.js";
import { limits } from "../config/limits.js";
import { capabilities } from "../tools/registry.js";
import { attachment, filenameFor } from "../artifact/metadata.js";
import { db } from "../db.js";
import { owner, read, save } from "./project.repository.js";
import { runAction, live, active } from "../run/run.service.js";
import {uploadAttachment,getAttachment,attachmentBytes,cleanupProjectFiles} from "../attachment/storage.js";
@Controller("api")
export class ProjectController {
  @Get("health") async health() {
    await db.query("select 1");
    return { ok: true };
  }
  @Get("capabilities") capabilities() { return capabilities(); }
  @Get("web-project/scaffold")
  scaffold() {
    return Object.entries(viteScaffold()).map(([path,content])=>({path,content}));
  }
  @Get("presets") presets() {
    return presets;
  }
  @Get("projects") list(@Req() req: Request) {
    return db.query(
      "select id,body->>'title' as title,body->>'status' as status, coalesce(body->'pinned','false'::jsonb) as pinned from atoms_projects where owner=$1 order by coalesce(body->'pinned' = 'true'::jsonb,false) desc, updated desc limit 40",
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
  @Get("projects/:id/versions/:version/project.zip")
  async source(@Req() req: Request, @Res() res: Response, @Param("id") id:string, @Param("version") version:string) {
    const project = await read(id,owner(req));
    const artifact = project.versions[Number(version)-1];
    if (!/^[1-9]\d*$/.test(version) || !artifact?.files) throw new NotFoundException();
    res.set("Content-Disposition",attachment(filenameFor(artifact,project.title,"zip"))).type("application/zip").send(await projectZip(artifact,id));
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
    const file = v.deck?await powerpointDeck(v.deck,v.assets):await powerpoint(officeHtml(v));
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
    const isDocument=(v.format??(p.task?.id==="document"?"docx":"html")) === "docx";
    if (filename === "document.md" && isDocument) {
      res.set({
        "Content-Type":"text/markdown; charset=utf-8",
        "Content-Disposition":attachment(filenameFor(v,p.title,"md")),
      }).send(markdownDocument(v.html));
      return;
    }
    if (filename !== "document.docx" || !isDocument)
      throw new NotFoundException();
    res
      .set({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition":
          attachment(filenameFor(v,p.title,"docx")),
      })
      .send(await wordDocument(officeHtml(v)));
  }
  @Post("projects/:id/attachments")
  async upload(@Req() req:Request,@Param("id") id:string){
    await read(id,owner(req));
    if(!req.is("application/octet-stream"))throw new BadRequestException("请使用二进制附件上传");
    let name:string;
    try{name=decodeURIComponent(String(req.headers["x-file-name"]??""));}catch{throw new BadRequestException("无效文件名");}
    return uploadAttachment(id,name,req);
  }
  @Get("projects/:id/attachments/:file")
  async original(@Req() req:Request,@Res() res:Response,@Param("id") id:string,@Param("file") file:string){
    await read(id,owner(req));
    const row=await getAttachment(id,file);if(!row)throw new NotFoundException();
    res.set({"Content-Type":"application/octet-stream","Content-Disposition":attachment(row.name),"X-Content-Type-Options":"nosniff"}).send(await attachmentBytes(row));
  }
  @Post("projects/:id/organize")
  async organizeProject(@Req() req:Request,@Param("id") id:string,@Body() body:unknown) {
    const key=owner(req);
    const project=await read(id,key);
    const patch=z.object({
      title:z.string().trim().min(1).max(120).optional(),
      pinned:z.boolean().optional(),
    }).safeParse(body);
    if(!patch.success || !Object.keys(patch.data).length)throw new BadRequestException();
    if(active.has(id) || project.status==="waiting_preview")
      throw new ConflictException("请等待任务完成或先停止任务");
    const rows=await db.query(
      "WITH changed AS (UPDATE atoms_projects SET body=body || $1::jsonb WHERE id=$2 AND owner=$3 AND (body->>'run') IS NOT DISTINCT FROM $4 RETURNING body) SELECT body FROM changed",
      [JSON.stringify(patch.data),id,key,project.run??null],
    );
    if(!rows.length)throw new ConflictException("对话已更新，请刷新后重试");
    return rows[0].body;
  }
  @Post("projects/:id/delete")
  async deleteProject(@Req() req:Request,@Param("id") id:string) {
    const key=owner(req);
    const project=await read(id,key);
    if(active.has(id) || project.status==="waiting_preview")
      throw new ConflictException("请先停止当前任务，再删除对话");
    const cleanup=await cleanupProjectFiles(id);
    const rows=await db.query(
      "WITH removed AS (DELETE FROM atoms_projects WHERE id=$1 AND owner=$2 AND (body->>'run') IS NOT DISTINCT FROM $3 RETURNING id) SELECT id FROM removed",
      [id,key,project.run??null],
    );
    if(!rows.length)throw new ConflictException("对话已更新，请刷新后重试");
    await cleanup();
    return {ok:true};
  }
  @Post("projects") async create(@Req() req: Request, @Body() body: any) {
    const title = z.string().trim().min(1).max(limits().promptLength).safeParse(body?.text);
    if (!title.success) throw new BadRequestException();
    const p: Project = {
      id: randomUUID(),
      title: conversationTitle(title.data),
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
