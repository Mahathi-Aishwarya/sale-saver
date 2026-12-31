import test from "node:test";
import assert from "node:assert/strict";
import { findUpdated, parseStatusPage, readOfficial } from "../src/status.mjs";

const read = (text, focus) => readOfficial(parseStatusPage(text), focus);

test("a colour legend is not mistaken for an outage", () => {
  const page = "## All Systems Operational\n\nOperational\n\nDegraded Performance\n\nPartial Outage\n\nMajor Outage\n\nMaintenance\n\nAdmin\n\nOperational\n\nCheckout\n\nOperational\n\n## Past Incidents\n\nCheckout\n\nMajor Outage";
  assert.equal(read(page, /checkout/i).state, "ok");
});
test("a broken part is found and named", () => {
  const result = read("Storefront\n\nOperational\n\nCheckout\n\nPartial Outage", /checkout/i);
  assert.equal(result.state, "bad");
  assert.match(result.text, /Checkout: Partial Outage/);
});
test("a problem in a part this shop does not use is ignored", () => {
  const page = "## Partial System Outage\n\n**Investigating** - Point of sale is slow\n\nStorefront\n\nOperational\n\nPoint of Sale\n\nMajor Outage";
  assert.equal(read(page, /storefront/i).state, "ok");
});
test("an open incident with no part listed is a warning", () => {
  assert.equal(read("Checkout errors\n\n**Investigating** - We are looking into failed payments.").state, "warn");
});
test("Meta style pages", () => {
  const page = "[WhatsApp Business Platform](https://metastatus.com/w)\n\nWhatsApp Business Platform\n\nMajor disruptions\n\nCatalog\n\nNo known issues";
  assert.equal(read(page, /whatsapp/i).state, "bad");
  assert.equal(read(page, /catalog/i).state, "ok");
});
test("pages that show status as an icon", () => {
  const icon = (state) => `![](https://x.in/assets/status_pages/${state}_small-1.png)`;
  const page = `${icon("operational")}\nTracking\n\n100% uptime\n\n${icon("downtime")}\nAPI\n\n90% uptime\n\n${icon("not_monitored")}\nDashboard`;
  assert.equal(read(page, /tracking/i).state, "ok");
  assert.equal(read(page, /api/i).state, "bad");
  assert.equal(read(page, /dashboard/i).state, "unknown");
});
test("a page with no status is unknown, never OK", () => {
  assert.equal(read("Welcome to our help centre").state, "unknown");
  assert.equal(read("").state, "unknown");
});
test("page time is read with its time zone", () => {
  assert.equal(findUpdated("Last updated Dec 31, 2026 at 3:58am EST"), Date.UTC(2026, 11, 31, 8, 58));
  assert.equal(findUpdated("Last updated Dec 31, 2026 at 2:09pm GMT+5:30"), Date.UTC(2026, 11, 31, 8, 39));
  assert.equal(findUpdated("no time here"), null);
});
test("a note about the past is not a problem today", () => {
  assert.equal(read("Stripe API\n\nOnline\n\nStripe API had a partial outage.\n\nLegend:\n\nOperational\n\nPartial degradation").state, "ok");
});
test("a page headline and legend together stay OK", () => {
  assert.equal(read("All Production Systems OperationalOperational\n\n0 of 3 brands are expanded\n\nOperational\n\nMajor Outage").state, "ok");
});
test("a problem in another region is a note, not a breakdown", () => {
  assert.equal(read("SMS, Middle East & Africa\n\nDegraded Performance").state, "warn");
  assert.equal(read("SMS, Asia\n\nDegraded Performance").state, "bad");
});
