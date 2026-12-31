// Reads the text of a status page. Plain rules, so the same page always gives the same answer.
const OK = /^(status ok|(fully )?operational|online|up|available|normal|no known issues|no issues|all (systems|services) (are )?(operational|online|normal|up))\.?$/i;
const BAD = /^(status )?(down|degraded( performance)?|(partial|major|minor|full)( system| service)? outage|outage|partially degraded service|(partial|severe) degradation|service disruption|((some|major|minor|high|medium|low|known) )?(disruptions?|issues?)|unavailable)\.?$/i;
const PAST = /\b(had|was|were|resolved|last \d+ days)\b/i;
const NOT_A_NAME = /expanded|collapsed|subscribe|legend|history|^today$|\bago$/i;
const NEUTRAL = /^((under )?maintenance|no data|not monitored)$/i;
const HEADLINE_BAD = /\b((some|all|multiple|several) (services|systems) (are )?(down|affected|experiencing)|(partial|major|minor)( system| service)? outage|partially degraded service)\b/i;
const ACTIVE_INCIDENT = /^(investigating|identified|monitoring|update)\s*[-–]\s+\S/i;
const HISTORY = /^(past incidents|previous incidents|incident history)$/i;

// This app is for shops in India, so a problem listed only for other regions is a note, not a breakdown.
const ELSEWHERE = /middle east|africa|europe|latin america|north america|south america|united states|\bUSA?\b|\bUK\b|\bEU\b|canada|australia|japan|china|brazil/i;
const HERE = /india|asia|apac|global|worldwide/i;

const clean = (line) =>
  line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const IMAGE_STATE = /status_pages\/([a-z_]+)_small/i;

export function parseStatusPage(markdown) {
  const components = [];
  let headline = null;
  let incident = null;
  let name = null;
  let imageState = null;

  for (const raw of String(markdown ?? "").split(/\r?\n/)) {
    const image = raw.match(IMAGE_STATE)?.[1]?.toLowerCase();
    if (image) imageState = image === "operational" ? "ok" : /not_monitored|maintenance/.test(image) ? "unknown" : "bad";
    const line = clean(raw);
    if (!line) continue;
    if (HISTORY.test(line)) break;

    if (/^all (\w+ )?(systems|services) (are )?(operational|online|normal|up)/i.test(line)) {
      headline ??= { state: "ok", text: line.replace(/(operational)\1/i, "$1") };
      name = null;
      continue;
    }
    const state = OK.test(line) ? "ok" : BAD.test(line) ? "bad" : NEUTRAL.test(line) ? "unknown" : null;
    if (state) {
      // A status word with no name before it is a colour legend, not a result.
      if (name) components.push({ name, state, text: line });
      name = null;
      continue;
    }
    if (ACTIVE_INCIDENT.test(line)) incident ??= line.slice(0, 200);
    else if (line.length < 120 && HEADLINE_BAD.test(line) && !PAST.test(line)) headline = { state: "bad", text: line };
    if (imageState && line.length < 60) {
      components.push({ name: line, state: imageState, text: imageState === "ok" ? "Operational" : imageState === "bad" ? "Problem" : "Not monitored" });
      imageState = null;
      name = null;
      continue;
    }
    if (/^recent incidents$/i.test(line)) continue;
    name = line.length < 60 && !/^●/.test(line) && !NOT_A_NAME.test(line) ? line : null;
  }
  return { components, headline, incident, updated: findUpdated(markdown) };
}

const ZONES = { EST: "-0500", EDT: "-0400", UTC: "+0000", GMT: "+0000", IST: "+0530", PST: "-0800", PDT: "-0700" };

export function findUpdated(markdown) {
  const m = String(markdown ?? "").match(
    /updated\s+(?:on\s+)?([A-Z][a-z]{2,8})\.? (\d{1,2}),? (\d{4})(?: at)? (\d{1,2}):(\d{2})\s*([ap]m)\s*(EST|EDT|UTC|IST|PST|PDT|GMT(?:([+-])(\d{1,2}):?(\d{2})?)?)/i,
  );
  if (!m) return null;
  const [, month, day, year, hour, minute, half, zone, sign, zoneHour, zoneMinute] = m;
  const offset = sign ? `${sign}${zoneHour.padStart(2, "0")}${zoneMinute ?? "00"}` : ZONES[zone.toUpperCase()];
  const time = Date.parse(`${month.slice(0, 3)} ${day} ${year} ${hour}:${minute} ${half.toUpperCase()} GMT${offset}`);
  return Number.isNaN(time) ? null : time;
}

// Decides what the page says about the parts this shop cares about.
export function readOfficial(page, focus) {
  const chosen = focus ? page.components.filter((c) => focus.test(c.name)) : page.components;
  const list = chosen.length ? chosen : page.components;
  const allBroken = list.filter((c) => c.state === "bad");
  const broken = allBroken.filter((c) => !ELSEWHERE.test(c.name) || HERE.test(c.name));
  if (!broken.length && allBroken.length) {
    return { state: "warn", text: `Problem listed for another region: ${allBroken.slice(0, 2).map((c) => c.name).join("; ")}`, parts: list };
  }
  if (broken.length) return { state: "bad", text: broken.slice(0, 3).map((c) => `${c.name}: ${c.text}`).join("; "), parts: list };
  const allPartsOk = chosen.length > 0 && chosen.every((c) => c.state === "ok");
  // An open incident with no affected part listed may be about another country or product.
  if (page.incident && !(focus && allPartsOk)) return { state: "warn", text: `Open incident listed: ${page.incident}`, parts: list };
  if (page.headline?.state === "bad" && !(focus && allPartsOk)) return { state: "bad", text: page.headline.text, parts: list };
  const working = list.filter((c) => c.state === "ok");
  if (working.length) {
    const names = working.slice(0, 3).map((c) => c.name).join(", ");
    return { state: "ok", text: `Working: ${names}${working.length > 3 ? ` and ${working.length - 3} more` : ""}`, parts: list };
  }
  if (page.headline?.state === "ok") return { state: "ok", text: page.headline.text, parts: [] };
  return { state: "unknown", text: "The page did not show a clear status", parts: [] };
}
