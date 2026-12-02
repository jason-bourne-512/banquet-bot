// Pre-shift scripts: analysis, spoken server script, questions for the manager.
// No server, browser, or network. Fixture under scripts/fixtures/.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { load } = require("cheerio");
const PreShift = require("./pre-shift-lib.js");

const fixture = fs.readFileSync(path.join(__dirname, "fixtures", "pre-shift-plated.html"), "utf8");
const $ = load(fixture);

function helpers(todayISO) {
  return {
    todayISO: todayISO,
    sections: $(".day-section").toArray(),
    txt: function (el) { return el ? PreShift.clean($(el).clone().find("br").replaceWith(" ").end().text().replace(/\s+/g, " ")) : ""; },
    qs: function (el, sel) { const n = $(el).find(sel).first(); return n.length ? n.get(0) : null; },
    qsa: function (el, sel) { return $(el).find(sel).toArray(); },
    attr: function (el, name) { return $(el).attr(name) || ""; }
  };
}

function allText(m) {
  return [
    (m.lines || []).map(function (l) { return l.text; }).join(" "),
    (m.analysis || []).map(function (l) { return l.text; }).join(" "),
    (m.script || []).map(function (l) { return l.text; }).join(" "),
    (m.questions || []).map(function (q) { return q.who + " " + q.q; }).join(" "),
    JSON.stringify(m)
  ].join(" ");
}

// Unit: isPlated
assert.equal(PreShift.isPlated("Plated Dinner", "anything"), true);
assert.equal(PreShift.isPlated("Lunch", "Chef's Choice Plated Lunch"), true);
assert.equal(PreShift.isPlated("Breakfast Buffet", "All plated breakfasts served with pastries"), false);
assert.equal(PreShift.isPlated("Coffee Break", "snacks"), false);
assert.equal(PreShift.isPlated("Lunch Buffet", "buffet only"), false);

// Unit: no prices / no em dashes in builder
const priced = PreShift.buildPreShift({
  group: "Test",
  tag: "Plated Lunch",
  menu: "Plated Lunch $49.50/pp \u2014 chicken @ $12",
  counts: { gtd: "10", set: "12" },
  foot: {}
});
assert.ok(priced.script && priced.script.length, "generic meal gets a spoken script");
assert.ok(priced.analysis && priced.analysis.length, "generic meal gets analysis");
const pricedText = allText(priced);
assert(!/\$\d/.test(pricedText), "prices must not appear in script");
assert(!/[\u2014\u2013]/.test(pricedText), "em/en dashes must not appear");
assert.ok(priced.script.some(function (l) { return l.text.indexOf(PreShift.ALLERGY_CAPTAIN_DROP) >= 0; }), "generic script includes allergy drop rule");
assert.ok((priced.packet.specials || []).some(function (s) { return s.text === PreShift.ALLERGY_CAPTAIN_DROP; }));
assert.ok(priced.script.some(function (l) { return /\[ask\].*wine needs to be chilled/i.test(l.text); }), "generic wine line asks if chilling is needed");
assert.equal(priced.script[0].text, PreShift.CORKBOARD_SCRIPT, "generic script starts by pinning the corkboard");
assert.ok(priced.script.some(function (l) { return /later slots/i.test(l.text); }), "generic script keeps later slots");
assertClosingSidework(priced.script, "generic builder meal");
assert.equal(priced.packet.steps[0].label, "PIN THE CORKBOARD");
assert.ok(!priced.questions.some(function (q) { return /section/i.test(q.q); }), "do not ask section assignments now");
const pricedCue = priced.questions.find(function (q) { return /strictly on the timeline/i.test(q.q); });
assert.ok(pricedCue, "generic plated meal still asks the contact about timeline vs cue");
assert.equal(pricedCue.who, "the contact");
assert.ok(priced.script.some(function (l) { return /\[ask\].*strictly on the timeline/i.test(l.text); }));

// Collect from fixture as of Nov 20
const meals = PreShift.collectPlated(helpers("2026-11-20"));
assert.equal(meals.length, 2, "expect rich Emerson + sparse TSAE; skip buffet boilerplate and past day");

const rich = meals.find(function (m) { return /Emerson/i.test(m.group); });
const sparse = meals.find(function (m) { return /TSAE/i.test(m.group); });
assert.ok(rich, "rich plated meal present");
assert.ok(sparse, "sparse plated meal present");

// Required section labels present on every script inventory
const REQUIRED = [
  "Counts", "Entree", "Allergies / dietary", "Vendor / staff meals",
  "Doors / apps / seating", "Program / speeches", "Who calls courses",
  "Kitchen fire times", "Pre-sets", "Wine / bar", "Server sections",
  "Named staffing / duties",
  "Head table", "Serve / clear", "Expo line order", "Covers / trays / jacks",
  "Coffee / decaf"
];
meals.forEach(function (m) {
  const labels = m.lines.map(function (l) { return l.label; });
  REQUIRED.forEach(function (lab) {
    assert.ok(labels.indexOf(lab) >= 0, m.group + " missing section: " + lab);
  });
  assert.equal(m.mgr, "Diana");
  const blob = allText(m);
  assert(!/\$\d/.test(blob), "no prices in " + m.group);
  assert(!/[\u2014\u2013]/.test(blob), "no dashes in " + m.group);
  assert(!/cannot fail/i.test(blob), "do not put the VIP pressure note on the public page");
  assert.ok(m.analysis && m.analysis.length, m.group + " needs analysis");
  assert.ok(m.script && m.script.length, m.group + " needs a spoken script");
  assert.ok(m.script.some(function (l) { return /later slots/i.test(l.text); }), m.group + " script should mark later slots");
  assert.equal(m.script[0].text, PreShift.CORKBOARD_SCRIPT, m.group + " script should start by pinning the corkboard");
  assert.match(m.script[0].text, /event order/);
  assert.match(m.script[0].text, /section diagram/);
  assert.match(m.script[0].text, /timeline/);
  assert.match(m.script[0].text, /server packet/);
  assert.equal(m.packet.steps[0].label, "PIN THE CORKBOARD");
  assert.equal(m.packet.steps[0].time, "Before pre-shift");
  assert.deepEqual(m.packet.steps[0].items, ["Event order", "Section diagram", "Timeline", "Server packet"]);
  const sec = m.lines.find(function (l) { return l.label === "Server sections"; });
  assert.ok(sec && sec.later, m.group + " server sections should be a later slot");
  assert.ok(/later/i.test(sec.text), m.group + " server sections text should say later");
  const duties = m.lines.find(function (l) { return l.label === "Named staffing / duties"; });
  assert.ok(duties && duties.later, m.group + " named staffing should be a later slot");
  m.questions.forEach(function (q) {
    const cueQ = /strictly on the timeline/i.test(q.q);
    if (cueQ) {
      const expect = /Emerson/i.test(m.group) ? "Lynn" : (/TSAE/i.test(m.group) ? "Steven" : q.who);
      assert.equal(q.who, expect, "timeline-vs-cue question goes to the event contact, got " + q.who + " for " + m.group);
    } else {
      assert.equal(q.who, "Diana", "questions go to the event manager, got " + q.who + " for " + q.q);
    }
    assert.ok(q.q && q.q.length > 5, "empty question");
    assert.ok(!/how are server sections assigned/i.test(q.q), "no section-assignment question");
    assert(!/[\u2014\u2013]/.test(q.q), "no dashes in questions");
  });
  const cueAsk = m.questions.find(function (q) { return /strictly on the timeline/i.test(q.q); });
  assert.ok(cueAsk, m.group + " should ask the contact about timeline vs cue");
  assert.match(cueAsk.q, /waiting for a cue/);
  assert.match(cueAsk.q, /what cue, from who/);
  assert.ok(m.script.some(function (l) { return /\[ask\].*strictly on the timeline/i.test(l.text) || /strictly on the timeline, or waiting for a cue/i.test(l.text); }), m.group + " spoken script needs the course-calling cue [ask]");
});

// Rich: known facts filled
assert.match(rich.lines.find(function (l) { return l.label === "Counts"; }).text, /Guarantee 73/);
assert.match(rich.lines.find(function (l) { return l.label === "Entree"; }).text, /Filet|Entrees/i);
assert.match(rich.lines.find(function (l) { return l.label === "Allergies \/ dietary"; }).text, /gluten|mushroom/i);
assert.match(rich.lines.find(function (l) { return l.label === "Wine \/ bar"; }).text, /wine|client/i);
assert.ok(rich.lines.find(function (l) { return l.label === "Pre-sets"; }).known);
assert.equal(rich.contact, "Lynn");

