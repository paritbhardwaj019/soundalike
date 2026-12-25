import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDatabase } from "./client";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");

const { db, close } = createDatabase(url, { max: 1 });
try {
  await db.execute(sql`create extension if not exists vector`);
  await migrate(db, { migrationsFolder: new URL("../migrations", import.meta.url).pathname });
} finally {
  await close();
}
