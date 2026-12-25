import { createDatabase } from "@soundalike/db";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { TEST_DATABASE_URL } from "./database-url";

const name = new URL(TEST_DATABASE_URL).pathname.slice(1);
const admin = createDatabase(new URL("/postgres", TEST_DATABASE_URL).href, { max: 1 });
try {
  await admin.db.execute(sql.raw(`drop database if exists ${name} with (force)`));
  await admin.db.execute(sql.raw(`create database ${name}`));
} finally {
  await admin.close();
}

const { db, close } = createDatabase(TEST_DATABASE_URL, { max: 1 });
try {
  await db.execute(sql`create extension if not exists vector`);
  await migrate(db, {
    migrationsFolder: new URL("../../../packages/db/migrations", import.meta.url).pathname,
  });
} finally {
  await close();
}
