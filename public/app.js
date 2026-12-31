const $ = (id) => document.getElementById(id);
const LABEL = { ok: "No problem found", possible: "Possible problem", confirmed: "Problem confirmed", unchecked: "Could not check", none: "No service added", checking: "Checking", idle: "Not checked yet" };
const MARK = { ok: "✓", possible: "?", confirmed: "✕", unchecked: "–" };
const CHOICE = { picked: "Picked", rejected: "Skipped", reused: "Reused", failed: "Failed", backup: "Backup", replacement: "Replacement" };
const LANGUAGES = [["en", "English"], ["hi", "हिन्दी"], ["te", "తెలుగు"]];
const MAX = 8;
const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const time = (ms) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const anchor = (name) => `proof-${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-")}`;
const listNames = (names) => new Intl.ListFormat("en-IN").format(names);

// Everything from the web goes in as text, never as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}
function link(url, text) {
  return /^https?:\/\//.test(url ?? "") ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer", textContent: text }) : null;
}
function say(headline, detail = "") {
  $("say").textContent = headline;
  $("sub").textContent = detail;
}

const config = await (await fetch("/api/config")).json();
let services = config.defaults.map((s) => ({ ...s }));
let results = {};
let busy = false;
let replaying = false;
const labelOf = (state) => (replaying && state === "unchecked" ? "Not in this replay" : (LABEL[state] ?? ""));

/* The four steps, in the drawing and in the list below it */

const BARS = [100, 150, 200, 250]; // bar heights
function bar(index, label) {
  const x = 222 + index * 94;
  const top = 410 - BARS[index];
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  group.style.setProperty("--h", BARS[index]);
  group.innerHTML = `<rect x="${x}" y="${top}" width="74" height="${BARS[index]}"/><text class="name" x="${x + 37}" y="436"></text>`;
  // Badges sit above the arrow, so a result is never covered.
  const badge = document.createElementNS("http://www.w3.org/2000/svg", "g");
  badge.style.setProperty("--h", BARS[index]);
  badge.innerHTML = `<g class="badge"><circle cx="${x + 37}" cy="${top - 4}" r="18"/><text x="${x + 37}" y="${top + 3}"></text></g>`;
  group.querySelector(".name").textContent = label;
  $("bars").append(group);
  $("badges").append(badge);
  return [group, badge];
}
const stepViews = Object.fromEntries(
  config.steps.map(({ id, label, hint }, index) => {
    const verdict = el("span", { className: "verdict" });
    const tags = el("ul", { className: "tags", ariaLabel: `${label} services` });
    const item = el("li", {}, el("b", { textContent: label }), verdict, el("small", { textContent: hint }), tags);
    $("steps").append(item);
    return [id, { item, verdict, tags, bar: bar(index, label) }];
  }),
);
function setStep(id, state) {
  const view = stepViews[id];
  view.item.className = state;
  view.verdict.textContent = labelOf(state);
  for (const part of view.bar) part.setAttribute("class", state);
  view.bar[1].querySelector("text").textContent = MARK[state] ?? "";
}
function stepsSoFar() {
  const states = {};
  const rank = ["confirmed", "possible", "checking", "unchecked", "ok"];
  for (const s of services) {
    const done = results[s.name];
    for (const step of done ? Object.keys(done.steps) : s.steps) {
      const verdict = done ? done.steps[step] : "checking";
      if (!states[step] || rank.indexOf(verdict) < rank.indexOf(states[step])) states[step] = verdict;
    }
  }
  return states;
}
function drawSteps(states = {}) {
  for (const { id } of config.steps) setStep(id, states[id] ?? (busy ? "none" : "idle"));
  $("art").classList.toggle("broken", Object.values(states).includes("confirmed"));
}
// The menu only lists parts of the page that are showing.
function drawMenu() {
  for (const a of $("nav").children) a.hidden = $(a.hash.slice(1)).hidden;
}

/* Services, listed under their step */

function tag(service, step) {
  const state = results[service.name]?.steps[step];
  const remove = el("button", { type: "button", textContent: "×", ariaLabel: `Remove ${service.name}`, disabled: busy, onclick: () => { change(services.filter((s) => s !== service)); focusAdd(step); } });
  const name = state && !(replaying && state === "unchecked") ? el("a", { href: `#${anchor(service.name)}`, textContent: service.name }) : service.name;
  const mark = state ? el("em", { textContent: MARK[state], title: labelOf(state) }) : null;
  return el("li", { className: state ?? "" }, el("span", {}, mark, name), remove);
}
function drawTags() {
  for (const { id, label } of config.steps) {
    const add = el("button", { type: "button", textContent: "Add service", ariaLabel: `Add a service to ${label}`, disabled: busy, onclick: () => askName(id, label) });
    stepViews[id].tags.replaceChildren(...services.filter((s) => s.steps.includes(id)).map((s) => tag(s, id)), el("li", { className: "new" }, add));
  }
}
// Redrawing removes the focused button, so keyboard users are put back in the same step.
const focusAdd = (step) => stepViews[step].tags.querySelector(".new button")?.focus();

