import "dotenv/config";
import { DataSource, type QueryRunner } from "typeorm";
class CreateProjects1788000000000 {
  async up(q: QueryRunner) {
    await q.query(
      "CREATE TABLE atoms_projects(id uuid primary key, owner text not null, body jsonb not null, updated timestamptz default now())",
    );
  }
  async down() {
    throw Error("Manual rollback required");
  }
}
export const db = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  migrations: [CreateProjects1788000000000],
  synchronize: false,
});
