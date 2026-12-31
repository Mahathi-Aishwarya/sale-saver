const $ = (id) => document.getElementById(id);
const LABEL = { ok: "No problem found", possible: "Possible problem", confirmed: "Problem confirmed", unchecked: "Could not check", none: "No service added", checking: "Checking" };
const MARK = { ok: "✓", possible: "?", confirmed: "✕", unchecked: "–", none: "·", checking: "…" };
const CHOICE = { picked: "Picked", rejected: "Skipped", reused: "Reused", failed: "Failed", backup: "Backup", replacement: "Replacement" };
const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;

// Everything from the web goes in as text, never as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}
function link(url, text) {
  return /^https?:\/\//.test(url ?? "") ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer", textContent: text }) : null;
}

const config = await (await fetch("/api/config")).json();
let services = config.defaults.map((s) => ({ ...s }));
let results = {};
let ticking = null;
let replaying = false;
const labelOf = (state) => (replaying && state === "unchecked" ? "Not in this replay" : LABEL[state]);

for (const step of config.steps) $("new-step").append(el("option", { value: step.id, textContent: step.label }));

function drawChips() {
  $("chips").replaceChildren(
    ...services.map((s) =>
      el("li", {}, s.name, el("button", { type: "button", textContent: "×", ariaLabel: `Remove ${s.name}`, onclick: () => { services = services.filter((x) => x !== s); drawChips(); } })),
    ),
  );
}
function drawSteps(states = {}) {
  $("steps").replaceChildren(
    ...config.steps.map(({ id, label, hint }) => {
      const state = states[id] ?? "idle";
      return el("li", { className: state },
        el("div", { className: "dot", ariaHidden: "true", textContent: MARK[state] ?? "" }),
        el("b", { textContent: label }),
        labelOf(state) ? el("span", { className: "state", textContent: labelOf(state) }) : null,
        el("small", { textContent: hint }));
    }),
  );
}
function stepsSoFar() {
  const states = {};
  const rank = ["confirmed", "possible", "checking", "unchecked", "ok"];
  for (const s of services) {
    const done = results[s.name];
    for (const step of done ? Object.keys(done.steps) : (s.steps ?? [])) {
      const verdict = done ? done.steps[step] : "checking";
      if (!states[step] || rank.indexOf(verdict) < rank.indexOf(states[step])) states[step] = verdict;
    }
  }
  return states;
}
const time = (ms) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

function drawResult(r) {
  const o = r.official;
  const details = el("div", {}, el("p", { textContent: o.text }));
  const source = link(o.url, o.verified === false ? "Page found by search, check it is official" : "Official status page");
  if (source) details.append(el("small", {}, source, o.at ? ` · ${o.via ? `read ${time(o.at)} with ${o.via}` : time(o.at)}` : ""));
  for (const report of r.reports) details.append(el("p", {}, el("small", {}, "Report: ", link(report.url, report.title), ` · ${new Date(report.date).toLocaleDateString("en-IN")}`)));
  if (r.searched && !r.reports.length) details.append(el("p", {}, el("small", { textContent: "No matching problem reports from the last 24 hours." })));
  $("results").append(el("li", { className: r.verdict }, el("div", {}, el("b", { textContent: r.name }), el("span", { className: "state", textContent: labelOf(r.verdict) })), details));
}

function drawPlan({ plan, replacement, culprit }) {
  $("plan-title").textContent = plan.title;
  $("plan").replaceChildren(...plan.steps.map((text) => el("li", {}, el("span", { textContent: text }))));
  $("replacement").replaceChildren();
  if (replacement?.found) {
    $("replacement").append("Use ", el("b", { textContent: replacement.name }), `${replacement.already ? ", which you already have," : ""} ${replacement.use}. We checked it just now and found no problem. `, link(replacement.url, "See its status") ?? "");
  } else if (culprit) $("replacement").textContent = "We could not confirm a working replacement, so we are not suggesting one.";
  $("note").hidden = !plan.messages;
  if (plan.messages) {
    const show = (lang) => {
      $("message").textContent = plan.messages[lang];
      $("message").lang = lang;
      for (const b of $("tabs").children) b.ariaPressed = String(b.lang === lang);
    };
    $("tabs").replaceChildren(...[["en", "English"], ["hi", "हिन्दी"], ["te", "తెలుగు"]].map(([lang, name]) => el("button", { type: "button", lang, textContent: name, onclick: () => show(lang) })));
    show("en");
  }
  $("slips").hidden = false;
}

function startLoss() {
  clearInterval(ticking);
  const perMinute = (Number($("normal").value) - Number($("current").value)) / 60;
  const ready = $("normal").value !== "" && $("current").value !== "" && perMinute > 0;
  $("loss").hidden = !ready;
  if (!ready) return;
  const began = Date.now() - Number($("since").value || 0) * 60000;
  const draw = () => {
    $("loss-total").textContent = rupees((perMinute * (Date.now() - began)) / 60000);
    $("loss-rate").textContent = `about ${rupees(perMinute)} every minute, from your own numbers`;
  };
  draw();
  ticking = setInterval(draw, 1000);
}