function askName(step, label) {
  if (services.length >= MAX) return say("That is the limit.", `You can check up to ${MAX} services at once. Remove one first.`);
  const input = el("input", { maxLength: 40, placeholder: "Type a name", ariaLabel: `New ${label} service, press Enter to add`, autocomplete: "off" });
  let closed = false;
  const close = (save, refocus) => {
    if (closed) return;
    closed = true;
    const name = input.value.trim();
    if (save && name) addService(name, step);
    else drawTags();
    if (refocus) focusAdd(step);
  };
  input.onkeydown = (e) => { if (e.key === "Enter") close(true, true); if (e.key === "Escape") close(false, true); };
  input.onblur = () => close(true);
  stepViews[step].tags.lastChild.replaceChildren(input);
  input.focus();
}
function addService(name, step) {
  const same = (s) => s.name.toLowerCase() === name.toLowerCase();
  const already = services.find(same);
  if (already) {
    drawTags();
    return say(`${already.name} is already here.`, `It is under ${listNames(already.steps.map((s) => config.steps.find((x) => x.id === s).label))}.`);
  }
  change([...services, config.defaults.find(same) ?? { name, steps: [step] }]);
}
// Old results do not describe a changed shop, so they are cleared.
function change(next) {
  services = next;
  const hadResults = Object.keys(results).length > 0;
  clearResults();
  drawSteps();
  drawTags();
  if (hadResults) say("Your shop changed.", "Check again to see the result for these services.");
}

/* Results */

function clearResults() {
  results = {};
  replaying = false;
  for (const id of ["ribbon", "answer", "proof", "trace-box", "compare", "left-out"]) $(id).hidden = true;
  for (const id of ["results", "trace", "totals"]) $(id).replaceChildren();
  drawMenu();
}
function drawResult(r) {
  const o = r.official;
  const details = el("div", {}, el("p", { textContent: o.text }));
  const source = link(o.url, o.verified === false ? "Page found by search, check it is official" : "Official status page");
  if (source) details.append(el("p", {}, el("small", {}, source, o.at ? `, ${o.via ? `read ${time(o.at)} with ${o.via}` : time(o.at)}` : "")));
  for (const report of r.reports) details.append(el("p", {}, el("small", {}, "Report: ", link(report.url, report.title), `, ${new Date(report.date).toLocaleDateString("en-IN")}`)));
  if (!replaying && !r.searched) details.append(el("p", {}, el("small", { textContent: "We could not search for problem reports this time." })));
  if (r.searched && !r.reports.length) details.append(el("p", {}, el("small", { textContent: "No matching problem reports from the last 24 hours." })));
  $("results").append(el("li", { id: anchor(r.name), className: r.verdict }, el("div", {}, el("b", { textContent: r.name }), el("span", { className: "state", textContent: labelOf(r.verdict) })), details));
}
function drawPlan({ plan, replacement, culprit }) {
  $("plan-title").textContent = culprit ? "Do this now" : "Check these next";
  $("plan").replaceChildren(...plan.steps.map((text) => el("li", {}, el("span", { textContent: text }))));
  $("replacement").replaceChildren();
  if (replacement?.found) {
    $("replacement").append("Use ", el("strong", { textContent: replacement.name }), `${replacement.already ? ", which you already have," : ""} ${replacement.use}. We checked it just now and found no problem. `, link(replacement.url, "See its status") ?? "");
  } else if (culprit) $("replacement").textContent = "We could not confirm a working replacement, so we are not suggesting one.";
  $("note").hidden = !plan.messages;
  if (plan.messages) {
    const show = (lang) => {
      $("message").textContent = plan.messages[lang];
      $("message").lang = lang;
      for (const b of $("tabs").children) b.ariaPressed = String(b.lang === lang);
    };
    $("tabs").replaceChildren(...LANGUAGES.map(([lang, name]) => el("button", { type: "button", lang, textContent: name, onclick: () => show(lang) })));
    show("en");
  }
  $("answer").hidden = false;
}
function sayResult({ steps, culprit, plan, totals }) {
  if (culprit) {
    const broken = steps.filter((s) => ["confirmed", "possible"].includes(s.verdict)).map((s) => config.steps.find((x) => x.id === s.id).label);
    return say(`${plan.title}.`, `${broken.length > 1 ? "Steps" : "Step"} affected: ${listNames(broken)}. Your plan is below.`);
  }
  const all = Object.values(results);
  const missed = all.filter((r) => r.verdict === "unchecked").map((r) => r.name);
  const hinted = all.filter((r) => r.verdict === "ok" && r.reports.length).map((r) => r.name);
  const notes = [missed.length ? `We could not check ${listNames(missed)}, so please check ${missed.length > 1 ? "them" : "it"} yourself.` : "The drop may be coming from your own shop."];
  if (hinted.length) notes.push(`A recent report mentions ${listNames(hinted)}, so read it under Proof.`);
  if (!totals.checked) return say("We could not check anything.", notes.join(" "));
  say(missed.length ? `No problem in the ${totals.checked} we could check.` : "Your services look fine.", notes.join(" "));
}

