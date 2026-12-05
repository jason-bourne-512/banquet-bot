// Rundown rush header: service chips, change-line folding, open questions.
// Also checks the real rundown.html: every data-upd-applied entry must be an exact entry of that
// element's data-upd (a typo would silently leave it visible), and none may read as an open question.
var assert = require("assert");
var fs = require("fs");
var path = require("path");
var R = require("./rush-header.js");

var t = function (s, e) { return { start: s, end: e }; };

// Service chips and the time span
var s = R.rushSummary([
  { tag: "Breakfast", menu: "Early Riser", time: t(450, 540) },
  { tag: "Coffee Break — AM Break", menu: "Reg, Decaf", time: t(600, 630) },
  { tag: "Lunch", menu: "Austin BBQ working lunch buffet", time: t(720, 780) },
  { tag: "Coffee Break — PM Break", menu: "Cookies", time: t(900, 930) },
  { tag: "Meeting — No F&amp;B", menu: "", time: t(420, 1020) }
]);
assert.equal(s.spanText, "7:30a–3:30p", "span covers the food and drink services, not the all-day meeting row");
assert.deepEqual(s.chips.map(function (c) { return c.label; }), ["Breakfast", "AM Break", "Lunch · Buffet", "PM Break"]);
assert.deepEqual(s.chips.map(function (c) { return c.kind; }), ["meal", "break", "buffet", "break"]);
assert.ok(!s.dry);

var bev = R.rushSummary([{ tag: "Coffee Break — All Day Beverage", menu: "", time: t(480, 1020) }]);
assert.equal(bev.chips[0].label, "All Day Beverage");
assert.equal(bev.chips[0].kind, "bev");
assert.equal(R.serviceChip({ tag: "Hosted Bar", menu: "", time: t(1020, 1200) }).kind, "bar");
assert.equal(R.serviceChip({ tag: "Continuous Break", menu: "", time: t(480, 1020) }).kind, "break");
assert.equal(R.serviceChip({ tag: "Dinner — Plated", menu: "", time: t(1120, 1200) }).kind, "meal");
assert.equal(R.serviceChip({ tag: "Lunch Buffet", menu: "", time: t(720, 780) }).kind, "buffet");

var dinner = R.rushSummary([
  { tag: "Dinner — Salad Station", menu: "", time: t(1080, 1140) },
  { tag: "Dinner — Carving Station", menu: "", time: t(1080, 1140) },
  { tag: "Dinner — Dessert Table", menu: "", time: t(1080, 1140) },
  { tag: "Beverage — Holiday Hot Drinks", menu: "", time: t(1080, 1260) },
  { tag: "Hosted Bar", menu: "", time: t(1020, 1260) }
]);
assert.deepEqual(dinner.chips.map(function (c) { return c.label; }), ["Hosted Bar", "Dinner · Salad Station, Carving Station, Dessert Table", "Beverage · Holiday Hot Drinks"], "stations at the same time merge into one chip");

var dry = R.rushSummary([{ tag: "Meeting — No F&amp;B", menu: "", time: t(480, 1020) }]);
assert.ok(dry.dry && dry.chips.length === 0, "a dry room shows a no F&B marker, no chips");
assert.equal(dry.spanText, "8a–5p");
assert.equal(R.rushSummary([]).spanText, "");

assert.equal(R.whereLabel({ tag: "Set Up — No F&amp;B", time: t(900, 1020) }), "Set Up 3p");
assert.equal(R.whereLabel({ tag: "Lunch Buffet", time: t(720, 780) }), "Lunch Buffet 12p");

