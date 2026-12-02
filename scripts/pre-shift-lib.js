// Shared plated pre-shift builder. Used by pre-shift.html (browser) and test-pre-shift.js (Node).
// No DOM dependency: pass plain meal objects in, get analysis, spoken script, and questions out.

(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PreShift = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var Privacy = null;
  try { if (typeof require === "function") Privacy = require("./contact-privacy.js"); } catch (err) {}
  if (!Privacy && typeof globalThis !== "undefined") Privacy = globalThis.BBContactPrivacy || null;
  var Water = null;
  try { if (typeof require === "function") Water = require("./water-towers.js"); } catch (err) {}
  if (!Water && typeof globalThis !== "undefined") Water = globalThis.BBWaterTowers || null;
  function mealNeedsWaterTowers(meal) {
    if (Water && Water.mealNeedsWaterTowers) return Water.mealNeedsWaterTowers(meal);
    return false;
  }
  function waterFlagText() {
    return (Water && Water.FLAG) || "Water towers needed";
  }
  function spokenContact(name) {
    if (Privacy && Privacy.spokenContact) return Privacy.spokenContact(name);
    return firstName(name) || "the contact";
  }
  function privatize(text, contact) {
    if (!Privacy || !text) return text;
    if (Privacy.applyNames && Privacy.hideNames) return Privacy.applyNames(String(text), Privacy.hideNames(contact, text));
    return text;
  }
  function publicContact(name) {
    if (!name) return "";
    if (Privacy && Privacy.shouldHide(name)) return "";
    return firstName(name);
  }

  function clean(s) {
    return String(s || "")
      .replace(/\s*[\u2014\u2013]\s*/g, function (m) { return /\s/.test(m) ? " - " : "-"; })
      .replace(/[ \t]+/g, " ")
      .trim();
  }

  function stripPrices(s) {
    return clean(String(s || "")
      .replace(/\s*@?\s*\$[\d.,]+(?:\s*\/\s*\w+)?/gi, "")
      .replace(/\s{2,}/g, " "));
  }

  function firstName(s) {
    s = clean(s).replace(/^MGR:\s*/i, "").replace(/^IC:\s*/i, "").replace(/^CONTACT:\s*/i, "");
    if (!s) return "";
    return s.split(/[\s,·/(]/)[0];
  }

  function isPlated(tag, menu) {
    tag = String(tag || "");
    menu = String(menu || "");
    if (/\bplated\b/i.test(tag)) return true;
    if (!/\bplated\b/i.test(menu)) return false;
    if (/\bbuffet\b|\bcoffee\s*break\b|\bbreak\b(?!\s*out)|\breception\b|\bno\s*f\s*&\s*b\b/i.test(tag) && !/\bplated\b/i.test(tag)) {
      return false;
    }
    return true;
  }

  function parseCounts(pill) {
    var t = clean(pill);
    var gtd = (t.match(/\bGTD\s+(\d+)/i) || [])[1] || null;
    var set = (t.match(/\bSET\s+(\d+)/i) || [])[1] || null;
    var exp = (t.match(/\bEXP\s+(\d+)/i) || [])[1] || null;
    if (!gtd && !set && !exp) {
      var n = (t.match(/\b(\d+)\b/) || [])[1];
      if (n) exp = n;
    }
    return { gtd: gtd, set: set, exp: exp, raw: t };
  }

  function has(blob, re) { return re.test(blob || ""); }

  function publicText(s) {
    s = stripPrices(s);
    s = s.replace(/VIP[^.·]*cannot fail[^.·]*/ig, "");
    s = s.replace(/client says it\s*["\u201c]?cannot fail["\u201d]?[^.·]*/ig, "");
    s = s.replace(/\s*·\s*·+/g, " · ").replace(/^\s*·\s*|\s*·\s*$/g, "");
    return clean(s);
  }

  function extractFlags(text) {
    var s = publicText(text);
    if (!s) return [];
    var out = [];
    String(text || "").split(/[\u2691\u26A0]/).slice(1).forEach(function (part) {
      var line = publicText(part.replace(/^UPDATED[^:]{0,40}:\s*/i, "").split(/\s*\/\s*(?=\u2691|event orders?)/i)[0]);
      line = line.replace(/\s*event orders?\s+[\d\s,/]+.*$/i, "").replace(/\s*\(\d{1,2}\/\d{1,2} email[^)]*\)/ig, "");
      line = clean(line);
      if (line && !/missed in packet/i.test(line) && out.indexOf(line) < 0) out.push(line);
    });
    return out;
  }

  function startMinutes(s) {
    s = String(s || "");
    var m = s.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
    if (!m) return 9999;
    var h = +m[1], min = +(m[2] || 0);
    var mer = m[3] || (s.match(/\b(AM|PM)\b/i) || [])[1];
    if (mer) {
      mer = mer.toUpperCase();
      if (mer === "PM" && h < 12) h += 12;
      if (mer === "AM" && h === 12) h = 0;
    }
    return h * 60 + min;
  }

  function countLine(counts) {
    counts = counts || {};
    if (counts.gtd && counts.set) return "Guarantee " + counts.gtd + ", set " + counts.set;
    if (counts.gtd) return "Guarantee " + counts.gtd;
    if (counts.set) return "Set " + counts.set;
    if (counts.exp) return "Expected " + counts.exp + " (no guarantee on the card)";
    return "";
  }

  function addQ(questions, asked, who, q) {
    if (!q) return;
    var k = (who || "") + "|" + q;
    if (asked[k]) return;
    asked[k] = 1;
    questions.push({ who: who, q: q });
  }

  var CUE_QUESTION = "Before service: are we serving strictly on the timeline, or waiting for a cue, and what cue, from who?";

  function serviceCueFromEO(blob) {
    var s = clean(blob);
    if (!s) return { text: "", known: false };
    var tl = s.match(/[^·]*serv(?:e|ing|ice)\s+strictly on(?: the)? timeline[^·]*/i)
      || s.match(/[^·]*strictly on(?: the)? timeline[^·]*/i);
    if (tl) return { text: clean(tl[0]), known: true };
    var cue = s.match(/[^·]*wait(?:ing)? for (?:a |the )?cue from [A-Za-z][A-Za-z'-]*[^·]*/i)
      || s.match(/[^·]*wait(?:ing)? for [A-Za-z][A-Za-z'-]*(?:'s)? cue[^·]*/i)
      || s.match(/[^·]*(?:on|at)\s+[A-Za-z][A-Za-z'-]*(?:'s)? cue[^·]*/i);
    if (cue) return { text: clean(cue[0]), known: true };
    return { text: "", known: false };
  }

  function serviceCueScriptLine(blob) {
    var found = serviceCueFromEO(blob);
    if (found.known && found.text) {
      return { text: "Service cue: " + found.text + ".", known: true };
    }
    return { text: "[ask] " + CUE_QUESTION, known: false };
  }

  function briefingFor(meal) {
    var g = meal.group || "";
    var d = meal.date || "";
    var menuBlob = (meal.menu || "") + " " + ((meal.foot && (meal.foot.FOOD || meal.foot.NOTE)) || "");
    if (/Emerson/i.test(g) && (!d || d === "2026-11-20")) return "emerson";
    if (/TSAE/i.test(g) && (!d || d === "2026-12-04")) {
      if (/chef'?s\s*choice/i.test(menuBlob + " " + (meal.menu || ""))) return "tsae";
      return "tsae-plated";
    }
    if (/12\s*Elements/i.test(g) && (!d || d === "2026-12-05")) return "elements";
    return "";
  }

  function softenJoins(s) {
    s = String(s || "");
    s = s.replace(/OPEN\s*[\u2192\u2794>]+/gi, "");
    s = s.replace(/\u2691/g, " ");
    s = s.replace(/([a-z])([A-Z])/g, "$1 $2");
    s = s.replace(/(\d)([A-Z])/g, "$1 $2");
    s = s.replace(/([A-Za-z])(?=\d)/g, "$1 ");
    s = s.replace(/([A-Za-z])event orders/g, "$1 event orders");
    return s.replace(/[ \t]+/g, " ").trim();
  }

  function buildPreShift(meal) {
    meal = meal || {};
    var foot = meal.foot || {};
    var menu = softenJoins(publicText(meal.menu || ""));
    var note = softenJoins(publicText(foot.NOTE || ""));
    var food = softenJoins(publicText(foot.FOOD || ""));
    var roomFoot = softenJoins(publicText(foot.ROOM || meal.room || ""));
    var extras = softenJoins(publicText(meal.extras || ""));
    var diagrams = softenJoins(publicText(meal.diagrams || foot.DIAGRAM || ""));
    var services = meal.services || [];
    var flags = extractFlags(foot.NOTE || "");
    (meal.services || []).forEach(function (sv) {
      extractFlags(sv.menu || "").forEach(function (fl) {
        if (flags.indexOf(fl) < 0) flags.push(fl);
      });
    });
    extractFlags(meal.flagText || "").forEach(function (fl) {
      if (flags.indexOf(fl) < 0) flags.push(fl);
    });
    flags = flags.filter(function (fl) {
      if (/missed in packet/i.test(fl)) return false;
      if (/^counts from\b/i.test(fl) && /\bEO\b|event order/i.test(fl)) return false;
      if (/^UPDATED\b/i.test(fl)) return false;
      return fl.length < 280;
    });
    var blob = [menu, note, food, roomFoot, extras, diagrams, meal.tag || "", meal.time || ""].join(" · ");
    var counts = meal.counts || parseCounts(meal.countPill || "");
    if (!counts.set && (meal.services || []).length) {
      (meal.services || []).forEach(function (sv) {
        if (counts.set) return;
        var mealRoom = clean(meal.room || "").toLowerCase();
        var svRoom = clean(sv.room || "").toLowerCase();
        if (mealRoom && svRoom && mealRoom !== svRoom) return;
        if (/office|set up|storage|activation/i.test(sv.tag || "")) return;
        var sc = parseCounts(sv.pill || "");
        if (sc.set) counts.set = sc.set;
      });
    }
    var mgr = firstName(meal.mgr) || "Hector";
    var kind = briefingFor(meal);
    var contact = firstName(meal.contact || foot.CONTACT || "");
    var lines = [];
    var analysis = [];
    var questions = [];
    var asked = {};

    function fact(label, text, kind) {
      analysis.push({ label: label, text: text, kind: kind || "fact" });
    }
    function say(label, text, askHint) {
      if (text) {
        lines.push({ label: label, text: text, known: true });
      } else {
        lines.push({ label: label, text: "[ask]", known: false });
        if (askHint) addQ(questions, asked, mgr, askHint);
      }
    }
    function later(label, text) {
      var t = text || "Later: fill in day-of";
      lines.push({ label: label, text: t, known: true, later: true });
      analysis.push({ label: label, text: t, kind: "later" });
    }

    // Counts
    var countsText = countLine(counts);
    if (countsText && !counts.set && counts.gtd) {
      say("Counts", countsText);
      addQ(questions, asked, mgr, "What is the set count for " + (meal.group || "this plated meal") + "?");
    } else if (countsText) {
      say("Counts", countsText);
    } else {
      say("Counts", "", "What are the guarantee and set counts?");
    }
    if (countsText) fact("Counts", countsText);

    // Entree / marking
    var entreeText = "";
    var choice = has(blob, /\bentr[eé]e?\s*\(choice\)|\bchoice\b.*\bentr|\bmarked on place|place cards?|colored dot|star\s*=/i);
    if (has(menu, /chef'?s choice plated/i)) {
      entreeText = "Chef's choice plated - menu not itemized on the EO";
    } else if (menu) {
      var mChoice = menu.match(/Entr[eé]e\s*\(choice\):\s*([\s\S]+?)(?:\s*·\s*Dessert|\s*·\s*Artisan rolls|\s*·\s*Rolls|$)/i);
      var mEntrees = menu.match(/Entr[eé]es?:\s*([\s\S]+?)(?:\s*·\s*Dessert|\s*·\s*Artisan rolls|\s*·\s*Rolls|$)/i);
      var mSingle = menu.match(/(?:Second course|Entr[eé]e):\s*([\s\S]+?)(?:\s*·\s*Dessert|\s*·\s*Artisan rolls|\s*·\s*Rolls|$)/i);
      if (mChoice) entreeText = "Entree choice: " + clean(mChoice[1]);
      else if (mEntrees) entreeText = "Entrees: " + clean(mEntrees[1]);
      else if (mSingle) entreeText = "Plate: " + clean(mSingle[1]);
      else if (/\bplated\b/i.test(menu)) entreeText = stripPrices(menu.split(/·/)[0]).replace(/^<[^>]+>/, "").slice(0, 180);
    }
    var mark = "";
    if (has(blob, /colored dot\s*=\s*entr/i)) mark = "Place cards: colored dot = entree, star = special meal";
    else if (has(blob, /color[ -]?coded\s+entr[eé]e cards?/i)) {
      var cm = blob.match(/color[ -]?coded\s+entr[eé]e cards?:?[^·]*/i);
      mark = cm ? clean(cm[0]) : "Color coded entree cards mark the choice";
    } else if (has(blob, /place cards?/i)) mark = "Place cards mark the choice (see EO notes)";
    else if (has(blob, /by-table meal list|meal list/i)) mark = "Captain gets a by-table meal list";
    if (entreeText && mark) entreeText = entreeText + ". " + mark;
    else if (!entreeText && mark) entreeText = mark;
    if (entreeText && choice && !mark) {
      say("Entree", entreeText);
      addQ(questions, asked, mgr, "How are entree choices marked (place cards, dots, list)?");
    } else {
      say("Entree", entreeText || "", "Is this a choice or a single plate, and how are choices marked?");
    }
    if (entreeText) fact("Menu and marking", entreeText);

    // Dietary
    var diet = "";
    if (food && /allerg|dietary|gluten|vegan|vegetarian|nut|shellfish|mushroom|clam|no sauces|sauce-free|sauce free/i.test(food)) diet = food;
    else {
      var dietBits = [];
      if (has(menu, /gluten-free|gluten free|\bGF\b/i)) dietBits.push("GF notes on the menu");
      if (has(menu, /NO mushroom|no mushroom|allergic/i)) {
        var am = menu.match(/1\s+NO\s+[^.·]+|1\s+gluten-free[^.·]+/gi);
        if (am) dietBits = dietBits.concat(am.map(clean));
      }
      if (has(note, /allerg|dietary|gluten/i)) {
        var nm = note.match(/[^·]*\b(?:allerg|dietary|gluten)[^·]*/i);
        if (nm) dietBits.push(clean(nm[0]));
      }
      if (dietBits.length) diet = dietBits.join("; ");
    }
    if (diet && !/by\s*table|table\s*\d/i.test(diet + note)) {
      say("Allergies / dietary", diet);
      addQ(questions, asked, mgr, "Any allergies or dietary plates by table, with subs?");
    } else {
      say("Allergies / dietary", diet || "", "Any allergies or dietary plates by table, with subs?");
    }
    if (diet) fact("Dietary", diet);
    else fact("Dietary", "[ask]", "ask");

    // Vendor / staff
    var staff = "";
    if (has(blob, /vendor\s*meal|staff\s*meal|crew\s*meal|employee\s*meal/i)) {
      var sm = blob.match(/[^·]*(?:vendor|staff|crew|employee)\s*meals?[^·]*/i);
      if (sm) staff = clean(sm[0]);
    }
    say("Vendor / staff meals", staff || "", "Any vendor or staff meals?");
    fact("Vendor / staff meals", staff || "[ask]", staff ? "fact" : "ask");

    // Timeline from services + doors/apps
    var timing = [];
    var timelineBits = [];
    var timelineItems = [];
    services.slice().sort(function (a, b) { return startMinutes(a.time) - startMinutes(b.time); }).forEach(function (sv) {
      var tag = clean(sv.tag || "");
      var time = clean(sv.time || "");
      var bit = clean((time ? time + " " : "") + tag + (sv.room ? " in " + clean(sv.room) : ""));
      var detail = publicText(sv.menu || "");
      if (detail && detail.length < 180) bit = bit + " - " + detail;
      if (bit) timelineBits.push(bit);
      // Structured copy for the page: drop "No F&B" / "Special" filler
      var what = tag.replace(/\s*-\s*No F&B\b/gi, "").replace(/^Special\s*-\s*/i, "").trim();
      var note = detail && detail.length < 180 && !/^(No F&B|Existing set)\.?$/i.test(detail) ? detail : "";
      if (bit) timelineItems.push({ time: time, what: what, room: clean(sv.room || ""), detail: note });
    });
    if (meal.doors) timing.push("Doors " + meal.doors);
    else {
      var dmatch = blob.match(/doors?\s*(?:open(?:s|ed)?|at)?\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/i)
        || blob.match(/(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)\s*doors?\s*open/i);
      if (dmatch) timing.push("Doors " + clean(dmatch[1] || dmatch[0]));
    }
    if (meal.apps) timing.push("Apps " + meal.apps);
    else if (has(blob, /passed|hors\s*d|tray-passed|cocktail reception/i) && meal.appsTime) {
      timing.push("Apps " + meal.appsTime);
    } else if (meal.appsTime) timing.push("Apps " + meal.appsTime);
    if (meal.service) timing.push("Service " + meal.service);
    else {
      var sv = blob.match(/service\s*(?:starts?|begins?)?\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/i);
      if (sv) timing.push("Service " + clean(sv[1]));
      else if (meal.time) timing.push("Plated window " + clean(meal.time));
    }
    if (meal.seating) timing.push("Seating " + meal.seating);
    say("Doors / apps / seating", timing.length ? timing.join(", ") : "", "Confirm doors, apps, and seating / service start times.");
    if (timelineBits.length) {
      fact("Timeline", timelineBits.join("; "));
      analysis[analysis.length - 1].items = timelineItems;
    }
    else if (timing.length) fact("Timeline", timing.join(", "));

    // Program
    var prog = "";
    if (has(blob, /speech|program|welcome|award|sponsor recognition|musician|announcement/i)) {
      var bits = blob.match(/[^·]*(?:speech|program|welcome from|sponsor recognition|awards|musician|announcement|between courses)[^·]*/gi);
      if (bits) prog = bits.map(clean).filter(Boolean).slice(0, 4).join("; ");
    }
    say("Program / speeches", prog || "", "Any program or speeches between courses?");
    if (prog) fact("Program", prog);

    // Who calls
    var calls = "";
    if (has(blob, /who calls|call(?:s|ing)?\s+(?:salad|entree|dessert|course)|captain calls|manager calls/i)) {
      var cm = blob.match(/[^·]*(?:calls?|calling)\s+(?:the\s+)?(?:salad|entree|dessert|course)[^·]*/i);
      if (cm) calls = clean(cm[0]);
    }
    say("Who calls courses", calls || "", "Who calls salad and entree?");
    var cue = serviceCueFromEO(blob);
    if (!cue.known) addQ(questions, asked, spokenContact(contact), CUE_QUESTION);

    // Fire
    var fire = "";
    if (has(blob, /fir(?:e|ing)\s+(?:entr|salad|dessert|times?)|kitchen\s+fire|check with .+ before fir/i)) {
      var fm = blob.match(/[^·]*(?:fir(?:e|ing)|kitchen fire)[^·]*/i);
      if (fm) fire = clean(fm[0]);
    }
    say("Kitchen fire times", fire || "", fire ? "" : "What are the kitchen fire times for each course?");
    if (fire && /check with/i.test(fire) && !/clock|:\d{2}/.test(fire)) {
      addQ(questions, asked, mgr, "Any clock fire times, or do we only check with " + spokenContact(contact) + " before firing?");
    }
    if (fire) fact("Fire times", fire);

    // Pre-sets
    var preset = [];
    if (has(blob, /pre-?set:\s*[^·]+/i)) {
      var ps = blob.match(/pre-?set:\s*([^·]+)/i);
      if (ps) preset.push(clean(ps[1]));
    }
    if (has(blob, /pre-?set salads?\s*\+?\s*waters?|salads?\s*\+\s*waters?/i)) preset.push("Pre-set salad and water");
    if (has(blob, /artisan rolls?|rolls?\s*&\s*butter|rolls and butter|bread/i)) preset.push("Rolls and butter");
    if (has(blob, /pre-?set silverware|water glasses|napkins by/i)) {
      var pr = blob.match(/[^·]*pre-?set silverware[^·]*/i);
      if (pr) preset.push(clean(pr[0]));
    }
    if (has(menu, /\bfirst course:|\bsalad:/i) && !preset.length) {
      var sc = menu.match(/(?:First course|Salad):\s*([^·]+)/i);
      if (sc) preset.push("Salad: " + clean(sc[1]));
    }
    if (has(menu, /\bdessert:/i)) {
      var ds = menu.match(/Dessert:\s*([^·]+)/i);
      if (ds) preset.push("Dessert: " + clean(ds[1]) + (has(blob, /do not clear dessert/i) ? " (do not clear dessert plates)" : ""));
    }
    say("Pre-sets", preset.length ? preset.join("; ") : "", "What is pre-set (salad, bread, butter, water, dessert)?");
    if (preset.length) fact("Pre-sets", preset.join("; "));

    // Wine / bar
    var wine = "";
    if (has(blob, /wine is client-provided|client wine|servers pour .+ wine|corkage|no house wine|wine pour|hosted bar|cash bar/i)) {
      var wm = blob.match(/[^·]*(?:wine is client-provided|client wine|servers pour[^·]*wine|corkage|no house wine|wine pour|hosted\s+\w*\s*bar|cash bar)[^·]*/gi);
      if (wm) wine = wm.map(clean).filter(Boolean).slice(0, 3).join("; ");
      else if (has(blob, /hosted bar|cash bar/i)) wine = has(blob, /hosted/i) ? "Hosted bar on the card" : "Cash bar on the card";
    }
    if (has(blob, /chill the white|wine is delivered/i)) {
      var wd = blob.match(/[^·]*(?:wine is delivered|chill the white)[^·]*/i);
      if (wd) wine = (wine ? wine + "; " : "") + clean(wd[0]);
    }
    say("Wine / bar", wine || "", "Wine pour or bar only?");
    if (wine) fact("Wine / bar", wine);

    // Later slots: sections and named duties. Do not ask these now.
    var sections = "";
    if (has(blob, /tables numbered/i)) sections = "Tables are numbered. ";
    sections += "Later: fill in day-of";
    later("Server sections", sections);
    later("Named staffing / duties", "Later: opening and closing duties and server assignments can be added later.");

    // Head table
    var head = "";
    if (has(blob, /head\s*table|vip table|serve (?:the )?head/i)) {
      var hm = blob.match(/[^·]*head\s*table[^·]*/i);
      if (hm) head = clean(hm[0]);
    }
    say("Head table", head || "", "Head table first?");

    // Serve / clear
    var dir = "";
    if (has(blob, /serve left|clear right|serve from the left/i)) dir = "Serve left, clear right";
    if (dir) {
      say("Serve / clear", dir);
      fact("Serve / clear", dir);
    } else {
      lines.push({ label: "Serve / clear", text: "House standard: serve left, clear right (confirm if EO says otherwise)", known: true, house: true });
      fact("Serve / clear", "House standard: serve left, clear right (confirm if EO says otherwise)");
    }

    // Expo
    var expo = "";
    if (has(blob, /expo|line order|pass order/i)) {
      var em = blob.match(/[^·]*(?:expo|line order|pass order)[^·]*/i);
      if (em) expo = clean(em[0]);
    }
    say("Expo line order", expo || "", "What is the expo line order?");

    // Gear
    var gear = "";
    if (has(blob, /\bcovers?\b|\btrays?\b|\bjacks?\b|chargers?/i)) {
      var gm = blob.match(/[^·]*(?:\bcovers?\b|\btrays?\b|\bjacks?\b|chargers?)[^·]*/i);
      if (gm) gear = clean(gm[0]);
    }
    say("Covers / trays / jacks", gear || "", "Covers, trays, and jacks needed?");
    if (gear) fact("Covers / trays / jacks", gear);

    // Coffee
    var coffee = "";
    if (has(blob, /coffee\/(?:hot )?tea|coffee\s*\+|coffee all night|decaf|tea service/i)) {
      var cm2 = blob.match(/[^·]*(?:coffee\/(?:hot )?tea|coffee\s*\+|coffee all night|decaf|tea service)[^·]*/i);
      if (cm2) coffee = clean(cm2[0]);
      else if (has(menu, /coffee/i)) coffee = "Coffee / hot tea on the menu";
    }
    say("Coffee / decaf", coffee || "", "When does coffee / decaf go out?");
    if (coffee) fact("Coffee / decaf", coffee);
    // Mobile coffee cart is a back-of-house opening duty: it lives in the server packet, not the pre-shift talk

    // Set / diagram, AV, storage
    var setBits = [];
    if (roomFoot) setBits.push(roomFoot);
    if (diagrams) setBits.push("Diagram: " + diagrams);
    if (setBits.length) fact("Set / diagram", setBits.join(" · "));
    var av = "";
    if (has(blob, /\bAV\b|podium|screen|stage/i)) {
      var avm = blob.match(/[^·]*(?:8x\d{2} stage|\bAV\b[^·]*|acrylic podium|cocktail table on stage|\d+\s*screens?)[^·]*/gi);
      if (avm) av = avm.map(clean).filter(Boolean).slice(0, 4).join("; ");
    }
    if (av) fact("AV", av);
    var storage = "";
    services.forEach(function (sv) {
      if (/storage|workroom/i.test(sv.tag || "") || /storage|workroom|Camellia B/i.test(sv.menu || "")) {
        storage = clean((sv.time ? sv.time + " " : "") + (sv.tag || "Storage") + (sv.room ? " in " + sv.room : "") + (sv.menu ? " - " + publicText(sv.menu) : ""));
      }
    });
    if (!storage && has(blob, /Camellia B|storage from noon|pickup time/i)) {
      var stm = blob.match(/[^·]*(?:Camellia B|storage from noon|pickup time)[^·]*/i);
      if (stm) storage = clean(stm[0]);
    }
    if (storage) fact("Storage", storage);

    // Conflicts: flags on the card, BEO wins until the manager confirms
    flags.forEach(function (fl) {
      var clipped = fl.replace(/,?\s*confirm(?: the \w+ set)? with \w+\.?/i, "").replace(/[. ]+$/, "").trim();
      fact("Conflict", clipped + ". The event order wins until " + mgr + " confirms.", "flag");
      if (/rounds|bar plan|bartender|diagram|window|7 to 11|7 to 9|set is|mismatch|cauliflower|eggplant|entr[eé]e card|no sauces|sauce-free/i.test(fl)) {
        if (clipped && clipped.length < 220) addQ(questions, asked, mgr, clipped + "?");
      }
    });

    if (/cauliflower/i.test(blob) && /eggplant/i.test(blob)) {
      fact("Conflict", "Entree cards mark the vegetarian plate as cauliflower, but the event order is ratatouille stuffed eggplant. The event order wins until " + mgr + " confirms.", "flag");
      addQ(questions, asked, mgr, "The green entree card says cauliflower, but the event order is ratatouille stuffed eggplant. Which should we follow?");
    }

    // Event-specific BEO notes that already appear as timing, menu, or conflicts on the public Rundown,
    // plus a few operational gaps that belong on a captain script (no prices, no payment data).
    if (kind === "emerson") {
      fact("BEO notes", "Nov 17 event order: dinner 7:00 to 11:00 PM, (9) rounds of 9, filet 43 medium, sea bass 21, chicken 5, tofu 4. One gluten-free filet requested medium rare. One mushroom and clam allergy on chicken. Client wine, hotel pours. Chime at 6:45. Check with Lynn before firing. Do not clear dessert plates.");
      addQ(questions, asked, mgr, "Chicken sides are not listed on the Nov 17 event order (an earlier packet had smashed rosemary fingerlings and chicken demi). What sides go with the chicken?");
      addQ(questions, asked, mgr, "The card calls for 1 passer per 25 guests (3 for 73) and the event order lists 2 passers. How many passers tonight?");
      addQ(questions, asked, mgr, "Should the bar be ready if guests arrive around 5:30, before the 6:00 cocktail start?");
      if (storage) addQ(questions, asked, mgr, "When is Saturday pickup from Camellia B?");
    }
    if (kind === "tsae") {
      fact("BEO notes", "Lunch event order 12:00 to 2:00 PM: (300) chef's choice plated lunch. Pre-set silverware, water glasses, and napkins by 11:00. Doors 12:00, service 12:20 after a short announcement. Welcome from Visit Austin at 12:30, awards at 12:55, program ends at 2:00. No courses, dietaries, or beverage are listed on the lunch event order.");
      addQ(questions, asked, mgr, "What is the actual chef's-choice menu: courses, pre-sets versus walked, bread and butter, dessert, coffee or iced tea?");
      addQ(questions, asked, mgr, "Is 300 the guarantee or only expected, and what should we set?");
      addQ(questions, asked, mgr, "Any bar or wine, or is this water and tea only?");
      addQ(questions, asked, mgr, "Who calls service at 12:20, and who calls any later course around the 12:30 welcome and 12:55 awards?");
      addQ(questions, asked, mgr, "Kitchen fire times, and is dessert pre-set or served after 12:55?");
    }

    if (kind === "tsae") {
      questions = questions.filter(function (q) {
        if (/Who calls salad and entree/i.test(q.q)) return false;
        if (/What are the kitchen fire times for each course/i.test(q.q)) return false;
        if (/Wine pour or bar only/i.test(q.q)) return false;
        if (/When does coffee \/ decaf go out/i.test(q.q)) return false;
        if (/Covers, trays, and jacks needed/i.test(q.q)) return false;
        if (/What is the expo line order/i.test(q.q)) return false;
        return true;
      });
    }
    if (kind === "tsae-plated") {
      fact("BEO notes", "Lunch event order 12:00 to 2:00 PM: guarantee 300, plated airline chicken lunch. Pre-set arugula salad and pre-set red velvet cake. Rolls, butter, coffee and hot tea. Pre-set silverware, water glasses, and napkins by 11:00. Doors 12:00, service 12:20 after a short announcement. Welcome from Visit Austin at 12:30, awards at 12:55, program ends at 2:00. Foyer reception 11:00 to 2:00 with butler-passed cranberry rosemary sparklers and cranberry ginger fizz; the group provides drink napkins.");
      fact("Set", "42 rounds of 8, matching the 12/2 ballroom diagram. Tables are numbered 1 to 42. Tables 40, 41, and 42 are marked not assigned.");
      addQ(questions, asked, mgr, "Any allergies or dietary plates by table, with subs?");
      addQ(questions, asked, mgr, "Is the ballroom water and tea only, or is there wine at lunch?");
      addQ(questions, asked, mgr, "Who calls service at 12:20, and who calls any later pause around the 12:30 welcome and 12:55 awards?");
      addQ(questions, asked, mgr, "What are the kitchen fire times?");
      addQ(questions, asked, mgr, "Any vendor, sponsor, or staff meals, and where they eat?");
      questions = questions.filter(function (q) {
        if (/Who calls salad and entree/i.test(q.q)) return false;
        if (/What are the kitchen fire times for each course/i.test(q.q)) return false;
        if (/Wine pour or bar only/i.test(q.q)) return false;
        if (/When does coffee \/ decaf go out/i.test(q.q)) return false;
        if (/Covers, trays, and jacks needed/i.test(q.q)) return false;
        if (/What is the expo line order/i.test(q.q)) return false;
        if (/Is this a choice or a single plate/i.test(q.q)) return false;
        if (/What is pre-set \(salad/i.test(q.q)) return false;
        if (/chef'?s-?choice|actual chef/i.test(q.q)) return false;
        if (/Is 300 the guarantee or only expected/i.test(q.q)) return false;
        if (/What is the set count/i.test(q.q)) return false;
        if (/Thursday's AV set is \(42\)/i.test(q.q)) return false;
        if (/^Any vendor or staff meals\?$/i.test(q.q)) return false;
        return true;
      });
    }
    if (kind === "elements") {
      fact("BEO notes", "Plated dinner for 254 in Primrose ABC, 6:45 to 8:00. First course walked: traditional house salad. Entrees: 172 grilled center cut filet, 69 herb seared Statler chicken, 13 ratatouille stuffed eggplant. Desserts walked, alternating carrot cake and red velvet. No presets for salads or desserts. Rolls and butter. Favorite Brands bar 5:00 to 10:30 with Vista Point chardonnay and cabernet, three bartenders plus extra hours. Two sauce-free plates: Hazem on chicken, Ibraheem on steak. Green entree card says cauliflower; the event order is eggplant.");
      addQ(questions, asked, mgr, "The green entree card says cauliflower, but the event order is ratatouille stuffed eggplant. Which should we follow?");
      addQ(questions, asked, "the contact", "Where do the two sauce-free plates go: Hazem on chicken and Ibraheem on steak?");
      addQ(questions, asked, mgr, "Who calls salad and entree?");
      addQ(questions, asked, mgr, "What are the kitchen fire times for each course?");
      addQ(questions, asked, mgr, "Head table first?");
      addQ(questions, asked, mgr, "Any vendor or staff meals?");
      questions = questions.filter(function (q) {
        if (/Wine pour or bar only/i.test(q.q)) return false;
        if (/What is pre-set \(salad/i.test(q.q)) return false;
        if (/Is this a choice or a single plate/i.test(q.q)) return false;
        if (/What is the set count/i.test(q.q)) return false;
        if (/Any allergies or dietary plates by table/i.test(q.q)) return false;
        return true;
      });
    }

    var script = buildSpokenScript({
      kind: kind,
      group: clean(meal.group || ""),
      room: clean(meal.room || ""),
      time: clean(meal.time || ""),
      mgr: mgr,
      contact: contact,
      counts: counts,
      countsText: countsText,
      menu: menu,
      entreeText: entreeText,
      diet: diet,
      staff: staff,
      timing: timing,
      timelineBits: timelineBits,
      prog: prog,
      calls: calls,
      fire: fire,
      preset: preset,
      wine: wine,
      head: head,
      coffee: coffee,
      setBits: setBits,
      av: av,
      storage: storage,
      flags: flags,
      blob: blob,
      doors: meal.doors,
      appsTime: meal.appsTime
    });

    if (mealNeedsWaterTowers(meal)) {
      fact("Setup", waterFlagText(), "flag");
    }

    analysis.forEach(function (row) { if (row && row.text) row.text = privatize(row.text, contact); });
    (script || []).forEach(function (row) { if (row && row.text) row.text = privatize(row.text, contact); });
    return {
      group: clean(meal.group || ""),
      date: meal.date || "",
      room: clean(meal.room || ""),
      time: clean(meal.time || ""),
      mgr: mgr,
      contact: contact,
      tag: clean(meal.tag || ""),
      counts: counts,
      lines: lines,
      analysis: analysis,
      script: script,
      questions: questions,
      packet: buildServerPacket({
        group: meal.group,
        date: meal.date,
        room: meal.room,
        time: meal.time,
        menu: meal.menu,
        tag: meal.tag,
        foot: foot,
        extras: meal.extras,
        services: meal.services || [],
        diagrams: meal.diagrams,
        diagramLinks: meal.diagramLinks || [],
        counts: counts,
        doors: meal.doors,
        appsTime: meal.appsTime,
        contact: contact
      })
    };
  }

  var CORKBOARD_SCRIPT = "Before we go over the script, pin all the sheets on the corkboard so they are easy to see: the event order, the section diagram, the timeline, and the server packet.";
  var ALLERGY_CAPTAIN_DROP = "If there are any severe allergies, Jason drops off those plates himself.";
  var FLOOR_LINE = "All staff on the floor 15 minutes before start.";
  var CLOSING_SIDEWORK_LINE = "As soon as we can, we start on closing side work. It might just be one person from the team if we need to stay in the room. If you finish your side work, see who needs help. We work as a team.";
  var LATER_SLOTS_LINE = "Server sections, named staffing, and opening and closing duties are later slots. We will fill those in day-of.";

  function corkboardPacketStep() {
    return {
      time: "Before pre-shift",
      label: "PIN THE CORKBOARD",
      items: ["Event order", "Section diagram", "Timeline", "Server packet"],
      owners: []
    };
  }

  function speak(parts, text, known) {
    parts.push({ text: text, known: known !== false });
  }

  // The closing side work line opens the talk, once, after the corkboard and floor lines.
  function openingTalkIndex(lines) {
    var at = 0;
    if (lines[0] && lines[0].text === CORKBOARD_SCRIPT) at = 1;
    if (lines[at] && lines[at].text === FLOOR_LINE) at += 1;
    return at;
  }

  function buildSpokenScript(f) {
    var lines = spokenScriptParts(f).filter(function (l) { return l.text !== CLOSING_SIDEWORK_LINE; });
    lines.splice(openingTalkIndex(lines), 0, { text: CLOSING_SIDEWORK_LINE, known: true });
    return lines;
  }

  function spokenScriptParts(f) {
    var lines = [];
    var who = f.mgr || "the manager";
    var contact = spokenContact(f.contact);
    speak(lines, CORKBOARD_SCRIPT);
    speak(lines, FLOOR_LINE);
    if (f.kind === "emerson") {
      speak(lines, "This is the Emerson retirement dinner in Primrose C. Guarantee is 73. " + who + " is the manager." + (publicContact(f.contact) ? " " + publicContact(f.contact) + " is the on-site contact." : ""));
      speak(lines, "The table set is not settled. The event order says 9 rounds of 9. The card says 8 tables of 8 plus 1 of 9. " + who + "'s November 18 diagram is 9 rounds of 8, which is 72 seats, one short of the guarantee. The event order wins until " + who + " confirms. [ask]", false);
      speak(lines, "Be ready for the 4:00 client rehearsal. Tables should have client linen, chargers, and silverware by then. Highboys start in the back of Primrose for the florist at 4:00, then move to Pre-Function at 5:00.");
      speak(lines, "We come back around 5:00 to pre-set the roasted pear and pecan salads and waters. Pre-Function should be ready by 5:00. Guests may arrive around 5:30, but the cocktail start on the event order is 6:00. [ask] if the bar should be ready early.", false);
      speak(lines, "Cocktail reception is in Pre-Function from 6:00 to 6:45. Tray-pass hors d'oeuvres: beef tenderloin en croute, crab cake, antipasto skewer, and fig and goat cheese flatbread, 73 of each, plus 50 jackfruit cakes that are vegan and gluten free. The card calls for 1 passer per 25 guests. The event order lists 2 passers. [ask]", false);
      speak(lines, "Chime at 6:45 and open the doors. One hosted-bar plan puts a bar and one bartender inside Primrose C until 11:00. The diagram shows a bar in the hallway by Verbena A and also a bar along the Primrose C side wall. [ask] " + who + " which bar plan is live.", false);
      speak(lines, "Place cards: colored dot is the entree, star is a special meal. Tables are numbered. " + contact + " hands the captain a by-table meal list.");
      speak(lines, "Entree counts: 43 filets cooked medium, 21 sea bass, 5 chicken, 4 tofu. That is 73. One gluten-free guest is on filet and wants it medium rare, not medium. One guest is allergic to mushrooms and clams and is on chicken. Do not send that guest the tofu. It has mushroom risotto. " + ALLERGY_CAPTAIN_DROP);
      speak(lines, "Salad is pre-set. Rolls and butter go with dinner. Check with " + contact + " before you fire the entrees. [ask] who calls each course. " + serviceCueScriptLine(f.blob).text, false);
      speak(lines, "We pour the client's wine and coffee all night, including during speeches. There is no house wine. " + wineChillFromEO(f.blob).script);
      speak(lines, "Do not clear dessert plates. Dessert is Chocolate Decadence, which is already gluten free. Coffee and hot tea stay through speeches. [ask] when decaf goes out if it is not with the regular coffee.", false);
      speak(lines, "The event order books dinner from 7:00 to 11:00. The rundown card still says 7:00 to 9:00. [ask] which window is live.", false);
      speak(lines, "After service, client linen, florals, and chargers go back to Camellia B. That storage is held Saturday morning. Pickup time is still to be confirmed. [ask]", false);
      speak(lines, LATER_SLOTS_LINE);
      return lines;
    }
    if (f.kind === "tsae") {
      speak(lines, "This is the TSAE luncheon in the Primrose Ballroom. Expected count is 300. There is no guarantee on the card yet. " + who + " is the manager." + (publicContact(f.contact) ? " " + publicContact(f.contact) + " is the contact." : ""));
      speak(lines, "The set is not settled. Thursday's event order is 38 rounds of 8 with black linen. The Friday lunch line says rounds of 10. " + who + "'s November 18 diagram shows 44 rounds of 7 and 2 screens. The event order wins until " + who + " confirms. [ask]", false);
      speak(lines, "From 8:00 to 11:00 we pre-set silverware, water glasses, and napkins. Sponsors set activations and help decorate from 8:00. Activations and registration open at 11:00 in the foyer, Lantana, and Plumeria.");
      speak(lines, "Ballroom doors open at 12:00. At 12:20 the musician pauses, there is a short announcement, and lunch service begins. At 12:30 there is a welcome from Visit Austin, during service. At 12:40 guests keep eating with music. At 12:55 the musician pauses for sponsor recognition, awards, and a TSAE recap. The program ends at 2:00 and the band plays as guests leave. Teardown is 2:00 to 3:30.");
      speak(lines, "The meal is chef's choice plated lunch. The event order does not list courses, entrees, dessert, bread, or coffee. [ask] " + who + " for the actual menu, how many courses, and what is pre-set versus walked.", false);
      speak(lines, "[ask] how entree choices are marked, and whether there are allergies or dietary plates by table. " + ALLERGY_CAPTAIN_DROP, false);
      speak(lines, "No bar or wine is listed on the lunch event order. [ask] if this is water and tea only, and when coffee or decaf goes out. " + wineChillFromEO(f.blob).script, false);
      speak(lines, "[ask] who calls service at 12:20, and who calls any later course around the 12:30 welcome and the 12:55 awards. " + serviceCueScriptLine(f.blob).text + " [ask] kitchen fire times, and whether dessert is pre-set or held until after 12:55.", false);
      speak(lines, "House standard is serve left, clear right, unless " + who + " says otherwise. [ask] if there is a head table or stage tables first.", false);
      speak(lines, "[ask] any vendor, sponsor, or staff meals, and where they eat.", false);
      speak(lines, LATER_SLOTS_LINE);
      return lines;
    }
    if (f.kind === "tsae-plated") {
      speak(lines, "Friday is the TSAE luncheon in the Primrose Ballroom. Guarantee is 300. " + who + " is the manager." + (publicContact(f.contact) ? " " + publicContact(f.contact) + " is the contact." : ""));
      speak(lines, "The set is 42 rounds of 8 with black linen, same as Thursday's AV set. The 12/2 ballroom diagram matches that, with tables numbered 1 to 42. Tables 40, 41, and 42 are marked not assigned. There is an 8x24 stage with 2 screens, and an AV table at the back.");
      speak(lines, "From 8:00 to 11:00 we pre-set silverware, water glasses, and napkins. Sponsors set activations and help decorate from 8:00. At 11:00, activations and registration open, and the foyer reception starts with butler-passed cranberry rosemary sparklers and cranberry ginger fizz. The group is bringing napkins for those drinks.");
      speak(lines, "Ballroom doors open at 12:00. At 12:20 the musician pauses, there is a short announcement, and lunch service begins. At 12:30 there is a welcome from Visit Austin, during service. At 12:40 guests keep eating with music. At 12:55 the musician pauses for sponsor recognition, awards, and a TSAE recap. The program ends at 2:00 and the band plays as guests leave. Teardown is 2:00 to 3:30.");
      speak(lines, "Lunch is plated chicken for 300. The salad is pre-set: arugula, frisee, radicchio, blackberries, strawberries, candied pecans, and vanilla honey vinaigrette. The entree is herb roasted airline chicken breast with grilled sunburst squash and roasted tomato quinoa pilaf. Dessert is also pre-set: classic red velvet cake with light cream cheese frosting. Artisan rolls and butter go down, with coffee and hot tea service.");
      speak(lines, "No dietaries are listed on the event order. [ask] whether there are allergies or dietary plates by table. " + ALLERGY_CAPTAIN_DROP, false);
      speak(lines, "[ask] whether the ballroom is water and tea only, or if any wine needs to be chilled. If it does, assign chilling it to a server as side work.", false);
      speak(lines, "[ask] who calls service at 12:20, and who calls any later pause around the 12:30 welcome and the 12:55 awards. " + serviceCueScriptLine(f.blob).text + " [ask] kitchen fire times. Dessert is pre-set, so it does not wait until after the awards.", false);
      speak(lines, "House standard is serve left, clear right, unless " + who + " says otherwise. [ask] if there is a head table or stage tables first.", false);
      speak(lines, "[ask] any vendor, sponsor, or staff meals, and where they eat.", false);
      speak(lines, LATER_SLOTS_LINE);
      return lines;
    }
    if (f.kind === "elements") {
      speak(lines, "Tonight 12 Elements is in Primrose ABC for a holiday party. We are plating dinner for 254. " + who + " is the manager.");
      speak(lines, "The room is mixed rounds of 10 and 12 to fit 254, no linen, half holiday centerpieces and half floating candles. There is an 8x18 stage with a stair, performer chairs and a podium, a Christmas tree near the stage, and a 21x21 dance floor. Three registration tables, five highboys in the foyer, two bars in the ballroom and one in the foyer.");
      speak(lines, "The Favorite Brands bar runs 5:00 to 10:30, five and a half hours, with Vista Point chardonnay and cabernet, beer, and three bartenders plus extra bartender hours. [ask] whether the wine needs to be chilled. If it does, assign chilling it to a server as side work.", false);
      speak(lines, "Dinner is 6:45 to 8:00. Salads and desserts are not pre-set; they get walked. Rolls and butter can go down ahead of service.");
      speak(lines, "First course is the traditional house salad: romaine, garlic herb croutons, tomato, cucumber, ranch and balsamic. Then the entrees: 172 grilled center cut filet with St. Andre potato and mushroom and cipollini ragout; 69 herb seared Statler chicken with sundried tomato and fontina smashed potato and chicken demi-glace; and 13 ratatouille stuffed eggplant with arrabiata. Guests have color cards, red for steak, blue for chicken, and green marked cauliflower, but the vegetarian plate is actually the eggplant. [ask] " + who + " to confirm what the green card should read. Dessert is walked, alternating half carrot cake and half red velvet.", false);
      speak(lines, "Two plates come out sauce-free: Hazem on chicken, Ibraheem on steak. [ask] the contact where those two plates go. " + ALLERGY_CAPTAIN_DROP, false);
      speak(lines, "Kitchen fire times: [ask].", false);
      speak(lines, "Who calls each course: [ask]. " + serviceCueScriptLine(f.blob).text, false);
      speak(lines, "Artisan rolls and butter, plus coffee and hot tea service.");
      speak(lines, "Head table first: [ask].", false);
      speak(lines, "House standard is serve left, clear right, unless the event order says otherwise.");
      speak(lines, "Vendor or staff meals: [ask]. There is a candle-light performance with no flame, a photobooth, a 360 camera, and an outside DJ on the right of the stage.", false);
      speak(lines, LATER_SLOTS_LINE);
      return lines;
    }

    // Generic future plated meal, built only from the Rundown card.
    var open = "This is " + (f.group || "the plated meal") + (f.room ? " in " + f.room : "") + ".";
    if (f.countsText) open += " " + f.countsText + ".";
    open += " " + who + " is the manager.";
    if (publicContact(f.contact)) open += " " + publicContact(f.contact) + " is the contact.";
    speak(lines, open);
    if (f.flags && f.flags.length) {
      f.flags.forEach(function (fl) {
        speak(lines, fl + " The event order wins until " + who + " confirms. [ask]", false);
      });
    } else if (f.setBits && f.setBits.length) {
      speak(lines, "Room set: " + f.setBits.join(". ") + ".");
    }
    if (f.timing && f.timing.length) speak(lines, f.timing.join(". ") + ".");
    else speak(lines, "Doors, apps, and seating times: [ask].", false);
    if (f.preset && f.preset.length) speak(lines, "Pre-sets: " + f.preset.join("; ") + ".");
    else speak(lines, "What is pre-set (salad, bread, butter, water, dessert): [ask].", false);
    if (f.entreeText) speak(lines, f.entreeText + (/\b\[ask\]/.test("") ? "" : "."));
    else speak(lines, "Entree and how choices are marked: [ask].", false);
    if (f.diet) speak(lines, "Dietary: " + f.diet + " " + ALLERGY_CAPTAIN_DROP);
    else speak(lines, "Allergies or dietary plates by table: [ask]. " + ALLERGY_CAPTAIN_DROP, false);
    var chillLine = wineChillFromEO(f.blob).script;
    if (f.wine) speak(lines, f.wine + " " + chillLine, /\[ask\]/.test(chillLine) ? false : undefined);
    else speak(lines, "Wine pour or bar only: [ask]. " + chillLine, false);
    if (f.prog) speak(lines, "Program: " + f.prog + ".");
    if (f.fire) speak(lines, f.fire + ".");
    else speak(lines, "Kitchen fire times: [ask].", false);
    var cueLine = serviceCueScriptLine(f.blob);
    if (f.calls) speak(lines, f.calls + " " + cueLine.text, cueLine.known);
    else speak(lines, "Who calls each course: [ask]. " + cueLine.text, false);
    if (f.coffee) speak(lines, f.coffee + ".");
    else speak(lines, "Coffee and decaf timing: [ask].", false);
    if (f.head) speak(lines, f.head + ".");
    else speak(lines, "Head table first: [ask].", false);
    speak(lines, "House standard is serve left, clear right, unless the event order says otherwise.");
    if (f.staff) speak(lines, f.staff + ".");
    else speak(lines, "Vendor or staff meals: [ask].", false);
    if (f.storage) speak(lines, "Storage: " + f.storage + ".");
    speak(lines, LATER_SLOTS_LINE);
    return lines;
  }



  function coffeeCartPlacement(blob) {
    var s = String(blob || "");
    var m = s.match(/[^·]*(?:coffee cart|mobile coffee|coffee station)[^·]*/i);
    if (m && /\b(in|near|at|by|outside|foyer|pre-function|hallway|room)\b/i.test(m[0])) return clean(m[0]);
    return "";
  }

  function wineChillFromEO(blob) {
    var s = clean(blob);
    if (/chill the white/i.test(s) || /chill(?:ing)? (?:the )?(?:white )?wine/i.test(s) || /wine needs? (?:to be )?chill/i.test(s)) {
      var white = /chill the white/i.test(s) || /white wine/i.test(s);
      return {
        status: "yes",
        duty: white ? "Chill the white wine" : "Chill the wine",
        script: (white ? "White wine needs to be chilled. " : "Wine needs to be chilled. ") + "Assign chilling it to a server as side work."
      };
    }
    var noWine = /no bar or wine|no wine is listed|wine is not listed/i.test(s) && !/client wine|corkage|wine is client/i.test(s);
    if (noWine) {
      return {
        status: "ask",
        duty: "",
        script: "[ask] whether any wine needs to be chilled. If it does, assign chilling it to a server as side work."
      };
    }
    if (/\bwine\b/i.test(s)) {
      return {
        status: "ask",
        duty: "Chill the wine [ask]",
        script: "[ask] whether the wine needs to be chilled. If it does, assign chilling it to a server as side work."
      };
    }
    return {
      status: "ask",
      duty: "",
      script: "[ask] whether any wine needs to be chilled. If it does, assign chilling it to a server as side work."
    };
  }

  // Master duty chart for a plated meal. Every duty lands on a team; the packet flags any that do not.
  var OPENING_DUTIES = [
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
  ];
  var CLOSING_DUTIES = [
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
  ];
  // Earlier built-in wording. A device's saved duty chart drops these so only the current lists show.
  var RETIRED_DUTIES = [
    "Coffee trays (4)",
    "Brew tea/coffee",
    "Fill regular and decaf urns",
    "Cups, cream, sugar, lemons",
    "Table numbers and centerpieces",
    "Head table / stage tables",
    "Ice bins and water pitchers",
    "Trays, tray jacks, and covers staged",
    "Dietary plates labeled with table numbers",
    "Sweep/mop",
    "Clear and bus tables",
    "Leftover bread, butter, dressings to kitchen",
    "Client items and centerpieces to storage"
  ];
  // Old wording that still maps onto a current duty. Keys are compared case-insensitively.
  var DUTY_RENAMES = {
    "Coffee trays (4)": "Coffee trays, cups, cream, sugar, lemons",
    "Cups, cream, sugar, lemons": "Coffee trays, cups, cream, sugar, lemons",
    "Brew tea/coffee": "Brew coffee and tea",
    "Trays, tray jacks, and covers staged": "Trays, tray jacks and covers staged",
    "Sweep/mop": "Sweep and mop"
  };
  var TEAM_COLORS = ["Yellow", "Green", "Blue", "Red", "Orange", "Purple", "Pink", "Teal", "Brown", "Gray", "Gold", "White"];
  var GUESTS_PER_TEAM = 45;
  var TEAM_GUEST_FLAG = 60;

  function splitDuties(teamCount, extraOpening) {
    var n = Math.max(1, teamCount || 2);
    var extra = (extraOpening || []).filter(Boolean);
    if (n === 2) {
      var yellowOpen = ["Coffee trays, cups, cream, sugar, lemons", "Bread baskets", "Brew coffee and tea", "Fold napkins", "Coffee cart and table", "Sugar caddies and sweeteners"];
      var greenOpen = ["Breakdown stations", "Hotbox stations", "Dressings", "Butters", "Waters"];
      extra.forEach(function (d) { yellowOpen.push(d); });
      var yellowClose = ["Sweep and mop","Beverage station", "Strike coffee cart"], greenClose = ["Trash", "Plates to dish"];
      // The rest of the master chart alternates Yellow, Green
      OPENING_DUTIES.filter(function (d) { return yellowOpen.indexOf(d) < 0 && greenOpen.indexOf(d) < 0; })
        .forEach(function (d, k) { (k % 2 ? greenOpen : yellowOpen).push(d); });
      CLOSING_DUTIES.filter(function (d) { return yellowClose.indexOf(d) < 0 && greenClose.indexOf(d) < 0; })
        .forEach(function (d, k) { (k % 2 ? yellowClose : greenClose).push(d); });
      return [
        { color: "Yellow", opening: yellowOpen, closing: yellowClose },
        { color: "Green", opening: greenOpen, closing: greenClose }
      ];
    }
    var teams = [];
    var i;
    for (i = 0; i < n; i++) {
      teams.push({ color: TEAM_COLORS[i] || ("Team " + (i + 1)), opening: [], closing: [] });
    }
    OPENING_DUTIES.concat(extra).forEach(function (d, idx) { teams[idx % n].opening.push(d); });
    CLOSING_DUTIES.forEach(function (d, idx) { teams[idx % n].closing.push(d); });
    return teams;
  }

  // Teams start with no duties. Duties are dragged or assigned on the page.
  function defaultTeams(teamCount, extraOpening) {
    return splitDuties(teamCount, extraOpening).map(function (t) {
      return { color: t.color, names: ["", ""], opening: [], closing: [] };
    });
  }

  // One-time cleanup of saved packets: drops only the built-in duty text a team was pre-filled with.
  // Returns a new store and never changes the input.
  function clearBuiltinDuties(store) {
    var builtin = {};
    OPENING_DUTIES.concat(CLOSING_DUTIES, RETIRED_DUTIES, Object.keys(DUTY_RENAMES)).forEach(function (d) {
      builtin[d.toLowerCase()] = 1;
    });
    function keep(d) { return !builtin[String(d).trim().toLowerCase()]; }
    var out = JSON.parse(JSON.stringify(store || {}));
    Object.keys(out).forEach(function (k) {
      var entry = out[k];
      if (!entry || !Array.isArray(entry.teams)) return;
      entry.teams.forEach(function (t) {
        if (!t) return;
        if (Array.isArray(t.opening)) t.opening = t.opening.filter(keep);
        if (Array.isArray(t.closing)) t.closing = t.closing.filter(keep);
      });
    });
    return out;
  }

  // ---- Duty assigner: a standalone shift tool. Pure helpers; the page loads and saves the state. ----
  var DUTY_KINDS = ["opening", "closing"];

  function dutyLists(lists) {
    return lists || { opening: OPENING_DUTIES, closing: CLOSING_DUTIES };
  }

  function dutyAssignerReset() {
    return { teams: [
      { id: "t1", name: "Team 1", opening: [], closing: [] },
      { id: "t2", name: "Team 2", opening: [], closing: [] }
    ] };
  }

  // Clean a saved state: unknown duties drop out, a duty stays on one team only, master-list order.
  // A duty nobody holds (including a new one) is unassigned.
  function dutyAssignerState(saved, lists) {
    if (!saved || !Array.isArray(saved.teams)) return dutyAssignerReset();
    var master = dutyLists(lists);
    var taken = { opening: [], closing: [] };
    var ids = [];
    var teams = saved.teams.filter(function (t) { return t && typeof t === "object"; }).map(function (t, i) {
      var id = String(t.id || "");
      var n = i + 1;
      while (!id || ids.indexOf(id) >= 0) id = "t" + (n++);
      ids.push(id);
      var team = { id: id, name: String(t.name || "").trim() || "Team " + (i + 1) };
      DUTY_KINDS.forEach(function (kind) {
        var held = Array.isArray(t[kind]) ? t[kind] : [];
        team[kind] = master[kind].filter(function (d) { return held.indexOf(d) >= 0 && taken[kind].indexOf(d) < 0; });
        taken[kind] = taken[kind].concat(team[kind]);
      });
      return team;
    });
    return { teams: teams };
  }

  function dutyUnassigned(state, kind, lists) {
    return dutyLists(lists)[kind].filter(function (d) {
      return !state.teams.some(function (t) { return t[kind].indexOf(d) >= 0; });
    });
  }

  function dutyUnassign(state, kind, duty, lists) {
    var next = dutyAssignerState(state, lists);
    next.teams.forEach(function (t) { t[kind] = t[kind].filter(function (d) { return d !== duty; }); });
    return next;
  }

  function dutyAssign(state, kind, duty, teamId, lists) {
    if (!state.teams.some(function (t) { return t.id === teamId; })) return dutyAssignerState(state, lists);
    var next = dutyUnassign(state, kind, duty, lists);
    next.teams.forEach(function (t) { if (t.id === teamId) t[kind].push(duty); });
    return dutyAssignerState(next, lists);
  }

  function dutyAddTeam(state, lists) {
    var next = dutyAssignerState(state, lists);
    function used(key, value) { return next.teams.some(function (t) { return t[key] === value; }); }
    var i = 1, n = 1;
    while (used("id", "t" + i)) i++;
    while (used("name", "Team " + n)) n++;
    next.teams.push({ id: "t" + i, name: "Team " + n, opening: [], closing: [] });
    return next;
  }

  function dutyRenameTeam(state, teamId, name, lists) {
    var next = dutyAssignerState(state, lists);
    var v = String(name || "").trim();
    if (v) next.teams.forEach(function (t) { if (t.id === teamId) t.name = v; });
    return next;
  }

  function dutyRemoveTeam(state, teamId, lists) {
    var next = dutyAssignerState(state, lists);
    next.teams = next.teams.filter(function (t) { return t.id !== teamId; });
    return next;
  }

  // Plain text for copy and print
  function dutyAssignerText(state) {
    var teams = (state && state.teams) || [];
    var out = ["Duty assignments"];
    var any = teams.some(function (t) { return t.opening.length || t.closing.length; });
    if (!any) out.push("", "No duties assigned yet.");
    teams.forEach(function (t) {
      out.push("", t.name);
      DUTY_KINDS.forEach(function (kind) {
        out.push(kind === "opening" ? "Opening:" : "Closing:");
        if (!t[kind].length) out.push("- (none)");
        t[kind].forEach(function (d) { out.push("- " + d); });
      });
    });
    return out.join("\n");
  }

  function migrateDutyText(text) {
    var raw = String(text || "").trim();
    if (!raw) return "";
    var key = raw.toLowerCase();
    var from;
    for (from in DUTY_RENAMES) {
      if (from.toLowerCase() === key) return DUTY_RENAMES[from];
    }
    if (RETIRED_DUTIES.some(function (d) { return d.toLowerCase() === key; })) return "";
    return raw;
  }

  function migrateDutyList(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (d) {
      var next = migrateDutyText(d);
      if (!next) return;
      var k = next.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      out.push(next);
    });
    return out;
  }

  // Rewrite saved packet team duties: map old wording, drop retired items, keep extras like wine chill.
  // Several teams can hold the same duty, so repeats are only dropped within one team's list.
  function migratePacketTeams(teams) {
    return (teams || []).map(function (t) {
      var next = {
        color: t.color,
        names: Array.isArray(t.names) ? t.names.slice() : ["", ""],
        opening: migrateDutyList(t.opening),
        closing: migrateDutyList(t.closing)
      };
      var done = {};
      DUTY_KINDS.forEach(function (kind) { done[kind] = migrateDutyList(stringList(t.done && t.done[kind])); });
      next.done = pruneTeamDone({ opening: next.opening, closing: next.closing, done: done });
      if (t.id) next.id = t.id;
      return next;
    });
  }

  // ---- Packet duties per team. Teams are matched by color. None of these change their input. ----
  var REMOVED_DUTY_CAP = 50;

  function dutyKey(text) { return String(text || "").trim().toLowerCase(); }

  function stringList(list) {
    return Array.isArray(list) ? list.filter(function (x) { return typeof x === "string"; }) : [];
  }

  function listHasDuty(list, text) {
    return (list || []).some(function (x) { return dutyKey(x) === dutyKey(text); });
  }

  function withoutDuty(list, text) {
    return (list || []).filter(function (x) { return dutyKey(x) !== dutyKey(text); });
  }

  // Done marks that still match a duty in that team's list, in list order
  function pruneTeamDone(team) {
    var out = {};
    DUTY_KINDS.forEach(function (kind) {
      var marked = stringList(team && team.done && team.done[kind]);
      var kept = [];
      ((team && team[kind]) || []).forEach(function (d) {
        if (listHasDuty(marked, d) && !listHasDuty(kept, d)) kept.push(d);
      });
      out[kind] = kept;
    });
    return out;
  }

  function teamHasDuty(team, kind, text) { return listHasDuty(team && team[kind], text); }

  function teamDutyDone(team, kind, text) {
    return teamHasDuty(team, kind, text) && listHasDuty(team.done && team.done[kind], text);
  }

  function editTeam(teams, color, edit) {
    var out = JSON.parse(JSON.stringify(teams || []));
    out.forEach(function (t) {
      if (t.color !== color) return;
      t.done = pruneTeamDone(t);
      edit(t);
    });
    return out;
  }

  // Adds to this team only. Other teams keep it. No change if this team already holds it.
  function addTeamDuty(teams, color, kind, text) {
    return editTeam(teams, color, function (t) {
      if (!teamHasDuty(t, kind, text)) t[kind] = (t[kind] || []).concat([text]);
    });
  }

  function removeTeamDuty(teams, color, kind, text) {
    return editTeam(teams, color, function (t) {
      t[kind] = withoutDuty(t[kind], text);
      t.done[kind] = withoutDuty(t.done[kind], text);
    });
  }

  function toggleTeamDone(teams, color, kind, text) {
    return editTeam(teams, color, function (t) {
      if (!teamHasDuty(t, kind, text)) return;
      if (listHasDuty(t.done[kind], text)) t.done[kind] = withoutDuty(t.done[kind], text);
      else {
        t.done[kind].push(text);
        t.done = pruneTeamDone(t);
      }
    });
  }

  // A restore never un-does a done mark: if the team already holds the duty again, a saved done state is kept
  function keepDone(teams, color, kind, text, wasDone) {
    if (!wasDone) return teams;
    var team = teams.filter(function (t) { return t.color === color; })[0];
    if (!team || !teamHasDuty(team, kind, text) || listHasDuty(team.done[kind], text)) return teams;
    return toggleTeamDone(teams, color, kind, text);
  }

  // Two kinds of entry: one duty taken off one team, or (chart: true) a duty taken off the whole chart
  function sameRemoval(a, b) {
    if (!a.chart !== !b.chart) return false;
    return a.kind === b.kind && (a.chart || a.team === b.team) && dutyKey(a.text) === dutyKey(b.text);
  }

  function chartAssignments(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (a) {
      if (!a || typeof a.team !== "string" || !a.team) return;
      if (out.some(function (o) { return o.team === a.team; })) return;
      out.push({ team: a.team, done: a.done === true });
    });
    return out;
  }

  // Saved "Removed" entries: valid ones only, current wording, newest 50 (newest last)
  function normalizeRemovedDuties(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (e) {
      if (!e || DUTY_KINDS.indexOf(e.kind) < 0 || typeof e.text !== "string") return;
      var chart = e.chart === true;
      if (!chart && (typeof e.team !== "string" || !e.team)) return;
      var text = migrateDutyText(e.text);
      if (!text) return;
      var entry = chart
        ? { kind: e.kind, text: text, chart: true, assignments: chartAssignments(e.assignments) }
        : { kind: e.kind, text: text, team: e.team, done: e.done === true };
      out = out.filter(function (o) { return !sameRemoval(o, entry); });
      out.push(entry);
    });
    return out.slice(-REMOVED_DUTY_CAP);
  }

  function recordRemovedDuty(removed, entry) {
    return normalizeRemovedDuties((removed || []).concat([entry]));
  }

  // Put a removed duty back on the same team with the same done state, and drop the entry.
  // The entry is also dropped if that team is gone or already holds the duty again.
  function restoreRemovedDuty(teams, removed, entry) {
    var list = normalizeRemovedDuties(removed);
    var hit = list.filter(function (e) { return sameRemoval(e, entry); })[0];
    var out = { teams: JSON.parse(JSON.stringify(teams || [])), removedDuties: list, restored: false };
    if (!hit || hit.chart) return out;
    out.removedDuties = list.filter(function (e) { return e !== hit; });
    var team = out.teams.filter(function (t) { return t.color === hit.team; })[0];
    if (!team) return out;
    if (teamHasDuty(team, hit.kind, hit.text)) { out.teams = keepDone(out.teams, hit.team, hit.kind, hit.text, hit.done); return out; }
    out.teams = addTeamDuty(out.teams, hit.team, hit.kind, hit.text);
    if (hit.done) out.teams = toggleTeamDone(out.teams, hit.team, hit.kind, hit.text);
    out.restored = true;
    return out;
  }

  // Entry for a chart-level delete: every team holding the duty, with its done state
  function chartRemovalEntry(teams, kind, text) {
    return {
      kind: kind,
      text: text,
      chart: true,
      assignments: (teams || []).filter(function (t) { return teamHasDuty(t, kind, text); })
        .map(function (t) { return { team: t.color, done: teamDutyDone(t, kind, text) }; })
    };
  }

  // Drop what belonged to teams that are gone. Chart-level entries stay, minus those teams.
  function pruneRemovedTeams(removed, colors) {
    function here(c) { return colors.indexOf(c) >= 0; }
    return normalizeRemovedDuties(removed).filter(function (e) {
      if (!e.chart) return here(e.team);
      e.assignments = e.assignments.filter(function (a) { return here(a.team); });
      return true;
    });
  }

  function copyMaster(master) {
    return {
      opening: stringList(master && master.opening),
      closing: stringList(master && master.closing),
      removed: stringList(master && master.removed)
    };
  }

  function addMasterDuty(master, kind, text) {
    master.removed = withoutDuty(master.removed, text);
    if (!listHasDuty(master[kind], text)) master[kind].push(text);
  }

  // Put a chart-level removal back: on the master list, then on each captured team that still
  // exists and does not already hold it.
  function restoreChartDuty(teams, removed, entry, master) {
    var list = normalizeRemovedDuties(removed);
    var hit = list.filter(function (e) { return e.chart && sameRemoval(e, entry); })[0];
    var out = { teams: JSON.parse(JSON.stringify(teams || [])), removedDuties: list, master: copyMaster(master), restored: false, assigned: false };
    if (!hit) return out;
    out.removedDuties = list.filter(function (e) { return e !== hit; });
    addMasterDuty(out.master, hit.kind, hit.text);
    hit.assignments.forEach(function (a) {
      var team = out.teams.filter(function (t) { return t.color === a.team; })[0];
      if (!team) return;
      if (teamHasDuty(team, hit.kind, hit.text)) { out.teams = keepDone(out.teams, a.team, hit.kind, hit.text, a.done); return; }
      out.teams = addTeamDuty(out.teams, a.team, hit.kind, hit.text);
      if (a.done) out.teams = toggleTeamDone(out.teams, a.team, hit.kind, hit.text);
      out.assigned = true;
    });
    out.restored = true;
    return out;
  }

  // Bring back every built-in duty missing from the master chart. Custom duties are left alone.
  function repairBuiltinDuties(master, builtin) {
    var lists = dutyLists(builtin);
    var out = { master: copyMaster(master), added: [] };
    DUTY_KINDS.forEach(function (kind) {
      lists[kind].forEach(function (text) {
        if (!listHasDuty(out.master[kind], text)) out.added.push({ kind: kind, text: text });
        addMasterDuty(out.master, kind, text);
      });
    });
    return out;
  }

  // Every Removed entry (oldest first), then the missing built-ins. count is what comes back:
  // one per entry for the chart or a team still here, plus built-ins no entry already covers.
  function restoreAllDuties(teams, removed, master, builtin) {
    var list = normalizeRemovedDuties(removed);
    var colors = (teams || []).map(function (t) { return t.color; });
    var out = { teams: JSON.parse(JSON.stringify(teams || [])), removedDuties: list, master: copyMaster(master), assigned: [], count: 0 };
    var shown = list.filter(function (e) { return e.chart || colors.indexOf(e.team) >= 0; });
    var missing = repairBuiltinDuties(master, builtin).added;
    out.count = shown.length + missing.filter(function (m) {
      return !shown.some(function (e) { return e.kind === m.kind && dutyKey(e.text) === dutyKey(m.text); });
    }).length;
    list.forEach(function (e) {
      var r = e.chart
        ? restoreChartDuty(out.teams, out.removedDuties, e, out.master)
        : restoreRemovedDuty(out.teams, out.removedDuties, e);
      out.teams = r.teams;
      out.removedDuties = r.removedDuties;
      if (r.master) out.master = r.master;
      if (e.chart ? r.assigned : r.restored) out.assigned.push(e.text);
    });
    out.master = repairBuiltinDuties(out.master, builtin).master;
    return out;
  }

  function extraOpeningFromTeams(teams) {
    var master = {};
    OPENING_DUTIES.forEach(function (d) { master[d.toLowerCase()] = 1; });
    var extra = [];
    (teams || []).forEach(function (t) {
      migrateDutyList(t.opening || []).forEach(function (d) {
        if (!master[d.toLowerCase()] && extra.indexOf(d) < 0) extra.push(d);
      });
    });
    return extra;
  }

  function scriptHasFloorLine(parts) {
    return (parts || []).some(function (p) {
      return String(p || "").indexOf(FLOOR_LINE) >= 0 || /All staff on the floor 15 minutes before start/i.test(String(p || ""));
    });
  }

  // Saved per-event script edits: add the floor line after the corkboard line if it is missing.
  function ensureFloorEdits(ed) {
    var out = JSON.parse(JSON.stringify(ed && typeof ed === "object" ? ed : { a: [], s: [], q: [] }));
    if (!Array.isArray(out.s)) out.s = [];
    var has = out.s.some(function (l) {
      return scriptHasFloorLine([l && l.h].concat((l && l.s) || []));
    });
    if (has) return out;
    var line = { h: FLOOR_LINE, s: [] };
    var idx = -1;
    out.s.forEach(function (l, i) {
      if (idx < 0 && l && (l.h === CORKBOARD_SCRIPT || /pin all the sheets on the corkboard/i.test(l.h || ""))) idx = i;
    });
    if (idx >= 0) out.s.splice(idx + 1, 0, line);
    else out.s.unshift(line);
    return out;
  }

  function editLineText(l) {
    return [l && l.h].concat((l && l.s) || []).map(function (p) { return String(p || ""); }).join(" ");
  }

  function isClosingSideworkEdit(l) {
    var text = editLineText(l);
    return text.indexOf(CLOSING_SIDEWORK_LINE) >= 0 || /we start on closing side work/i.test(text);
  }

  function isCorkboardEdit(l) {
    var text = editLineText(l);
    return text.indexOf(CORKBOARD_SCRIPT) >= 0 || /pin all the sheets on the corkboard/i.test(text);
  }

  function openingTalkEditIndex(rows) {
    var at = 0;
    if (rows[0] && isCorkboardEdit(rows[0])) at = 1;
    if (rows[at] && scriptHasFloorLine([rows[at] && rows[at].h].concat((rows[at] && rows[at].s) || []))) at += 1;
    return at;
  }

  // Saved per-event script edits: the closing side work line opens the talk, after corkboard and floor.
  // If an older save still has it near later-slots, move it. Keep only one copy.
  // buildEdits splits sentences across h and s, so match the joined text, not h alone.
  function ensureClosingSideworkEdits(ed) {
    var out = JSON.parse(JSON.stringify(ed && typeof ed === "object" ? ed : { a: [], s: [], q: [] }));
    if (!Array.isArray(out.s)) out.s = [];
    var kept = [];
    var existing = null;
    out.s.forEach(function (l) {
      if (isClosingSideworkEdit(l)) {
        if (!existing) existing = l;
      } else kept.push(l);
    });
    kept.splice(openingTalkEditIndex(kept), 0, existing || { h: CLOSING_SIDEWORK_LINE, s: [] });
    out.s = kept;
    return out;
  }

  function headcount(counts) {
    counts = counts || {};
    if (counts.gtd) return parseInt(counts.gtd, 10) || 0;
    if (counts.set) return parseInt(counts.set, 10) || 0;
    if (counts.exp) return parseInt(counts.exp, 10) || 0;
    return 0;
  }

  function defaultTeamCount(counts) {
    var n = headcount(counts);
    if (!n) return 2;
    return Math.max(1, Math.ceil(n / GUESTS_PER_TEAM));
  }

  function parseSeatsPerTable(text) {
    var s = String(text || "").replace(/diagram[^·]{0,160}/gi, " ");
    var eo = s.match(/event order[^·]{0,160}?rounds?\s+of\s+(\d+)/i)
      || s.match(/\bEO\b(?!\s+setup)[^·]{0,120}?rounds?\s+of\s+(\d+)/i);
    if (eo) return parseInt(eo[1], 10);
    var m = s.match(/\(?\d+\)?\s+rounds?\s+of\s+(\d+)/i);
    if (m) return parseInt(m[1], 10);
    m = s.match(/tables?\s+of\s+(\d+)/i);
    if (m) return parseInt(m[1], 10);
    return 0;
  }

  function teamLoads(teams, assignments, seatsPerTable) {
    var seats = parseInt(seatsPerTable, 10) || 0;
    return (teams || []).map(function (t) {
      var tables = 0;
      Object.keys(assignments || {}).forEach(function (k) {
        if (assignments[k] === t.color) tables += 1;
      });
      var guests = seats ? tables * seats : 0;
      return { color: t.color, tables: tables, guests: guests, over: seats > 0 && guests > TEAM_GUEST_FLAG };
    });
  }

  function hasNamedServers(teams) {
    return (teams || []).some(function (t) {
      return (t.names || []).some(function (n) { return String(n || "").trim(); });
    });
  }

  function packetKey(date, group) {
    return String(date || "") + "|" + clean(group || "");
  }

  function firstClock(s) {
    s = clean(s);
    if (!s) return "";
    var mer = (s.match(/\b(AM|PM)\b/i) || [])[1] || "";
    var m = s.match(/~?\s*(\d{1,2})(?::(\d{2}))?/);
    if (!m) return "";
    var t = m[1] + ":" + (m[2] || "00");
    if (!mer) {
      var all = s.match(/\b(AM|PM)\b/i);
      if (all) mer = all[1];
    }
    return mer ? (t + " " + mer.toUpperCase()) : t;
  }

  function parseTableCount(text, counts) {
    var s = String(text || "");
    var plus = s.match(/(\d+)\s+tables?\s+of\s+\d+\s*(?:\+|plus)\s*1\s+of\s+\d+/i);
    if (plus) return parseInt(plus[1], 10) + 1;
    var rounds = s.match(/\(?(\d+)\)?\s+rounds?\b/i);
    if (rounds) return parseInt(rounds[1], 10);
    if (counts && counts.set && +counts.set > 3 && +counts.set < 80) return parseInt(counts.set, 10);
    return 0;
  }

  var ROOM_KEYS = [
    "PrimroseBallroom", "PrimroseABC", "PrimroseAB", "PrimroseA", "PrimroseB",
    "PrimroseC", "PrimroseD", "PreFunction", "Pre-Function", "CamelliaAB",
    "CamelliaA", "CamelliaB", "Camellia", "Plumeria", "Lantana", "Barton",
    "Verbena", "Bonnell", "Bluebell", "Buttercup"
  ];

  function softenDiagramName(base) {
    var s = String(base || "");
    ROOM_KEYS.sort(function (a, b) { return b.length - a.length; }).forEach(function (r) {
      var compact = r.replace(/[-\s]/g, "");
      s = s.replace(new RegExp("^" + compact + "(?=from)", "i"), r.replace(/[-\s]/g, ""));
    });
    return s;
  }

  function diagramImageCandidates(pdfPath) {
    if (!pdfPath) return [];
    var file = String(pdfPath).replace(/^.*\//, "").replace(/\.pdf$/i, "");
    var variants = [file, file.replace(/_\d{3,4}$/, "")];
    var more = [];
    variants.forEach(function (v) {
      more.push(v, v.replace(/Dinner/g, ""), v.replace(/Luncheon/g, ""), v.replace(/Activation/g, ""));
    });
    var out = [];
    more.forEach(function (raw) {
      var name = softenDiagramName(raw);
      ["livemap/g_", "livemap/bg_"].forEach(function (pre) {
        var p = pre + name + ".png";
        if (out.indexOf(p) < 0) out.push(p);
      });
    });
    return out;
  }

  function diagramMatchesRoom(room, path, caption) {
    var roomN = clean(room).toLowerCase().replace(/\s+/g, " ");
    if (!roomN) return false;
    var hay = (clean(path) + " " + clean(caption)).toLowerCase();
    var compact = roomN.replace(/[\s-]/g, "");
    var hayC = hay.replace(/[\s-]/g, "");
    if (hayC.indexOf(compact) < 0) return false;
    // Don't let Primrose C match Primrose ABC / Ballroom / D
    if (/^primrose c$/.test(roomN) && /primrose\s*(a|b|ab|abc|d|ballroom)\b/.test(hay) && !/primrose\s*c\b/.test(hay)) return false;
    if (/^primrose ballroom$/.test(roomN) && /primrose\s*d\b/.test(hay) && !/ballroom/.test(hay)) return false;
    return true;
  }

  function pickDiagram(room, links) {
    links = links || [];
    var i, hit = null;
    for (i = 0; i < links.length; i++) {
      if (diagramMatchesRoom(room, links[i].path, links[i].caption)) { hit = links[i]; break; }
    }
    if (!hit && links.length === 1) hit = links[0];
    if (!hit) return { missing: true, images: [], path: "", caption: "" };
    return {
      missing: false,
      path: hit.path || "",
      caption: clean(hit.caption || ""),
      images: diagramImageCandidates(hit.path)
    };
  }

  function collectDiagramLinks(card, helpers) {
    var links = [];
    helpers.qsa(card, "button.diag-link, [onclick*='openDiagram']").forEach(function (btn) {
      var oc = helpers.attr(btn, "onclick") || "";
      var m = oc.match(/openDiagram\('([^']+)'(?:\s*,\s*'([^']*)')?/);
      if (m) links.push({ path: m[1], caption: clean(m[2] || helpers.txt(btn)) });
    });
    return links;
  }

  function breakdownHotboxLocation(services, blob) {
    var location = "";
    (services || []).forEach(function (sv) {
      var tag = sv.tag || "";
      var menu = sv.menu || "";
      if (!/breakdown|hotbox/i.test(tag) && !/breakdown|hotbox/i.test(menu)) return;
      if (/storage|workroom/i.test(tag) && !/breakdown|hotbox/i.test(tag)) return;
      if (sv.room) location = clean(sv.room);
      var named = (tag + " " + menu).match(/(?:breakdown|hotbox)\s*(?:and|&)?\s*(?:hotbox|breakdown)?\s*[-:]\s*([^·]+)/i);
      if (named) location = clean(named[1]);
    });
    if (!location) {
      var loc = String(blob || "").match(/breakdown\s*(?:and|&)?\s*hotbox\s*[-:]\s*([^·]+)/i)
        || String(blob || "").match(/hotbox\s*(?:and|&)?\s*breakdown\s*[-:]\s*([^·]+)/i)
        || String(blob || "").match(/(?:breakdown|hotbox)\s+(?:in|at)\s+([^·,]+)/i);
      if (loc) location = clean(loc[1]);
    }
    return location;
  }

  function buildPacketSteps(meal) {
    meal = meal || {};
    var foot = meal.foot || {};
    var services = meal.services || [];
    var svcText = services.map(function (sv) {
      return [sv.tag, sv.time, sv.menu, sv.room].join(" ");
    }).join(" · ");
    var linkText = (meal.diagramLinks || []).map(function (l) { return (l.caption || "") + " " + (l.path || ""); }).join(" · ");
    var blob = [meal.menu, foot.NOTE, foot.FOOD, foot.ROOM, meal.extras, meal.diagrams, meal.tag, meal.time, svcText, linkText].join(" · ");
    var steps = [corkboardPacketStep()];
    var location = breakdownHotboxLocation(services, blob);

    var setTime = "";
    var setItems = [];
    services.forEach(function (sv) {
      if (/set up/i.test(sv.tag || "")) {
        if (!setTime) {
          var by = (sv.menu || "").match(/set by\s+(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/i);
          setTime = by ? firstClock(by[1]) : firstClock(sv.time || "");
        }
        if (/linen|charger|silverware/i.test(sv.menu || "") || /linen|charger|silverware/i.test(blob)) {
          ["linen", "chargers", "silverware"].forEach(function (w) {
            if (new RegExp(w, "i").test(sv.menu + blob) && setItems.indexOf(w.charAt(0).toUpperCase() + w.slice(1)) < 0) {
              setItems.push(w.charAt(0).toUpperCase() + w.slice(1));
            }
          });
        }
        if (/pre-?set silverware|water glasses and napkins|napkins/i.test(sv.menu || "") || /pre-?set silverware/i.test(blob)) {
          ["Silverware", "Water glasses", "Napkins"].forEach(function (w) {
            if (setItems.indexOf(w) < 0) setItems.push(w);
          });
        }
      }
    });
    if (setTime || setItems.length) {
      steps.push({ time: setTime, label: "SET INSIDE ROOM", items: setItems.length ? setItems : [], owners: [] });
    }

    var swTime = "";
    var sw = blob.match(/back\s*~?\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)\s*to pre-set salads?\s*\+?\s*waters?/i)
      || blob.match(/pre-set salads?\s*\+?\s*waters?[^·]*?(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/i);
    if (sw) swTime = firstClock(sw[1]);
    if (!swTime && /pre-set salads?\s*\+?\s*waters?|salads?\s+and\s+waters?/i.test(blob)) {
      // leave time blank if we only know the action
    }
    if (sw || /pre-set salads?\s*\+?\s*waters?|salad and water/i.test(blob)) {
      steps.push({ time: swTime, label: "SET", items: ["Water", "Salad"], owners: [] });
    }

    if (meal.appsTime || /tray-passed|hors\s*d|cocktail reception|pass apps/i.test(blob)) {
      steps.push({ time: firstClock(meal.appsTime || ""), label: "PASS APPS", items: [], owners: ["", ""] });
    }

    steps.push({ time: "", label: "SERVERS AT TABLES", items: [], owners: [] });

    var doorTime = firstClock(meal.doors || "");
    if (!doorTime) {
      var dm = blob.match(/doors?\s*(?:open(?:s|ed)?|at)?\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/i)
        || blob.match(/chime at\s*(\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)/i);
      if (dm) doorTime = firstClock(dm[1]);
    }
    var enterItems = [];
    if (/rolls?|bread baskets|drop bread/i.test(blob)) enterItems.push("Drop bread");
    steps.push({ time: doorTime, label: "GUESTS ENTER THE ROOM", items: enterItems, owners: [] });

    var specials = [];
    var food = publicText(foot.FOOD || "");
    var dietBits = [];
    if (food && /allerg|dietary|gluten|mushroom|clam/i.test(food)) dietBits.push(food);
    if (/gluten-free who wants it medium rare|NO mushroom/i.test(meal.menu || "")) {
      dietBits.push(publicText((meal.menu || "").match(/1\s+gluten-free[^·]+|1\s+NO\s+[^·]+/gi) ? (meal.menu.match(/1\s+gluten-free[^·]+|1\s+NO\s+[^·]+/gi) || []).join("; ") : ""));
    }
    dietBits = dietBits.filter(Boolean);
    if (dietBits.length) {
      specials.push({ table: "", text: dietBits.join("; ") });
    }
    if (mealNeedsWaterTowers(meal)) {
      specials.push({ table: "", text: waterFlagText(), key: "water-towers" });
    }
    specials.push({ table: "", text: ALLERGY_CAPTAIN_DROP });

    steps.push({ time: "", label: "WAIT FOR CUE TO DROP ENTREES", items: [], owners: [] });

    var cart = coffeeCartPlacement(blob);
    var cartItems = [
      "Cart and table in or near the room, not from the back",
      "Urns filled, regular and decaf",
      "Cups, cream, sugar, and lemons on the cart"
    ];
    if (cart) cartItems.push("Placement: " + cart);
    else cartItems.push("[ask] where the cart goes");
    steps.push({ time: "By dessert", label: "MOBILE COFFEE", items: cartItems, owners: [""] });

    return { location: location, steps: steps, specials: specials };
  }

  var MIN_SECTION_PCT = 0.5;

  function roundPct(n) {
    return Math.round(Number(n) * 100) / 100;
  }

  function newSectionId() {
    return "s" + Date.now().toString(36) + Math.floor(Math.random() * 1e5).toString(36);
  }

  function normalizeSectionBox(box, id) {
    if (!box || !box.team) return null;
    var team = String(box.team || "").trim();
    if (!team) return null;
    var x = Number(box.x);
    var y = Number(box.y);
    var w = Number(box.w);
    var h = Number(box.h);
    if (![x, y, w, h].every(function (n) { return isFinite(n); })) return null;
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    if (x < 0) { w += x; x = 0; }
    if (y < 0) { h += y; y = 0; }
    if (x + w > 100) w = 100 - x;
    if (y + h > 100) h = 100 - y;
    if (x >= 100 || y >= 100 || w < MIN_SECTION_PCT || h < MIN_SECTION_PCT) return null;
    return {
      id: String(box.id || id || newSectionId()),
      team: team,
      x: roundPct(x),
      y: roundPct(y),
      w: roundPct(w),
      h: roundPct(h)
    };
  }

  function sectionBoxFromDrag(x1, y1, x2, y2, rect, team, id) {
    rect = rect || {};
    var width = Number(rect.width);
    var height = Number(rect.height);
    if (!width || !height) return null;
    var left = Number(rect.left) || 0;
    var top = Number(rect.top) || 0;
    return normalizeSectionBox({
      team: team,
      id: id,
      x: ((Number(x1) - left) / width) * 100,
      y: ((Number(y1) - top) / height) * 100,
      w: ((Number(x2) - Number(x1)) / width) * 100,
      h: ((Number(y2) - Number(y1)) / height) * 100
    }, id);
  }

  function normalizeSections(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (box, i) {
      var n = normalizeSectionBox(box, box && box.id ? box.id : "s" + (i + 1));
      if (n) out.push(n);
    });
    return out;
  }

  // Numbered table spots on the diagram, {"1": {x, y}} in percent of the image
  function normalizeTablePins(pins) {
    var out = {};
    Object.keys(pins || {}).forEach(function (k) {
      var n = parseInt(k, 10), pt = pins[k] || {};
      var x = Number(pt.x), y = Number(pt.y);
      if (n > 0 && isFinite(x) && isFinite(y) && x >= 0 && x <= 100 && y >= 0 && y <= 100) out[String(n)] = { x: x, y: y };
    });
    return out;
  }

  function nextTableNumber(pins) {
    var n = 1;
    while (pins && pins[String(n)]) n++;
    return n;
  }

  function pinsInBox(pins, box) {
    return Object.keys(pins || {}).filter(function (k) {
      var pt = pins[k];
      return pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h;
    });
  }

  function hitSection(list, x, y) {
    var i, box, hit = null;
    for (i = 0; i < (list || []).length; i++) {
      box = list[i];
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) hit = box;
    }
    return hit;
  }

  function buildServerPacket(meal) {
    meal = meal || {};
    var room = clean(meal.room || "");
    var foot = meal.foot || {};
    var svcText = (meal.services || []).map(function (sv) {
      return [sv.tag, sv.time, sv.menu, sv.room].join(" ");
    }).join(" · ");
    var chillBlob = [foot.NOTE, meal.menu, meal.extras, svcText, foot.ROOM, foot.FOOD].join(" · ");
    var chill = wineChillFromEO(chillBlob);
    var duties = defaultTeams(defaultTeamCount(meal.counts), chill.duty ? [chill.duty] : []);
    var built = buildPacketSteps(meal);
    var tableSource = [meal.diagrams, foot.ROOM, foot.NOTE, (meal.packetNotes || "")].concat(
      (meal.diagramLinks || []).map(function (l) { return l.caption || ""; })
    ).join(" · ");
    var tables = parseTableCount(tableSource, meal.counts);
    var seatSource = [foot.NOTE, meal.menu, meal.extras, svcText, foot.ROOM, foot.FOOD].join(" · ");
    var diagramSeats = [meal.diagrams].concat((meal.diagramLinks || []).map(function (l) { return l.caption || ""; })).join(" · ");
    var seats = parseSeatsPerTable(seatSource) || parseSeatsPerTable(diagramSeats);
    var assignments = {};
    var i;
    for (i = 1; i <= tables; i++) assignments[String(i)] = "";
    return {
      key: packetKey(meal.date, meal.group),
      group: clean(meal.group || ""),
      date: meal.date || "",
      room: room,
      teams: duties,
      location: built.location,
      steps: built.steps,
      specials: built.specials,
      tableCount: tables,
      seatsPerTable: seats,
      assignments: assignments,
      sections: [],
      diagram: pickDiagram(room, meal.diagramLinks || [])
    };
  }

  // ---- Timeline steps: delete with undo. None of these change their input. ----
  var REMOVED_STEP_CAP = 50;

  function copyStep(s) {
    return {
      time: String((s && s.time) || ""),
      label: String((s && s.label) || ""),
      items: stringList(s && s.items),
      owners: stringList(s && s.owners)
    };
  }

  // Saved "Removed" timeline entries: well formed ones only, newest 50 (newest last)
  function normalizeRemovedSteps(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (e) {
      var s = e && e.step;
      if (!s || typeof e.index !== "number" || !(e.index >= 0) || e.index % 1 !== 0) return;
      if (typeof s.time !== "string" || typeof s.label !== "string" || !Array.isArray(s.items) || !Array.isArray(s.owners)) return;
      out.push({ index: e.index, step: copyStep(s) });
    });
    return out.slice(-REMOVED_STEP_CAP);
  }

  function removeStep(steps, removed, at) {
    var out = { steps: (steps || []).map(copyStep), removedSteps: normalizeRemovedSteps(removed), entry: null };
    if (!(at >= 0 && at < out.steps.length && at % 1 === 0)) return out;
    out.entry = { index: at, step: out.steps.splice(at, 1)[0] };
    out.removedSteps = normalizeRemovedSteps(out.removedSteps.concat([out.entry]));
    return out;
  }

  // Back at its old position (or the end, if the list is now shorter). The newest matching entry is used.
  function restoreStep(steps, removed, entry) {
    var out = { steps: (steps || []).map(copyStep), removedSteps: normalizeRemovedSteps(removed), restored: false };
    var want = JSON.stringify(normalizeRemovedSteps([entry])[0] || null);
    var i = out.removedSteps.length - 1;
    while (i >= 0 && JSON.stringify(out.removedSteps[i]) !== want) i--;
    if (i < 0) return out;
    var hit = out.removedSteps.splice(i, 1)[0];
    out.steps.splice(Math.min(hit.index, out.steps.length), 0, hit.step);
    out.restored = true;
    return out;
  }

  // True once the timeline has been edited. It stays true, so deleted base steps stay deleted.
  function timelineEdited(base, p) {
    if (p.stepsEdited === true || normalizeRemovedSteps(p.removedSteps).length) return true;
    return JSON.stringify((p.steps || []).map(copyStep)) !== JSON.stringify(((base && base.steps) || []).map(copyStep));
  }

  function mergePacket(base, saved) {
    if (!saved) return base;
    var out = buildServerPacket({ group: base.group, date: base.date, room: base.room });
    // start from freshly built base, then overlay saved editable fields
    out = JSON.parse(JSON.stringify(base));
    var keepTeams = Array.isArray(saved.teams) && saved.teams.length && (saved.teamCount || hasNamedServers(saved.teams));
    if (keepTeams) {
      out.teams = saved.teams.map(function (t, i) {
        var def = base.teams[i] || { color: t.color || TEAM_COLORS[i] || ("Team " + (i + 1)), names: ["", ""], opening: [], closing: [] };
        var names = Array.isArray(t.names) ? t.names.map(function (n) { return String(n || ""); }) : def.names.slice();
        while (names.length < 2) names.push("");
        return {
          color: t.color || def.color,
          names: names.slice(0, Math.max(2, names.length)),
          opening: Array.isArray(t.opening) ? t.opening.slice() : def.opening.slice(),
          closing: Array.isArray(t.closing) ? t.closing.slice() : def.closing.slice(),
          done: t.done
        };
      });
      out.teams = migratePacketTeams(out.teams);
    }
    if (saved.location != null) out.location = String(saved.location);
    if (Array.isArray(saved.steps)) {
      out.steps = saved.steps.map(function (s, i) {
        var def = base.steps[i] || { time: "", label: "", items: [], owners: [] };
        return {
          time: s.time != null ? String(s.time) : def.time,
          label: s.label != null ? String(s.label) : def.label,
          items: Array.isArray(s.items) ? s.items.map(String) : (def.items || []).slice(),
          owners: Array.isArray(s.owners) ? s.owners.map(String) : (def.owners || []).slice()
        };
      });
      if (saved.stepsEdited !== true && !out.steps.some(function (s) { return /PIN THE CORKBOARD/i.test(s.label); })) {
        out.steps = [corkboardPacketStep()].concat(out.steps);
      }
    }
    if (Array.isArray(saved.specials)) {
      out.specials = saved.specials.map(function (s) {
        return { table: String(s.table || ""), text: String(s.text || "") };
      });
      var waterRe = /^\s*water towers needed\s*$/i;
      function isWaterSpecial(s) {
        return (s && s.key === "water-towers") || waterRe.test((s && s.text) || "");
      }
      var wantWater = (base.specials || []).some(isWaterSpecial);
      out.specials = out.specials.filter(function (s) { return !isWaterSpecial(s); });
      if (wantWater) out.specials.unshift({ table: "", text: waterFlagText(), key: "water-towers" });
      if (!out.specials.some(function (s) { return /Jason drops off those plates/i.test(s.text || ""); })) {
        out.specials = out.specials.concat([{ table: "", text: ALLERGY_CAPTAIN_DROP }]);
      }
    }
    if (saved.assignments && typeof saved.assignments === "object") {
      out.assignments = saved.assignments;
    }
    if (saved.tableCount && +saved.tableCount > 0) out.tableCount = +saved.tableCount;
    if (saved.seatsPerTable != null && +saved.seatsPerTable > 0) out.seatsPerTable = +saved.seatsPerTable;
    if (saved.teamCount && +saved.teamCount > 0) out.teamCount = +saved.teamCount;
    if (Array.isArray(saved.sections)) out.sections = normalizeSections(saved.sections);
    if (Array.isArray(saved.skipDuties)) out.skipDuties = migrateDutyList(saved.skipDuties.map(String));
    if (saved.tablePins && typeof saved.tablePins === "object") out.tablePins = normalizeTablePins(saved.tablePins);
    out.removedDuties = normalizeRemovedDuties(saved.removedDuties);
    out.removedSteps = normalizeRemovedSteps(saved.removedSteps);
    if (saved.stepsEdited === true) out.stepsEdited = true;
    return out;
  }

  // Server packet folds: saved by packet key and section name, never by list index
  function foldId(key, section) {
    return String(key || "") + "|" + section;
  }

  // A saved choice wins. Otherwise use the fallback, and with none only Server assignments is open
  function foldOpen(saved, key, section, fallback) {
    var v = saved ? saved[foldId(key, section)] : undefined;
    if (typeof v === "boolean") return v;
    return typeof fallback === "boolean" ? fallback : section === "teams";
  }

  function collectPlated(helpers) {
    var today = helpers.todayISO;
    var out = [];
    (helpers.sections || []).forEach(function (sec) {
      var date = helpers.attr(sec, "data-date") || "";
      if (today && date && date < today) return;
      helpers.qsa(sec, ".event-card").forEach(function (card) {
        var group = helpers.txt(helpers.qs(card, ".card-group"));
        var mgr = helpers.txt(helpers.qs(card, ".badge-mgr"));
        var ic = helpers.txt(helpers.qs(card, ".badge-ic"));
        var foot = {};
        helpers.qsa(card, ".card-foot .foot-row").forEach(function (f) {
          var k = helpers.txt(helpers.qs(f, ".foot-key") || helpers.qs(f, ".foot-lab")).toUpperCase();
          var v = helpers.txt(helpers.qs(f, ".foot-val"));
          if (!k || k === "BILLING") return;
          foot[k] = foot[k] ? foot[k] + " · " + v : v;
        });
        var appsTime = "";
        var doors = "";
        var extras = [];
        var services = [];
        var diagrams = foot.DIAGRAM || "";
        helpers.qsa(card, ".svc-row").forEach(function (r) {
          var tag = helpers.txt(helpers.qs(r, ".svc-top .tag"));
          var menu = helpers.txt(helpers.qs(r, ".svc-menu"));
          var time = helpers.txt(helpers.qs(r, ".svc-time")).replace(/\s+/g, " ");
          var room = helpers.txt(helpers.qs(r, ".room-pill"));
          var pill = helpers.txt(helpers.qs(r, ".gtd-pill"));
          services.push({ tag: tag, time: time, room: room, pill: pill, menu: menu });
          if (/reception|passed|hors/i.test(tag) || /tray-passed|hors\s*d/i.test(menu)) {
            if (!appsTime) appsTime = time;
            extras.push(tag + ": " + menu);
          }
          if (/doors?|room ready|open doors/i.test(tag) || /doors?\s*open/i.test(menu)) {
            if (!doors) doors = time || menu;
            extras.push(tag + ": " + menu);
          }
          if (/hosted bar|cash bar|wine/i.test(tag) || /hosted.*bar|wine is client/i.test(menu)) {
            extras.push(tag + ": " + menu);
          }
        });
        helpers.qsa(card, ".svc-row").forEach(function (r) {
          var tag = helpers.txt(helpers.qs(r, ".svc-top .tag"));
          var menuEl = helpers.qs(r, ".svc-menu");
          var menu = helpers.txt(menuEl);
          if (!isPlated(tag, menu)) return;
          var room = helpers.txt(helpers.qs(r, ".room-pill"));
          var pill = helpers.txt(helpers.qs(r, ".gtd-pill"));
          var time = helpers.txt(helpers.qs(r, ".svc-time")).replace(/\s+/g, " ");
          var diagramLinks = collectDiagramLinks(card, helpers);
          out.push(buildPreShift({
            group: group,
            date: date,
            room: room || (foot.ROOM || "").split(/[·\n]/)[0],
            time: time,
            mgr: mgr,
            contact: foot.CONTACT || ic || "",
            tag: tag,
            menu: menu,
            counts: parseCounts(pill),
            countPill: pill,
            foot: foot,
            extras: extras.join(" · "),
            services: services,
            diagrams: diagrams,
            diagramLinks: diagramLinks,
            appsTime: appsTime,
            doors: doors
          }));
        });
      });
    });
    return out;
  }

  return {
    clean: clean,
    stripPrices: stripPrices,
    firstName: firstName,
    isPlated: isPlated,
    parseCounts: parseCounts,
    publicText: publicText,
    extractFlags: extractFlags,
    buildPreShift: buildPreShift,
    CORKBOARD_SCRIPT: CORKBOARD_SCRIPT,
    FLOOR_LINE: FLOOR_LINE,
    CLOSING_SIDEWORK_LINE: CLOSING_SIDEWORK_LINE,
    ensureClosingSideworkEdits: ensureClosingSideworkEdits,
    ALLERGY_CAPTAIN_DROP: ALLERGY_CAPTAIN_DROP,
    corkboardPacketStep: corkboardPacketStep,
    serviceCueFromEO: serviceCueFromEO,
    wineChillFromEO: wineChillFromEO,
    CUE_QUESTION: CUE_QUESTION,
    collectPlated: collectPlated,
    foldId: foldId,
    foldOpen: foldOpen,
    OPENING_DUTIES: OPENING_DUTIES,
    CLOSING_DUTIES: CLOSING_DUTIES,
    RETIRED_DUTIES: RETIRED_DUTIES,
    dutyAssignerReset: dutyAssignerReset,
    dutyAssignerState: dutyAssignerState,
    dutyUnassigned: dutyUnassigned,
    dutyAssign: dutyAssign,
    dutyUnassign: dutyUnassign,
    dutyAddTeam: dutyAddTeam,
    dutyRenameTeam: dutyRenameTeam,
    dutyRemoveTeam: dutyRemoveTeam,
    dutyAssignerText: dutyAssignerText,
    migrateDutyText: migrateDutyText,
    migrateDutyList: migrateDutyList,
    migratePacketTeams: migratePacketTeams,
    pruneTeamDone: pruneTeamDone,
    teamHasDuty: teamHasDuty,
    teamDutyDone: teamDutyDone,
    addTeamDuty: addTeamDuty,
    removeTeamDuty: removeTeamDuty,
    toggleTeamDone: toggleTeamDone,
    normalizeRemovedDuties: normalizeRemovedDuties,
    recordRemovedDuty: recordRemovedDuty,
    restoreRemovedDuty: restoreRemovedDuty,
    chartRemovalEntry: chartRemovalEntry,
    pruneRemovedTeams: pruneRemovedTeams,
    restoreChartDuty: restoreChartDuty,
    repairBuiltinDuties: repairBuiltinDuties,
    restoreAllDuties: restoreAllDuties,
    extraOpeningFromTeams: extraOpeningFromTeams,
    ensureFloorEdits: ensureFloorEdits,
    splitDuties: splitDuties,
    defaultTeams: defaultTeams,
    clearBuiltinDuties: clearBuiltinDuties,
    headcount: headcount,
    defaultTeamCount: defaultTeamCount,
    parseSeatsPerTable: parseSeatsPerTable,
    teamLoads: teamLoads,
    packetKey: packetKey,
    parseTableCount: parseTableCount,
    breakdownHotboxLocation: breakdownHotboxLocation,
    diagramImageCandidates: diagramImageCandidates,
    pickDiagram: pickDiagram,
    buildServerPacket: buildServerPacket,
    mergePacket: mergePacket,
    normalizeRemovedSteps: normalizeRemovedSteps,
    removeStep: removeStep,
    restoreStep: restoreStep,
    timelineEdited: timelineEdited,
    normalizeSectionBox: normalizeSectionBox,
    sectionBoxFromDrag: sectionBoxFromDrag,
    normalizeSections: normalizeSections,
    hitSection: hitSection,
    normalizeTablePins: normalizeTablePins,
    nextTableNumber: nextTableNumber,
    pinsInBox: pinsInBox
  };
});
