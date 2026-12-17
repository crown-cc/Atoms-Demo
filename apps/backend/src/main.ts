import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { Request, Response } from "express";
import { db } from "./db.js";
import { AppModule } from "./app.module.js";
await db.initialize();
// Local development must not silently run against an outdated schema.
if (process.env.DB_AUTO_MIGRATE === "true" || (process.env.DB_AUTO_MIGRATE !== "false" && process.env.NODE_ENV !== "production" && process.argv[1]?.endsWith(".ts"))) await db.runMigrations();
const app = await NestFactory.create(AppModule);
app.use((req: Request, res: Response, next: () => void) => {
  if (
    req.method === "POST" &&
    (!(req.is("application/json") || (req.is("application/octet-stream") && /^\/api\/projects\/[^/]+\/attachments\/?$/.test(req.path))) ||
      req.headers["sec-fetch-site"] === "cross-site")
  )
    return res.sendStatus(403);
  next();
});
await app.listen(Number(process.env.PORT || 3090));
