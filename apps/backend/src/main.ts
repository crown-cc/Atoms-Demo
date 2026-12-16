import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { Request, Response } from "express";
import { db } from "./db.js";
import { AppModule } from "./app.module.js";
await db.initialize();
const app = await NestFactory.create(AppModule);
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
