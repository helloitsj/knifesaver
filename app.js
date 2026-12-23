/* KnifeSaver demo UI. Local only: data lives in this browser's localStorage.
   Screens, navigation and components mirror the original app (Home, Stats, Add, XP Log, Settings, log sheet). */
(function () {
  'use strict';
  var K = window.KS;
  var KEY = 'knifesaver-demo-v1';
  var app = document.getElementById('app');
  var live = document.getElementById('live');

  // Same 16 knife types as the original, with its labels.
  var TYPE_LABELS = { gyuto: "Gyuto (Chef's Knife)", santoku: 'Santoku', nakiri: 'Nakiri', petty: 'Petty', bunka: 'Bunka', sujihiki: 'Sujihiki (Slicer)', honesuki: 'Honesuki', deba: 'Deba', yanagiba: 'Yanagiba', usuba: 'Usuba', kiritsuke: 'Kiritsuke', paring: 'Paring', takobiki: 'Takobiki', utility: 'Utility', cleaver: 'Cleaver', other: 'Other' };
  var TYPES = Object.keys(TYPE_LABELS);
  var METHOD_LABELS = { whetstone: 'Whetstone', electric_sharpener: 'Electric sharpener', professional: 'Pro service / sent out', honing_rod: 'Honing rod', strop: 'Strop', other: 'Other care' };
  var USAGE_LABELS = { light: 'Light', medium: 'Medium', heavy: 'Heavy' };
  var USAGE_HINTS = { light: 'home cook', medium: 'a few times a week', heavy: 'daily, pro kitchen' };
  var PLACEHOLDER = 'Placeholder estimate, not knife-care advice.';
  var corruptNotice = false;
  var photoData = null;
  var SESSION_KEY = 'knifesaver-demo-session';
  // Demo sign-in: only a display name is kept (in this browser). Email and password are never read, stored or sent.
  function getSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; } }
  function setSession(s) { try { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ } }
  function sfx(n) { if (window.SFX) window.SFX.play(n); }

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
    try { var s = JSON.parse(raw); if (!K.validateBackup(s)) return normalize(s); } catch (e) { /* fall through */ }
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
  function typeName(t) { return (TYPE_LABELS[t] || cap(t)).replace(/ \(.*/, ''); }
  function curXp() { return K.totalXp(state.xpEvents); }
  function curLevel() { return K.levelInfo(curXp()); }

  var toastTimer;
  function toast(msg, action, kind) {
    live.textContent = '';
    setTimeout(function () { live.textContent = msg; }, 50);
    if (kind === 'err') sfx('error'); else if (kind === 'ach') sfx('achievement');
    var t = document.querySelector('.toast'); if (t) t.remove();
    t = document.createElement('div'); t.className = 'toast' + (kind ? ' ' + kind : '');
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
  // Pays out newly earned achievements (once each) and shows the original-style unlocked card.
  function checkAchievements() {
    var got = K.newAchievements(state, today());
    if (!got.length) return 0;
    var xp = award(got); save(); afterXpChange();
    if (quest()) toast(got[0].icon + ' Achievement unlocked: ' + got[0].name + (got.length > 1 ? ' (+' + (got.length - 1) + ' more)' : '') + ' +' + xp + ' XP', null, 'ach');
    return xp;
  }
  var lastLevel = curLevel().level;
  function afterXpChange() { // play the level-up fanfare once when XP crosses a level
    var l = curLevel().level;
    if (l > lastLevel && quest()) { var r = K.rankFor(l); setTimeout(function () { sfx('level'); toast('Level up! You are level ' + l + ', ' + r.title + '.', null, 'ach'); }, 700); }
    lastLevel = l;
  }
  function xpMsg(base, xp) { return quest() && xp > 0 ? base + ' +' + xp + ' XP.' : base; }

  function logCare(knife, method, date, notes) {
    var log = { id: uid(), knifeId: knife.id, method: method, date: date, notes: notes || '' };
    var xp = award(K.xpForSharpening(state, knife, log, today()), { logId: log.id });
    state.logs.push(log);
    xp += award(K.weekBonusDue(state, date, today()), { logId: log.id });
    state.settings.lastMethod = method;
    save();
    if (K.SHARPEN_METHODS.indexOf(method) >= 0) { sfx('sharpen'); if (xp > 0 && quest()) setTimeout(function () { sfx('xp'); }, 380); } else if (xp > 0 && quest()) sfx('xp'); else sfx('tap');
    afterXpChange();
    return { log: log, xp: xp };
  }
  function undoLog(log, rerender) {
    state.logs = state.logs.filter(function (l) { return l.id !== log.id; });
    K.removeLogXp(state, log.id); save(); lastLevel = curLevel().level; sfx('undo'); toast('Undone.'); rerender();
  }
  function sharpenToday(id) {
    var k = byId(id); if (!k) return;
    var m = K.SHARPEN_METHODS.indexOf(state.settings.lastMethod) >= 0 ? state.settings.lastMethod : 'whetstone';
    var r = logCare(k, m, today());
    var lvlBefore = 0;
    toast(xpMsg(k.name + ' sharpened today (' + METHOD_LABELS[m] + ').', r.xp), { label: 'Undo', run: function () { undoLog(r.log, route); } });
    route(); checkAchievements();
  }

  // ---------- shared pieces ----------
  function condition(st, iv) {
    var pct = Math.max(0, Math.min(100, Math.round(st.days / iv * 100)));
    var key = pct > 66 ? 'new' : pct > 33 ? 'worn' : 'rusted';
    return { pct: pct, key: key, label: cap(key) };
  }
  function knifeSrc(k, condKey) { return k.photo ? k.photo : 'assets/knives/' + (TYPE_LABELS[k.type] ? k.type : 'other') + '-' + condKey + '.png'; }
  function knifeImg(k, condKey, size) {
    return '<img class="knife-img' + (k.photo ? ' photo' : '') + '" src="' + esc(knifeSrc(k, condKey)) + '" alt="" width="' + size + '" height="' + size + '" loading="lazy">';
  }
  function rankImg(level, size) { var r = K.rankFor(level); return '<img class="rank-img" src="' + r.img + '" alt="' + esc(r.title) + '" width="' + size + '" height="' + size + '">'; }
  function pageHead(eyebrow, title, sub, right) {
    return '<header class="page-head"><div><p class="eyebrow">' + esc(eyebrow) + '</p><h1>' + esc(title) + '</h1>' + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div>' + (right || '') + '</header>';
  }
  function backLink(to) { return '<p class="back"><a href="' + (to || '#/') + '"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg> Back</a></p>'; }
  function levelBadge() {
    var li = curLevel(), streak = K.careStreak(state, today());
    return '<a class="badge" href="#/stats" aria-label="Level ' + li.level + ', ' + esc(K.rankFor(li.level).title) + ', care streak ' + streak + ' weeks">' + rankImg(li.level, 40) + '<span><b>Lv ' + li.level + '</b><br><span class="small muted">\uD83D\uDD25 ' + streak + '</span></span></a>';
  }
  function tabs(name, formMode) {
    document.querySelectorAll('nav.tabs a[data-tab]').forEach(function (a) {
      if (a.getAttribute('data-tab') === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.getElementById('navAdd').hidden = !!formMode;
    document.getElementById('navSave').hidden = !formMode;
  }
  function field(id, label, html) { return '<div class="field"><label for="' + id + '">' + label + '</label>' + html + '</div>'; }
  function section(title, html) { return '<section class="form-sec"><h2 class="sec-title">' + title + '</h2>' + html + '</section>'; }
  function seg(name, label, opts, val, cols) {
    return '<fieldset class="segset"><legend class="muted small">' + label + '</legend><div class="seg' + (cols ? ' cols' + cols : '') + '">' +
      opts.map(function (o) { return '<label><input type="radio" name="' + name + '" value="' + o[0] + '"' + (o[0] === val ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</div></fieldset>';
  }

  // ---------- Home ----------
  function knifeCard(k, i, n) {
    var st = K.dueStatus(k, state.logs, today()), stage = K.currentStage(k), c = condition(st, K.intervalDays(k));
    return '<div class="card-wrap" data-id="' + k.id + '"><div class="swipe-del"><button class="danger" data-act="swipedel" data-id="' + k.id + '" aria-label="Delete ' + esc(k.name) + '">Delete</button></div>' +
      '<div class="card knife"><a class="knife-link" href="#/knife/' + k.id + '"><div class="knife-top"><div class="knife-pic">' + knifeImg(k, c.key, 64) + '</div>' +
      '<div style="flex:1;min-width:0"><h3 class="knife-name">' + esc(k.name) + '</h3><div class="muted small">' + esc(typeName(k.type)) + ' · ' + esc(k.bladeLength || '?') + ' mm · ' + esc(k.usage) + ' use</div></div>' +
      '<span class="pill ' + st.key + '">' + esc(st.label) + '</span></div>' +
      '<div class="kv-label">Estimated next sharpening</div><div class="kv-val">' + esc(st.due) + (stage && stage !== 'returned' ? ' <span class="muted">· Shipment: ' + K.STAGE_LABELS[stage] + '</span>' : '') + '</div>' +
      '<div class="cond-head"><span>Edge condition</span><span class="' + c.key + '">' + c.label + '</span></div>' +
      '<div class="cond" role="img" aria-label="Edge condition ' + c.label + ', ' + c.pct + ' percent"><i class="' + c.key + '" style="width:' + c.pct + '%"></i></div></a>' +
      '<div class="card-actions"><button data-act="today" data-id="' + k.id + '">Sharpened today</button>' +
      '<span class="reorder"><button class="grip" data-act="grip" aria-label="Drag to reorder ' + esc(k.name) + '" title="Drag to reorder">\u22EE\u22EE</button>' +
      '<button data-act="up" data-id="' + k.id + '" aria-label="Move ' + esc(k.name) + ' up"' + (i === 0 ? ' disabled' : '') + '>\u2191</button>' +
      '<button data-act="down" data-id="' + k.id + '" aria-label="Move ' + esc(k.name) + ' down"' + (i === n - 1 ? ' disabled' : '') + '>\u2193</button></span></div></div></div>';
  }
  function backupNudge() {
    var lb = state.settings.lastBackup;
    if (!state.knives.length) return '';
    if (lb && K.daysBetween(lb, today()) < 30) return '';
    return '<div class="card stub small">Your data lives only in this browser. <a href="#/settings">Export a backup</a>' + (lb ? ' (last: ' + esc(lb) + ')' : ' (never done)') + '.</div>';
  }
  function viewHome() {
    tabs('home');
    var list = state.knives;
    var due = list.filter(function (k) { return K.dueStatus(k, state.logs, today()).key !== 'ok'; });
    var h = '';
    if (corruptNotice) h += '<div class="card" role="alert" style="border-color:var(--bad)"><b>Saved data could not be read.</b> A copy of the unreadable data was kept in this browser (key starting <code>' + KEY + '-corrupt-</code>) so it can be recovered. Starting fresh.</div>';
    h += pageHead('Knife Saver', 'Your Knives', list.length ? list.length + (list.length === 1 ? ' knife tracked' : ' knives tracked') + ' · local demo' : 'Start your collection', quest() ? levelBadge() : '');
    if (due.length) h += '<section class="card" aria-label="Needs attention"><h2>Needs attention</h2><ul class="plain">' + due.map(function (k) {
      var st = K.dueStatus(k, state.logs, today());
      return '<li class="row between"><a href="#/knife/' + k.id + '">' + esc(k.name) + '</a><span class="pill ' + st.key + '">' + esc(st.label) + '</span><button data-act="today" data-id="' + k.id + '" aria-label="Log ' + esc(k.name) + ' sharpened today">Sharpened today</button></li>';
    }).join('') + '</ul></section>';
    h += backupNudge();
    if (!list.length) h += '<div class="card empty"><div class="kanji" aria-hidden="true">\u5203</div><h2>No knives yet</h2><p class="muted small">Add your first knife to start tracking its sharpening schedule.</p><p><button id="seed" class="ghost">Load 3 sample knives</button></p></div>';
    else h += '<div class="knives" id="klist">' + list.map(function (k, i) { return knifeCard(k, i, list.length); }).join('') + '</div>';
    app.innerHTML = h;
    var seed = document.getElementById('seed'); if (seed) seed.onclick = seedDemo;
    wireHome();
  }
  function move(id, dir) {
    var i = state.knives.findIndex(function (k) { return k.id === id; }), j = i + dir;
    if (i < 0 || j < 0 || j >= state.knives.length) return;
    var t = state.knives[i]; state.knives[i] = state.knives[j]; state.knives[j] = t; save(); live.textContent = ''; route();
    var again = document.querySelector('[data-act=' + (dir < 0 ? 'up' : 'down') + '][data-id="' + id + '"]'); if (again && !again.disabled) again.focus();
  }
  function wireHome() {
    app.onclick = function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var a = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      if (a === 'today') sharpenToday(id);
      if (a === 'up') move(id, -1);
      if (a === 'down') move(id, 1);
      if (a === 'swipedel') { var k = byId(id); if (k && confirm('Delete "' + k.name + '" and its history? This cannot be undone.')) { state.knives = state.knives.filter(function (x) { return x.id !== id; }); state.logs = state.logs.filter(function (l) { return l.knifeId !== id; }); save(); sfx('delete'); toast('Knife deleted.'); route(); } }
    };
    var list = document.getElementById('klist'); if (!list) return;
    // Drag to reorder (mouse/trackpad) from the grip; the up/down buttons are the visible alternative.
    var dragId = null;
    list.querySelectorAll('.card-wrap').forEach(function (w) {
      var grip = w.querySelector('.grip');
      grip.addEventListener('mousedown', function () { w.setAttribute('draggable', 'true'); });
      grip.addEventListener('mouseup', function () { w.removeAttribute('draggable'); });
      w.addEventListener('dragstart', function (e) { dragId = w.getAttribute('data-id'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); w.classList.add('dragging'); });
      w.addEventListener('dragend', function () { w.classList.remove('dragging'); w.removeAttribute('draggable'); });
      w.addEventListener('dragover', function (e) { if (dragId) e.preventDefault(); });
      w.addEventListener('drop', function (e) {
        e.preventDefault(); var to = w.getAttribute('data-id'); if (!dragId || dragId === to) return;
        var from = state.knives.findIndex(function (k) { return k.id === dragId; }), dst = state.knives.findIndex(function (k) { return k.id === to; });
        var item = state.knives.splice(from, 1)[0]; state.knives.splice(dst, 0, item); save(); dragId = null; route();
      });
      // Swipe left on touch screens to reveal Delete (the button also exists on the knife page).
      var x0 = null, card = w.querySelector('.card.knife'), dx = 0;
      w.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; dx = 0; card.style.transition = 'none'; }, { passive: true });
      w.addEventListener('touchmove', function (e) { if (x0 == null) return; dx = Math.max(-72, Math.min(0, e.touches[0].clientX - x0 + (w.classList.contains('open') ? -72 : 0))); card.style.transform = 'translateX(' + dx + 'px)'; }, { passive: true });
      w.addEventListener('touchend', function () { card.style.transition = ''; var open = dx < -36; w.classList.toggle('open', open); card.style.transform = open ? 'translateX(-72px)' : ''; x0 = null; });
    });
  }

  // ---------- Add / Edit ----------
  function viewForm(id) {
    tabs(id ? 'home' : 'add', true);
    var k = id ? byId(id) : null; if (id && !k) return notFound();
    k = k || { name: '', type: 'gyuto', bladeLength: '', usage: 'medium', bevel: 'double', handedness: 'right', steel: 'none', customHRC: '', notes: '' };
    photoData = k.photo || null;
    var types = TYPES.map(function (t) { return '<option value="' + t + '"' + (t === k.type ? ' selected' : '') + '>' + TYPE_LABELS[t] + '</option>'; }).join('');
    var steels = Object.keys(K.STEELS).map(function (s) { return '<option value="' + s + '"' + (s === (k.steel || 'none') ? ' selected' : '') + '>' + K.STEELS[s].label + '</option>'; }).join('');
    app.innerHTML = backLink(id ? '#/knife/' + id : '#/') + pageHead('', id ? 'Edit Knife' : 'Add Knife', state.knives.length + (state.knives.length === 1 ? ' knife tracked' : ' knives tracked')).replace('<p class="eyebrow"></p>', '') +
      '<form id="kform" novalidate>' +
      section('Photo', '<label class="upload" for="f-photo" id="upload"><span id="uptxt">' + (photoData ? '<img src="' + esc(photoData) + '" alt="Knife photo preview" class="upload-prev">' : '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg><span>Upload knife photo</span><span class="small">Optional, stays on this device</span>') + '</span></label><input id="f-photo" type="file" accept="image/*" hidden>' + (photoData ? '<button type="button" class="ghost" id="rmphoto">Remove photo</button>' : '')) +
      section('Basic info', field('f-name', 'Name', '<input id="f-name" name="name" required maxlength="60" autocomplete="off" placeholder="e.g. My Gyuto" value="' + esc(k.name) + '">') +
        field('f-type', 'Type', '<select id="f-type" name="type">' + types + '</select>') +
        field('f-len', 'Blade Length (mm)', '<input id="f-len" name="bladeLength" type="number" inputmode="numeric" min="20" max="500" placeholder="e.g. 210" value="' + esc(k.bladeLength) + '">')) +
      section('Usage', seg('usage', 'Usage level', ['light', 'medium', 'heavy'].map(function (u) { return [u, USAGE_LABELS[u]]; }), k.usage, 3) + '<p class="small muted" style="margin:-4px 0 0">Light = ' + USAGE_HINTS.light + '. Medium = ' + USAGE_HINTS.medium + '. Heavy = ' + USAGE_HINTS.heavy + '.</p>') +
      section('Blade', seg('bevel', 'Bevel', [['double', 'Double'], ['single', 'Single']], k.bevel, 2) + seg('handedness', 'Handedness (matters most for single-bevel knives)', [['right', 'Right'], ['left', 'Left'], ['ambi', 'Ambidextrous']], k.handedness, 3)) +
      section('Steel', field('f-steel', 'Steel (optional)', '<select id="f-steel" name="steel">' + steels + '</select>') + field('f-hrc', 'Custom HRC (optional)', '<input id="f-hrc" name="customHRC" type="number" inputmode="decimal" min="40" max="70" step="0.5" value="' + esc(k.customHRC) + '">') + '<p class="small muted">Steel and usage set the estimated sharpening interval. ' + PLACEHOLDER + '</p>') +
      section('Notes', field('f-notes', 'Notes', '<textarea id="f-notes" name="notes" maxlength="500">' + esc(k.notes) + '</textarea>')) +
      '<p id="ferr" class="small" style="color:var(--bad)" role="alert"></p>' +
      '<button class="primary" type="submit">Save Knife</button></form>';
    var fp = document.getElementById('f-photo');
    fp.onchange = function () { if (fp.files[0]) shrinkPhoto(fp.files[0], function (d) { photoData = d; viewFormKeep(id); }); };
    var rm = document.getElementById('rmphoto'); if (rm) rm.onclick = function () { photoData = null; viewFormKeep(id); };
    document.getElementById('kform').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, v = function (n) { return f.elements[n].value; };
      if (!v('name').trim()) { document.getElementById('ferr').textContent = 'Please give the knife a name.'; sfx('error'); f.elements.name.focus(); return; }
      var data = { name: v('name').trim(), type: v('type'), bladeLength: v('bladeLength'), usage: f.usage.value, bevel: f.bevel.value, handedness: f.handedness.value, steel: v('steel'), customHRC: v('customHRC'), notes: v('notes').trim(), photo: photoData || undefined };
      if (id) { Object.assign(k, data); if (!photoData) delete k.photo; save(); toast('Knife updated.'); checkAchievements(); location.hash = '#/knife/' + id; }
      else {
        var nk = Object.assign({ id: uid(), createdAt: today(), intervalAdjust: 1, shipment: [] }, data);
        state.knives.push(nk); var xp = award(K.xpForNewKnife(nk, state.xpEvents)); save(); sfx(xp > 0 && quest() ? 'xp' : 'tap'); afterXpChange();
        toast(xpMsg('Knife added.', xp)); location.hash = '#/knife/' + nk.id; checkAchievements();
      }
    };
    app.onclick = null; app.focus();
  }
  // Re-render the form while keeping what has been typed (used after the photo changes).
  function viewFormKeep(id) {
    var f = document.getElementById('kform'), keep = {};
    if (f) for (var i = 0; i < f.elements.length; i++) { var el = f.elements[i]; if (el.name && !(el.type === 'radio' && !el.checked)) keep[el.name] = el.value; }
    var k = id ? byId(id) : null, saved = k ? Object.assign({}, k) : null;
    var photoNow = photoData;
    if (k) Object.assign(k, keep); else window.__draft = keep;
    viewForm(id); photoData = photoNow;
    var g = document.getElementById('kform');
    if (!k && window.__draft) { Object.keys(window.__draft).forEach(function (n) { var el = g.elements[n]; if (!el) return; if (el.length && el[0] && el[0].type === 'radio') { for (var j = 0; j < el.length; j++) el[j].checked = el[j].value === window.__draft[n]; } else el.value = window.__draft[n]; }); }
    if (k && saved) Object.assign(k, saved);
    var up = document.getElementById('uptxt'); if (up && photoNow) up.innerHTML = '<img src="' + esc(photoNow) + '" alt="Knife photo preview" class="upload-prev">';
  }
  function shrinkPhoto(file, cb) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var m = 256, sc = Math.min(1, m / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); cb(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast('That file is not an image.', null, 'err'); };
    img.src = url;
  }
  function notFound() { app.innerHTML = '<div class="card empty"><h2>Not found</h2><a class="btn" href="#/">Back to knives</a></div>'; }

  // ---------- Knife detail + log sheet ----------
  function openSheet() { var s = document.getElementById('sheet'); s.hidden = false; document.body.classList.add('sheet-open'); var f = document.getElementById('l-method'); if (f) f.focus(); }
  function closeSheet() { var s = document.getElementById('sheet'); if (s) s.hidden = true; document.body.classList.remove('sheet-open'); }
  function viewKnife(id) {
    tabs('home');
    var k = byId(id); if (!k) return notFound();
    var st = K.dueStatus(k, state.logs, today()), iv = K.intervalDays(k), hrc = K.knifeHRC(k), win = K.dueWindow(k, state.logs), c = condition(st, iv);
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
    app.innerHTML = backLink('#/') +
      '<div class="detail-hero"><div class="knife-pic big">' + knifeImg(k, c.key, 112) + '</div><div style="flex:1;min-width:0"><p class="eyebrow">' + esc(typeName(k.type)) + '</p><h1 class="detail-name">' + esc(k.name) + '</h1><span class="pill ' + st.key + '">' + esc(st.label) + '</span></div></div>' +
      '<div class="cond-head"><span>Edge condition</span><span class="' + c.key + '">' + c.label + '</span></div><div class="cond" role="img" aria-label="Edge condition ' + c.label + ', ' + c.pct + ' percent"><i class="' + c.key + '" style="width:' + c.pct + '%"></i></div>' +
      '<div class="row" style="margin:16px 0 4px"><button class="primary" data-act="logsheet" style="flex:1">Log sharpening</button><button data-act="today" data-id="' + id + '">Sharpened today</button></div>' +
      '<section class="card"><div class="grid two small"><div><span class="muted">Type</span><br>' + esc(TYPE_LABELS[k.type] || k.type) + '</div><div><span class="muted">Blade</span><br>' + esc(k.bladeLength || '?') + ' mm</div>' +
      '<div><span class="muted">Usage / bevel</span><br>' + esc(USAGE_LABELS[k.usage] + ' (' + USAGE_HINTS[k.usage] + ')') + ' · ' + esc(cap(k.bevel)) + '</div><div><span class="muted">Handedness</span><br>' + esc(k.handedness === 'ambi' ? 'Ambidextrous' : cap(k.handedness)) + '</div>' +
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
      '<section class="card" aria-label="History"><h2>Sharpening History</h2>' + (logs.length ? '<ul class="plain" style="margin:8px 0 0">' + logs.map(function (l) {
        return '<li class="row between" style="padding:8px 0;border-top:1px solid var(--line)"><span><b>' + METHOD_LABELS[l.method] + '</b> <span class="muted small">' + esc(l.date) + (l.notes ? ' · ' + esc(l.notes) : '') + '</span></span><button class="danger" data-act="dellog" data-id="' + l.id + '" aria-label="Delete ' + METHOD_LABELS[l.method] + ' entry from ' + esc(l.date) + '">Delete</button></li>';
      }).join('') + '</ul>' : '<p class="muted">Log your first sharpening to start the history.</p>') + '</section>' +
      // Bottom sheet, same structure as the original's "Log Sharpening" sheet (always in the DOM, hidden until opened).
      '<div id="sheet" class="sheet-back" hidden><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><div class="sheet-handle" aria-hidden="true"></div><h2 id="sheet-title">Log Sharpening</h2><p class="muted small">Choose what you did, then confirm.</p>' +
      '<form id="lform"><div class="grid two">' + field('l-date', 'Date', '<input id="l-date" name="date" type="date" max="' + today() + '" value="' + today() + '">') + field('l-method', 'Method', '<select id="l-method" name="method">' + methodOpts + '</select>') + '</div>' +
      field('l-notes', 'Notes (optional)', '<input id="l-notes" name="notes" maxlength="200">') +
      '<p class="small muted">Logs older than ' + K.XP_BACKDATE_DAYS + ' days are saved but earn no XP.</p>' +
      '<div class="row"><button type="submit" class="confirm">\u2713 Log it</button><button type="button" data-act="closesheet" class="ghost">Cancel</button></div></form></div></div>';
    app.focus();
    var rerender = function () { viewKnife(id); };
    document.getElementById('sheet').onclick = function (e) { if (e.target.id === 'sheet') closeSheet(); };
    document.onkeydown = function (e) { if (e.key === 'Escape') closeSheet(); };
    document.getElementById('lform').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, date = f.date.value || today();
      if (date > today()) { toast('Pick today or an earlier date.', null, 'err'); return; }
      var r = logCare(k, f.method.value, date, f.notes.value.trim());
      closeSheet();
      toast(xpMsg((K.SHARPEN_METHODS.indexOf(r.log.method) >= 0 ? 'Sharpening logged.' : 'Care logged.'), r.xp), { label: 'Undo', run: function () { undoLog(r.log, rerender); } });
      rerender(); checkAchievements();
    };
    app.querySelectorAll('.stage-date').forEach(function (inp) {
      inp.onchange = function () { if (!inp.value) return; k.shipment = K.setStage(k, inp.getAttribute('data-stage'), inp.value); save(); toast('Date updated.'); };
    });
    app.onclick = function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'logsheet') openSheet();
      if (act === 'closesheet') closeSheet();
      if (act === 'today') sharpenToday(id);
      if (act === 'del') { if (confirm('Delete "' + k.name + '" and its history? This cannot be undone.')) { state.knives = state.knives.filter(function (x) { return x.id !== id; }); state.logs = state.logs.filter(function (l) { return l.knifeId !== id; }); save(); sfx('delete'); toast('Knife deleted.'); location.hash = '#/'; } }
      if (act === 'dellog') {
        var lid = b.getAttribute('data-id'), log = state.logs.filter(function (l) { return l.id === lid; })[0]; if (!log) return;
        state.logs = state.logs.filter(function (l) { return l.id !== lid; });
        var gone = K.removeLogXp(state, lid); save(); lastLevel = curLevel().level; sfx('delete');
        toast('Entry deleted.' + (gone.length ? ' Its XP was removed.' : ''), { label: 'Undo', run: function () { state.logs.push(log); gone.forEach(function (x) { state.xpEvents.push(x); }); save(); lastLevel = curLevel().level; sfx('undo'); toast('Restored.'); rerender(); } });
        rerender();
      }
      if (act === 'test') {
        var r = b.getAttribute('data-r'), d = today(), recent = state.tests.some(function (t) { return t.knifeId === id && Math.abs(K.daysBetween(t.date, d)) < 14; });
        state.tests.push({ knifeId: id, date: d, result: r });
        var xp = 0;
        if (!recent) { k.intervalAdjust = K.applySharpnessTest(k, r); xp = award(K.xpForTest(state, k, d)) + award(K.weekBonusDue(state, d, d)); }
        save(); sfx(xp > 0 && quest() ? 'xp' : 'tap'); afterXpChange();
        toast(recent ? 'Noted. The interval only changes once per 14 days, so the due date is unchanged.' : xpMsg('Noted. Estimated next sharpening: ' + K.dueDate(k, state.logs) + '.', xp)); rerender();
      }
      if (act === 'stage') { var s = b.getAttribute('data-stage'); k.shipment = K.setStage(k, s, today()); save(); toast(K.STAGE_LABELS[s] + ' recorded for today. Change the date below if needed.'); rerender(); }
    };
  }

  // ---------- Stats (original: level card, three tiles, achievements grid) ----------
  function bestRun() { return K.achievements(state, today()) && 0; }
  function viewStats() {
    tabs('stats'); app.onclick = null;
    var h = backLink('#/') + pageHead('Progress', 'Your Stats', quest() ? '' : 'Craft mode: XP and ranks are hidden');
    if (!quest()) { app.innerHTML = h + '<div class="card"><p>You are in <b>Craft mode</b>: XP, levels and achievements are hidden, but your care is still tracked. Switch to Quest mode in <a href="#/settings">Settings</a> to see them.</p></div>'; app.focus(); return; }
    var xp = curXp(), li = curLevel(), rank = K.rankFor(li.level), ach = K.achievements(state, today());
    var sharpenings = state.xpEvents.filter(function (e) { return e.kind === 'sharpen'; }).length;
    h += '<section class="card level-card" aria-label="Level"><div class="row" style="flex-wrap:nowrap;align-items:center;gap:16px"><div class="rank-art">' + rankImg(li.level, 80) + '</div><div style="flex:1;min-width:0">' +
      '<div class="row between" style="margin-bottom:8px"><div><div class="kv-label">Level</div><div class="stat">' + li.level + '</div></div><div style="text-align:right"><div class="kv-label">Total XP</div><div class="xp-total">' + xp + ' XP</div></div></div>' +
      '<div class="xpbar" role="progressbar" aria-label="XP to next level" aria-valuemin="0" aria-valuemax="' + li.need + '" aria-valuenow="' + li.into + '"><i style="width:' + Math.round(li.into / li.need * 100) + '%"></i></div>' +
      '<p class="small muted" style="margin:6px 0 0">' + li.into + ' / ' + li.need + ' XP to next level</p><p class="small muted" style="margin:4px 0 0">' + esc(rank.title) + '</p></div></div></section>' +
      '<div class="tiles"><div class="tile"><div class="tile-ic" aria-hidden="true">\uD83D\uDD25</div><div class="tile-n o">' + K.careStreak(state, today()) + '</div><div class="small muted">Care streak (weeks)</div></div>' +
      '<div class="tile"><div class="tile-ic" aria-hidden="true">\u2B50</div><div class="tile-n y">' + ach.filter(function (a) { return a.earned; }).length + '</div><div class="small muted">Achievements</div></div>' +
      '<div class="tile"><div class="tile-ic" aria-hidden="true">\uD83D\uDDE1\uFE0F</div><div class="tile-n r">' + sharpenings + '</div><div class="small muted">Sharpenings</div></div></div>' +
      '<h2 class="sec-title" style="margin-top:24px">Achievements</h2><div class="ach-grid">' + ach.map(function (a) {
        return '<div class="ach-card' + (a.earned ? ' on' : '') + '"><div class="ach-ic" aria-hidden="true">' + (a.earned ? a.icon : '\uD83D\uDD12') + '</div><div class="ach-name">' + esc(a.name) + '</div><div class="small muted">' + esc(a.description) + '</div><div class="ach-xp">' + (a.earned ? '' : '') + '+' + a.xp + ' XP<span class="sr"> ' + (a.earned ? 'earned' : 'locked') + '</span></div></div>';
      }).join('') + '</div><p class="small muted">Achievement counts come from XP-earning sharpenings, so backdated or repeated logs cannot farm them. XP values and levels are placeholders for this demo.</p>' +
      '<section class="card stub" aria-label="Spendable currency"><h2>Whetstones (spendable)</h2><p class="muted small"><b>Coming soon, not live.</b> This would be earned only from verified sharpening orders, never from logging. It is separate from XP, which only shows craft rank.</p></section>';
    app.innerHTML = h; app.focus();
  }

  // ---------- XP Log (original: "XP History / All your earned experience") ----------
  function viewXp() {
    tabs('xp'); app.onclick = null;
    var ev = state.xpEvents.slice().reverse();
    var right = quest() ? '<div style="text-align:right"><div class="xp-total">' + curXp() + ' XP</div><div class="small muted">total earned</div></div>' : '';
    var h = pageHead('Knife Saver', 'XP History', 'All your earned experience', right);
    if (!quest()) h += '<div class="card"><p>XP is hidden in <b>Craft mode</b>. Switch to Quest mode in <a href="#/settings">Settings</a>.</p></div>';
    else if (!ev.length) h += '<div class="card empty"><div class="kanji" aria-hidden="true">\u5203</div><h2>No XP yet</h2><p class="muted small">Log a sharpening to earn your first XP.</p></div>';
    else h += '<ul class="plain xplist">' + ev.slice(0, 100).map(function (e) { return '<li class="xprow"><span><b>' + esc(e.note) + '</b><br><span class="small muted">' + esc(e.date) + '</span></span><b class="xpval">+' + e.xp + '</b></li>'; }).join('') + '</ul>';
    h += '<p class="small muted">Sharpening XP is capped at once per knife per interval, logs older than ' + K.XP_BACKDATE_DAYS + ' days earn none, and deleting a log removes its XP. Values are placeholders.</p>';
    app.innerHTML = h; app.focus();
  }

  // ---------- Settings ----------
  function download(name, type, content) {
    var blob = new Blob([content], { type: type });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function viewSettings() {
    tabs('settings'); app.onclick = null;
    var s = state.settings;
    app.innerHTML = pageHead('Knife Saver', 'Settings', 'Mode, reminders and your data') +
      '<section class="card"><h2>Account</h2><p class="muted small">Signed in as <b style="color:var(--text)">' + esc((getSession() || {}).name || 'Guest') + '</b> (demo sign-in, this browser only).</p><button id="signout">Sign out</button> <span class="small muted">Your knives stay on this device.</span></section>' +
      '<section class="card"><h2>Sound</h2><label class="check"><input type="checkbox" id="snd-on" ' + (window.SFX && window.SFX.on ? 'checked' : '') + '> Sound effects</label>' +
      '<div class="field"><label for="snd-vol">Volume</label><input id="snd-vol" type="range" min="0" max="100" value="' + Math.round((window.SFX ? window.SFX.volume : 0.6) * 100) + '" style="min-height:44px;padding:0"></div>' +
      '<button id="snd-test">Play sample</button> <span class="small muted">Includes a short vibration on Android phones. iPhones only play sound after you tap.</span></section>' +
      '<section class="card"><h2>Mode</h2><p class="muted small">Craft is a plain care tracker. Quest adds XP, ranks and achievements.</p>' +
      seg('mode', 'Mode', [['craft', 'Craft'], ['quest', 'Quest']], s.mode, 2) + '</section>' +
      '<section class="card stub"><div class="row between"><h2>Reminders</h2><span class="pill soon">Preview, not active</span></div><p class="muted small">Nothing is sent from this demo. For a working reminder today, export a calendar file below and open it in your calendar app.</p>' +
      '<label class="check"><input type="checkbox" id="r-email" ' + (s.email ? 'checked' : '') + '> Email me when a knife is due (preview)</label>' +
      '<label class="check"><input type="checkbox" id="r-push" ' + (s.push ? 'checked' : '') + '> Push notification when a knife is due (preview)</label>' +
      field('r-lead', 'Remind me this many days before', '<select id="r-lead">' + [3, 7, 14].map(function (n) { return '<option' + (s.leadDays === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select>') +
      '<button id="ics">Export reminders (.ics calendar file)</button></section>' +
      '<section class="card"><h2>Your data</h2><p class="muted small">Stored only in this browser. Clearing site data erases it. Last backup: <b style="color:var(--text)">' + esc(s.lastBackup || 'never') + '</b>.</p>' +
      '<div class="row"><button id="jsonx" class="primary">Export backup (JSON)</button><button id="jsoni">Import backup</button><input type="file" id="jfile" accept="application/json,.json" hidden></div>' +
      '<div class="row" style="margin-top:12px"><button id="csv">Export CSV</button><button id="seed2">Load sample knives</button><button id="reset" class="danger">Erase all data</button></div></section>' +
      '<section class="card"><h2>About</h2><p class="muted small">Independent prototype, not affiliated with any sharpening service. ' + PLACEHOLDER + ' Intervals, XP values and levels are placeholders. Logo, knife and chef artwork belong to the app\'s owner. Need a professional edge? See the <a href="https://www.korin.com/korin-sharpening-service" target="_blank" rel="noopener noreferrer">Korin sharpening service page (opens korin.com)</a>.</p></section>';
    app.focus();
    document.getElementById('signout').onclick = function () { setSession(null); sfx('tap'); route(); };
    document.getElementById('snd-on').onchange = function (e) { window.SFX.setOn(e.target.checked); if (e.target.checked) sfx('tap'); toast(e.target.checked ? 'Sound on.' : 'Sound off.'); };
    document.getElementById('snd-vol').oninput = function (e) { window.SFX.setVolume(e.target.value / 100); };
    document.getElementById('snd-vol').onchange = function () { sfx('xp'); };
    document.getElementById('snd-test').onclick = function () { sfx('sharpen'); setTimeout(function () { sfx('achievement'); }, 500); };
    app.querySelectorAll('input[name=mode]').forEach(function (r) { r.onchange = function () { s.mode = r.value; save(); toast('Switched to ' + cap(s.mode) + ' mode.'); }; });
    document.getElementById('r-email').onchange = function (e) { s.email = e.target.checked; save(); };
    document.getElementById('r-push').onchange = function (e) { s.push = e.target.checked; save(); };
    document.getElementById('r-lead').onchange = function (e) { s.leadDays = +e.target.value; save(); };
    document.getElementById('ics').onclick = function () {
      if (!state.knives.length) { toast('Add a knife first.', null, 'err'); return; }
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
        var obj; try { obj = JSON.parse(rd.result); } catch (e) { toast('That file is not valid JSON.', null, 'err'); return; }
        var err = K.validateBackup(obj); if (err) { toast(err, null, 'err'); return; }
        if (!confirm('Replace everything in this browser with the backup (' + obj.knives.length + ' knives)? Your current data is kept as a safety copy in this browser.')) return;
        try { localStorage.setItem(KEY + '-before-import-' + Date.now(), JSON.stringify(state)); } catch (e) { /* full */ }
        state = normalize(obj); save(); lastLevel = curLevel().level; toast('Backup imported.'); route();
      };
      rd.readAsText(f);
    };
    document.getElementById('seed2').onclick = seedDemo;
    document.getElementById('reset').onclick = function () { if (confirm('Erase all knives, logs and XP from this browser? Export a backup first if you want to keep them.')) { state = fresh(); save(); lastLevel = 1; toast('All data erased.'); viewSettings(); } };
  }

  function seedDemo() {
    var t = today();
    [['Gyuto 210', 'gyuto', 210, 'heavy', 'double', 'stainless', 40, 'Daily driver'], ['Yanagiba 270', 'yanagiba', 270, 'light', 'single', 'carbon', 120, ''], ['Petty 150', 'petty', 150, 'medium', 'double', 'powder', 20, '']].forEach(function (r) {
      state.knives.push({ id: uid(), name: r[0], type: r[1], bladeLength: r[2], usage: r[3], bevel: r[4], handedness: 'right', steel: r[5], customHRC: '', notes: r[7], createdAt: K.addDays(t, -r[6]), intervalAdjust: 1, shipment: [] });
    });
    save(); toast('Sample knives added.'); route();
  }

  // ---------- Demo sign-in (nothing is checked; only a display name is kept in this browser) ----------
  function viewLogin() {
    document.body.classList.add('logged-out'); app.onclick = null;
    app.innerHTML = '<div class="login"><img class="login-logo" src="icons/icon-512.png" alt="KnifeSaver" width="120" height="120">' +
      '<p class="eyebrow" style="text-align:center">Knife Saver</p><h1 style="text-align:center;font-size:1.875rem;letter-spacing:-.025em">Welcome back</h1>' +
      '<p class="sub" style="text-align:center;margin:4px 0 16px">Sign in to keep your knives sharp</p>' +
      '<div class="card stub small" role="note"><b>Demo sign-in.</b> Type anything: nothing is checked, stored or sent anywhere, and there are no real accounts. Please do not enter a real password.</div>' +
      '<form id="lgform" novalidate>' +
      field('lg-name', 'Display name', '<input id="lg-name" name="name" maxlength="40" autocomplete="off" autocapitalize="words" placeholder="e.g. Chef Sam">') +
      field('lg-email', 'Email (anything)', '<input id="lg-email" name="email" type="email" autocomplete="off" placeholder="you@example.com">') +
      field('lg-pass', 'Password (anything)', '<input id="lg-pass" name="pass" type="password" autocomplete="off" placeholder="not checked">') +
      '<p id="lgerr" class="small" style="color:var(--bad)" role="alert"></p>' +
      '<button class="primary" type="submit">Sign in</button></form>' +
      '<p style="text-align:center"><button id="guest" class="ghost">Continue as guest</button></p></div>';
    var go = function (name) {
      setSession({ name: name, at: today() }); document.body.classList.remove('logged-out'); sfx('login'); toast('Welcome, ' + name + '.');
      location.hash = '#/'; route();
    };
    document.getElementById('lgform').onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, name = f.name.value.trim() || (f.email.value.split('@')[0] || '').trim();
      f.pass.value = ''; f.email.value = ''; // never kept
      if (!name) { document.getElementById('lgerr').textContent = 'Enter a display name to continue (or use guest).'; sfx('error'); f.name.focus(); return; }
      go(name.slice(0, 40));
    };
    document.getElementById('guest').onclick = function () { go('Guest'); };
    app.focus();
  }

  function route() {
    var h = location.hash.replace(/^#/, '') || '/', p = h.split('/');
    document.onkeydown = null; document.body.classList.remove('sheet-open');
    if (!getSession()) { viewLogin(); return; }
    document.body.classList.remove('logged-out');
    if (p[1] === 'knife' && p[2]) viewKnife(p[2]);
    else if (p[1] === 'edit' && p[2]) viewForm(p[2]);
    else if (p[1] === 'add') viewForm(null);
    else if (p[1] === 'stats' || p[1] === 'progress') viewStats();
    else if (p[1] === 'xp') viewXp();
    else if (p[1] === 'settings') viewSettings();
    else viewHome();
    window.scrollTo(0, 0);
  }
  document.addEventListener('click', function (e) { if (e.target.closest('.tabs a, .nav-add, .seg span, .back a, button.ghost, [data-act=up], [data-act=down], [data-act=logsheet], [data-act=closesheet]')) sfx('tap'); });
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
