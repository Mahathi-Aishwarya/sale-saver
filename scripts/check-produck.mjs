// Shows which Produck services Sale Saver can use. Discovery only: it calls no provider.
// The key is read from .env, sent only to Produck, and never printed.
import { readFile } from "node:fs/promises";
import { createProduck } from "../src/produck.mjs";

const env = await readFile(new URL("../.env", import.meta.url), "utf8").catch(() => "");
const key = env.match(/^PRODUCK_API_KEY=(.*)$/m)?.[1].trim();
if (!key || key === "PASTE_YOUR_KEY_HERE") {
  console.log("No key yet. Copy .env.example to .env, put your key in it, and save.");
  process.exit(1);
}
const produck = createProduck({ key, onTrace: (t) => console.log(`${t.job.padEnd(6)} ${t.kind.padEnd(8)} ${t.name}: ${t.detail}`) });
try {
  const [read, search] = await Promise.all([produck.discover("read"), produck.discover("search")]);
  console.log(`\nUsable: ${read.length} page reader(s), ${search.length} search service(s)`);
} catch (error) {
  console.log("Problem:", String(error.message).replaceAll(key, "[key]"));
  process.exit(1);
}
