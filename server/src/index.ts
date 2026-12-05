import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { JsonFileStore } from "./store.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const dataFile = process.env.DATA_FILE ?? path.resolve(here, "../../data/wellstack.json");
const staticDir = process.env.STATIC_DIR ?? path.resolve(here, "../../client/dist");

// DECOY_SECRET should be set (and stable) in production so decoy salts for
// unknown usernames don't change across restarts, which would leak existence.
const decoySecret = process.env.DECOY_SECRET ? Buffer.from(process.env.DECOY_SECRET, "base64") : randomBytes(32);
if (!process.env.DECOY_SECRET && process.env.NODE_ENV === "production") {
  console.warn("[wellstack] DECOY_SECRET not set; generate one with: openssl rand -base64 32");
}

const store = await JsonFileStore.open(dataFile);
const app = createApp({ store, decoySecret, staticDir: process.env.NODE_ENV === "production" ? staticDir : undefined });
app.listen(port, () => console.log(`[wellstack] API listening on http://localhost:${port}`));
