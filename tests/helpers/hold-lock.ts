import { Database } from "bun:sqlite";

const [path, mode, holdMs] = process.argv.slice(2);
const db = new Database(path, { create: true });
db.exec(`PRAGMA journal_mode = ${mode}`);
db.exec("CREATE TABLE IF NOT EXISTS held (id INTEGER)");
db.exec("BEGIN IMMEDIATE");
db.exec("INSERT INTO held VALUES (1)");
console.log("locked");
await Bun.sleep(Number(holdMs));
db.exec("COMMIT");
db.close();
