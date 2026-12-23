/* KnifeSaver demo: pure logic (no DOM). Works in browser (window.KS) and Node (require). */
(function (root) {
  'use strict';

  var DAY = 86400000;
  var SHARPEN_METHODS = ['whetstone', 'electric_sharpener', 'professional'];
  var CARE_METHODS = ['honing_rod', 'strop', 'other'];
  var STAGES = ['sent', 'received', 'sharpening', 'shipped_back', 'returned'];
  var STAGE_LABELS = { sent: 'Sent', received: 'Received', sharpening: 'Sharpening', shipped_back: 'Shipped back', returned: 'Returned' };

  var STEELS = {
    none: { label: 'Not specified', hrc: null },
    soft_stainless: { label: 'Soft stainless (about 56 HRC)', hrc: 56 },
    stainless: { label: 'Stainless, e.g. VG-10 (about 60 HRC)', hrc: 60 },
    carbon: { label: 'Carbon, e.g. White or Blue (about 62 HRC)', hrc: 62 },
    powder: { label: 'Powder steel, e.g. SG2 (about 63 HRC)', hrc: 63 }
  };
  var USAGE_BASE = { light: 120, medium: 75, heavy: 45 };

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  // ---------- dates (local calendar days as YYYY-MM-DD strings) ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0); }
  function addDays(iso, n) { var d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / DAY); } // b - a
  function weekKey(iso) { // Monday-start week, keyed by that Monday
    var d = parseISO(iso); var dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return toISO(d);
  }

  // ---------- sharpening interval ----------
  function hrcFactor(hrc) {
    if (hrc == null || isNaN(hrc)) return 1;
    if (hrc < 58) return 0.8;
    if (hrc < 61) return 1;
    if (hrc < 64) return 1.15;
    return 1.3;
  }
  function knifeHRC(k) {
    if (k.customHRC != null && k.customHRC !== '' && !isNaN(+k.customHRC)) return +k.customHRC;
    var s = STEELS[k.steel || 'none']; return s ? s.hrc : null;
  }
  function intervalDays(k) {
    var base = USAGE_BASE[k.usage] || USAGE_BASE.medium;
    var adj = clamp(k.intervalAdjust || 1, 0.6, 1.4);
    return clamp(Math.round(base * hrcFactor(knifeHRC(k)) * adj), 30, 180);
  }
  function sharpeningLogs(logs, knifeId) {
    return logs.filter(function (l) { return l.knifeId === knifeId && SHARPEN_METHODS.indexOf(l.method) >= 0; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }
  function lastSharpened(logs, knifeId) {
    var l = sharpeningLogs(logs, knifeId); return l.length ? l[l.length - 1].date : null;
  }
  function dueDate(k, logs) {
    var last = lastSharpened(logs, k.id);
    var start = last || k.createdAt;
    return addDays(start, intervalDays(k));
  }
  function dueStatus(k, logs, today) {
    var due = dueDate(k, logs); var d = daysBetween(today, due);
    if (d < 0) return { key: 'overdue', days: d, due: due, label: 'Overdue by ' + (-d) + (d === -1 ? ' day' : ' days') };
    if (d === 0) return { key: 'today', days: 0, due: due, label: 'Due today' };
    if (d <= 14) return { key: 'soon', days: d, due: due, label: 'Due in ' + d + (d === 1 ? ' day' : ' days') };
    return { key: 'ok', days: d, due: due, label: 'Due in ' + d + ' days' };
  }
  function applySharpnessTest(k, result) {
    var f = result === 'sharp' ? 1.15 : result === 'dull' ? 0.8 : 1;
    return clamp((k.intervalAdjust || 1) * f, 0.6, 1.4);
  }

  // ---------- XP ----------
  var XP = { addKnife: 10, sharpen: 50, onTime: 25, hone: 5, test: 5, weekBonus: 10 };

  function inOnTimeWindow(logDate, due) {
    var d = daysBetween(due, logDate); // positive = after due
    return d >= -7 && d <= 14;
  }
  // Symmetric: an earlier OR later event inside the window blocks a new award, so backdating can't dodge the cap.
  function recentXp(events, knifeId, kind, atDate, withinDays) {
    return events.some(function (e) {
      if (e.knifeId !== knifeId || e.kind !== kind) return false;
      return Math.abs(daysBetween(e.date, atDate)) < withinDays;
    });
  }
  var XP_BACKDATE_DAYS = 30; // logs older than this are recorded but earn no XP
  function xpEligible(date, today) {
    if (!today) return true;
    var d = daysBetween(date, today);
    return d >= 0 && d <= XP_BACKDATE_DAYS;
  }
  // Returns the XP events to add for a new log. state.logs must NOT yet contain `log`.
  function xpForSharpening(state, knife, log, today) {
    var out = []; var iv = intervalDays(knife);
    if (!xpEligible(log.date, today)) return out;
    if (SHARPEN_METHODS.indexOf(log.method) >= 0) {
      if (!recentXp(state.xpEvents, knife.id, 'sharpen', log.date, iv)) {
        out.push({ kind: 'sharpen', xp: XP.sharpen, knifeId: knife.id, date: log.date, method: log.method, note: 'Sharpening' });
        if (inOnTimeWindow(log.date, dueDate(knife, state.logs))) {
          out.push({ kind: 'ontime', xp: XP.onTime, knifeId: knife.id, date: log.date, note: 'On-time bonus' });
        }
      }
    } else if (!recentXp(state.xpEvents, knife.id, 'hone', log.date, 7)) {
      out.push({ kind: 'hone', xp: XP.hone, knifeId: knife.id, date: log.date, note: 'Honing/stropping' });
    }
    return out;
  }
  function xpForTest(state, knife, date) {
    if (recentXp(state.xpEvents, knife.id, 'test', date, 14)) return [];
    return [{ kind: 'test', xp: XP.test, knifeId: knife.id, date: date, note: 'How-sharp test' }];
  }
  function knifeKey(k) { return String(k.name || '').trim().toLowerCase() + '|' + k.type; }
  // +10 once per distinct name+type, so deleting and re-adding a knife earns nothing more.
  function xpForNewKnife(knife, events) {
    var key = knifeKey(knife);
    if ((events || []).some(function (e) { return e.kind === 'add' && e.key === key; })) return [];
    return [{ kind: 'add', xp: XP.addKnife, knifeId: knife.id, key: key, date: knife.createdAt, note: 'Added a knife' }];
  }
  // Deleting a log takes back the XP that log earned. Returns the removed events (for undo).
  function removeLogXp(state, logId) {
    var gone = state.xpEvents.filter(function (e) { return e.logId === logId; });
    state.xpEvents = state.xpEvents.filter(function (e) { return e.logId !== logId; });
    return gone;
  }

  function totalXp(events) { return events.reduce(function (s, e) { return s + e.xp; }, 0); }
  function levelInfo(xp) {
    var L = 1, rest = xp;
    while (rest >= 100 * L) { rest -= 100 * L; L++; }
    return { level: L, into: rest, need: 100 * L, title: titleFor(L) };
  }
  function titleFor(L) { return L >= 10 ? 'Master' : L >= 6 ? 'Journeyman' : L >= 3 ? 'Apprentice' : 'Deshi'; }

  // ---------- weekly care streak (no hard reset) ----------
  function careDates(state) {
    var d = state.logs.map(function (l) { return l.date; });
    state.xpEvents.forEach(function (e) { if (e.kind === 'test') d.push(e.date); });
    (state.tests || []).forEach(function (t) { d.push(t.date); });
    return d;
  }
  // Counts active weeks going back from this week; a single empty week is forgiven,
  // two empty weeks in a row end the run. An empty current week never breaks it.
  function careStreak(state, today) {
    var active = {}; careDates(state).forEach(function (d) { active[weekKey(d)] = true; });
    var wk = weekKey(today), count = 0, gap = 0, first = true;
    for (var i = 0; i < 260; i++) {
      if (active[wk]) { count++; gap = 0; }
      else if (!first) { gap++; if (gap >= 2) break; }
      first = false;
      wk = addDays(wk, -7);
    }
    return count;
  }
  function weekBonusDue(state, date, today) { // +10 XP the first time a week gets care and the streak is 2+
    if (today && daysBetween(date, today) > 7) return []; // no bonuses for backfilled weeks
    var wk = weekKey(date);
    if (state.xpEvents.some(function (e) { return e.kind === 'week' && e.week === wk; })) return [];
    var tmp = { logs: state.logs, xpEvents: state.xpEvents, tests: state.tests };
    if (careStreak(tmp, date) < 2) return [];
    return [{ kind: 'week', xp: XP.weekBonus, week: wk, date: date, note: 'Weekly care streak' }];
  }

  // ---------- achievements (names, descriptions, icons and XP rewards mirror the original app) ----------
  // Counted from XP-earning events, not raw logs, so backdated or capped logs cannot farm them.
  function sharpenEvents(s) { return s.xpEvents.filter(function (e) { return e.kind === 'sharpen'; }); }
  function bestOnTimeRun(s) {
    var best = 0, run = 0;
    sharpenEvents(s).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (e) {
      var on = s.xpEvents.some(function (o) { return o.kind === 'ontime' && (e.logId ? o.logId === e.logId : (o.knifeId === e.knifeId && o.date === e.date)); });
      run = on ? run + 1 : 0; if (run > best) best = run;
    });
    return best;
  }
  function proCount(s) { return sharpenEvents(s).filter(function (e) { return e.method === 'professional'; }).length; }
  function profileComplete(k) { return !!(k.name && k.type && k.bladeLength && k.usage && k.bevel && k.handedness && k.steel && k.steel !== 'none' && k.notes); }
  var ACHIEVEMENTS = [
    { id: 'first_sharpen', name: 'First Cut', description: 'Log your first sharpening', icon: '\u2728', xp: 50, test: function (s) { return sharpenEvents(s).length >= 1; } },
    { id: 'streak_3', name: 'On a Roll', description: 'Sharpen 3 knives on time in a row', icon: '\uD83D\uDD25', xp: 100, test: function (s) { return bestOnTimeRun(s) >= 3; } },
    { id: 'streak_7', name: 'Hot Streak', description: 'Sharpen 7 knives on time in a row', icon: '\uD83D\uDD25\uD83D\uDD25', xp: 250, test: function (s) { return bestOnTimeRun(s) >= 7; } },
    { id: 'streak_30', name: 'Unstoppable', description: 'Maintain a 30-sharpening streak', icon: '\u26A1', xp: 1000, test: function (s) { return bestOnTimeRun(s) >= 30; } },
    { id: 'sharpener_5', name: 'Getting Sharp', description: 'Log 5 total sharpenings', icon: '\uD83D\uDDE1\uFE0F', xp: 100, test: function (s) { return sharpenEvents(s).length >= 5; } },
    { id: 'sharpener_10', name: 'Sharpening Apprentice', description: 'Log 10 total sharpenings', icon: '\uD83D\uDDE1\uFE0F', xp: 175, test: function (s) { return sharpenEvents(s).length >= 10; } },
    { id: 'sharpener_25', name: 'Sharp Mind', description: 'Log 25 total sharpenings', icon: '\u2694\uFE0F', xp: 300, test: function (s) { return sharpenEvents(s).length >= 25; } },
    { id: 'sharpener_50', name: 'Sharpening Journeyman', description: 'Log 50 total sharpenings', icon: '\u2694\uFE0F', xp: 500, test: function (s) { return sharpenEvents(s).length >= 50; } },
    { id: 'sharpener_100', name: 'Master Sharpener', description: 'Log 100 total sharpenings', icon: '\uD83C\uDFC6', xp: 1000, test: function (s) { return sharpenEvents(s).length >= 100; } },
    { id: 'collector_3', name: 'Knife Collector', description: 'Add 3 knives to your collection', icon: '\uD83D\uDD2A', xp: 75, test: function (s) { return s.knives.length >= 3; } },
    { id: 'collector_10', name: 'Arsenal', description: 'Add 10 knives to your collection', icon: '\uD83D\uDDE1\uFE0F\uD83D\uDD2A', xp: 200, test: function (s) { return s.knives.length >= 10; } },
    { id: 'diverse_methods', name: 'Technique Master', description: 'Use 3 different sharpening methods', icon: '\uD83C\uDFAF', xp: 150, test: function (s) { var m = {}; sharpenEvents(s).forEach(function (e) { if (e.method) m[e.method] = 1; }); return Object.keys(m).length >= 3; } },
    { id: 'complete_knife_profile', name: 'Perfect Profile', description: 'Complete all details for a knife', icon: '\uD83D\uDCCB', xp: 100, test: function (s) { return s.knives.some(profileComplete); } },
    { id: 'diverse_knife_collection', name: 'Knife Connoisseur', description: 'Add 5 different knife types to your collection', icon: '\uD83C\uDF74', xp: 150, test: function (s) { var t = {}; s.knives.forEach(function (k) { t[k.type] = 1; }); return Object.keys(t).length >= 5; } },
    { id: 'first_professional_sharpening', name: 'Pro Polish', description: 'Log your first professional sharpening', icon: '\uD83D\uDC8E', xp: 200, test: function (s) { return proCount(s) >= 1; } },
    { id: 'pro_sharpening_5', name: 'Trusted the Pros', description: 'Send your knives for professional sharpening 5 times', icon: '\uD83C\uDFC5', xp: 350, test: function (s) { return proCount(s) >= 5; } },
    { id: 'pro_sharpening_10', name: 'Connoisseur', description: 'Send your knives for professional sharpening 10 times', icon: '\uD83D\uDC51', xp: 750, test: function (s) { return proCount(s) >= 10; } }
  ];
  function achievements(state, today) {
    return ACHIEVEMENTS.map(function (a) { return { id: a.id, name: a.name, description: a.description, icon: a.icon, xp: a.xp, earned: !!a.test(state, today) }; });
  }
  // Achievements earned but not yet paid out; each pays its XP exactly once (tracked by id in xpEvents).
  function newAchievements(state, today) {
    var paid = {}; state.xpEvents.forEach(function (e) { if (e.kind === 'ach') paid[e.key] = 1; });
    return ACHIEVEMENTS.filter(function (a) { return !paid[a.id] && a.test(state, today); }).map(function (a) {
      return { kind: 'ach', key: a.id, xp: a.xp, date: today, note: 'Achievement: ' + a.name, name: a.name, icon: a.icon };
    });
  }

  // ---------- chef ranks (art and titles mirror the original; levels come in bands of 5) ----------
  var RANKS = [
    { min: 1, max: 5, title: 'Culinary Student', img: 'assets/ranks/rank-1.png' },
    { min: 6, max: 10, title: 'Dishwasher', img: 'assets/ranks/rank-2.png' },
    { min: 11, max: 15, title: 'Line Cook', img: 'assets/ranks/rank-3.png' },
    { min: 16, max: 20, title: 'Sous Chef', img: 'assets/ranks/rank-4.png' },
    { min: 21, max: 25, title: 'Executive Chef', img: 'assets/ranks/rank-5.png' },
    { min: 26, max: 30, title: 'Owner Chef', img: 'assets/ranks/rank-6.png' }
  ];
  function rankFor(level) { return RANKS.filter(function (r) { return level >= r.min && level <= r.max; })[0] || (level > 30 ? RANKS[5] : RANKS[0]); }
  // ---------- shipment timeline (manual; stub for a future order feed) ----------
  function setStage(k, stage, date) {
    var ship = (k.shipment || []).filter(function (e) { return e.stage !== stage; });
    ship.push({ stage: stage, date: date });
    ship.sort(function (a, b) { return STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage); });
    return ship;
  }
  function currentStage(k) {
    var ship = k.shipment || []; var best = null;
    ship.forEach(function (e) { if (!best || STAGES.indexOf(e.stage) > STAGES.indexOf(best.stage)) best = e; });
    return best ? best.stage : null;
  }

  // ---------- due window (placeholder estimate, not knife-care advice) ----------
  function dueWindow(k, logs) {
    var due = dueDate(k, logs);
    return { from: addDays(due, -7), due: due, to: addDays(due, 14) };
  }

  // ---------- calendar reminders (.ics, all-day event on the due date with an alarm) ----------
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function icsDate(iso) { return iso.replace(/-/g, ''); }
  function exportICS(state, leadDays, nowStamp) {
    var stamp = nowStamp || '20260101T000000Z';
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KnifeSaver demo//EN', 'CALSCALE:GREGORIAN'];
    state.knives.forEach(function (k) {
      var due = dueDate(k, state.logs);
      lines.push('BEGIN:VEVENT', 'UID:' + k.id + '-' + due + '@knifesaver-demo', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + icsDate(due), 'DTEND;VALUE=DATE:' + icsDate(addDays(due, 1)),
        'SUMMARY:' + icsEscape('Sharpening due: ' + k.name),
        'DESCRIPTION:' + icsEscape('Estimated from placeholder intervals, not knife-care advice. Best window ' + addDays(due, -7) + ' to ' + addDays(due, 14) + '.'),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape('Sharpening due soon: ' + k.name), 'TRIGGER:-P' + (leadDays || 7) + 'D', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  // ---------- backup (JSON) ----------
  var SCHEMA_VERSION = 1;
  function validateBackup(obj) {
    if (!obj || typeof obj !== 'object') return 'Not a KnifeSaver backup.';
    if (!Array.isArray(obj.knives) || !Array.isArray(obj.logs) || !Array.isArray(obj.xpEvents)) return 'Backup is missing knives, logs or XP data.';
    if (obj.schemaVersion != null && obj.schemaVersion > SCHEMA_VERSION) return 'Backup is from a newer version of this app.';
    var bad = obj.knives.some(function (k) { return !k || typeof k.id !== 'string' || typeof k.name !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k.createdAt || ''); }) ||
      obj.logs.some(function (l) { return !l || typeof l.knifeId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(l.date || ''); });
    return bad ? 'Backup has malformed knives or logs.' : null;
  }

  // ---------- CSV ----------
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formulas
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) { return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'); }
  function exportCSV(state, today) {
    var rows = [['Section', 'Knife', 'Type', 'Blade length (mm)', 'Usage', 'Bevel', 'Handedness', 'Steel', 'HRC', 'Date', 'Method', 'Due date', 'Notes']];
    var byId = {};
    state.knives.forEach(function (k) {
      byId[k.id] = k;
      rows.push(['knife', k.name, k.type, k.bladeLength, k.usage, k.bevel, k.handedness, k.steel === 'none' ? '' : k.steel,
        knifeHRC(k) == null ? '' : knifeHRC(k), k.createdAt, '', dueDate(k, state.logs), k.notes || '']);
    });
    state.logs.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (l) {
      var k = byId[l.knifeId] || { name: '(deleted)' };
      rows.push(['sharpening', k.name, '', '', '', '', '', '', '', l.date, l.method, '', l.notes || '']);
    });
    return toCSV(rows);
  }

  // ---------- contrast (used by tests) ----------
  function lum(hex) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  var api = {
    DAY: DAY, SHARPEN_METHODS: SHARPEN_METHODS, CARE_METHODS: CARE_METHODS, STAGES: STAGES, STAGE_LABELS: STAGE_LABELS,
    STEELS: STEELS, USAGE_BASE: USAGE_BASE, XP: XP, ACHIEVEMENTS: ACHIEVEMENTS,
    toISO: toISO, parseISO: parseISO, addDays: addDays, daysBetween: daysBetween, weekKey: weekKey,
    intervalDays: intervalDays, knifeHRC: knifeHRC, lastSharpened: lastSharpened, sharpeningLogs: sharpeningLogs,
    dueDate: dueDate, dueStatus: dueStatus, applySharpnessTest: applySharpnessTest,
    inOnTimeWindow: inOnTimeWindow, xpForSharpening: xpForSharpening, xpForTest: xpForTest, xpForNewKnife: xpForNewKnife,
    totalXp: totalXp, levelInfo: levelInfo, titleFor: titleFor, careStreak: careStreak, weekBonusDue: weekBonusDue,
    achievements: achievements, newAchievements: newAchievements, RANKS: RANKS, rankFor: rankFor, setStage: setStage, currentStage: currentStage,
    csvCell: csvCell, toCSV: toCSV, exportCSV: exportCSV, contrast: contrast,
    xpEligible: xpEligible, XP_BACKDATE_DAYS: XP_BACKDATE_DAYS, knifeKey: knifeKey, removeLogXp: removeLogXp,
    dueWindow: dueWindow, exportICS: exportICS, validateBackup: validateBackup, SCHEMA_VERSION: SCHEMA_VERSION
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KS = api;
})(typeof window !== 'undefined' ? window : globalThis);