const HANDLE = {
  trace: (e) => $("trace").append(el("li", {}, el("b", { textContent: `${CHOICE[e.kind] ?? e.kind}: ${e.name}` }), `, ${e.detail}`)),
  replay({ record }) {
    const { service, started, resolved, source } = record;
    const end = new Date(resolved).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    $("ribbon").replaceChildren(el("b", { textContent: "REPLAY, not happening now. " }), `${service}, ${time(Date.parse(started))} to ${end}. `, link(source, "See the record"));
    $("ribbon").hidden = false;
  },
  service({ result }) {
    results[result.name] = result;
    $("proof").hidden = false;
    const leftOut = replaying && result.verdict === "unchecked";
    if (!leftOut) drawResult(result);
    else {
      $("left-out").textContent = "Your other services are not part of this replay.";
      $("left-out").hidden = false;
    }
    drawSteps(stepsSoFar());
    drawTags();
  },
  done(e) {
    drawSteps(Object.fromEntries(e.steps.map((s) => [s.id, s.verdict])));
    drawPlan(e);
    sayResult(e);
    drawMenu();
    $("totals").textContent = `${(e.totals.ms / 1000).toFixed(1)} seconds, ${e.totals.produckCalls} Produck calls. ${e.reused ? "It used the saved check, so it did not search for services again." : "This was a first check, so it searched Produck for the right services by itself."}`;
  },
  compare({ first, again }) {
    const line = (r) => `${r.checked} of ${r.total} checked in ${(r.ms / 1000).toFixed(1)} seconds`;
    $("compare").replaceChildren(el("strong", { textContent: `${first.calls} → ${again.calls}` }), ` Produck calls, first check and saved check. First: ${line(first)}. Saved: ${line(again)}.`);
    $("compare").hidden = false;
  },
  error(e) { throw new Error(e.message); },
};

async function run(path) {
  if (!services.length && path === "/api/check") return say("Nothing to check yet.", "Add at least one service first.");
  clearResults();
  busy = true;
  replaying = path === "/api/replay";
  const buttons = [$("go"), $("replay"), $("forget")];
  buttons.forEach((b) => (b.disabled = true));
  $("trace-box").hidden = false;
  say(replaying ? "Replaying a real outage." : "Checking your sale live.", replaying ? "This is from Shopify's own record. Only the replacement is checked live." : "Each step shows its result as soon as it is ready. This can take up to 30 seconds.");
  drawLoss();
  drawSteps(stepsSoFar());
  drawTags();
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ services: services.map(({ name, steps }) => ({ name, step: steps[0] })) }) });
    if (!res.ok) throw new Error((await res.json()).error);
    let rest = "";
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (rest + value).split("\n");
      rest = lines.pop();
      for (const text of lines) if (text) { const event = JSON.parse(text); HANDLE[event.type]?.(event); }
    }
    busy = false;
  } catch (error) {
    busy = false;
    drawSteps();
    say("The check stopped.", error instanceof TypeError ? "We lost the connection. Check that the app is still running, then try again." : `${error.message.replace(/\.$/, "")}. Please try again.`);
  }
  buttons.forEach((b) => (b.disabled = false));
  drawTags();
}

/* Money */

let droppedAt = null;
function drawLoss() {
  const perMinute = (Number($("normal").value) - Number($("current").value)) / 60;
  const ready = $("normal").value !== "" && $("current").value !== "" && perMinute > 0;
  $("loss").hidden = !ready;
  if (!ready) return;
  $("loss-label").textContent = replaying ? "If this happened to you now" : "Estimated loss so far";
  $("loss-total").textContent = rupees((perMinute * (Date.now() - (droppedAt ?? Date.now()))) / 60000);
  $("loss-rate").textContent = `about ${rupees(perMinute)} every minute, from your numbers`;
}
for (const id of ["normal", "current"]) $(id).oninput = drawLoss;
$("since").oninput = () => { droppedAt = Date.now() - Math.max(0, Number($("since").value)) * 60000; drawLoss(); };
setInterval(drawLoss, 1000);

$("go").onclick = () => run("/api/check");
$("replay").onclick = () => run("/api/replay");
$("forget").onclick = async () => {
  await fetch("/api/forget", { method: "POST" });
  $("compare").hidden = true;
  $("totals").textContent = "Saved check forgotten. The next check starts from zero.";
};
$("copy").onclick = async () => {
  await navigator.clipboard.writeText($("message").textContent);
  $("copy").textContent = "Copied";
  setTimeout(() => ($("copy").textContent = "Copy message"), 1500);
};

drawSteps();
drawTags();
drawMenu();
if (!config.hasKey) say("No Produck key found.", "Add it to the .env file, then reload this page.");
