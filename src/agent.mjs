import { createProduck } from "./produck.mjs";
import { parseStatusPage, readOfficial } from "./status.mjs";
import { ALTERNATIVES, STEPS, describeService } from "./services.mjs";
import { makePlan } from "./plan.mjs";

const HOUR = 3600_000;
const NOT_OFFICIAL = /statusgator|downdetector|isdown|isitdown|downforeveryone|glitchmap|host-?tracker|brokentoday|vulnpulse|statusfield|pingdom|uptimerobot|saashub|reddit|x\.com|twitter|facebook\.com|wikipedia|youtube/i;
const TROUBLE = "(outage|down|not working|disruptions?|disrupted|failing|failures?|crash(ed)?)";
const NOT_NEWS = /\?|^(is|are|why|how|what)\b|\b(history|guide|playbook|how to|tips|status page|radar)\b/i;

const hostOf = (url) => {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.hostname : null;
  } catch {
    return null;
  }
};
const decode = (text) => String(text ?? "").replace(/&#8217;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');

// Providers name things differently, so bring results to one shape.
export function normalResults(body) {
  return (body?.results ?? []).map((r) => ({
    url: r.url,
    title: decode(r.title),
    date: Date.parse(r.publishedDate ?? r.published_date ?? "") || null,
    text: decode(r.text ?? r.content ?? (r.highlights ?? []).join(" ")),
  }));
}

export function pickStatusPage(results, service) {
  const brand = (service.brand ?? service.name.split(/\s+/)[0]).toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const result of results) {
    const host = hostOf(result.url);
    if (!host || NOT_OFFICIAL.test(host)) continue;
    if (service.host) {
      if (host === service.host) return `https://${host}/`;
      continue;
    }
    const ownSite = host.replace(/[^a-z0-9]/g, "").includes(brand);
    if (brand.length > 2 && ownSite && /status/i.test(result.url)) return /status/i.test(host) ? `https://${host}/` : result.url;
  }
  return null;
}

// Keeps only dated headlines from the last day that say this exact service is in trouble.
export function pickReports(results, service, now) {
  const about = service.about ?? service.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const inTrouble = new RegExp(`\\b(${about})\\b.{0,40}\\b${TROUBLE}\\b|\\b${TROUBLE}\\b.{0,20}\\b(${about})\\b`, "i");
  const hosts = new Set();
  const stories = [];
  return results.filter((r) => {
    const host = hostOf(r.url);
    const fresh = r.date && now - r.date < 24 * HOUR && r.date - now < HOUR;
    if (!host || hosts.has(host) || !fresh || NOT_OFFICIAL.test(host)) return false;
    if (!inTrouble.test(r.title) || NOT_NEWS.test(r.title)) return false;
    // Sites that copy the same headline count once.
    const words = r.title.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
    if (stories.some((old) => words.filter((w) => old.includes(w)).length > words.length * 0.6)) return false;
    hosts.add(host);
    stories.push(words);
    return true;
  });
}

export function decide(official, reports) {
  if (official.state === "bad") return "confirmed";
  if (official.state === "warn" || reports.length >= 2) return "possible";
  return official.state === "ok" ? "ok" : "unchecked";
}

