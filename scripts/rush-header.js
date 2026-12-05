// Rundown rush header helpers: what a room card shows at a glance, and which change lines
// fold into "What changed". Works in the browser (window.BBRush) and in Node tests.
//
// Rule that matters most: nothing that still needs attention is ever hidden.
// A change line folds only when it is listed in data-upd-applied (confirmed as applied)
// AND it carries no open-question wording. Everything else stays visible.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BBRush = factory();
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  // Wording that means somebody still has to check something. Used to keep a line visible
  // (never to hide one), and to pull open questions out of the event order note.
  var OPEN_RX = /\b(?:tentative|unconfirmed|tbd|pending|to be decided|to confirm|confirm|not (?:yet )?confirmed|not confirmed yet|ask the contact|keep an eye|still to|needs? to be (?:checked|decided)|waiting (?:on|for))\b|\?/i;

  function clean(s) {
    return String(s == null ? "" : s).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  }

  function clock(min) {
    var h = Math.floor(min / 60) % 24, m = min % 60;
    return (h % 12 || 12) + (m ? ":" + String(m).padStart(2, "0") : "") + (h >= 12 ? "p" : "a");
  }

  // "2026-11-30|Lisa|What changed" entries joined with ";;"
  function parseEntries(str) {
    var out = [];
    String(str || "").split(";;").forEach(function (u) {
      var raw = u.trim();
      var p = raw.split("|");
      if (p.length < 3) return;
      out.push({ raw: raw, date: p[0].trim(), who: p[1].trim(), text: p.slice(2).join("|").trim() });
    });
    return out;
  }

  // Applied = confirmed in data-upd-applied (exact entry text) and not worded as an open question.
  function splitUpdates(upd, appliedAttr) {
    var ok = {};
    String(appliedAttr || "").split(";;").forEach(function (s) { s = s.trim(); if (s) ok[s] = 1; });
    var applied = [], open = [];
    parseEntries(upd).forEach(function (e) {
      if (ok[e.raw] && !OPEN_RX.test(e.text)) applied.push(e); else open.push(e);
    });
    return { applied: applied, open: open };
  }

  // Words that identify what a line is about (4+ letters, minus filler).
  var FILLER = { tentative: 1, revised: 1, diagram: 1, shows: 1, there: 1, with: 1, that: 1, this: 1, from: 1, have: 1 };
  function words(s) {
    var out = {};
    clean(s).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(" ").forEach(function (w) {
      if (w.length >= 4 && !FILLER[w]) out[w] = 1;
    });
    return out;
  }
  // A note line repeats a change line only when they share most of their key words (strict: when in doubt, show both).
  function sameTopic(a, b) {
    var wa = words(a), wb = words(b), na = Object.keys(wa), nb = Object.keys(wb);
    if (!na.length || !nb.length) return false;
    var shared = na.filter(function (w) { return wb[w]; }).length;
    return shared / (na.length + nb.length - shared) >= 0.6;
  }

  // Open questions on the card face: explicit data-open lines, plus any event order note line
  // that is worded as an open question. A TENTATIVE note line is skipped only when a change line already
  // on the card says the same thing (same key words), and never when it also carries its own ask.
  // Any open wording besides TENTATIVE itself (a confirm, a pending, a question mark) is its own ask.
  function hasOwnAsk(line) { return OPEN_RX.test(line.replace(/tentative/ig, "")); }
  function openQuestions(explicit, noteText, openUpdates) {
    var out = [];
    String(explicit || "").split(";;").forEach(function (s) { s = clean(s); if (s) out.push(s); });
    String(noteText || "").split(/\s+\/\s+|<br\s*\/?>/i).forEach(function (line) {
      line = clean(line.replace(/<[^>]+>/g, ""));
      if (!line || !OPEN_RX.test(line)) return;
      if (/^no beo yet/i.test(line)) return;   // a booking status the group header already shows as its own chip
      if (/^tentative/i.test(line) && !hasOwnAsk(line) &&
          (openUpdates || []).some(function (e) { return sameTopic(line, e.text); })) return;
      if (out.indexOf(line) < 0) out.push(line);
    });
    return out;
  }

  function isDry(item) { return /no f&b/i.test(clean(item && item.tag)); }

  // One header chip per service: when, what it is, and a kind for color.
  function serviceChip(item) {
    var tag = clean(item.tag), menu = clean(item.menu);
    var label = tag.replace(/\s+[—–-]\s+/g, " · ");
    var am = /^Coffee Break · ((?:AM|PM) Break)$/i.exec(label);
    if (am) label = am[1];
    else if (/^Coffee Break · /i.test(label)) label = label.replace(/^Coffee Break · /i, "");
    else if (/^Coffee Break$/i.test(label)) label = "Break";
    if (/buffet/i.test(menu) && !/buffet/i.test(label)) label += " · Buffet";
    var kind = "meal";
    if (/\bbar\b/i.test(label)) kind = "bar";
    else if (/buffet/i.test(label)) kind = "buffet";
    else if (/beverage/i.test(label)) kind = "bev";
    else if (/break(?!fast)|snack/i.test(label)) kind = "break";
    var start = item.time && item.time.start != null ? item.time.start : null;
    return { label: label, kind: kind, start: start, end: item.time && item.time.end != null ? item.time.end : null };
  }

  // Where a row-level change sits, e.g. "Lunch · Buffet 12p" or "Set Up 3p" (used in the change lines).
  function whereLabel(item) {
    var name = clean(item.tag).replace(/\s*[—–-]\s*No F&B$/i, "").replace(/\s+[—–-]\s+/g, " · ");
    var start = item.time && item.time.start != null ? " " + clock(item.time.start) : "";
    return name + start;
  }

  // Same start and same lead word ("Dinner · Salad Station", "Dinner · Carving Station") read as one chip.
  function mergeChips(chips) {
    var out = [];
    chips.forEach(function (c) {
      var parts = c.label.split(" · ");
      var prev = out[out.length - 1];
      if (prev && parts.length > 1 && prev.lead === parts[0] && prev.start === c.start && c.start != null) {
        prev.rest.push(parts.slice(1).join(" · "));
        prev.label = prev.lead + " · " + prev.rest.join(", ");
        if (c.end != null && (prev.end == null || c.end > prev.end)) prev.end = c.end;
        return;
      }
      out.push({ label: c.label, kind: c.kind, start: c.start, end: c.end, lead: parts[0], rest: parts.length > 1 ? [parts.slice(1).join(" · ")] : [] });
    });
    return out.map(function (c) { return { label: c.label, kind: c.kind, start: c.start, end: c.end }; });
  }

  // Sort one room block's change lines. Confirmed ones fold; the rest stay visible. A change on a "No F&B" row
  // that the card does not list (because the room has food) shows at the top instead of vanishing.
  function sortUpdates(ev, shown) {
    var folded = [], topOpen = [], rowOpen = new Map(), openEntries = [];
    var card = ev.upd && ev.firstRoom ? splitUpdates(ev.upd, ev.updOk) : { applied: [], open: [] };
    card.applied.forEach(function (e) { folded.push({ e: e, where: "" }); });
    card.open.forEach(function (e) { topOpen.push({ e: e, where: "" }); openEntries.push(e); });
    (ev.items || []).forEach(function (it) {
      if (!it.upd) return;
      var sp = splitUpdates(it.upd, it.updOk), where = whereLabel(it);
      sp.applied.forEach(function (e) { folded.push({ e: e, where: where }); });
      sp.open.forEach(function (e) {
        openEntries.push(e);
        if ((shown || []).indexOf(it) >= 0) {
          if (!rowOpen.has(it)) rowOpen.set(it, []);
          rowOpen.get(it).push({ e: e, where: "" });
        } else topOpen.push({ e: e, where: where });
      });
    });
    return { folded: folded, topOpen: topOpen, rowOpen: rowOpen, openEntries: openEntries, openChanges: openEntries.length };
  }

  // Of a card's rooms, the one that starts first holds the card note, event order details and open questions.
  function primaryRoomIndex(roomStarts) {
    var best = 0;
    (roomStarts || []).forEach(function (v, k) { if (v < roomStarts[best]) best = k; });
    return best;
  }

  // Header content for one room block: time span, service chips, or a dry marker.
  function rushSummary(items) {
    items = items || [];
    var fnb = items.filter(function (it) { return !isDry(it); });
    var basis = fnb.length ? fnb : items;
    var starts = basis.map(function (it) { return it.time && it.time.start; }).filter(function (v) { return v != null; });
    var ends = basis.map(function (it) { return it.time && it.time.end; }).filter(function (v) { return v != null; });
    var span = starts.length && ends.length ? { start: Math.min.apply(null, starts), end: Math.max.apply(null, ends) } : null;
    return {
      span: span,
      spanText: span ? clock(span.start) + "–" + clock(span.end) : "",
      dry: !fnb.length,
      chips: mergeChips(fnb.map(serviceChip).sort(function (a, b) {
        return (a.start == null ? 1e9 : a.start) - (b.start == null ? 1e9 : b.start);
      }))
    };
  }

  return {
    OPEN_RX: OPEN_RX,
    clock: clock,
    parseEntries: parseEntries,
    splitUpdates: splitUpdates,
    openQuestions: openQuestions,
    serviceChip: serviceChip,
    whereLabel: whereLabel,
    sortUpdates: sortUpdates,
    primaryRoomIndex: primaryRoomIndex,
    rushSummary: rushSummary
  };
});
