// Talks to Produck: discovers a usable route for a job, calls it, and falls back to the next one.
const BASE = "https://agentic.tryproduck.com/api/v1";

export const JOBS = {
  read: { need: "url", ask: "scrape a web page and return its text", routeQuery: "scrape" },
  search: { need: "query", ask: "search the web for recent news", routeQuery: "search" },
};

// Request schemas can be nested in allOf, so collect every property and required name.
export function flatten(schema, out = { props: new Set(), required: new Set() }) {
  if (!schema || typeof schema !== "object") return out;
  for (const name of Object.keys(schema.properties ?? {})) out.props.add(name);
  for (const name of schema.required ?? []) out.required.add(name);
  for (const part of schema.allOf ?? []) flatten(part, out);
  return out;
}

export function judgeRoute(route, job) {
  const { props, required } = flatten(route.card?.requestBody);
  if (route.auth_status === "connect_required") return { ok: false, why: "needs its own sign-in" };
  if (route.method !== "POST" || !props.has(job.need)) return { ok: false, why: `does not take a ${job.need}` };
  const extra = [...required].filter((name) => name !== job.need);
  if (extra.length || route.card?.requiredParams?.length) return { ok: false, why: "needs details we do not have" };
  return { ok: true, props: [...props] };
}

// Long replies arrive as cut-off JSON text. Recover the page text instead of losing the whole reply.
export function openBody(body) {
  if (typeof body !== "string") return body;
  try {
    return JSON.parse(body);
  } catch {
    const text = body.match(/"markdown":"((?:[^"\\]|\\.)*)/s)?.[1];
    if (!text) return null;
    return { data: { markdown: JSON.parse(`"${text.replace(/\\u[0-9a-f]{0,3}$/i, "")}"`) } };
  }
}

export function createProduck({ key, onTrace = () => {}, fetchImpl = fetch }) {
  const stats = { produckCalls: 0, discoveryCalls: 0 };

  async function send(method, path, body, timeout = 45000) {
    stats.produckCalls++;
    const res = await fetchImpl(`${BASE}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    if (res.status === 401 || res.status === 403) throw new Error("Produck did not accept the API key");
    if (!res.ok) throw new Error(`Produck answered HTTP ${res.status}`);
    return res.json();
  }
  const post = (path, body) => send("POST", path, body);

  // Search results show a short schema. The full one can list more options, such as fresh page text.
  async function allProps(route, short, need) {
    stats.discoveryCalls++;
    const props = new Set(short);
    try {
      const { schema } = await send("GET", `routes/${encodeURIComponent(route.routeId)}`);
      for (const part of Object.values(schema?.references ?? {})) {
        if (part?.properties?.[need]) for (const name of Object.keys(part.properties)) props.add(name);
      }
    } catch {
      // The short schema is enough to make a basic call.
    }
    return [...props];
  }

  async function discover(jobName) {
    const job = JOBS[jobName];
    stats.discoveryCalls++;
    const { providers = [] } = await post("search", { query: job.ask });
    const found = await Promise.all(
      providers.map(async (provider) => {
        stats.discoveryCalls++;
        const ask = () => post("search", { query: job.routeQuery, provider: provider.id });
        try {
          // One slow answer must not hide a good provider, so ask a second time.
          const { candidates = [] } = await ask().catch(ask);
          return { provider, candidates };
        } catch (error) {
          return { provider, candidates: [], error: error.message };
        }
      }),
    );
    const usable = [];
    for (const { provider, candidates, error } of found) {
      const judged = candidates.map((route) => ({ route, ...judgeRoute(route, job) }));
      const good = judged.find((item) => item.ok);
      if (good) {
        usable.push({ id: good.route.routeId, provider: provider.name, props: await allProps(good.route, good.props, job.need) });
        onTrace({ kind: "picked", job: jobName, name: provider.name, detail: `${good.route.routeId} fits and works without another sign-in` });
      } else {
        const reasons = judged.map((item) => item.why);
        const why = error ?? (reasons.includes("needs its own sign-in") ? "needs its own sign-in" : reasons[0]) ?? "has no matching route";
        onTrace({ kind: "rejected", job: jobName, name: provider.name, detail: why });
      }
    }
    // Dated results come first: an undated story cannot prove a problem is happening today.
    return usable.sort((a, b) => b.props.includes("startPublishedDate") - a.props.includes("startPublishedDate"));
  }

  async function call(route, body) {
    const reply = await post("call", { route_id: route.id, body });
    if (reply.status < 200 || reply.status >= 300) throw new Error(`${route.provider} answered HTTP ${reply.status}`);
    return openBody(reply.body);
  }

  return { discover, call, stats };
}
