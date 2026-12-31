// Small local server. The Produck key stays here and never reaches the browser.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createAgent } from "./src/agent.mjs";
import { DEFAULTS, KNOWN, STEPS } from "./src/services.mjs";

const PORT = Number(process.env.PORT) || 4173;
const at = (path) => new URL(path, import.meta.url);
const FILES = { "/": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"], "/scene.js": ["scene.js", "text/javascript"], "/style.css": ["style.css", "text/css"] };
const REPLAY = JSON.parse(await readFile(at("replay/shopify-2023-03-13.json"), "utf8"));

async function readKey() {
  if (process.env.PRODUCK_API_KEY) return process.env.PRODUCK_API_KEY.trim();
  const text = await readFile(at(".env"), "utf8").catch(() => "");
  const key = text.match(/^PRODUCK_API_KEY=(.*)$/m)?.[1].trim().replace(/^["']|["']$/g, "");
  return key && key !== "PASTE_YOUR_KEY_HERE" ? key : null;
}
const loadSaved = async () => JSON.parse(await readFile(at("data/saved.json"), "utf8").catch(() => "{}"));
async function save(value) {
  await mkdir(at("data/"), { recursive: true });
  await writeFile(at("data/saved.json"), JSON.stringify(value, null, 2));
}

async function readJson(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 10_000) throw new Error("Request is too large");
  }
  return JSON.parse(text || "{}");
}
function cleanList(input) {
  const seen = new Set();
  const list = (Array.isArray(input) ? input : [])
    .map((item) => ({ name: String(item?.name ?? "").replace(/[^\p{L}\p{N} .&+-]/gu, "").trim().slice(0, 40), step: String(item?.step ?? "") }))
    .filter(({ name }) => name && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()));
  return list.slice(0, 8);
}
const send = (res, code, value) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(value));

async function check(req, res, replay) {
  const list = cleanList((await readJson(req)).services);
  if (!list.length) return send(res, 400, { error: "Add at least one service first." });
  const key = await readKey();
  if (!key) return send(res, 400, { error: "No Produck key found. Add it to the .env file and try again." });

  res.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
  const emit = (event) => res.write(`${JSON.stringify(event)}\n`);
  try {
    const saved = await loadSaved();
    const wasSaved = Boolean(saved.recipes?.routes);
    const agent = createAgent({ key, emit, recipes: saved.recipes ?? {} });
    const out = replay ? await agent.replay(REPLAY, list) : await agent.run(list);
    const next = { ...saved, recipes: out.recipes };
    if (!replay) {
      // Only runs that did the same work over the same services can be compared.
      const same = list.map((s) => s.name.toLowerCase()).sort().join("|");
      const run = { ms: out.totals.ms, calls: out.totals.produckCalls, checked: out.totals.checked, searched: out.totals.searched, total: out.totals.total };
      const before = saved.compare?.same === same ? saved.compare : { same };
      next.compare = { ...before, [wasSaved ? "again" : "first"]: run };
      const { first, again } = next.compare;
      if (first && again && first.checked === again.checked && first.searched === again.searched) emit({ type: "compare", first: next.compare.first, again: next.compare.again });
    }
    await save(next);
  } catch (error) {
    emit({ type: "error", message: String(error.message).replaceAll(key, "[key]") });
  }
  res.end();
}

createServer(async (req, res) => {
  try {
    // Only this computer's own page may use the key.
    const host = req.headers.host ?? "";
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return send(res, 403, { error: "Open this on localhost." });
    const { pathname } = new URL(req.url, `http://${host}`);
    if (req.method === "GET" && FILES[pathname]) {
      const [file, type] = FILES[pathname];
      return res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }).end(await readFile(at(`public/${file}`)));
    }
    if (req.method === "GET" && pathname === "/api/config") {
      const defaults = DEFAULTS.map((name) => ({ name, steps: Object.keys(KNOWN[name.toLowerCase()].steps) }));
      return send(res, 200, { steps: STEPS, defaults, hasKey: Boolean(await readKey()), replay: { service: REPLAY.service, started: REPLAY.started } });
    }
    if (req.method === "POST" && pathname.startsWith("/api/")) {
      if (req.headers.origin && req.headers.origin !== `http://${host}`) return send(res, 403, { error: "Not allowed from another site." });
      if (pathname === "/api/check") return await check(req, res, false);
      if (pathname === "/api/replay") return await check(req, res, true);
      if (pathname === "/api/forget") return await save({}), send(res, 200, { ok: true });
    }
    send(res, 404, { error: "Not found" });
  } catch (error) {
    if (!res.headersSent) send(res, 400, { error: "That request could not be read." });
    else res.end();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Sale Saver is running at http://localhost:${PORT}`));