export function createAgent({ key, emit = () => {}, recipes = {}, now = Date.now, fetchImpl }) {
  const trace = (entry) => emit({ type: "trace", ...entry });
  const produck = createProduck({ key, onTrace: trace, fetchImpl });
  let routes = recipes.routes;

  async function prepare() {
    if (routes?.read?.length && routes?.search?.length) {
      trace({ kind: "reused", name: "Saved check", detail: "using the services that worked last time" });
      return;
    }
    const [read, search] = await Promise.all([produck.discover("read"), produck.discover("search")]);
    if (!read.length && !search.length) throw new Error("Produck did not offer any usable service");
    routes = { read, search };
  }

  // Tries each route in order, and says so when it has to switch.
  async function firstThatWorks(list, makeBody, accept, purpose) {
    let lastError = "no usable service";
    for (const [index, route] of list.entries()) {
      try {
        const result = accept(await produck.call(route, makeBody(route)));
        if (index > 0) trace({ kind: "backup", name: route.provider, detail: `took over: ${purpose}` });
        return { result, via: route.provider };
      } catch (error) {
        lastError = error.message;
        trace({ kind: "failed", name: route.provider, detail: `${purpose}: ${error.message}` });
      }
    }
    throw new Error(lastError);
  }

  const searchBody = (query, { days, site } = {}) => (route) => {
    const has = (name) => route.props.includes(name);
    const body = { query };
    if (has("numResults")) body.numResults = 6;
    if (has("max_results")) body.max_results = 6;
    if (days && has("startPublishedDate")) body.startPublishedDate = new Date(now() - days * 24 * HOUR).toISOString();
    if (days && has("time_range")) Object.assign(body, { time_range: "day", topic: "news" });
    if (site && has("includeDomains")) body.includeDomains = [site];
    if (has("contents")) body.contents = site ? { text: { maxCharacters: 6000 }, maxAgeHours: 0 } : { highlights: true };
    return body;
  };

  async function findPage(service) {
    const saved = recipes.pages?.[service.name.toLowerCase()];
    if (saved) return { url: saved, how: "saved" };
    try {
      const { result } = await firstThatWorks(
        routes.search,
        searchBody(`${service.name} official status page`),
        normalResults,
        `find the ${service.name} status page`,
      );
      const url = pickStatusPage(result, service);
      if (url) return { url, how: "found" };
    } catch {
      // The known address below may still work.
    }
    return service.host ? { url: `https://${service.host}/`, how: "on file" } : null;
  }

  // Reads the page as it is now. An old copy is refused, because it could hide a problem.
  async function readPage(url, service) {
    const accept = (body) => {
      const text = body?.data?.markdown ?? normalResults(body)[0]?.text;
      if (!text) throw new Error("no page text came back");
      const page = parseStatusPage(text);
      if (page.updated && now() - page.updated > HOUR) throw new Error("gave an old copy of the page");
      return page;
    };
    const site = new URL(url).hostname;
    const readers = [
      ...routes.read.map((route) => ({ ...route, mode: "read" })),
      ...routes.search.filter((r) => r.props.includes("includeDomains") && r.props.includes("contents")).map((route) => ({ ...route, mode: "search" })),
    ];
    const makeBody = (route) => {
      if (route.mode === "search") return searchBody(`${service.name} status`, { site })(route);
      const fresh = new URL(url);
      fresh.searchParams.set("fresh", String(now())); // stops the reader from using its saved copy
      const body = { url: fresh.href };
      if (route.props.includes("formats")) body.formats = ["markdown"];
      if (route.props.includes("maxAge")) body.maxAge = 0;
      return body;
    };
    return firstThatWorks(readers, makeBody, accept, `read the ${service.name} status page`);
  }

  async function checkOfficial(service) {
    const found = await findPage(service);
    if (!found) return { official: { state: "unknown", text: "No official status page found" }, parts: {} };
    try {
      const { result: page, via } = await readPage(found.url, service);
      const parts = Object.fromEntries(Object.entries(service.steps).map(([step, focus]) => [step, readOfficial(page, focus)]));
      const all = Object.values(parts);
      const worst = all.find((p) => p.state === "bad") ?? all.find((p) => p.state === "warn") ?? all.find((p) => p.state === "unknown") ?? all[0];
      return { official: { state: worst.state, text: [...new Set(all.filter((p) => p.state === worst.state).map((p) => p.text))].join(". "), url: found.url, via, at: now(), pageTime: page.updated, verified: Boolean(service.host) }, parts, page: found.url };
    } catch (error) {
      return { official: { state: "unknown", text: `Could not read the page (${error.message})`, url: found.url }, parts: {} };
    }
  }

  async function checkReports(service) {
    try {
      const { result, via } = await firstThatWorks(
        routes.search,
        searchBody(`${service.name} outage today India`, { days: 1 }),
        (body) => {
          const results = normalResults(body);
          if (results.length && !results.some((r) => r.date)) throw new Error("gave stories with no dates");
          return results;
        },
        `look for ${service.name} problem reports`,
      );
      return { reports: pickReports(result, service, now()).map(({ url, title, date }) => ({ url, title, date })), via, searched: true };
    } catch {
      return { reports: [], searched: false };
    }
  }

  async function checkService(service, { withReports = true } = {}) {
    const [officialPart, reportPart] = await Promise.all([checkOfficial(service), withReports ? checkReports(service) : { reports: [], searched: false }]);
    const { official, parts, page } = officialPart;
    const steps = Object.fromEntries(
      Object.keys(service.steps).map((step) => [step, decide(parts[step] ?? official, reportPart.reports)]),
    );
    return { name: service.name, kind: service.kind, steps, verdict: decide(official, reportPart.reports), official, ...reportPart, page };
  }

  async function findReplacement(culprit, mine) {
    const option = ALTERNATIVES[culprit.kind];
    const names = option.names.filter((name) => name !== culprit.name).slice(0, 3);
    // The first one confirmed working is enough. The owner is losing money while we wait.
    const working = await Promise.any(
      names.map(async (name) => {
        const result = await checkService(describeService(name, null), { withReports: false });
        if (result.verdict !== "ok") throw new Error(`${name} is not confirmed`);
        return result;
      }),
    ).catch(() => null);
    trace({ kind: "replacement", name: working?.name ?? "None", detail: working ? "checked now, no problem found" : `could not confirm that ${names.join(" or ")} is working` });
    if (!working) return { found: false, tried: names };
    return { found: true, name: working.name, use: option.use, already: mine.includes(working.name), url: working.official.url };
  }

  async function run(list) {
    const started = now();
    await prepare();
    const services = list.map(({ name, step }) => describeService(name, step));
    const results = await Promise.all(
      services.map(async (service) => {
        emit({ type: "checking", name: service.name, steps: Object.keys(service.steps) });
        const result = await checkService(service);
        emit({ type: "service", result });
        return result;
      }),
    );
    const { steps, culprit } = summarise(results);
    const plan = makePlan(culprit, results.filter((r) => r.verdict === "unchecked").map((r) => r.name));
    const replacement = culprit ? await findReplacement(culprit, results.map((r) => r.name)) : null;
    const pages = Object.fromEntries(results.filter((r) => r.page).map((r) => [r.name.toLowerCase(), r.page]));
    const totals = { ms: now() - started, ...produck.stats, checked: results.filter((r) => r.verdict !== "unchecked").length, searched: results.filter((r) => r.searched).length, total: results.length };
    emit({ type: "done", steps, culprit: culprit?.name ?? null, plan, replacement, totals, reused: Boolean(recipes.routes) });
    // Forget what stopped working, so the next check looks again.
    const kept = { ...recipes.pages };
    for (const r of results) if (!r.page) delete kept[r.name.toLowerCase()];
    // Services that could not read any news are not saved, or every later check would skip the news too.
    return { recipes: totals.checked ? { routes: totals.searched ? routes : undefined, pages: { ...kept, ...pages } } : {}, totals };
  }

  // Shows a real past outage from the provider's own record. Only the replacement is checked live.
  async function replay(record, list) {
    const started = now();
    emit({ type: "replay", record }); // first, so nothing red is ever shown without the label
    const services = list.map(({ name, step }) => describeService(name, step));
    if (!services.some((s) => s.name === record.service)) services.unshift(describeService(record.service));
    const results = services.map((service) => {
      const base = { name: service.name, kind: service.kind, reports: [], searched: false };
      if (service.name !== record.service) {
        const steps = Object.fromEntries(Object.keys(service.steps).map((step) => [step, "unchecked"]));
        return { ...base, steps, verdict: "unchecked", official: { state: "unknown", text: "Not part of this replay" } };
      }
      const steps = Object.fromEntries(
        Object.entries(service.steps).map(([step, focus]) => [step, record.parts.some((part) => !focus || focus.test(part)) ? "confirmed" : "ok"]),
      );
      return { ...base, steps, verdict: "confirmed", official: { state: "bad", text: record.title, url: record.source, at: Date.parse(record.started), verified: true } };
    });
    for (const result of results) emit({ type: "service", result });
    const { steps, culprit } = summarise(results);
    await prepare();
    const replacement = await findReplacement(culprit, services.map((s) => s.name));
    const totals = { ms: now() - started, ...produck.stats, checked: 1, total: results.length };
    emit({ type: "done", steps, culprit: culprit.name, plan: makePlan(culprit), replacement, totals, reused: Boolean(recipes.routes), replay: true });
    return { recipes: { routes, pages: recipes.pages ?? {} }, totals };
  }

  return { run, replay };
}

const RANK = ["confirmed", "possible", "unchecked", "ok"];

export function summarise(results) {
  const steps = STEPS.map(({ id }) => {
    const verdicts = results.filter((r) => r.steps[id]).map((r) => r.steps[id]);
    return { id, verdict: RANK.find((rank) => verdicts.includes(rank)) ?? "none" };
  });
  let culprit = null;
  for (const wanted of ["confirmed", "possible"]) {
    const step = steps.find((s) => s.verdict === wanted);
    if (!step) continue;
    const service = results.find((r) => r.steps[step.id] === wanted);
    culprit = { ...service, verdict: wanted, step: step.id };
    break;
  }
  return { steps, culprit };
}
