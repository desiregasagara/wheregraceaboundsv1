// A fresh, empty local D1 database (the same engine Cloudflare runs) with every
// migration applied. Nothing is saved to disk, so each test file starts clean.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";

const MIGRATIONS = join(import.meta.dirname, "../../../migrations");

/** Splits a migration into statements, dropping `--` comments. */
export function statements(sql: string): string[] {
  return sql
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function testDatabase() {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: "wrangler.jsonc",
    persist: false,
  });
  const db = proxy.env.DB;
  for (const file of readdirSync(MIGRATIONS).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8");
    await db.batch(statements(sql).map((s) => db.prepare(s)));
  }
  return { db, dispose: () => proxy.dispose() };
}
