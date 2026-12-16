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
class CreatePublications1788000000001 {
  async up(q: QueryRunner) {
    await q.query("CREATE TABLE atoms_publications(slug uuid PRIMARY KEY, project_id uuid NOT NULL UNIQUE REFERENCES atoms_projects(id) ON DELETE CASCADE, version integer NOT NULL, artifact jsonb NOT NULL, updated timestamptz NOT NULL DEFAULT now())");
  }
  async down(q: QueryRunner) { await q.query("DROP TABLE atoms_publications"); }
}
class PublicationExpiry1788000000002 {
  async up(q:QueryRunner){await q.query("ALTER TABLE atoms_publications ADD COLUMN expires_at timestamptz");}
  async down(q:QueryRunner){await q.query("ALTER TABLE atoms_publications DROP COLUMN expires_at");}
}
class CreateAttachments1788000000003 {
  async up(q:QueryRunner){
    await q.query("CREATE TABLE atoms_attachments(id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES atoms_projects(id) ON DELETE CASCADE, name text NOT NULL, mime text NOT NULL, size bigint NOT NULL, storage text NOT NULL, object_key text NOT NULL, extracted text, created_at timestamptz NOT NULL DEFAULT now())");
    await q.query("CREATE INDEX atoms_attachments_project ON atoms_attachments(project_id)");
  }
  async down(q:QueryRunner){await q.query("DROP TABLE atoms_attachments");}
}
export const db = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  migrations: [CreateProjects1788000000000, CreatePublications1788000000001, PublicationExpiry1788000000002, CreateAttachments1788000000003],
  synchronize: false,
});
