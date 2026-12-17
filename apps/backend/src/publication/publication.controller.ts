import {projectZip} from "../artifact/web-project.js";
import {StreamableFile, Controller, Post, Get, Header, Body, Param, Req, BadRequestException, NotFoundException, ServiceUnavailableException, Logger } from "@nestjs/common";
import type { Request } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../db.js";
import { owner, read } from "../project/project.repository.js";

@Controller("api")
export class PublicationController {
  @Post("projects/:id/publication")
  async publish(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const input = z.object({source:z.boolean().default(false), version: z.number().int().positive(), validity: z.enum(["7","30","forever"]).default("forever")}).safeParse(body);
    if (!input.success) throw new BadRequestException();
    const project = await read(id, owner(req));
    const version = input.data.version;
    const artifact = project.versions[version - 1];
    if (!artifact) throw new NotFoundException();
    // Only the approved artifact is public; never expose conversation, owner or trace.
    const snapshot = {html: artifact.html, assets: artifact.assets, summary: artifact.summary,...(input.data.source && artifact.files?.length?{files:artifact.files}:{})};
    const expiresAt=input.data.validity==="forever"?null:new Date(Date.now()+Number(input.data.validity)*86400000);
    try {
      const [row]=await db.query(
        "INSERT INTO atoms_publications(slug,project_id,version,artifact,expires_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id) DO UPDATE SET version=excluded.version,artifact=excluded.artifact,expires_at=excluded.expires_at,updated=now() RETURNING slug,version,expires_at",
        [randomUUID(),project.id,version,snapshot,expiresAt]);
      return {...row,source:!!snapshot.files};
    } catch(e) {
      if(e && typeof e==="object" && "code" in e && ["42P01","42703"].includes(String(e.code))) {
        new Logger(PublicationController.name).error("Publication schema requires migration");
        throw new ServiceUnavailableException("发布服务数据库尚未迁移，请运行 migration:run 后重试");
      }
      throw e;
    }
  }
  @Get("projects/:id/publication")
  async current(@Req() req: Request, @Param("id") id: string) {
    await read(id, owner(req));
    try {
      const [row] = await db.query("SELECT slug,version,expires_at,artifact ? 'files' AS source FROM atoms_publications WHERE project_id=$1", [id]);
      return {publication:row??null};
    } catch(e) {
      if(e && typeof e==="object" && "code" in e && ["42P01","42703"].includes(String(e.code))) throw new ServiceUnavailableException("发布服务数据库尚未迁移，请运行 migration:run 后重试");
      throw e;
    }
  }
  @Post("projects/:id/unpublish")
  async unpublish(@Req() req: Request, @Param("id") id: string) {
    await read(id, owner(req));
    await db.query("DELETE FROM atoms_publications WHERE project_id=$1", [id]);
    return {ok:true};
  }
  @Get("publications/:slug/project.zip")
  @Header("Cache-Control", "no-store")
  async download(@Param("slug") slug:string) {
    const {artifact}=await this.get(slug);
    if(!artifact.files?.length)throw new NotFoundException();
    return new StreamableFile(await projectZip(artifact,"public:"+slug),{
      type:"application/zip",disposition:'attachment; filename="project.zip"'
    });
  }
  @Get("publications/:slug")
  @Header("Cache-Control", "no-store")
  async get(@Param("slug") slug: string) {
    if (!z.uuid().safeParse(slug).success) throw new NotFoundException();
    const [row] = await db.query("SELECT version,artifact FROM atoms_publications WHERE slug=$1 AND (expires_at IS NULL OR expires_at > now())", [slug]);
    if (!row) throw new NotFoundException();
    return row;
  }
}