// Analysis covers timeline, set, conflicts, storage, AV
const anal = rich.analysis.map(function (a) { return a.label + ": " + a.text; }).join(" | ");
assert.match(anal, /Timeline|4:00|6:45/);
assert.match(anal, /Set \/ diagram|rounds/);
assert.ok(rich.analysis.some(function (a) { return a.kind === "flag" && /rounds of 9|7 to 11/i.test(a.text); }), "dinner window or set conflict flagged");
assert.ok(rich.analysis.some(function (a) { return a.kind === "flag" && /event order wins/i.test(a.text); }), "conflicts say EO wins");
assert.match(anal, /Camellia B|Storage|pickup/i);
assert.match(anal, /podium|stage|AV/i);

// Spoken Emerson script
const richScript = rich.script.map(function (l) { return l.text; }).join(" ");
assert.match(richScript, /Guarantee is 73/);
assert.match(richScript, /9 rounds of 9/);
assert.match(richScript, /colored dot/);
assert.match(richScript, /medium rare/);
assert.match(richScript, /Do not clear dessert/);
assert.match(richScript, /\[ask\]/);
assert.match(richScript, /later slots/);
assert.ok(rich.questions.some(function (q) { return /passer/i.test(q.q); }));
assert.ok(rich.questions.some(function (q) { return /chicken sides/i.test(q.q); }));

