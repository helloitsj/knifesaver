/* KnifeSaver demo UI. Local only: data lives in this browser's localStorage. */
(function () {
  'use strict';
  var K = window.KS;
  var KEY = 'knifesaver-demo-v1';
  var app = document.getElementById('app');
  var live = document.getElementById('live');

  var TYPES = ['gyuto', 'santoku', 'nakiri', 'petty', 'bunka', 'sujihiki', 'honesuki', 'deba', 'yanagiba', 'usuba', 'kiritsuke', 'paring', 'takobiki', 'utility', 'bread', 'other'];
  var METHOD_LABELS = { whetstone: 'Whetstone', electric_sharpener: 'Electric sharpener', professional: 'Pro service / sent out', honing_rod: 'Honing rod', strop: 'Strop', other: 'Other care' };
  var USAGE_LABELS = { light: 'Light (home cook)', medium: 'Medium (a few times a week)', heavy: 'Heavy (daily, pro kitchen)' };
  var PLACEHOLDER = 'Placeholder estimate, not knife-care advice.';
  var corruptNotice = false;

  // ---------- state ----------
  function fresh() {
    return { schemaVersion: K.SCHEMA_VERSION, knives: [], logs: [], xpEvents: [], tests: [], orders: [],
      settings: { mode: 'quest', email: false, push: false, leadDays: 7, lastMethod: 'whetstone', lastBackup: null } };
  }
  function normalize(s) {
    var f = fresh(); for (var k in f) if (!(k in s)) s[k] = f[k];
    for (var k2 in f.settings) if (!(k2 in s.settings)) s.settings[k2] = f.settings[k2];
    s.schemaVersion = K.SCHEMA_VERSION; return s;
  }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return fresh(); }
    if (!raw) return fresh();
    try {
      var s = JSON.parse(raw);
      if (!K.validateBackup(s)) return normalize(s);
    } catch (e) { /* fall through to backup */ }
    // Unreadable or malformed: keep the original blob so nothing is lost, then start clean.
    try { localStorage.setItem(KEY + '-corrupt-' + Date.now(), raw); } catch (e) { /* storage full */ }
    corruptNotice = true;
    return fresh();
  }
  var state = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Could not save: browser storage is full or blocked. Export a backup.'); } }
  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () {}); }
  function today() { return K.toISO(new Date()); }
  function uid() { return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function byId(id) { return state.knives.filter(function (k) { return k.id === id; })[0]; }
  function quest() { return state.settings.mode === 'quest'; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  var toastTimer;
  function toast(msg, action) {
    live.textContent = '';
    setTimeout(function () { live.textContent = msg; }, 50); // re-announce even if the text repeats
    var t = document.querySelector('.toast'); if (t) t.remove();
    t = document.createElement('div'); t.className = 'toast';
    var span = document.createElement('span'); span.textContent = msg; span.setAttribute('aria-hidden', 'true'); t.appendChild(span);
    var ms = 6000;
    if (action) {
      var b = document.createElement('button'); b.textContent = action.label; b.className = 'primary';
      b.onclick = function () { t.remove(); action.run(); }; t.appendChild(b); ms = 8000;
    }
    t.onmouseenter = t.onfocusin = function () { clearTimeout(toastTimer); };
    document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.remove(); }, ms);
  }

  function award(events, extra) {
    var total = 0;
    events.forEach(function (e) { if (extra) for (var k in extra) e[k] = extra[k]; state.xpEvents.push(e); total += e.xp; });
    return total;
  }
  function xpMsg(base, xp) { return quest() && xp > 0 ? base + ' +' + xp + ' XP.' : base; }

  // One place that logs care: used by the form, the one-tap button and undo.
  function logCare(knife, method, date, notes) {
    var log = { id: uid(), knifeId: knife.id, method: method, date: date, notes: notes || '' };
    var xp = award(K.xpForSharpening(state, knife, log, today()), { logId: log.id });
    state.logs.push(log);
    xp += award(K.weekBonusDue(state, date, today()), { logId: log.id });
    state.settings.lastMethod = method;
    save();
    return { log: log, xp: xp };
  }
  function undoLog(log, events, rerender) {
    state.logs = state.logs.filter(function (l) { return l.id !== log.id; });
    K.removeLogXp(state, log.id); save(); toast('Undone.'); rerender();
  }
  function sharpenToday(id) {
    var k = byId(id); if (!k) return;
    var m = K.SHARPEN_METHODS.indexOf(state.settings.lastMethod) >= 0 ? state.settings.lastMethod : 'whetstone';
    var r = logCare(k, m, today());
    toast(xpMsg(k.name + ' sharpened today (' + METHOD_LABELS[m] + ').', r.xp), { label: 'Undo', run: function () { undoLog(r.log, null, route); } });
    route();
  }

  // ---------- views ----------
  function tabs(name) {
    document.querySelectorAll('nav.tabs a').forEach(function (a) {
      if (a.getAttribute('data-tab') === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function levelCard() {
    var xp = K.totalXp(state.xpEvents), li = K.levelInfo(xp), streak = K.careStreak(state, today());
    return '<section class="card" aria-label="Your progress"><div class="row between"><div><div class="muted small">Craft rank</div><div class="stat">' + li.title + ' <span class="muted small">Level ' + li.level + '</span></div></div>' +
      '<div style="text-align:right"><div class="muted small">Care streak</div><div class="stat">' + streak + ' <span class="muted small">' + (streak === 1 ? 'week' : 'weeks') + '</span></div></div></div>' +
      '<div class="small muted" style="margin:10px 0 4px">' + li.into + ' / ' + li.need + ' XP to level ' + (li.level + 1) + '</div>' +
      '<div class="bar" role="progressbar" aria-label="XP to next level" aria-valuemin="0" aria-valuemax="' + li.need + '" aria-valuenow="' + li.into + '"><i style="width:' + Math.round(li.into / li.need * 100) + '%"></i></div>' +
      '<p class="small muted" style="margin:8px 0 0">XP values are placeholders for this demo.</p></section>';
  }
  function pageHead(eyebrow, title, sub, pill) {
    return '<header class="page-head"><p class="eyebrow">' + esc(eyebrow) + '</p><h1>' + esc(title) + '</h1>' + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + (pill ? '<span class="pill demo-pill">Local demo</span>' : '') + '</header>';
  }
  var KNIFE_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 33 L34 9 Q41 8 42 11 Q40 24 20 36 Z" fill="#d4d4d4"/><path d="M6 33 L20 36 L14 41 Z" fill="#a3a3a3"/><rect x="31" y="3" width="14" height="6" rx="2" transform="rotate(35 38 6)" fill="#7f1d1d"/></svg>';
  // Condition bar as in the original: share of the interval still remaining -> new / worn / rusted.
  function condition(st, iv) {
    var pct = Math.max(0, Math.min(100, Math.round(st.days / iv * 100)));
    var key = pct > 66 ? 'new' : pct > 33 ? 'worn' : 'rusted';
    return { pct: pct, key: key, label: cap(key) };
  }
  function knifeCard(k) {
    var st = K.dueStatus(k, state.logs, today()), stage = K.currentStage(k), c = condition(st, K.intervalDays(k));
    return '<div class="card knife"><a class="knife-link" href="#/knife/' + k.id + '"><div class="knife-top"><div class="knife-pic">' + KNIFE_SVG + '</div>' +
      '<div style="flex:1;min-width:0"><h3 class="knife-name">' + esc(k.name) + '</h3><div class="muted small">' + esc(cap(k.type)) + ' · ' + esc(k.bladeLength || '?') + ' mm · ' + esc(k.usage) + ' use</div></div>' +
      '<span class="pill ' + st.key + '">' + esc(st.label) + '</span></div>' +
      '<div class="kv-label">Estimated next sharpening</div><div class="kv-val">' + esc(st.due) + (stage && stage !== 'returned' ? ' <span class="muted">· Shipment: ' + K.STAGE_LABELS[stage] + '</span>' : '') + '</div>' +
      '<div class="cond-head"><span>Edge condition</span><span class="' + c.key + '">' + c.label + '</span></div>' +
      '<div class="cond" role="img" aria-label="Edge condition ' + c.label + ', ' + c.pct + ' percent"><i class="' + c.key + '" style="width:' + c.pct + '%"></i></div></a>' +
      '<div class="row" style="margin-top:14px"><button data-act="today" data-id="' + k.id + '">Sharpened today</button></div></div>';
  }
  function backupNudge() {
    var lb = state.settings.lastBackup;
    if (!state.knives.length) return '';
    if (lb && K.daysBetween(lb, today()) < 30) return '';
    return '<div class="card stub small">Your data lives only in this browser. <a href="#/settings">Export a backup</a>' + (lb ? ' (last: ' + esc(lb) + ')' : ' (never done)') + '.</div>';
  }
  function viewHome() {
    tabs('home');
    var list = state.knives.slice().sort(function (a, b) { return K.dueStatus(a, state.logs, today()).days - K.dueStatus(b, state.logs, today()).days; });
    var due = list.filter(function (k) { return K.dueStatus(k, state.logs, today()).key !== 'ok'; });
    var h = '';
    if (corruptNotice) h += '<div class="card" role="alert" style="border-color:var(--bad)"><b>Saved data could not be read.</b> A copy of the unreadable data was kept in this browser (key starting <code>' + KEY + '-corrupt-</code>) so it can be recovered. Starting fresh.</div>';
    h += pageHead('Knife Saver', 'Your Knives', list.length ? list.length + (list.length === 1 ? ' knife tracked' : ' knives tracked') : 'Start your collection', true) + (quest() ? levelCard() : '');
    if (due.length) h += '<section class="card" aria-label="Needs attention"><h2>Needs attention</h2><ul class="plain">' + due.map(function (k) {
      var st = K.dueStatus(k, state.logs, today());
      return '<li class="row between"><a href="#/knife/' + k.id + '">' + esc(k.name) + '</a><span class="pill ' + st.key + '">' + esc(st.label) + '</span><button data-act="today" data-id="' + k.id + '" aria-label="Log ' + esc(k.name) + ' sharpened today">Sharpened today</button></li>';
    }).join('') + '</ul></section>';
    h += backupNudge();
    if (!list.length) h += '<div class="card empty"><div class="kanji" aria-hidden="true">刃</div><h2>No knives yet</h2><p class="muted small">Add your first knife to start tracking its sharpening schedule.</p><a class="btn primary" href="#/add">Add a knife</a><p><button id="seed" class="ghost">Load 3 sample knives</button></p></div>';
    else h += '<div class="knives">' + list.map(knifeCard).join('') + '</div><p><a class="btn primary" href="#/add">Add a knife</a></p>';
    app.innerHTML = h;
    var seed = document.getElementById('seed'); if (seed) seed.onclick = seedDemo;
    app.onclick = function (e) { var b = e.target.closest('[data-act=today]'); if (b) sharpenToday(b.getAttribute('data-id')); };
  }
  function field(id, label, html) { return '<div class="field"><label for="' + id + '">' + label + '</label>' + html + '</div>'; }
  function seg(name, label, opts, val) {
    return '<fieldset style="border:0;padding:0;margin:0 0 12px"><legend class="muted small" style="padding:0;margin-bottom:4px">' + label + '</legend><div class="seg">' +
      opts.map(function (o) { return '<label><input type="radio" name="' + name + '" value="' + o[0] + '"' + (o[0] === val ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</div></fieldset>';
  }
  function viewForm(id) {
    tabs(id ? 'home' : 'add'); app.onclick = null;
    var k = id ? byId(id) : null; if (id && !k) return notFound();
    k = k || { name: '', type: 'gyuto', bladeLength: '', usage: 'medium', bevel: 'double', handedness: 'right', steel: 'none', customHRC: '', notes: '' };
    var types = TYPES.map(function (t) { return '<option value="' + t + '"' + (t === k.type ? ' selected' : '') + '>' + cap(t) + '</option>'; }).join('');
    var steels = Object.keys(K.STEELS).map(function (s) { return '<option value="' + s + '"' + (s === (k.steel || 'none') ? ' selected' : '') + '>' + K.STEELS[s].label + '</option>'; }).join('');
    app.innerHTML = pageHead('Knife Saver', id ? 'Edit Knife' : 'Add Knife', state.knives.length + (state.knives.length === 1 ? ' knife tracked' : ' knives tracked')) + '<form id="kform" novalidate>' +
      field('f-name', 'Name', '<input id="f-name" name="name" required maxlength="60" autocomplete="off" placeholder="e.g. My gyuto" value="' + esc(k.name) + '">') +
      '<div class="grid two">' + field('f-type', 'Type', '<select id="f-type" name="type">' + types + '</select>') +
      field('f-len', 'Blade length (mm)', '<input id="f-len" name="bladeLength" type="number" inputmode="numeric" min="20" max="500" value="' + esc(k.bladeLength) + '">') + '</div>' +
      seg('usage', 'Usage', [['light', USAGE_LABELS.light], ['medium', USAGE_LABELS.medium], ['heavy', USAGE_LABELS.heavy]], k.usage) +
      seg('bevel', 'Bevel', [['double', 'Double'], ['single', 'Single']], k.bevel) +
      seg('handedness', 'Handedness (matters most for single-bevel knives)', [['right', 'Right'], ['left', 'Left'], ['ambi', 'Ambidextrous']], k.handedness) +
      '<div class="grid two">' + field('f-steel', 'Steel (optional)', '<select id="f-steel" name="steel">' + steels + '</select>') +
      field('f-hrc', 'Custom HRC (optional)', '<input id="f-hrc" name="customHRC" type="number" inputmode="decimal" min="40" max="70" step="0.5" value="' + esc(k.customHRC) + '">') + '</div>' +
      '<p class="small muted">Steel and usage set the estimated sharpening interval. ' + PLACEHOLDER + '</p>' +
      field('f-notes', 'Notes', '<textarea id="f-notes" name="notes" maxlength="500">' + esc(k.notes) + '</textarea>') +
      '<p id="ferr" class="small" style="color:var(--bad)" role="alert"></p>' +
      '<div class="row"><button class="primary" type="submit">Save knife</button><a class="btn ghost" href="' + (id ? '#/knife/' + id : '#/') + '">Cancel</a></div></form>';
    document.getElementById('kform').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, v = function (n) { return f.elements[n].value; };
      if (!v('name').trim()) { document.getElementById('ferr').textContent = 'Please give the knife a name.'; f.elements.name.focus(); return; }
      var data = { name: v('name').trim(), type: v('type'), bladeLength: v('bladeLength'), usage: f.usage.value, bevel: f.bevel.value, handedness: f.handedness.value, steel: v('steel'), customHRC: v('customHRC'), notes: v('notes').trim() };
      if (id) { Object.assign(k, data); save(); toast('Knife updated.'); location.hash = '#/knife/' + id; }
      else {
        var nk = Object.assign({ id: uid(), createdAt: today(), intervalAdjust: 1, shipment: [] }, data);
        state.knives.push(nk); var xp = award(K.xpForNewKnife(nk, state.xpEvents)); save();
        toast(xpMsg('Knife added.', xp)); location.hash = '#/knife/' + nk.id;
      }
    };
    app.focus();
  }
  function notFound() { app.innerHTML = '<div class="card empty"><h2>Not found</h2><a class="btn" href="#/">Back to knives</a></div>'; }

  function viewKnife(id) {
    tabs('home');
    var k = byId(id); if (!k) return notFound();
    var st = K.dueStatus(k, state.logs, today()), iv = K.intervalDays(k), hrc = K.knifeHRC(k), win = K.dueWindow(k, state.logs);
    var logs = state.logs.filter(function (l) { return l.knifeId === id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    var methodOpts = Object.keys(METHOD_LABELS).map(function (m) { return '<option value="' + m + '"' + (m === state.settings.lastMethod ? ' selected' : '') + '>' + METHOD_LABELS[m] + '</option>'; }).join('');
    var ship = k.shipment || [];
    var tl = K.STAGES.map(function (s) {
      var e = ship.filter(function (x) { return x.stage === s; })[0];
      return '<li class="' + (e ? 'done' : '') + '"><span class="dot" aria-hidden="true"></span><span class="grow"><b>' + K.STAGE_LABELS[s] + '</b><br>' +
        (e ? '<input type="date" class="stage-date" data-stage="' + s + '" value="' + esc(e.date) + '" max="' + today() + '" aria-label="Date for ' + K.STAGE_LABELS[s].toLowerCase() + '">' : '<span class="muted small">Not yet</span>') + '</span>' +
        (e ? '' : '<button data-act="stage" data-stage="' + s + '" aria-label="Mark ' + K.STAGE_LABELS[s].toLowerCase() + ' today">Mark today</button>') + '</li>';
    }).join('');
    var rem = state.settings.email || state.settings.push ? '<p class="small muted">Reminder preview: would go out ' + esc(K.addDays(st.due, -state.settings.leadDays)) + ' (not active in this demo).</p>' : '';
    app.innerHTML = '<p style="margin:0 0 8px"><a href="#/" style="color:var(--muted);text-decoration:none">&larr; Back</a></p>' +
      '<div class="row between" style="margin-bottom:4px"><div><p class="eyebrow">' + esc(cap(k.type)) + '</p><h1 style="font-size:1.875rem;letter-spacing:-.025em">' + esc(k.name) + '</h1></div><span class="pill ' + st.key + '">' + esc(st.label) + '</span></div>' +
      '<section class="card" aria-label="Log care"><h2>Log sharpening or care</h2><form id="lform" class="grid two" style="margin-top:12px">' +
      field('l-method', 'Method', '<select id="l-method" name="method">' + methodOpts + '</select>') +
      field('l-date', 'Date', '<input id="l-date" name="date" type="date" max="' + today() + '" value="' + today() + '">') +
      '<div style="grid-column:1/-1">' + field('l-notes', 'Notes (optional)', '<input id="l-notes" name="notes" maxlength="200">') + '</div>' +
      '<p class="small muted" style="grid-column:1/-1;margin:0">Logs older than ' + K.XP_BACKDATE_DAYS + ' days are saved but earn no XP.</p>' +
      '<div><button class="primary" type="submit">Log sharpening</button></div></form></section>' +
      '<section class="card"><div class="grid two small"><div><span class="muted">Type</span><br>' + esc(cap(k.type)) + '</div><div><span class="muted">Blade</span><br>' + esc(k.bladeLength || '?') + ' mm</div>' +
      '<div><span class="muted">Usage / bevel</span><br>' + esc(USAGE_LABELS[k.usage] || k.usage) + ' · ' + esc(cap(k.bevel)) + '</div><div><span class="muted">Handedness</span><br>' + esc(k.handedness === 'ambi' ? 'Ambidextrous' : cap(k.handedness)) + '</div>' +
      '<div><span class="muted">Steel</span><br>' + esc(K.STEELS[k.steel || 'none'].label.replace(/ \(.*/, '')) + (hrc ? ' · ' + hrc + ' HRC' : '') + '</div><div><span class="muted">Estimated interval</span><br>about ' + iv + ' days</div></div>' +
      (k.notes ? '<p class="muted small">' + esc(k.notes) + '</p>' : '') +
      '<p class="small muted">Best window to sharpen: <b style="color:var(--text)">' + esc(win.from) + ' to ' + esc(win.to) + '</b> (estimate centred on ' + esc(win.due) + '). Last sharpened: ' + esc(K.lastSharpened(state.logs, id) || 'never logged') + '. ' + PLACEHOLDER + '</p>' + rem +
      '<div class="row"><a class="btn" href="#/edit/' + id + '">Edit</a><button class="danger" data-act="del">Delete knife</button></div></section>' +
      '<section class="card" aria-label="How sharp is it?"><h2>How sharp is it?</h2>' +
      '<ul class="small muted" style="margin:8px 0;padding-left:20px"><li><b>Paper test:</b> hold a sheet of paper by one corner, away from your body, and slice down through it. Sharp: glides through cleanly. Okay: slight resistance. Dull: snags or tears.</li><li><b>Tomato test:</b> sharp: the skin parts with almost no pressure. Dull: you have to saw or press.</li><li>Never test an edge with your thumb.</li></ul>' +
      '<div class="row"><button data-act="test" data-r="sharp">Sharp</button><button data-act="test" data-r="ok">Okay</button><button data-act="test" data-r="dull">Dull</button></div>' +
      '<p class="small muted">Your answer nudges the estimated interval (at most once per 14 days).</p></section>' +
      '<section class="card" aria-label="Honing, stropping and sharpening"><details><summary><b>Honing vs stropping vs sharpening</b></summary><ul class="small muted" style="padding-left:20px"><li><b>Sharpening</b> (stones, electric, or a pro) removes metal to make a new edge. Only this resets the due date.</li><li><b>Honing</b> realigns a rolled edge between sharpenings. Rods suit softer steel; hard Japanese steel can chip on a steel rod, so a fine ceramic rod or a strop is gentler.</li><li><b>Stropping</b> polishes and refreshes the edge. It does not replace sharpening.</li><li>A chipped edge needs a pro repair, not a rod. Dull knives are more dangerous than sharp ones; dry them and store them in a saya or block.</li></ul></details></section>' +
      '<section class="card" aria-label="Shipment"><h2>Shipment status</h2><p class="muted small">Manual tracking for sending a knife out for sharpening. Demo only: no live order feed is connected.</p><ol class="timeline">' + tl + '</ol></section>' +
      '<section class="card" aria-label="History"><h2>History</h2>' + (logs.length ? '<ul class="plain" style="margin:8px 0 0">' + logs.map(function (l) {
        return '<li class="row between" style="padding:8px 0;border-top:1px solid var(--line)"><span><b>' + METHOD_LABELS[l.method] + '</b> <span class="muted small">' + esc(l.date) + (l.notes ? ' · ' + esc(l.notes) : '') + '</span></span><button class="danger" data-act="dellog" data-id="' + l.id + '" aria-label="Delete ' + METHOD_LABELS[l.method] + ' entry from ' + esc(l.date) + '">Delete</button></li>';
      }).join('') + '</ul>' : '<p class="muted">Nothing logged yet.</p>') + '</section>';
    app.focus();
    var rerender = function () { viewKnife(id); };

    document.getElementById('lform').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, date = f.date.value || today();
      if (date > today()) { toast('Pick today or an earlier date.'); return; }
      var r = logCare(k, f.method.value, date, f.notes.value.trim());
      toast(xpMsg((K.SHARPEN_METHODS.indexOf(r.log.method) >= 0 ? 'Sharpening logged.' : 'Care logged.'), r.xp), { label: 'Undo', run: function () { undoLog(r.log, null, rerender); } });
      rerender();
    };
    app.querySelectorAll('.stage-date').forEach(function (inp) {
      inp.onchange = function () { if (!inp.value) return; k.shipment = K.setStage(k, inp.getAttribute('data-stage'), inp.value); save(); toast('Date updated.'); };
    });
    app.onclick = function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'del') { if (confirm('Delete "' + k.name + '" and its history? This cannot be undone.')) { state.knives = state.knives.filter(function (x) { return x.id !== id; }); state.logs = state.logs.filter(function (l) { return l.knifeId !== id; }); save(); toast('Knife deleted.'); location.hash = '#/'; } }
      if (act === 'dellog') {
        var lid = b.getAttribute('data-id'), log = state.logs.filter(function (l) { return l.id === lid; })[0]; if (!log) return;
        state.logs = state.logs.filter(function (l) { return l.id !== lid; });
        var gone = K.removeLogXp(state, lid); save();
        toast('Entry deleted.' + (gone.length ? ' Its XP was removed.' : ''), { label: 'Undo', run: function () { state.logs.push(log); gone.forEach(function (x) { state.xpEvents.push(x); }); save(); toast('Restored.'); rerender(); } });
        rerender();
      }
      if (act === 'test') {
        var r = b.getAttribute('data-r'), d = today(), recent = state.tests.some(function (t) { return t.knifeId === id && Math.abs(K.daysBetween(t.date, d)) < 14; });
        state.tests.push({ knifeId: id, date: d, result: r });
        var xp = 0;
        if (!recent) { k.intervalAdjust = K.applySharpnessTest(k, r); xp = award(K.xpForTest(state, k, d)) + award(K.weekBonusDue(state, d, d)); }
        save();
        toast(recent ? 'Noted. The interval only changes once per 14 days, so the due date is unchanged.' : xpMsg('Noted. Estimated next sharpening: ' + K.dueDate(k, state.logs) + '.', xp)); rerender();
      }
      if (act === 'stage') { var s = b.getAttribute('data-stage'); k.shipment = K.setStage(k, s, today()); save(); toast(K.STAGE_LABELS[s] + ' recorded for today. Change the date below if needed.'); rerender(); }
    };
  }

  function viewProgress() {
    tabs('progress'); app.onclick = null;
    var xp = K.totalXp(state.xpEvents), ach = K.achievements(state, today());
    var recent = state.xpEvents.slice(-8).reverse();
    var h = pageHead('Knife Saver', 'Progress', 'Craft rank, streak and achievements');
    if (!quest()) h += '<div class="card"><p>You are in <b>Craft mode</b>: XP and levels are hidden, but your care is still tracked. Switch to Quest mode in <a href="#/settings">Settings</a> to see them.</p></div>';
    else h += levelCard() +
      '<section class="card"><h2>Achievements</h2><ul class="ach" style="margin-top:12px">' + ach.map(function (a) { return '<li class="' + (a.earned ? 'on' : '') + '">' + (a.earned ? 'Earned: ' : 'Locked: ') + esc(a.name) + '</li>'; }).join('') + '</ul></section>' +
      '<section class="card"><h2>Recent XP</h2>' + (recent.length ? '<ul class="plain" style="margin:8px 0 0">' + recent.map(function (e) { return '<li class="row between" style="padding:6px 0;border-top:1px solid var(--line)"><span>' + esc(e.note) + ' <span class="muted small">' + esc(e.date) + '</span></span><b>+' + e.xp + '</b></li>'; }).join('') + '</ul>' : '<p class="muted">Nothing yet. Log some care to earn XP.</p>') + '<p class="muted small">Total ' + xp + ' XP. Sharpening XP is capped at once per knife per interval, logs older than ' + K.XP_BACKDATE_DAYS + ' days earn none, and deleting a log removes its XP. Values are placeholders.</p></section>';
    h += '<section class="card stub" aria-label="Spendable currency"><h2>Whetstones (spendable)</h2><p class="muted small"><b>Coming soon, not live.</b> This would be earned only from verified sharpening orders, never from logging. It is separate from XP, which only shows craft rank.</p></section>';
    app.innerHTML = h; app.focus();
  }

  function download(name, type, content) {
    var blob = new Blob([content], { type: type });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function viewSettings() {
    tabs('settings'); app.onclick = null;
    var s = state.settings;
    app.innerHTML = pageHead('Knife Saver', 'Settings', 'Mode, reminders and your data') +
      '<section class="card"><h2>Mode</h2><p class="muted small">Craft is a plain care tracker. Quest adds XP, ranks and achievements.</p>' +
      seg('mode', 'Mode', [['craft', 'Craft'], ['quest', 'Quest']], s.mode) + '</section>' +
      '<section class="card stub"><div class="row between"><h2>Reminders</h2><span class="pill soon">Preview, not active</span></div><p class="muted small">Nothing is sent from this demo. For a working reminder today, export a calendar file below and open it in your calendar app.</p>' +
      '<label class="check"><input type="checkbox" id="r-email" ' + (s.email ? 'checked' : '') + '> Email me when a knife is due (preview)</label>' +
      '<label class="check"><input type="checkbox" id="r-push" ' + (s.push ? 'checked' : '') + '> Push notification when a knife is due (preview)</label>' +
      field('r-lead', 'Remind me this many days before', '<select id="r-lead">' + [3, 7, 14].map(function (n) { return '<option' + (s.leadDays === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select>') +
      '<button id="ics">Export reminders (.ics calendar file)</button></section>' +
      '<section class="card"><h2>Your data</h2><p class="muted small">Stored only in this browser. Clearing site data erases it. Last backup: <b style="color:var(--text)">' + esc(s.lastBackup || 'never') + '</b>.</p>' +
      '<div class="row"><button id="jsonx" class="primary">Export backup (JSON)</button><button id="jsoni">Import backup</button><input type="file" id="jfile" accept="application/json,.json" hidden></div>' +
      '<div class="row" style="margin-top:12px"><button id="csv">Export CSV</button><button id="seed2">Load sample knives</button><button id="reset" class="danger">Erase all data</button></div></section>' +
      '<section class="card"><h2>About</h2><p class="muted small">Independent prototype, not affiliated with any sharpening service. ' + PLACEHOLDER + ' Intervals, XP values and levels are placeholders. Need a professional edge? See the <a href="https://www.korin.com/korin-sharpening-service" target="_blank" rel="noopener noreferrer">Korin sharpening service page (opens korin.com)</a>.</p></section>';
    app.focus();
    app.querySelectorAll('input[name=mode]').forEach(function (r) { r.onchange = function () { s.mode = r.value; save(); toast('Switched to ' + cap(s.mode) + ' mode.'); }; });
    document.getElementById('r-email').onchange = function (e) { s.email = e.target.checked; save(); };
    document.getElementById('r-push').onchange = function (e) { s.push = e.target.checked; save(); };
    document.getElementById('r-lead').onchange = function (e) { s.leadDays = +e.target.value; save(); };
    document.getElementById('ics').onclick = function () {
      if (!state.knives.length) { toast('Add a knife first.'); return; }
      download('knifesaver-reminders.ics', 'text/calendar', K.exportICS(state, s.leadDays, new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')));
      toast('Calendar file exported. Open it to add due dates with alarms.');
    };
    document.getElementById('csv').onclick = function () { download('knifesaver-' + today() + '.csv', 'text/csv', '\ufeff' + K.exportCSV(state, today())); toast('CSV exported.'); };
    document.getElementById('jsonx').onclick = function () { s.lastBackup = today(); save(); download('knifesaver-backup-' + today() + '.json', 'application/json', JSON.stringify(state, null, 1)); toast('Backup exported.'); viewSettings(); };
    var jfile = document.getElementById('jfile');
    document.getElementById('jsoni').onclick = function () { jfile.click(); };
    jfile.onchange = function () {
      var f = jfile.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var obj; try { obj = JSON.parse(rd.result); } catch (e) { toast('That file is not valid JSON.'); return; }
        var err = K.validateBackup(obj); if (err) { toast(err); return; }
        if (!confirm('Replace everything in this browser with the backup (' + obj.knives.length + ' knives)? Your current data is kept as a safety copy in this browser.')) return;
        try { localStorage.setItem(KEY + '-before-import-' + Date.now(), JSON.stringify(state)); } catch (e) { /* full */ }
        state = normalize(obj); save(); toast('Backup imported.'); route();
      };
      rd.readAsText(f);
    };
    document.getElementById('seed2').onclick = seedDemo;
    document.getElementById('reset').onclick = function () { if (confirm('Erase all knives, logs and XP from this browser? Export a backup first if you want to keep them.')) { state = fresh(); save(); toast('All data erased.'); viewSettings(); } };
  }

  function seedDemo() {
    var t = today();
    [['Gyuto 210', 'gyuto', 210, 'heavy', 'double', 'stainless', 40, 'Daily driver'], ['Yanagiba 270', 'yanagiba', 270, 'light', 'single', 'carbon', 120, ''], ['Petty 150', 'petty', 150, 'medium', 'double', 'powder', 20, '']].forEach(function (r) {
      state.knives.push({ id: uid(), name: r[0], type: r[1], bladeLength: r[2], usage: r[3], bevel: r[4], handedness: 'right', steel: r[5], customHRC: '', notes: r[7], createdAt: K.addDays(t, -r[6]), intervalAdjust: 1, shipment: [] });
    });
    save(); toast('Sample knives added.'); route();
  }

  function route() {
    var h = location.hash.replace(/^#/, '') || '/', p = h.split('/');
    if (p[1] === 'knife' && p[2]) viewKnife(p[2]);
    else if (p[1] === 'edit' && p[2]) viewForm(p[2]);
    else if (p[1] === 'add') viewForm(null);
    else if (p[1] === 'progress') viewProgress();
    else if (p[1] === 'settings') viewSettings();
    else viewHome();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
