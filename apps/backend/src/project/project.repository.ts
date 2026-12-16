import type { Request } from "express";
import { randomUUID, createHash } from "node:crypto";
import { NotFoundException, ConflictException } from "@nestjs/common";
import { z } from "zod";
import { db } from "../db.js";
import type { Project } from "@atoms/contracts";
export function owner(req: Request) {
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
export async function read(id: string, key: string): Promise<Project> {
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
export async function save(p: Project, key: string, run: string) {
  const [, n] = await db.query(
    "update atoms_projects set body=$1,updated=now() where id=$2 and owner=$3 and body->>'run'=$4",
    [p, p.id, key, run],
  );
  if (!n) throw new ConflictException();
}
