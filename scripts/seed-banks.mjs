// scripts/seed-banks.mjs — seed the 6 content banks into DuckDB.
// Idempotent (ON CONFLICT upsert). Run once: node scripts/seed-banks.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { initDb, upsertBank, closeDb } from "../server/db.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const BANKS_DIR = join(ROOT, "content", "banks");

// Mirrors the BANK_FILES map in server/content.js.
const BANK_FILES = {
  fibbage:            "fibbage.json",
  split_the_room:     "split_the_room.json",
  quixort:            "quixort.json",
  survive_the_internet: "survive_the_internet.json",
  bracketeering:      "bracketeering.json",
  tee_ko:             "tee_ko.json",
};

await initDb();

let seeded = 0;
for (const [gameId, file] of Object.entries(BANK_FILES)) {
  const raw = readFileSync(join(BANKS_DIR, file), "utf8");
  await upsertBank(gameId, raw);
  seeded++;
  console.log(`[seed] ${gameId} ← ${file}`);
}

console.log(`[seed] done — ${seeded} banks seeded into DuckDB.`);
await closeDb();