// Folding: only confirmed AND not worded as open
var upd = "2026-11-30|Lisa|Guarantee is 86;;2026-12-02|Lisa|Tentative: foyer rope;;2026-12-01|BEO packet|Podium to confirm with Lisa;;2026-12-01|Diana|Menu is now X";
var sp = R.splitUpdates(upd, "2026-11-30|Lisa|Guarantee is 86;;2026-12-01|BEO packet|Podium to confirm with Lisa");
assert.deepEqual(sp.applied.map(function (e) { return e.text; }), ["Guarantee is 86"]);
assert.deepEqual(sp.open.map(function (e) { return e.text; }), ["Tentative: foyer rope", "Podium to confirm with Lisa", "Menu is now X"]);
assert.equal(R.splitUpdates(upd, "").applied.length, 0, "nothing is confirmed by default: everything stays visible");
assert.equal(R.splitUpdates(upd, "").open.length, 4);
assert.equal(R.splitUpdates("", "").open.length, 0);
assert.equal(R.splitUpdates("2026-12-01|Diana|Pipe | inside text", "2026-12-01|Diana|Pipe | inside text").applied[0].text, "Pipe | inside text");
assert.equal(R.splitUpdates("2026-12-01|Diana|Menu is now X", "2026-12-01|Diana|Menu is now Y").applied.length, 0, "a near match is not a confirmation");

// Open questions from the event order note
var note = "Mutotech Holiday Party / GTD 86 / Podium and brisket: confirm with Lisa / Agenda on the event order: dinner 6-7 PM / TENTATIVE: revised foyer diagram adds a rope";
var qs = R.openQuestions("", note, []);
assert.deepEqual(qs, ["Podium and brisket: confirm with Lisa", "TENTATIVE: revised foyer diagram adds a rope"]);
var qs2 = R.openQuestions("", note, [{ text: "Tentative: foyer rope" }]);
assert.deepEqual(qs2, ["Podium and brisket: confirm with Lisa"], "a TENTATIVE note line is not repeated when the change line already shows it");
// A different tentative question is never swallowed by an unrelated tentative change line
assert.deepEqual(R.openQuestions("", "TENTATIVE: podium placement still pending", [{ text: "Tentative: foyer rope" }]), ["TENTATIVE: podium placement still pending"]);
// A tentative note line that also carries its own ask stays
assert.deepEqual(R.openQuestions("", "TENTATIVE: foyer diagram draws a rope. Confirm with Diana", [{ text: "Tentative: foyer diagram draws a rope" }]), ["TENTATIVE: foyer diagram draws a rope. Confirm with Diana"]);
// Partial or contradictory overlap with a tentative change line still shows
var foyer = [{ text: "Tentative: foyer rope added" }];
assert.deepEqual(R.openQuestions("", "TENTATIVE: foyer rope. Where should the podium go?", foyer), ["TENTATIVE: foyer rope. Where should the podium go?"]);
assert.deepEqual(R.openQuestions("", "TENTATIVE: foyer rope and podium placement pending", foyer), ["TENTATIVE: foyer rope and podium placement pending"]);
assert.deepEqual(R.openQuestions("", "TENTATIVE: foyer rope removed", foyer), ["TENTATIVE: foyer rope removed"]);
// The real mirrored pairs still collapse to one
assert.deepEqual(R.openQuestions("", "TENTATIVE: revised Ballroom Foyer diagram (Lisa 12/2) adds a rope across the foyer", [{ text: "Tentative: Ballroom Foyer diagram now shows a rope across the foyer" }]), []);
assert.deepEqual(R.openQuestions("", "TENTATIVE: revised diagram (Diana 12/2) adds (2) food tables outside the door", [{ text: "Tentative: revised Camellia A diagram adds (2) food tables outside the door" }]), []);

// Open wording that must never fold or be missed
["Not confirmed yet", "Unconfirmed guest count", "Confirm podium placement", "Where do the plates go?", "Still to be decided", "Waiting on the client", "Needs to be checked"].forEach(function (txt) {
  assert.ok(R.OPEN_RX.test(txt), "reads as open: " + txt);
  var e = "2026-12-02|Lisa|" + txt;
  assert.equal(R.splitUpdates(e, e).applied.length, 0, "never folds even if listed as applied: " + txt);
  assert.deepEqual(R.openQuestions("", "Note one / " + txt, []), [txt], "note line surfaces: " + txt);
});
["Event order confirms screen and projector", "Event order confirmed", "Menu is now X (was Y)"].forEach(function (txt) {
  assert.ok(!R.OPEN_RX.test(txt), "finished wording is not open: " + txt);
});
assert.deepEqual(R.openQuestions("", "No BEO yet · from the 21 Days Out report · Prospect, not confirmed yet", []), [], "the NO BEO YET status already has its own chip");
assert.deepEqual(R.openQuestions("Check the vendor COI;;Where do the plates go", "plain note", []), ["Check the vendor COI", "Where do the plates go"], "explicit data-open lines always show");
assert.deepEqual(R.openQuestions("", "Event order confirms screen and projector / Event order confirmed", []), [], "confirmed is not open");

