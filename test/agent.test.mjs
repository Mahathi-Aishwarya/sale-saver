import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createAgent, decide, pickReports, pickStatusPage } from "../src/agent.mjs";
import { openBody } from "../src/produck.mjs";
import { describeService } from "../src/services.mjs";

const NOW = Date.parse("2026-12-31T09:00:00Z");
const schema = (required, ...names) => ({ requestBody: { required, properties: Object.fromEntries(names.map((n) => [n, {}])) }, requiredParams: [] });
const ROUTES = {
  reader: { routeId: "reader:post:/scrape", method: "POST", auth_status: "instant", card: schema(["url"], "url", "formats", "maxAge") },
  finder: { routeId: "finder:post:/search", method: "POST", auth_status: "instant", card: schema(["query"], "query", "contents", "includeDomains", "startPublishedDate") },
  locked: { routeId: "locked:post:/search", method: "POST", auth_status: "connect_required", card: schema(["query"], "query", "url") },
};

// A stand-in for Produck, so tests need no key and no network.
function fakeProduck({ page = () => "All Systems Operational", backup, news = [], slowFinder = 0 }) {
  const calls = [];
  const fetchImpl = async (url, { method, body }) => {
    if (method === "GET") return { ok: true, status: 200, json: async () => ({ schema: { references: {} } }) };
    const data = JSON.parse(body);
    calls.push(data);
    const reply = (json) => ({ ok: true, status: 200, json: async () => json });
    if (url.endsWith("/search")) {
      if (!data.provider) return reply({ providers: Object.keys(ROUTES).map((id) => ({ id, name: id })) });
      if (data.provider === "finder" && slowFinder-- > 0) return { ok: false, status: 504 };
      return reply({ candidates: [ROUTES[data.provider]] });
    }
    if (data.route_id.startsWith("reader")) {
      const text = page(data.body.url);
      return reply(text === null ? { status: 502 } : { status: 200, body: { data: { markdown: text } } });
    }
    if (data.body.includeDomains) return reply({ status: 200, body: { results: [{ url: "https://x", text: backup }] } });
    if (data.body.startPublishedDate) return reply({ status: 200, body: { results: news } });
    return reply({ status: 200, body: { results: [] } });
  };
  return { fetchImpl, calls };
}
async function run(fake, list, extra = {}) {
  const events = [];
  const agent = createAgent({ key: "test", now: () => NOW, emit: (e) => events.push(e), fetchImpl: fake.fetchImpl, ...extra });
  const out = await agent.run(list.map((name) => ({ name })));
  return { events, out, done: events.at(-1), services: Object.fromEntries(events.filter((e) => e.type === "service").map((e) => [e.result.name, e.result])) };
}

