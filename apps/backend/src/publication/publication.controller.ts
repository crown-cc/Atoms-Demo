import { Controller, Post, Get, Header, Body, Param, Req, BadRequestException, NotFoundException } from "@nestjs/common";
import type { Request } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "../db.js";
import { owner, read } from "../project/project.repository.js";

@Controller("api")
export class PublicationController {
  @Post("projects/:id/publication")
  async publish(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const input = z.object({version: z.number().int().positive()}).safeParse(body);
    if (!input.success) throw new BadRequestException();
    const project = await read(id, owner(req));
    const version = input.data.version;
    const artifact = project.versions[version - 1];
    if (!artifact) throw new NotFoundException();
    // Only the approved artifact is public; never expose conversation, owner or trace.
    const snapshot = {html: artifact.html, assets: artifact.assets, summary: artifact.summary};
    const [row] = await db.query(
      "INSERT INTO atoms_publications(slug,project_id,version,artifact) VALUES($1,$2,$3,$4) ON CONFLICT(project_id) DO UPDATE SET version=excluded.version,artifact=excluded.artifact,updated=now() RETURNING slug,version",
      [randomUUID(), project.id, version, snapshot],
    );
    return row;
  }
  @Get("projects/:id/publication")
  async current(@Req() req: Request, @Param("id") id: string) {
    await read(id, owner(req));
    const [row] = await db.query("SELECT slug,version FROM atoms_publications WHERE project_id=$1", [id]);
    return row ?? null;
  }
  @Post("projects/:id/unpublish")
  async unpublish(@Req() req: Request, @Param("id") id: string) {
    await read(id, owner(req));
    await db.query("DELETE FROM atoms_publications WHERE project_id=$1", [id]);
    return {ok:true};
  }
  @Get("publications/:slug")
  @Header("Cache-Control", "no-store")
  async get(@Param("slug") slug: string) {
    if (!z.uuid().safeParse(slug).success) throw new NotFoundException();
    const [row] = await db.query("SELECT version,artifact FROM atoms_publications WHERE slug=$1", [slug]);
    if (!row) throw new NotFoundException();
    return row;
  }
}