// Sorting one room block's change lines
var items = [
  { tag: "Lunch Buffet", time: t(720, 780), upd: "2026-12-01|Diana|Menu is now X;;2026-12-02|Lisa|Tentative: guest count", updOk: "2026-12-01|Diana|Menu is now X" },
  { tag: "Set Up — No F&amp;B", time: t(540, 700), upd: "2026-12-02|Lisa|Tentative: set-up time", updOk: "" },
  { tag: "Meeting — No F&amp;B", time: { start: null, end: null }, upd: "2026-12-03|Diana|Room is Camellia A", updOk: "2026-12-03|Diana|Room is Camellia A" },
  { tag: "Coffee Break — PM Break", time: t(900, 930) }
];
var shownItems = [items[0], items[3]];
var primaryBlock = { firstRoom: true, upd: "2026-11-30|Lisa|Guarantee is 86;;2026-12-02|Lisa|Tentative: foyer rope", updOk: "2026-11-30|Lisa|Guarantee is 86", items: items };
var sorted = R.sortUpdates(primaryBlock, shownItems);
assert.deepEqual(sorted.folded.map(function (x) { return x.where + "|" + x.e.text; }), ["|Guarantee is 86", "Lunch Buffet 12p|Menu is now X", "Meeting|Room is Camellia A"]);
assert.deepEqual(sorted.topOpen.map(function (x) { return x.where + "|" + x.e.text; }), ["|Tentative: foyer rope", "Set Up 9a|Tentative: set-up time"], "an open change on a hidden No F&B row shows at the top, not nowhere");
assert.equal(sorted.rowOpen.get(items[0]).length, 1, "an open change on a shown row stays on that row");
assert.equal(sorted.openChanges, 3);
var secondary = R.sortUpdates({ firstRoom: false, upd: primaryBlock.upd, updOk: primaryBlock.updOk, items: [items[3]] }, [items[3]]);
assert.equal(secondary.folded.length + secondary.topOpen.length, 0, "card-level lines show once, on the primary room only");
assert.equal(R.sortUpdates({ firstRoom: true, items: [] }, []).openChanges, 0, "nothing to sort is fine");
assert.equal(R.primaryRoomIndex([480, 300, 720]), 1, "earliest room is primary");
assert.equal(R.primaryRoomIndex([480, 480]), 0, "ties keep BEO order");
assert.equal(R.primaryRoomIndex([Infinity, 600]), 1, "a room with no times never wins");
assert.equal(R.primaryRoomIndex([]), 0);

// The real rundown.html
var html = fs.readFileSync(path.join(__dirname, "..", "rundown.html"), "utf8");
var checked = 0;
var re = /<div class="(?:event-card|svc-row)"[^>]*?\sdata-upd-applied="([^"]*)"[^>]*>/g;
var m;
while ((m = re.exec(html))) {
  var tag = m[0];
  var upd = /\sdata-upd="([^"]*)"/.exec(tag);
  assert.ok(upd, "data-upd-applied needs a data-upd on the same element: " + tag.slice(0, 120));
  var have = upd[1].split(";;").map(function (x) { return x.trim(); });
  m[1].split(";;").forEach(function (e) {
    e = e.trim();
    assert.ok(have.indexOf(e) >= 0, "applied entry is not an exact data-upd entry: " + e);
    assert.ok(!R.OPEN_RX.test(e), "applied entry reads as an open question: " + e);
    checked++;
  });
}
assert.ok(checked > 0, "rundown.html has confirmed entries");
assert.ok(html.indexOf('src="scripts/rush-header.js') > 0, "rundown.html loads the rush header helpers");
console.log("rush header tests passed (" + checked + " applied entries checked in rundown.html)");