test("a broken checkout is named, planned for, and given a checked replacement", async () => {
  const fake = fakeProduck({ page: (url) => (url.includes("cashfree") ? "Payment Gateway\n\nMajor Outage" : "All Systems Operational") });
  const { done, services, events } = await run(fake, ["Shopify", "Cashfree"]);
  assert.equal(services.Cashfree.verdict, "confirmed");
  assert.equal(done.culprit, "Cashfree");
  assert.equal(done.plan.steps.length, 3);
  assert.ok(done.plan.messages.te);
  assert.equal(done.replacement.found, false, "no replacement is claimed when none could be checked");
  assert.ok(events.some((e) => e.kind === "rejected" && e.name === "locked"));
});
test("the backup reader takes over when the first one fails", async () => {
  const fake = fakeProduck({ page: () => null, backup: "Checkout\n\nOperational\n\nStorefront\n\nOperational" });
  const { services, events } = await run(fake, ["Shopify"]);
  assert.equal(services.Shopify.verdict, "ok");
  assert.equal(services.Shopify.official.via, "finder");
  assert.ok(events.some((e) => e.kind === "backup"));
});
test("an old copy of a page is refused", async () => {
  const old = "All services are online\n\nLast updated Dec 30, 2026 at 12:56pm EST";
  const { services, done } = await run(fakeProduck({ page: () => old, backup: old }), ["Shiprocket"]);
  assert.equal(services.Shiprocket.verdict, "unchecked");
  assert.match(done.plan.steps.join(" "), /could not check/);
});
test("a saved check skips discovery", async () => {
  const fake = fakeProduck({});
  const first = await run(fake, ["Shopify"]);
  const second = await run(fakeProduck({}), ["Shopify"], { recipes: first.out.recipes });
  assert.ok(first.done.totals.discoveryCalls > 0);
  assert.equal(second.done.totals.discoveryCalls, 0);
  assert.ok(second.done.totals.produckCalls < first.done.totals.produckCalls);
});
test("a provider that fails once during discovery is asked again", async () => {
  const { services } = await run(fakeProduck({ slowFinder: 1 }), ["Shopify"]);
  assert.equal(services.Shopify.searched, true);
});
test("a check that could not read the news is not saved for reuse", async () => {
  const undated = [{ url: "https://a.in", title: "Shopify down" }];
  const { out, services } = await run(fakeProduck({ news: undated }), ["Shopify"]);
  assert.equal(services.Shopify.searched, false);
  assert.equal(out.recipes.routes, undefined);
  assert.ok(out.recipes.pages.shopify, "the page that worked is still remembered");
});
test("two fresh, separate reports make a problem possible, not confirmed", () => {
  const story = (host, title, hoursAgo) => ({ url: `https://${host}/a`, title, date: NOW - hoursAgo * 3600_000 });
  const service = describeService("WhatsApp Business");
  const good = [story("a.in", "WhatsApp down for users in India", 2), story("b.in", "WhatsApp outage hits Mumbai", 3)];
  assert.equal(decide({ state: "ok" }, pickReports(good, service, NOW)), "possible");
  const weak = [story("a.in", "WhatsApp down for users", 50), story("c.in", "WhatsApp outage history", 1), story("downdetector.in", "WhatsApp outage", 1), { ...good[0], date: null }];
  assert.equal(pickReports(weak, service, NOW).length, 0);
});
test("only an official looking page is accepted", () => {
  const stripe = describeService("Stripe", "pay");
  assert.equal(pickStatusPage([{ url: "https://statusgator.com/services/stripe" }, { url: "https://status.stripe.com/" }], stripe), "https://status.stripe.com/");
  assert.equal(pickStatusPage([{ url: "javascript:alert(1)" }, { url: "https://example.com/stripe-status" }], stripe), null);
});
test("the replay uses the real record and does not judge other services", async () => {
  const record = JSON.parse(readFileSync(new URL("../replay/shopify-2023-03-13.json", import.meta.url)));
  const events = [];
  const agent = createAgent({ key: "test", now: () => NOW, emit: (e) => events.push(e), fetchImpl: fakeProduck({}).fetchImpl });
  await agent.replay(record, [{ name: "Shopify" }, { name: "Cashfree" }]);
  const done = events.at(-1);
  assert.equal(events[0].type, "replay", "the replay label comes before any result");
  assert.equal(done.culprit, "Shopify");
  assert.deepEqual(done.steps.map((s) => s.verdict), ["confirmed", "confirmed", "none", "none"]);
  assert.equal(events.find((e) => e.result?.name === "Cashfree").result.verdict, "unchecked");
});
test("weak headlines are not counted as reports", () => {
  const at = (host, title) => ({ url: `https://${host}/`, title, date: NOW - 3600_000 });
  const google = describeService("Google Ads", "find");
  assert.equal(pickReports([at("a.com", "Is Google Search Down or Changing Today?"), at("b.com", "Microsoft cloud service outage occurs, with reports for AWS and Google.")], google, NOW).length, 0);
  assert.equal(pickReports([at("a.com", "Shopify Outage Playbook: How to Keep Taking Orders")], describeService("Shopify"), NOW).length, 0);
  const twilio = describeService("Twilio", "message");
  const copied = [at("a.com", "Twilio outage: SMS Delivery Delays and Failures to Multiple Networks"), at("b.com", "Twilio outage: SMS Delivery Delays and Failures to Multiple Networks - News")];
  assert.equal(pickReports(copied, twilio, NOW).length, 1);
});
test("a cut-off reply still gives its page text", () => {
  const body = JSON.stringify({ data: { markdown: "Checkout\n\nMajor \"Outage\"" } });
  assert.equal(openBody(body.slice(0, -6)).data.markdown.startsWith("Checkout\n\nMajor"), true);
  assert.equal(openBody("not json"), null);
});