function handle(event) {
  if (event.type === "trace") $("trace").append(el("li", {}, el("b", { textContent: `${CHOICE[event.kind] ?? event.kind}: ${event.name}` }), `, ${event.detail}`));
  if (event.type === "replay") {
    const { service, title, started, resolved, source } = event.record;
    $("ribbon").replaceChildren(el("b", { textContent: "REPLAY, not happening now. " }), `${service}, ${time(Date.parse(started))} to ${time(Date.parse(resolved))}: “${title}”. `, link(source, "See Shopify's own record"), ". Only the replacement is checked live.");
    $("ribbon").hidden = false;
  }
  if (event.type === "service") {
    results[event.result.name] = event.result;
    $("proof").hidden = false;
    drawResult(event.result);
    drawSteps(stepsSoFar());
  }
  if (event.type === "done") {
    drawSteps(Object.fromEntries(event.steps.map((s) => [s.id, s.verdict])));
    drawPlan(event);
    const broken = event.steps.filter((s) => ["confirmed", "possible"].includes(s.verdict)).map((s) => config.steps.find((x) => x.id === s.id).label);
    const missed = event.totals.total - event.totals.checked;
    $("say").textContent = event.culprit
      ? `${event.plan.title}. ${broken.length > 1 ? "Steps" : "Step"} affected: ${broken.join(" and ")}.`
      : missed ? `No problem found in ${event.totals.checked} of ${event.totals.total} services. We could not check ${missed}.` : "No problem found in your services. The drop may be coming from your own shop.";
    const hints = Object.values(results).filter((r) => r.verdict === "ok" && r.reports.length).map((r) => r.name);
    if (hints.length) $("say").textContent += ` One recent report mentions ${hints.join(" and ")}, so read it under Proof.`;
    const t = event.totals;
    $("totals").textContent = `${(t.ms / 1000).toFixed(1)} seconds, ${t.produckCalls} Produck calls. ${event.reused ? "Used the saved check, so it did not have to search for services again." : "First check: it searched Produck for the right services by itself."}`;
  }
  if (event.type === "compare") {
    const row = (r) => `${(r.ms / 1000).toFixed(1)} s, ${r.calls} calls, ${r.checked} of ${r.total} checked`;
    $("compare").textContent = `First check: ${row(event.first)}. Saved check: ${row(event.again)}.`;
    $("compare").hidden = false;
  }
  if (event.type === "error") throw new Error(event.message);
}

async function run(path) {
  const buttons = [$("go"), $("replay"), $("forget")];
  results = {};
  replaying = path === "/api/replay";
  $("loss-label").textContent = replaying ? "If this happened to you now, estimated loss" : "Estimated loss so far";
  for (const id of ["ribbon", "slips", "proof", "compare"]) $(id).hidden = true;
  $("results").replaceChildren();
  $("trace").replaceChildren();
  $("totals").textContent = "";
  $("trace-box").hidden = false;
  $("say").textContent = path === "/api/replay" ? "Replaying a real past outage." : "Checking every service live. This can take up to 30 seconds.";
  buttons.forEach((b) => (b.disabled = true));
  startLoss();
  drawSteps(stepsSoFar());
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ services: services.map(({ name, steps }) => ({ name, step: steps?.[0] })) }) });
    if (!res.ok) throw new Error((await res.json()).error);
    let rest = "";
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (rest + value).split("\n");
      rest = lines.pop();
      for (const line of lines) if (line) handle(JSON.parse(line));
    }
  } catch (error) {
    $("say").textContent = `The check stopped: ${error.message}. Check your internet and try again.`;
    drawSteps();
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

$("add").onclick = () => {
  const name = $("new-name").value.trim();
  if (!name) return $("new-name").focus();
  if (services.length >= 8) return ($("say").textContent = "You can check up to 8 services at once. Remove one first.");
  if (!services.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
    services.push(config.defaults.find((d) => d.name.toLowerCase() === name.toLowerCase()) ?? { name, steps: [$("new-step").value] });
  }
  $("new-name").value = "";
  drawChips();
};
$("new-name").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("add").click(); } };
$("setup").onsubmit = (e) => { e.preventDefault(); run("/api/check"); };
$("replay").onclick = () => run("/api/replay");
$("forget").onclick = async () => { await fetch("/api/forget", { method: "POST" }); $("compare").hidden = true; $("totals").textContent = "Saved check forgotten. The next check starts from zero."; };
$("copy").onclick = async () => {
  await navigator.clipboard.writeText($("message").textContent);
  $("copy").textContent = "Copied";
  setTimeout(() => ($("copy").textContent = "Copy message"), 1500);
};

drawChips();
drawSteps();
if (!config.hasKey) $("say").textContent = "No Produck key found. Add it to the .env file, then reload this page.";
