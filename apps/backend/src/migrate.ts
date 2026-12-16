import { db } from "./db.js";
await db.initialize();
await db.runMigrations();
await db.destroy();
