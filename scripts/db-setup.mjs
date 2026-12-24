// Cria as tabelas (db/schema.sql). Seguro para rodar várias vezes.
import { readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  if (process.env.VERCEL) {
    console.warn("DATABASE_URL ausente: conecte o Neon e faça um novo deploy.");
    process.exit(0);
  }
  console.error("Defina DATABASE_URL no arquivo .env.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
  console.log("Banco pronto.");
} finally {
  await client.end();
}