// Sparse TSAE
assert.ok(sparse.questions.length >= 3, "sparse meal should ask several questions, got " + sparse.questions.length);
const doors = sparse.lines.find(function (l) { return l.label === "Doors / apps / seating"; });
assert.ok(doors && doors.known, "sparse should know doors/service from EO");
assert.match(doors.text, /12/);
const head = sparse.lines.find(function (l) { return l.label === "Head table"; });
assert.equal(head.text, "[ask]");
assert.ok(sparse.questions.some(function (q) { return /head table/i.test(q.q); }));
const calls = sparse.lines.find(function (l) { return l.label === "Who calls courses"; });
assert.equal(calls.text, "[ask]");
assert.ok(sparse.questions.some(function (q) { return /calls/i.test(q.q); }));
const sparseScript = sparse.script.map(function (l) { return l.text; }).join(" ");
assert.match(sparseScript, /chef's choice/i);
assert.match(sparseScript, /12:20/);
assert.match(sparseScript, /38 rounds of 8/);
assert.match(sparseScript, /\[ask\]/);
assert.match(sparseScript, /later slots/);
assert.ok(sparse.analysis.some(function (a) { return a.kind === "flag" && /rounds of 10|rounds of 7/i.test(a.text); }), "TSAE set conflict flagged");
assert.ok(sparse.questions.some(function (q) { return /chef'?s-?choice|actual/i.test(q.q); }));

// Past day excluded
assert.ok(!meals.some(function (m) { return /Old Plated/i.test(m.group); }));

// Live rundown, if present: both upcoming plated meals build three-part output
const rundownPath = path.join(__dirname, "..", "rundown.html");
if (fs.existsSync(rundownPath)) {
  const rhtml = fs.readFileSync(rundownPath, "utf8");
  const $r = load(rhtml);
  const live = PreShift.collectPlated({
    todayISO: "2026-11-20",
    sections: $r(".day-section").toArray(),
    txt: function (el) { return el ? PreShift.clean($r(el).clone().find("br").replaceWith(" ").end().text().replace(/\s+/g, " ")) : ""; },
    qs: function (el, sel) { const n = $r(el).find(sel).first(); return n.length ? n.get(0) : null; },
    qsa: function (el, sel) { return $r(el).find(sel).toArray(); },
    attr: function (el, name) { return $r(el).attr(name) || ""; }
  });
  const em = live.find(function (m) { return /Emerson/i.test(m.group); });
  const ts = live.find(function (m) { return /TSAE/i.test(m.group); });
  assert.ok(em, "live rundown should include Emerson from Nov 20");
  assert.ok(ts, "live rundown should include TSAE from Dec 4");
  assert.ok(em.script.length && em.analysis.length && em.questions.length, "live Emerson is complete");
  assert.ok(ts.script.length && ts.analysis.length && ts.questions.length, "live TSAE is complete");
  assert.equal(em.script[0].text, PreShift.CORKBOARD_SCRIPT);
  assert.equal(ts.script[0].text, PreShift.CORKBOARD_SCRIPT);
  assertClosingSidework(ts.script, "live TSAE 12/4");
  assertClosingSidework(em.script, "live Emerson");
  assert.equal(em.packet.steps[0].label, "PIN THE CORKBOARD");
  assert.equal(ts.packet.steps[0].label, "PIN THE CORKBOARD");
  assert.ok(em.script.some(function (l) { return l.text.indexOf(PreShift.ALLERGY_CAPTAIN_DROP) >= 0; }));
  assert.ok(ts.script.some(function (l) { return l.text.indexOf(PreShift.ALLERGY_CAPTAIN_DROP) >= 0; }));
  assert.ok((em.packet.specials || []).some(function (s) { return s.text === PreShift.ALLERGY_CAPTAIN_DROP; }));
  assert.ok(em.packet.teams.every(function (tm) { return !tm.opening.length && !tm.closing.length; }), "live Emerson teams start with no duties");
  assert.ok(ts.script.some(function (l) { return /\[ask\].*wine needs to be chilled/i.test(l.text); }));
  const emCue = em.questions.find(function (q) { return /strictly on the timeline/i.test(q.q); });
  const tsCue = ts.questions.find(function (q) { return /strictly on the timeline/i.test(q.q); });
  assert.ok(emCue && emCue.who === "Lynn", "live Emerson cue question goes to Lynn");
  assert.ok(tsCue && tsCue.who === "Steven", "live TSAE cue question goes to Steven");
  assert.ok(em.script.some(function (l) { return /\[ask\].*strictly on the timeline/i.test(l.text); }));
  assert.ok(ts.script.some(function (l) { return /\[ask\].*strictly on the timeline/i.test(l.text); }));
  assert(!/\$\d/.test(allText(em) + allText(ts)), "no prices from live rundown");
  assert(!/cannot fail/i.test(allText(em)), "VIP pressure stays off the public script");
  assert.ok(em.packet && !em.packet.diagram.missing && ts.packet && !ts.packet.diagram.missing);
  assert.ok(em.packet.steps.some(function (s) { return s.label === "MOBILE COFFEE"; }));
  assert.ok(ts.packet.steps.some(function (s) { return s.label === "MOBILE COFFEE"; }));
  assert(!/[\u2014\u2013]/.test(JSON.stringify(em.packet) + JSON.stringify(ts.packet)), "no dashes in live packets");
  assert.equal(em.packet.teams.length, 2, "live Emerson 73 guests -> 2 teams");
  assert.equal(ts.packet.teams.length, 7, "live TSAE 300 guests -> 7 teams");
  assert.equal(em.packet.location, "", "live Emerson storage must not prefill breakdown/hotbox");
  assert.equal(ts.packet.location, "");
  assert.equal(em.packet.seatsPerTable, 9, "live Emerson seats from EO rounds of 9");
  assert.equal(ts.packet.seatsPerTable, 8, "live TSAE seats from EO rounds of 8");
  const tsScript = ts.script.map(function (l) { return l.text; }).join(" ");
  assert.match(tsScript, /guarantee is 300/i);
  assert.match(tsScript, /airline chicken|herb roasted/i);
  assert.match(tsScript, /red velvet/i);
  assert.match(tsScript, /arugula/i);
  assert.ok(!/chef'?s choice/i.test(tsScript), "live TSAE is no longer chef's choice");
  assert.ok(!/no guarantee on the card yet/i.test(tsScript));
  const el12 = live.find(function (m) { return /12 Elements/i.test(m.group); });
  assert.ok(el12, "live rundown should include 12 Elements from Dec 5");
  assertClosingSidework(el12.script, "live 12 Elements 12/5");
  const elScript = el12.script.map(function (l) { return l.text; }).join(" ");
  const elText = allText(el12);
  assert.match(elScript, /172/);
  assert.match(elScript, /69/);
  assert.match(elScript, /13/);
  assert.match(elScript, /eggplant/i);
  assert.match(elScript, /Hazem/);
  assert.match(elScript, /Ibraheem/);
  assert.match(elScript, /sauce-free|sauce free|sauces/i);
  assert.ok(el12.questions.some(function (q) { return /cauliflower|eggplant/i.test(q.q); }), "12 Elements asks about cauliflower vs eggplant");
  assert.match(elScript, /not pre-set|no pre-?sets for salads|salads and desserts are (?:not pre-set|walked)/i);
  assert.ok(!/Wine pour or bar only:\s*\[ask\]/i.test(elScript), "12 Elements bar is known");
  assert.match(elScript, /Favorite Brands|chardonnay/i);
  assert.ok(!/^This is 12 Elements Consulting/i.test(el12.script[2] && el12.script[2].text || ""), "12 Elements opener is not the generic template");
  assert(!/\$\d/.test(elText), "no prices on 12 Elements");
  assert(!/[\u2014\u2013]/.test(elText), "no dashes on 12 Elements");
}

// Syntax-check the page script if present
const pagePath = path.join(__dirname, "..", "pre-shift.html");
if (fs.existsSync(pagePath)) {
  const html = fs.readFileSync(pagePath, "utf8");
  const m = html.match(/<script>\s*([\s\S]*?)<\/script>\s*<\/body>/);
  if (m) new Function(m[1]);
}


// Server packet, duty split, mobile coffee
const split2 = PreShift.splitDuties(2);
assert.deepEqual(split2[0].opening.slice(0, 6), [
  "Coffee trays, cups, cream, sugar, lemons", "Bread baskets", "Brew coffee and tea", "Fold napkins",
  "Coffee cart and table", "Sugar caddies and sweeteners"
]);
assert.deepEqual(split2[0].closing.slice(0, 3), ["Sweep and mop", "Beverage station", "Strike coffee cart"]);
assert.deepEqual(split2[1].opening.slice(0, 5), ["Breakdown stations", "Hotbox stations", "Dressings", "Butters", "Waters"]);
assert.deepEqual(split2[1].closing.slice(0, 2), ["Trash", "Plates to dish"]);
// Two teams still cover the whole master chart
assert.equal(split2[0].opening.length + split2[1].opening.length, PreShift.OPENING_DUTIES.length);
assert.equal(split2[0].closing.length + split2[1].closing.length, PreShift.CLOSING_DUTIES.length);
const split3 = PreShift.splitDuties(3);
assert.equal(split3.length, 3);
assert.equal(split3.map(function (t) { return t.opening.length; }).reduce(function (a, b) { return a + b; }, 0), PreShift.OPENING_DUTIES.length);
assert.deepEqual(PreShift.OPENING_DUTIES, [
  "Coffee trays, cups, cream, sugar, lemons",
  "Brew coffee and tea",
  "Coffee cart and table",
  "Sugar caddies and sweeteners",
  "Waters",
  "Iced tea and lemons",
  "Wine opened and chilled (if wine)",
  "Bread baskets",
  "Butters",
  "Dressings",
  "Hotbox stations",
  "Fold napkins",
  "Check table settings against the diagram",
  "Votive candles",
  "Mirrors",
  "Polish silverware",
  "Polish glassware",
  "Breakdown stations",
  "Side stations stocked (silverware, napkins, glasses)",
  "Trays, tray jacks and covers staged",
  "Bus tubs and racks at breakdown",
  "Salt and pepper filled and set"
]);
assert.deepEqual(PreShift.CLOSING_DUTIES, [
  "Plates to dish",
  "Glass racks to dish",
  "Silverware to dish",
  "Linens to bins",
  "Beverage station",
  "Strike coffee cart",
  "Strike breakdown stations",
  "Strike hotbox stations",
  "Trays and tray jacks returned",
  "Trash",
  "Sweep and mop",
  "Final walk-through and lost and found",
  "Clean and organize back of house"
]);
assert.equal(PreShift.OPENING_DUTIES.length, 22);
assert.equal(PreShift.CLOSING_DUTIES.length, 13);
// Two and three teams: every duty lands exactly once, including the extra opening duty
[2, 3].forEach(function (n) {
  const split = PreShift.splitDuties(n, ["Chill the white wine"]);
  const all = function (kind) { return split.reduce(function (a, t) { return a.concat(t[kind]); }, []).sort(); };
  assert.deepEqual(all("opening"), PreShift.OPENING_DUTIES.concat(["Chill the white wine"]).sort());
  assert.deepEqual(all("closing"), PreShift.CLOSING_DUTIES.slice().sort());
});
assert.ok(PreShift.splitDuties(2, ["Chill the white wine"])[0].opening.indexOf("Chill the white wine") >= 0);
assert.ok(PreShift.RETIRED_DUTIES.every(function (d) { return PreShift.OPENING_DUTIES.concat(PreShift.CLOSING_DUTIES).indexOf(d) < 0; }));

// Closing side work line: on every plated script, once, at the opening of the talk (after corkboard and floor)
assert.equal(PreShift.CLOSING_SIDEWORK_LINE, "As soon as we can, we start on closing side work. It might just be one person from the team if we need to stay in the room. If you finish your side work, see who needs help. We work as a team.");
function assertClosingSidework(script, label) {
  const texts = script.map(function (l) { return l.text; });
  const at = texts.indexOf(PreShift.CLOSING_SIDEWORK_LINE);
  assert.ok(at >= 0, label + " script needs the closing side work line");
  assert.equal(texts.filter(function (t) { return t === PreShift.CLOSING_SIDEWORK_LINE; }).length, 1, label + " closing side work line appears once");
  assert.equal(texts[0], PreShift.CORKBOARD_SCRIPT, label + " still starts by pinning the corkboard");
  assert.equal(texts[1], PreShift.FLOOR_LINE, label + " floor line stays after the corkboard");
  assert.equal(at, 2, label + " closing side work line opens the talk, after corkboard and floor");
  const laterAt = texts.findIndex(function (t) { return /later slots/i.test(t); });
  assert.ok(laterAt > at, label + " later slots stay later in the script");
  assert.ok(!/later slots/i.test(texts[at + 1] || ""), label + " closing side work line is not next to later slots");
}

// Floor line: right after the corkboard in every script branch, never a duty
assert.equal(PreShift.FLOOR_LINE, "All staff on the floor 15 minutes before start.");
[
  { group: "Generic Lunch" },
  { group: "Emerson Dinner", date: "2026-11-20" },
  { group: "TSAE Lunch", date: "2026-12-04", menu: "Chef's Choice Plated Lunch" },
  { group: "TSAE Lunch", date: "2026-12-04" },
  { group: "12 Elements", date: "2026-12-05" }
].forEach(function (sample) {
  const built = PreShift.buildPreShift(Object.assign({ tag: "Plated Lunch", menu: "Plated Lunch", foot: {} }, sample));
  assert.equal(built.script[1].text, PreShift.FLOOR_LINE, sample.group + " script needs the floor line");
  assertClosingSidework(built.script, sample.group);
});
meals.forEach(function (m) { assert.equal(m.script[1].text, PreShift.FLOOR_LINE, m.group + " script needs the floor line"); });
meals.forEach(function (m) { assertClosingSidework(m.script, m.group); });
assert.ok(!/on the floor/i.test(PreShift.OPENING_DUTIES.concat(PreShift.CLOSING_DUTIES).join(" ")));

// Duty assigner helpers
const daStart = PreShift.dutyAssignerReset();
assert.deepEqual(daStart.teams.map(function (t) { return t.name; }), ["Team 1", "Team 2"]);
assert.deepEqual(PreShift.dutyAssignerState(null), daStart);
assert.deepEqual(PreShift.dutyAssignerState({ teams: "bad" }), daStart);
assert.deepEqual(PreShift.dutyUnassigned(daStart, "opening"), PreShift.OPENING_DUTIES);
assert.match(PreShift.dutyAssignerText(daStart), /No duties assigned yet\.[\s\S]*Team 1[\s\S]*Team 2/);

let da = PreShift.dutyAssign(daStart, "opening", "Waters", "t1");
assert.deepEqual(daStart.teams[0].opening, [], "helpers do not change the state passed in");
assert.deepEqual(da.teams[0].opening, ["Waters"]);
assert.ok(PreShift.dutyUnassigned(da, "opening").indexOf("Waters") < 0);
assert.equal(PreShift.dutyUnassigned(da, "opening").length, 21);
da = PreShift.dutyAssign(da, "opening", "Waters", "t2");
assert.deepEqual([da.teams[0].opening, da.teams[1].opening], [[], ["Waters"]], "a duty is on one team only");
assert.deepEqual(PreShift.dutyAssign(da, "opening", "Waters", "nope"), da);
da = PreShift.dutyUnassign(da, "opening", "Waters");
assert.deepEqual(PreShift.dutyUnassigned(da, "opening"), PreShift.OPENING_DUTIES, "returns in list order");

da = PreShift.dutyAssign(da, "closing", "Trash", "t1");
da = PreShift.dutyAssign(da, "opening", "Butters", "t1");
da = PreShift.dutyRenameTeam(da, "t1", "  Alex  ");
assert.equal(da.teams[0].name, "Alex");
assert.equal(PreShift.dutyRenameTeam(da, "t1", " ").teams[0].name, "Alex");
const daText = PreShift.dutyAssignerText(da);
assert.match(daText, /Alex\nOpening:\n- Butters\nClosing:\n- Trash\n\nTeam 2\nOpening:\n- \(none\)/);
assert(!/[—–]/.test(daText));
const daAdded = PreShift.dutyAddTeam(da);
assert.deepEqual(daAdded.teams.map(function (t) { return [t.id, t.name]; }), [["t1", "Alex"], ["t2", "Team 2"], ["t3", "Team 1"]]);
const daRemoved = PreShift.dutyRemoveTeam(daAdded, "t1");
assert.ok(PreShift.dutyUnassigned(daRemoved, "opening").indexOf("Butters") >= 0, "removing a team returns its duties");
assert.ok(PreShift.dutyUnassigned(daRemoved, "closing").indexOf("Trash") >= 0);
assert.deepEqual(PreShift.dutyAssignerState({ teams: [] }).teams, []);
assert.deepEqual(PreShift.dutyAssignerState(JSON.parse(JSON.stringify(daAdded))), daAdded, "survives a save and reload");
assert.deepEqual(PreShift.dutyAssignerReset(), daStart);

const daSaved = { teams: [
  { id: "t1", name: "Team 1", opening: ["Old duty", "Waters", "Waters"], closing: [] },
  { id: "t1", name: "Team 2", opening: ["Waters"], closing: ["Trash"] }
] };
const daClean = PreShift.dutyAssignerState(daSaved);
assert.deepEqual(daClean.teams[0].opening, ["Waters"], "unknown saved duties are dropped");
assert.deepEqual(daClean.teams[1].opening, []);
assert.notEqual(daClean.teams[0].id, daClean.teams[1].id);
const daNewer = { opening: ["Brand new duty", "Waters"], closing: ["Trash"] };
assert.deepEqual(PreShift.dutyUnassigned(PreShift.dutyAssignerState(daSaved, daNewer), "opening", daNewer), ["Brand new duty"]);

// Saved script edits pick up the floor line without wiping custom lines
const staleEdits = { a: [], s: [
  { h: PreShift.CORKBOARD_SCRIPT, s: [] },
  { h: "Existing custom script.", s: [] }
], q: [] };
const fixedEdits = PreShift.ensureFloorEdits(staleEdits);
assert.deepEqual(staleEdits.s.map(function (l) { return l.h; }), [PreShift.CORKBOARD_SCRIPT, "Existing custom script."], "ensureFloorEdits does not change the object passed in");
assert.deepEqual(fixedEdits.s.map(function (l) { return l.h; }), [PreShift.CORKBOARD_SCRIPT, PreShift.FLOOR_LINE, "Existing custom script."]);
assert.deepEqual(PreShift.ensureFloorEdits(fixedEdits).s.map(function (l) { return l.h; }), fixedEdits.s.map(function (l) { return l.h; }), "does not insert the floor line twice");
const laterSlotsSaved = { h: "Server sections, named staffing, and opening and closing duties are later slots.", s: ["We will fill those in day-of."] };
function editHeads(ed) { return ed.s.map(function (l) { return l.h; }); }
const splitCloseParts = PreShift.CLOSING_SIDEWORK_LINE.split(/(?<=[.?!])\s+(?=[A-Z0-9])/);
const splitClose = { h: splitCloseParts[0], s: splitCloseParts.slice(1) };
const staleClose = PreShift.ensureClosingSideworkEdits({
  a: [],
  s: [
    { h: PreShift.CORKBOARD_SCRIPT, s: [] },
    { h: PreShift.FLOOR_LINE, s: [] },
    { h: "Custom.", s: [] },
    splitClose,
    laterSlotsSaved
  ],
  q: []
});
assert.deepEqual(editHeads(staleClose), [PreShift.CORKBOARD_SCRIPT, PreShift.FLOOR_LINE, splitClose.h, "Custom.", laterSlotsSaved.h], "saved edits move a split closing line from the end to the opening of the talk");
assert.equal(PreShift.ensureClosingSideworkEdits(staleClose).s.length, staleClose.s.length, "closing line is not inserted twice");
const missingClose = PreShift.ensureClosingSideworkEdits({
  a: [],
  s: [
    { h: PreShift.CORKBOARD_SCRIPT, s: [] },
    { h: PreShift.FLOOR_LINE, s: [] },
    { h: "Custom.", s: [] },
    laterSlotsSaved
  ],
  q: []
});
assert.equal(missingClose.s[2].h, PreShift.CLOSING_SIDEWORK_LINE, "missing saved closing line is inserted at the opening of the talk");
assert.equal(missingClose.s[4].h, laterSlotsSaved.h, "later-slots stays at the end");
const noSetup = PreShift.ensureClosingSideworkEdits({ a: [], s: [{ h: "Custom.", s: [] }, laterSlotsSaved], q: [] });
assert.equal(noSetup.s[0].h, PreShift.CLOSING_SIDEWORK_LINE, "without corkboard or floor, the closing line opens the script");
assert.equal(noSetup.s[1].h, "Custom.");
const noCork = PreShift.ensureFloorEdits({ a: [], s: [{ h: "Just a note.", s: [] }], q: [] });
assert.equal(noCork.s[0].h, PreShift.FLOOR_LINE);

// Old saved packet duties migrate onto the new wording and keep extras
assert.equal(PreShift.migrateDutyText("Coffee trays (4)"), "Coffee trays, cups, cream, sugar, lemons");
assert.equal(PreShift.migrateDutyText("Brew tea/coffee"), "Brew coffee and tea");
assert.equal(PreShift.migrateDutyText("Sweep/mop"), "Sweep and mop");
assert.equal(PreShift.migrateDutyText("Clear and bus tables"), "");
assert.equal(PreShift.migrateDutyText("Chill the white wine"), "Chill the white wine");
const oldSavedPacket = {
  teamCount: 2,
  teams: [
    { color: "Yellow", names: ["", ""], opening: ["Coffee trays (4)", "Brew tea/coffee", "Chill the white wine"], closing: ["Sweep/mop", "Beverage station"] },
    { color: "Green", names: ["", ""], opening: ["Cups, cream, sugar, lemons", "Waters", "Dietary plates labeled with table numbers"], closing: ["Clear and bus tables", "Trash"] }
  ],
  skipDuties: ["Ice bins and water pitchers", "Salt and pepper filled and set"]
};
const freshPacket = PreShift.buildServerPacket({ group: "Review fixture", tag: "Plated Lunch", counts: { gtd: "80" } });
const migrated = PreShift.mergePacket(freshPacket, oldSavedPacket);
const migOpen = migrated.teams.map(function (t) { return t.opening; });
const migClose = migrated.teams.map(function (t) { return t.closing; });
assert.deepEqual(migOpen[0], ["Coffee trays, cups, cream, sugar, lemons", "Brew coffee and tea", "Chill the white wine"]);
assert.deepEqual(migOpen[1], ["Coffee trays, cups, cream, sugar, lemons", "Waters"], "a renamed duty held by two teams stays on both, retired dietary drops");
assert.deepEqual(migClose[0], ["Sweep and mop", "Beverage station"]);
assert.deepEqual(migClose[1], ["Trash"]);
assert.ok(migrated.teams.every(function (t) { return t.opening.concat(t.closing).every(function (d) { return PreShift.RETIRED_DUTIES.indexOf(d) < 0; }); }), "no retired wording left on teams");
assert.ok(migrated.teams.some(function (t) { return t.opening.indexOf("Chill the white wine") >= 0; }));
assert.deepEqual(migrated.skipDuties, ["Salt and pepper filled and set"], "retired skip drops, current skip stays");
const rebuilt = PreShift.defaultTeams(3, PreShift.extraOpeningFromTeams(migrated.teams));
assert.equal(rebuilt.length, 3);
assert.ok(rebuilt.every(function (t) { return !t.opening.length && !t.closing.length; }), "defaultTeams starts with no duties");
assert.deepEqual(rebuilt.map(function (t) { return t.names; }), [["", ""], ["", ""], ["", ""]]);
assert.deepEqual(rebuilt.map(function (t) { return t.color; }), ["Yellow", "Green", "Blue"]);

meals.forEach(function (m) {
  const p = m.packet;
  assert.ok(p, m.group + " missing server packet");
  assert.ok(p.teams.every(function (t) { return t.names.length === 2 && t.names.every(function (n) { return !n; }); }), m.group + " must have two empty name blanks");
  assert.ok(!/Maricruz|Carlos|Tomas|Francisco/.test(JSON.stringify(p)));
  const coffee = p.steps.find(function (s) { return s.label === "MOBILE COFFEE"; });
  assert.ok(coffee, m.group + " missing mobile coffee step");
  assert.equal(coffee.time, "By dessert");
  assert.ok(coffee.items.some(function (it) { return /regular and decaf/i.test(it); }));
  assert.ok(coffee.items.some(function (it) { return /cups, cream, sugar/i.test(it); }));
  assert.ok(coffee.items.some(function (it) { return /not from the back/i.test(it); }));
  assert.ok(coffee.owners && coffee.owners.length && coffee.owners.every(function (o) { return !o; }), "who runs coffee stays blank");
  assert.ok(!m.script.some(function (l) { return /Mobile coffee/i.test(l.text); }), "coffee cart is an opening duty, not pre-shift talk");
  assert.ok(m.script.some(function (l) { return l.text.indexOf(PreShift.ALLERGY_CAPTAIN_DROP) >= 0; }), m.group + " script should say Jason drops severe allergy plates");
  assert.ok(!/Bourne/.test(allText(m)), "first names only");
  assert.ok((m.packet.specials || []).some(function (s) { return s.text === PreShift.ALLERGY_CAPTAIN_DROP; }), m.group + " packet should include the allergy drop rule");
  const openings = (m.packet.teams || []).reduce(function (arr, tm) { return arr.concat(tm.opening || []); }, []);
  if (/Emerson/i.test(m.group)) {
    assert.ok(m.script.some(function (l) { return /White wine needs to be chilled/i.test(l.text) && /side work/i.test(l.text) && !/\[ask\].*chill/i.test(l.text); }));
  }
  if (/TSAE/i.test(m.group)) {
    assert.ok(openings.every(function (d) { return !/^Chill the /i.test(d); }), "TSAE has no wine on the EO, so no chill duty yet");
    assert.ok(m.script.some(function (l) { return /\[ask\].*wine needs to be chilled/i.test(l.text); }));
  }
  assert(!/[\u2014\u2013]/.test(JSON.stringify(p)), "no dashes in packet for " + m.group);
});

assert.equal(rich.packet.location, "", "storage room must not prefill breakdown/hotbox");
assert.ok(!/Camellia A/i.test(rich.packet.location || ""), "do not hardcode Camellia A");
assert.ok(rich.packet.steps.some(function (s) { return s.label === "PASS APPS" && /6:00/.test(s.time); }));
assert.ok(rich.packet.steps.some(function (s) { return /GUESTS ENTER/i.test(s.label) && /6:45/.test(s.time); }));
assert.ok(rich.packet.diagram && !rich.packet.diagram.missing);
assert.ok(rich.packet.diagram.images.some(function (img) { return /g_PrimroseCfromEmerson/.test(img); }));
assert.equal(rich.packet.tableCount, 9);
assert.equal(rich.packet.teams.length, 2, "Emerson GTD 73 -> 2 teams");
assert.equal(rich.packet.seatsPerTable, 9, "Emerson seats from event order rounds of 9, not diagram rounds of 8");
assert.ok(rich.packet.teams.every(function (t) { return t.names.length === 2; }));

assert.ok(sparse.packet.diagram && !sparse.packet.diagram.missing);
assert.match(sparse.packet.diagram.path, /PRIMROSEBALLROOMfromTSAE/);
assert.ok(!/PREFUNCTION/i.test(sparse.packet.diagram.path));
assert.equal(sparse.packet.tableCount, 38);
assert.equal(sparse.packet.teams.length, 7, "TSAE EXP 300 -> 7 teams");
assert.equal(sparse.packet.location, "");
assert.equal(sparse.packet.seatsPerTable, 8, "TSAE seats from event order rounds of 8, not setup line 10 or diagram 7");
assert.ok(sparse.packet.teams.every(function (t) { return t.names.length === 2; }));
const open7 = sparse.packet.teams.reduce(function (n, t) { return n + t.opening.length; }, 0);
const close7 = sparse.packet.teams.reduce(function (n, t) { return n + t.closing.length; }, 0);
assert.equal(open7, 0, "no opening duties pre-filled");
assert.equal(close7, 0, "no closing duties pre-filled");

assert.equal(PreShift.defaultTeamCount({ gtd: "73" }), 2);
assert.equal(PreShift.defaultTeamCount({ gtd: null, set: "73" }), 2);
assert.equal(PreShift.defaultTeamCount({ gtd: null, set: null, exp: "300" }), 7);
assert.equal(PreShift.defaultTeamCount({}), 2);
assert.equal(PreShift.headcount({ gtd: "73", set: "80", exp: "100" }), 73);

const loadsOk = PreShift.teamLoads(rich.packet.teams, { "1": "Yellow", "2": "Yellow", "3": "Yellow", "4": "Yellow", "5": "Yellow" }, 9);
assert.equal(loadsOk[0].guests, 45);
assert.equal(loadsOk[0].over, false);
const loadsOver = PreShift.teamLoads(rich.packet.teams, { "1": "Yellow", "2": "Yellow", "3": "Yellow", "4": "Yellow", "5": "Yellow", "6": "Yellow", "7": "Yellow" }, 9);
assert.equal(loadsOver[0].guests, 63);
assert.equal(loadsOver[0].over, true);

const namedHotbox = PreShift.buildServerPacket({
  group: "Sample",
  tag: "Plated Lunch",
  counts: { gtd: "90" },
  services: [{ tag: "Workroom / Storage", room: "Camellia B", menu: "Storage from noon" }],
  foot: { NOTE: "BREAKDOWN & HOTBOX - Primrose B" }
});
assert.equal(namedHotbox.location, "Primrose B", "fill breakdown/hotbox only when the EO names it");
assert.equal(namedHotbox.teams.length, 2, "GTD 90 -> 2 teams");
const storageOnly = PreShift.buildServerPacket({
  group: "Sample 2",
  tag: "Plated Lunch",
  counts: { gtd: "73" },
  services: [{ tag: "Workroom / Storage", room: "Camellia B", menu: "Camellia B storage from noon" }],
  foot: { NOTE: "After service, client linen goes back to Camellia B storage." }
});
assert.equal(storageOnly.location, "", "storage line alone must leave breakdown/hotbox blank");
assert.ok(!/Camellia A/i.test(JSON.stringify(namedHotbox.location) + JSON.stringify(storageOnly.location)));

const stale = PreShift.mergePacket(sparse.packet, { teams: PreShift.defaultTeams(2) });
assert.equal(stale.teams.length, 7, "empty stale 2-team save must not override headcount default");
const kept = PreShift.mergePacket(sparse.packet, { teamCount: 3, teams: PreShift.defaultTeams(3).map(function (t, i) { if (i === 0) t.names = ["Alex", ""]; return t; }) });
assert.equal(kept.teams.length, 3);
assert.equal(kept.teams[0].names[0], "Alex");

const bare = PreShift.buildPreShift({ group: "Future Lunch", tag: "Plated Lunch", menu: "Plated Lunch", foot: {}, counts: { gtd: "20" } });
assert.ok(bare.packet.diagram.missing, "no diagram should be a placeholder, not an invented layout");
assert.ok(!bare.script.some(function (l) { return /Mobile coffee/i.test(l.text); }));
assert.equal(bare.packet.teams.length, 1, "GTD 20 -> 1 team");


// Section boxes: percent coordinates and packet persistence
assert.deepEqual(rich.packet.sections, []);
assert.deepEqual(sparse.packet.sections, []);

const flipped = PreShift.normalizeSectionBox({ team: "Yellow", x: 40, y: 40, w: -20, h: -10 });
assert.equal(flipped.team, "Yellow");
assert.equal(flipped.x, 20);
assert.equal(flipped.y, 30);
assert.equal(flipped.w, 20);
assert.equal(flipped.h, 10);

const clamped = PreShift.normalizeSectionBox({ team: "Green", x: -5, y: 90, w: 20, h: 30 });
assert.equal(clamped.x, 0);
assert.equal(clamped.y, 90);
assert.equal(clamped.w, 15);
assert.equal(clamped.h, 10);

assert.equal(PreShift.normalizeSectionBox({ team: "Blue", x: 10, y: 10, w: 0.2, h: 10 }), null);
assert.equal(PreShift.normalizeSectionBox({ x: 10, y: 10, w: 20, h: 20 }), null);

const dragged = PreShift.sectionBoxFromDrag(150, 80, 50, 180, { left: 50, top: 30, width: 200, height: 300 }, "Red", "s-drag");
assert.equal(dragged.id, "s-drag");
assert.equal(dragged.team, "Red");
assert.equal(dragged.x, 0);
assert.equal(dragged.y, 16.67);
assert.equal(dragged.w, 50);
assert.equal(dragged.h, 33.33);

const scale = PreShift.sectionBoxFromDrag(0, 0, 50, 25, { left: 0, top: 0, width: 100, height: 50 }, "Yellow", "s-scale");
assert.deepEqual([scale.x, scale.y, scale.w, scale.h], [0, 0, 50, 50]);
const scale2 = PreShift.sectionBoxFromDrag(0, 0, 100, 50, { left: 0, top: 0, width: 200, height: 100 }, "Yellow", "s-scale2");
assert.deepEqual([scale2.x, scale2.y, scale2.w, scale2.h], [0, 0, 50, 50]);

const persisted = PreShift.mergePacket(sparse.packet, {
  sections: [
    { id: "a", team: "Yellow", x: 5, y: 10, w: 20, h: 15, icon: "station", kind: "freehand" },
    { id: "b", team: "Yellow", x: 40, y: 40, w: 10, h: 10 },
    { id: "c", team: "Pink", x: 60, y: 20, w: 25, h: 30, station: "coffee" },
    { team: "", x: 1, y: 1, w: 10, h: 10 }
  ]
});
assert.equal(persisted.sections.length, 3, "keep one or more valid boxes, including two for Yellow");
assert.equal(persisted.sections[0].id, "a");
assert.equal(persisted.sections[0].team, "Yellow");
assert.ok(!("icon" in persisted.sections[0]) && !("kind" in persisted.sections[0]) && !("station" in persisted.sections[2]));
assert.equal(persisted.sections.filter(function (b) { return b.team === "Yellow"; }).length, 2);
const hit = PreShift.hitSection(persisted.sections, 45, 45);
assert.equal(hit && hit.id, "b");
assert.equal(PreShift.hitSection(persisted.sections, 0, 0), null);
assert.ok(!/\$\d/.test(JSON.stringify(persisted.sections)));
assert(!/[\u2014\u2013]/.test(JSON.stringify(persisted.sections)));


// Timeline vs cue: ask the contact unless the event order already says
assert.equal(PreShift.serviceCueFromEO("Serve strictly on the timeline.").known, true);
assert.equal(PreShift.serviceCueFromEO("Wait for a cue from Alex before dropping entrees.").known, true);
assert.equal(PreShift.serviceCueFromEO("Check with Lynn before firing entrees.").known, false);
assert.equal(PreShift.serviceCueFromEO("Lunch service begins at 12:20 after a short announcement.").known, false);

const alreadyCue = PreShift.buildPreShift({
  group: "Cue Lunch",
  tag: "Plated Lunch",
  menu: "Plated Lunch",
  contact: "Alex Rivera",
  foot: { NOTE: "Wait for a cue from Alex before dropping entrees.", CONTACT: "Alex Rivera" },
  counts: { gtd: "40" }
});
assert.ok(alreadyCue.script.some(function (l) { return /wait for a cue from Alex/i.test(l.text); }));
assert.ok(!JSON.stringify(alreadyCue).includes("Rivera"), "contact last name never shows in the pre-shift packet");
assert.ok(!alreadyCue.script.some(function (l) { return /\[ask\].*strictly on the timeline/i.test(l.text); }), "do not [ask] when the event order already names the cue and who");
assert.ok(!alreadyCue.questions.some(function (q) { return /strictly on the timeline/i.test(q.q); }));
assert.equal(alreadyCue.contact, "Alex");

const alreadyTime = PreShift.buildPreShift({
  group: "Clock Lunch",
  tag: "Plated Lunch",
  menu: "Plated Lunch",
  contact: "Pat Lee",
  foot: { NOTE: "Serve strictly on the timeline.", CONTACT: "Pat Lee" },
  counts: { gtd: "40" }
});
assert.ok(alreadyTime.script.some(function (l) { return /Service cue:.*strictly on the timeline/i.test(l.text); }));
assert.ok(!alreadyTime.script.some(function (l) { return /\[ask\].*waiting for a cue/i.test(l.text); }), "do not [ask] when the event order already says strictly on the timeline");
assert.ok(!alreadyTime.questions.some(function (q) { return /waiting for a cue/i.test(q.q); }));


const staleSteps = PreShift.mergePacket(sparse.packet, {
  steps: [{ time: "8:00 AM", label: "SET INSIDE ROOM", items: ["Silverware"], owners: [] }]
});
assert.equal(staleSteps.steps[0].label, "PIN THE CORKBOARD", "saved packets without the corkboard step still get it first");
assert.equal(staleSteps.steps[1].label, "SET INSIDE ROOM");
assert(!/[\u2014\u2013]/.test(PreShift.CORKBOARD_SCRIPT));


assert.equal(PreShift.wineChillFromEO("Wine is delivered in the morning, chill the white right away.").status, "yes");
assert.equal(PreShift.wineChillFromEO("Wine is delivered in the morning, chill the white right away.").duty, "Chill the white wine");
assert.equal(PreShift.wineChillFromEO("No bar or wine is listed on the lunch event order.").status, "ask");
assert.equal(PreShift.wineChillFromEO("No bar or wine is listed on the lunch event order.").duty, "");
assert.equal(PreShift.wineChillFromEO("Client wine, hotel pours. Corkage applies.").duty, "Chill the wine [ask]");

const wineAsk = PreShift.buildPreShift({
  group: "Wine Lunch",
  tag: "Plated Lunch",
  menu: "Plated Lunch",
  foot: { NOTE: "Client wine, hotel pours." },
  counts: { gtd: "40" }
});
assert.ok(wineAsk.script.some(function (l) { return /\[ask\].*wine needs to be chilled/i.test(l.text); }));
assert.ok(wineAsk.packet.teams.every(function (tm) { return !tm.opening.length; }), "wine duty is no longer auto-filled");

// Saved packets: built-in duties clear, everything else stays
const dutyStore = {
  a: { teamCount: 2, tableCount: 9, location: "Primrose B", skipDuties: ["Trash"], assignments: { "1": "Yellow" }, sections: [], steps: [{ time: "5", label: "X", items: [], owners: [] }], specials: [],
    teams: [
      { color: "Yellow", names: ["Alex", ""], opening: ["Waters", "brew tea/coffee", "Coffee trays (4)", "Polish the brass"], closing: ["TRASH", "Wipe the bar", "Sweep/mop"] },
      { color: "Green", names: ["", "Sam"], opening: [], closing: ["Plates to dish"] }
    ] },
  b: { location: "no teams here" }
};
const dutyBefore = JSON.stringify(dutyStore);
const dutyAfter = PreShift.clearBuiltinDuties(dutyStore);
assert.equal(JSON.stringify(dutyStore), dutyBefore, "clearBuiltinDuties does not mutate its input");
assert.deepEqual(dutyAfter.a.teams[0].opening, ["Polish the brass"]);
assert.deepEqual(dutyAfter.a.teams[0].closing, ["Wipe the bar"]);
assert.deepEqual(dutyAfter.a.teams[1].closing, []);
assert.deepEqual(dutyAfter.a.teams.map(function (t) { return [t.color, t.names]; }), [["Yellow", ["Alex", ""]], ["Green", ["", "Sam"]]]);
assert.equal(dutyAfter.a.teamCount, 2);
assert.equal(dutyAfter.a.tableCount, 9);
assert.equal(dutyAfter.a.location, "Primrose B");
assert.deepEqual(dutyAfter.a.skipDuties, ["Trash"]);
assert.deepEqual(dutyAfter.a.assignments, { "1": "Yellow" });
assert.deepEqual(dutyAfter.a.steps, dutyStore.a.steps);
assert.deepEqual(dutyAfter.b, { location: "no teams here" });

// Saved teams with empty duty lists stay empty after the merge
const emptyDutyMerge = PreShift.mergePacket(rich.packet, { teamCount: 2, teams: [
  { color: "Yellow", names: ["", ""], opening: [], closing: [] },
  { color: "Green", names: ["", ""], opening: ["Waters"], closing: [] }
] });
assert.deepEqual(emptyDutyMerge.teams[0].opening, []);
assert.deepEqual(emptyDutyMerge.teams[1].opening, ["Waters"]);
assert.deepEqual(emptyDutyMerge.teams[1].closing, []);

const staleAllergy = PreShift.mergePacket(sparse.packet, { specials: [{ table: "3", text: "Nut allergy" }] });
assert.ok(staleAllergy.specials.some(function (s) { return s.text === PreShift.ALLERGY_CAPTAIN_DROP; }), "saved packets still get the allergy drop rule");
assert(!/[\u2014\u2013]/.test(PreShift.ALLERGY_CAPTAIN_DROP));
assert.ok(!/Bourne/.test(PreShift.ALLERGY_CAPTAIN_DROP));

// A duty can be on several teams. Repeats are dropped inside one team only.
const shared = [
  { color: "Yellow", names: ["", ""], opening: ["Waters", "waters", "Brew tea/coffee", "Table numbers and centerpieces"], closing: ["Trash"] },
  { color: "Green", names: ["", ""], opening: ["Waters", "Brew coffee and tea"], closing: ["Trash", "Sweep/mop"] }
];
const sharedMigrated = PreShift.migratePacketTeams(shared);
assert.deepEqual(sharedMigrated.map(function (t) { return t.opening; }), [["Waters", "Brew coffee and tea"], ["Waters", "Brew coffee and tea"]]);
assert.deepEqual(sharedMigrated.map(function (t) { return t.closing; }), [["Trash"], ["Trash", "Sweep and mop"]]);
const sharedMerged = PreShift.mergePacket(rich.packet, { teamCount: 2, teams: shared });
assert.deepEqual(sharedMerged.teams.map(function (t) { return t.opening; }), sharedMigrated.map(function (t) { return t.opening; }));
// Old saved data has no done marks and no removed list
assert.ok(sharedMerged.teams.every(function (t) { return !t.done.opening.length && !t.done.closing.length; }), "old data loads as nothing done");
assert.deepEqual(sharedMerged.removedDuties, []);

// Done marks round-trip per team, follow renames, and drop when they match nothing
const doneMerged = PreShift.mergePacket(rich.packet, { teamCount: 2, teams: [
  { color: "Yellow", names: ["", ""], opening: ["Waters", "Brew tea/coffee"], closing: ["Trash"], done: { opening: ["Waters", "Brew tea/coffee", "Butters", 7, null], closing: "Trash" } },
  { color: "Green", names: ["", ""], opening: ["Waters"], closing: ["Trash"], done: "bad" }
] });
assert.deepEqual(doneMerged.teams[0].done, { opening: ["Waters", "Brew coffee and tea"], closing: [] });
assert.deepEqual(doneMerged.teams[1].done, { opening: [], closing: [] });
assert.deepEqual(PreShift.mergePacket(rich.packet, JSON.parse(JSON.stringify({ teamCount: 2, teams: doneMerged.teams }))).teams, doneMerged.teams, "done survives a save and reload");

// Add, remove and toggle touch one team and never change their input
const base2 = PreShift.migratePacketTeams([{ color: "Yellow", opening: ["Waters"] }, { color: "Green" }]);
const base2Text = JSON.stringify(base2);
const both = PreShift.addTeamDuty(base2, "Green", "opening", "Waters");
assert.deepEqual(both.map(function (t) { return t.opening; }), [["Waters"], ["Waters"]]);
assert.deepEqual(PreShift.addTeamDuty(both, "Green", "opening", "Waters"), both, "add is idempotent per team");
const toggled = PreShift.toggleTeamDone(both, "Yellow", "opening", "Waters");
assert.equal(PreShift.teamDutyDone(toggled[0], "opening", "Waters"), true);
assert.equal(PreShift.teamDutyDone(toggled[1], "opening", "Waters"), false);
assert.deepEqual(PreShift.toggleTeamDone(toggled, "Yellow", "opening", "Waters"), both, "toggle twice returns to the original");
assert.deepEqual(PreShift.toggleTeamDone(both, "Yellow", "opening", "Butters"), both, "cannot mark a duty the team does not hold");
const oneGone = PreShift.removeTeamDuty(toggled, "Yellow", "opening", "Waters");
assert.deepEqual(oneGone.map(function (t) { return t.opening; }), [[], ["Waters"]], "remove only affects one team");
assert.deepEqual(oneGone[0].done.opening, []);
assert.equal(JSON.stringify(base2), base2Text, "helpers do not change their input");
assert.deepEqual(PreShift.pruneTeamDone({ opening: [], closing: [], done: { opening: ["Waters"] } }), { opening: [], closing: [] });

// Removed duties: restore to the same team with the same done state
const entry = { kind: "opening", text: "Waters", team: "Yellow", done: true };
const removedLog = PreShift.recordRemovedDuty([], entry);
assert.deepEqual(PreShift.recordRemovedDuty(removedLog, entry), removedLog, "recording the same removal twice keeps one");
const back = PreShift.restoreRemovedDuty(oneGone, removedLog, entry);
assert.equal(back.restored, true);
assert.deepEqual(back.teams, toggled);
assert.deepEqual(back.removedDuties, []);
const again = PreShift.restoreRemovedDuty(back.teams, back.removedDuties, entry);
assert.equal(again.restored, false);
assert.deepEqual(again.teams, back.teams, "restore is idempotent");
const notDone = PreShift.restoreRemovedDuty(oneGone, [Object.assign({}, entry, { done: false })], entry);
assert.equal(PreShift.teamDutyDone(notDone.teams[0], "opening", "Waters"), false);
const held = PreShift.restoreRemovedDuty(both, removedLog, entry);
assert.deepEqual([held.restored, held.removedDuties], [false, []], "team already holds it: just drop the entry");
assert.deepEqual(held.teams.map(function (t) { return t.opening; }), both.map(function (t) { return t.opening; }), "assignments are not changed");
const noTeam = PreShift.restoreRemovedDuty(oneGone.slice(1), removedLog, entry);
assert.deepEqual([noTeam.restored, noTeam.removedDuties, noTeam.teams], [false, [], oneGone.slice(1)], "missing team: drop the entry");
let many = [];
for (let n = 0; n < 60; n++) many = PreShift.recordRemovedDuty(many, { kind: "closing", text: "Duty " + n, team: "Green", done: false });
assert.equal(many.length, 50);
assert.deepEqual([many[0].text, many[49].text], ["Duty 10", "Duty 59"], "cap keeps the newest 50");
const removedMerged = PreShift.mergePacket(rich.packet, { removedDuties: [entry, { kind: "x", text: "Waters", team: "Yellow" }, null, { kind: "opening", text: 4, team: "Yellow" }, { kind: "closing", text: "Sweep/mop", team: "Green", done: "yes" }] });
assert.deepEqual(removedMerged.removedDuties, [entry, { kind: "closing", text: "Sweep and mop", team: "Green", done: false }]);
assert.deepEqual(PreShift.mergePacket(rich.packet, { removedDuties: "bad" }).removedDuties, []);

// Chart-level removals: remember every holder, restore to the chart and the teams
const builtin = { opening: PreShift.OPENING_DUTIES, closing: PreShift.CLOSING_DUTIES };
const fullMaster = { opening: PreShift.OPENING_DUTIES.slice(), closing: PreShift.CLOSING_DUTIES.slice(), removed: [] };
const noWaters = {
  opening: fullMaster.opening.filter(function (d) { return d !== "Waters"; }),
  closing: fullMaster.closing.slice(),
  removed: ["waters", "My custom"]
};
const chartEntry = PreShift.chartRemovalEntry(toggled, "opening", "Waters");
assert.deepEqual(chartEntry, { kind: "opening", text: "Waters", chart: true, assignments: [{ team: "Yellow", done: true }, { team: "Green", done: false }] });
const chartLog = PreShift.recordRemovedDuty([entry], chartEntry);
assert.deepEqual(chartLog, [entry, chartEntry], "chart and team entries for one duty stay separate");
assert.deepEqual(PreShift.recordRemovedDuty(chartLog, chartEntry), chartLog);
assert.deepEqual(PreShift.mergePacket(rich.packet, { removedDuties: chartLog }).removedDuties, chartLog, "chart entries survive a reload");
assert.deepEqual(PreShift.normalizeRemovedDuties([{ kind: "opening", text: "Waters", chart: true, assignments: [null, { team: "" }, { team: "Green", done: "yes" }, { team: "Green", done: true }] }])[0].assignments, [{ team: "Green", done: false }]);
const stripped = PreShift.removeTeamDuty(oneGone, "Green", "opening", "Waters");
const chartBack = PreShift.restoreChartDuty(stripped, [chartEntry], chartEntry, noWaters);
assert.deepEqual([chartBack.restored, chartBack.assigned, chartBack.removedDuties], [true, true, []]);
assert.deepEqual(chartBack.teams, toggled);
assert.ok(chartBack.master.opening.indexOf("Waters") >= 0);
assert.deepEqual(chartBack.master.removed, ["My custom"]);
assert.ok(noWaters.opening.indexOf("Waters") < 0, "master input unchanged");
const teamsGone = PreShift.restoreChartDuty([], [chartEntry], chartEntry, noWaters);
assert.deepEqual([teamsGone.restored, teamsGone.assigned, teamsGone.teams], [true, false, []], "teams gone: still back on the chart");
assert.ok(teamsGone.master.opening.indexOf("Waters") >= 0);
assert.deepEqual(PreShift.restoreRemovedDuty(stripped, [chartEntry], chartEntry).removedDuties, [chartEntry], "team restore leaves chart entries alone");
assert.deepEqual(PreShift.pruneRemovedTeams(chartLog, ["Green"]), [Object.assign({}, chartEntry, { assignments: [{ team: "Green", done: false }] })]);
assert.equal(chartEntry.assignments.length, 2);

// Restore all: built-in repair, entries oldest first, count of what comes back
const repaired = PreShift.repairBuiltinDuties({ opening: ["WATERS", "My custom"], closing: [], removed: ["butters", "Trash", "Other custom"] }, builtin);
assert.equal(repaired.master.opening.length, PreShift.OPENING_DUTIES.length + 1);
assert.equal(repaired.master.closing.length, PreShift.CLOSING_DUTIES.length);
assert.deepEqual(repaired.master.removed, ["Other custom"]);
assert.equal(repaired.added.length, PreShift.OPENING_DUTIES.length - 1 + PreShift.CLOSING_DUTIES.length);
assert.deepEqual(PreShift.repairBuiltinDuties(fullMaster, builtin), { master: fullMaster, added: [] });
const onlyBuiltin = PreShift.restoreAllDuties(oneGone, [], noWaters, builtin);
assert.deepEqual([onlyBuiltin.count, onlyBuiltin.teams, onlyBuiltin.assigned], [1, oneGone, []], "missing built-in comes back, teams untouched");
const custom = { kind: "closing", text: "Candles out", chart: true, assignments: [{ team: "Green", done: true }] };
const everything = PreShift.restoreAllDuties(stripped, [chartEntry, custom], noWaters, builtin);
assert.equal(everything.count, 2, "a chart entry and its missing built-in count once");
assert.deepEqual(everything.removedDuties, []);
assert.ok(everything.master.closing.indexOf("Candles out") >= 0);
assert.equal(PreShift.teamDutyDone(everything.teams[1], "closing", "Candles out"), true);
assert.equal(PreShift.teamDutyDone(everything.teams[0], "opening", "Waters"), true);
assert.equal(PreShift.restoreAllDuties(toggled, [], fullMaster, builtin).count, 0);
assert.equal(PreShift.restoreAllDuties(toggled, [Object.assign({}, entry, { team: "Teal" })], fullMaster, builtin).count, 0, "gone team entry brings nothing back");

// Server packet folds: markup, defaults, saved choices, and a print sheet that ignores them
const pageHtml = fs.readFileSync(pagePath, "utf8");
const renderSrc = pageHtml.slice(pageHtml.indexOf("function renderPacket("), pageHtml.indexOf("function readPacketFromDom("));
[
  ["teams", "Server assignments"],
  ["location", "Breakdown and hotbox"],
  ["steps", "Timeline"],
  ["specials", "Special plates"],
  ["diagram", "Room diagram and sections"]
].forEach(function (f) {
  const wrap = new RegExp('<details class="(?:pkt-diagram )?pkt-fold" data-fold="' + f[0] + '"\' \\+ \\(foldOpen\\(p\\.key, "' + f[0] + '"\\) \\? " open" : ""\\) \\+ \'><summary>' + f[1] + "</summary>");
  assert.match(renderSrc, wrap, f[1] + " needs its own fold");
  assert.equal(PreShift.foldOpen({}, rich.packet.key, f[0]), f[0] === "teams", f[1] + " default");
});
assert.equal(PreShift.foldOpen({}, rich.packet.key, "duty", true), true, "duty chart opens when duties are missing");
assert.equal(PreShift.foldOpen({}, rich.packet.key, "duty", false), false);
const savedFolds = {};
savedFolds[PreShift.foldId(rich.packet.key, "teams")] = false;
savedFolds[PreShift.foldId(rich.packet.key, "steps")] = true;
savedFolds[PreShift.foldId(rich.packet.key, "duty")] = false;
assert.equal(PreShift.foldOpen(savedFolds, rich.packet.key, "teams"), false);
assert.equal(PreShift.foldOpen(savedFolds, rich.packet.key, "steps"), true);
assert.equal(PreShift.foldOpen(savedFolds, rich.packet.key, "duty", true), false);
assert.equal(PreShift.foldOpen(savedFolds, sparse.packet.key, "teams"), true, "a choice stays with its own packet");
assert.match(pageHtml, /"bb-preshift-packet-folds"/);
const printSrc = pageHtml.slice(pageHtml.indexOf("function buildPrintSheet("), pageHtml.indexOf('window.addEventListener("afterprint"'));
["Assignments", "Timeline", "Reminders", "Breakdown and hotbox", "Table sections"].forEach(function (h) {
  assert.ok(printSrc.indexOf('<div class="pp-h">' + h + "</div>") >= 0, "print sheet keeps " + h);
});
assert.match(printSrc, /pp-diag/);
assert.ok(!/fold/i.test(printSrc), "print sheet ignores fold state");

// Timeline steps: delete and restore keep position and every field
{
  const mk = function (label) { return { time: "5:00", label: label, items: [label + " detail"], owners: ["Alex"] }; };
  const steps = [mk("A"), mk("B"), mk("C")];
  const text = JSON.stringify(steps);
  const gone = PreShift.removeStep(steps, undefined, 1);
  assert.deepEqual(gone.steps.map(function (s) { return s.label; }), ["A", "C"]);
  assert.deepEqual(gone.removedSteps, [{ index: 1, step: mk("B") }]);
  assert.equal(JSON.stringify(steps), text, "removeStep does not change its input");
  const back = PreShift.restoreStep(gone.steps, gone.removedSteps, gone.entry);
  assert.deepEqual([back.restored, back.steps, back.removedSteps], [true, steps, []]);
  assert.equal(PreShift.restoreStep(back.steps, back.removedSteps, gone.entry).restored, false);
  const clamped = PreShift.restoreStep([mk("A")], [{ index: 9, step: mk("Z") }], { index: 9, step: mk("Z") });
  assert.deepEqual(clamped.steps.map(function (s) { return s.label; }), ["A", "Z"]);
  assert.equal(PreShift.removeStep(steps, [], 7).entry, null);
  let log = [];
  for (let n = 0; n < 60; n++) log = PreShift.removeStep([mk("S" + n)], log, 0).removedSteps;
  assert.deepEqual([log.length, log[0].step.label, log[49].step.label], [50, "S10", "S59"], "cap keeps the newest 50");
  const good = { index: 0, step: mk("A") };
  assert.deepEqual(PreShift.normalizeRemovedSteps([null, "x", {}, { index: -1, step: mk("A") }, { index: "0", step: mk("A") },
    { index: 0, step: { time: 5, label: "A", items: [], owners: [] } }, { index: 0, step: { time: "", label: "", items: "x", owners: [] } }, good]), [good]);
  assert.deepEqual(PreShift.normalizeRemovedSteps([{ index: 0, step: { time: "", label: "", items: ["a", 4, null], owners: [{}] } }])[0].step.items, ["a"]);
  assert.deepEqual(PreShift.normalizeRemovedSteps("bad"), []);

  // Saved packets: old data keeps today's behavior, edited timelines keep deletions
  const base = rich.packet;
  const noCork = base.steps.slice(1);
  const old = PreShift.mergePacket(base, { steps: noCork });
  assert.deepEqual(old.steps, base.steps, "old saved steps still get the corkboard step back");
  assert.ok(!("stepsEdited" in old));
  assert.deepEqual(old.removedSteps, []);
  assert.deepEqual(PreShift.mergePacket(base, { steps: noCork, stepsEdited: "yes" }).steps, base.steps);
  const removed = PreShift.removeStep(base.steps, [], 0);
  const edited = PreShift.mergePacket(base, { steps: removed.steps, stepsEdited: true, removedSteps: removed.removedSteps.concat([{ index: "bad" }]) });
  assert.deepEqual(edited.steps, noCork, "deleted corkboard step stays deleted");
  assert.equal(edited.stepsEdited, true);
  assert.deepEqual(edited.removedSteps, removed.removedSteps);
  assert.deepEqual(PreShift.mergePacket(base, { steps: [], stepsEdited: true }).steps, []);
  assert.deepEqual(PreShift.mergePacket(base, { location: "Primrose B" }).steps, base.steps, "no saved steps: default timeline");
  assert.equal(PreShift.timelineEdited(base, JSON.parse(JSON.stringify(base))), false);
  assert.equal(PreShift.timelineEdited(base, { steps: noCork }), true);
  assert.equal(PreShift.timelineEdited(base, { steps: base.steps, removedSteps: removed.removedSteps }), true);
  assert.equal(PreShift.timelineEdited(base, { steps: base.steps, stepsEdited: true }), true);
}

console.log("PASS: analysis, spoken scripts, later slots, questions for the manager, no prices or dashes. Meals:", meals.map(function (m) { return m.group; }).join(" | "));

// A restore never loses a done mark when the team already holds the duty again (overlapping removals)
{
  const base = [{ color: "Yellow", names: ["", ""], opening: ["Waters"], closing: [], done: { opening: [], closing: [] } }];
  const entry = { kind: "opening", text: "Waters", chart: true, assignments: [{ team: "Yellow", done: true }] };
  const r = PreShift.restoreChartDuty(base, [entry], entry, { opening: [], closing: [], removed: [] });
  assert.deepEqual(r.teams[0].done.opening, ["Waters"], "done mark kept when the duty is already on the team");
  assert.deepEqual(r.teams[0].opening, ["Waters"]);
  const chip = { kind: "opening", text: "Waters", team: "Yellow", done: true };
  const r2 = PreShift.restoreRemovedDuty(base, [chip], chip);
  assert.deepEqual(r2.teams[0].done.opening, ["Waters"]);
  assert.deepEqual(r2.removedDuties, []);
}
