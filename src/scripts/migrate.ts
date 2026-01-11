import "dotenv/config";
import { Pool } from "pg";
import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set; cannot run migrations.");
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseUrl });

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, "..", "..", "sql");

async function main() {
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, f), "utf-8");
    console.log(`Applying ${f}...`);
    await pool.query(sql);
  }
  console.log("Migrations complete.");
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
