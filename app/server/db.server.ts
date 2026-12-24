import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";

export type Db = Pick<pg.PoolClient, "query">;

const shared = globalThis as { bingoPool?: pg.Pool };

export function db(): pg.Pool {
  if (!shared.bingoPool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não configurada.");
    const pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (error) => console.error("Conexão ociosa perdida:", error.message));
    attachDatabasePool(pool);
    shared.bingoPool = pool;
  }
  return shared.bingoPool;
}

export async function transaction<T>(
  run: (tx: Db) => Promise<T>,
  mode: "read committed" | "repeatable read" = "read committed",
): Promise<T> {
  const client = await db().connect();
  let broken = false;
  try {
    await client.query(`begin isolation level ${mode}`);
    const result = await run(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => (broken = true));
    throw error;
  } finally {
    client.release(broken);
  }
}
