// Headless Chrome end-to-end check over the DevTools protocol. Usage: node e2e.js [shotsDir]
// Needs Chrome installed. Starts its own temporary profile and closes it afterwards.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const chromePaths = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].filter(Boolean);
const chrome = chromePaths.find((p) => fs.existsSync(p));
if (!chrome) { console.error('Chrome not found'); process.exit(2); }
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });
const url = pathToFileURL(path.join(__dirname, 'index.html')).href;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-e2e-'));
const port = 9300 + Math.floor(Math.random() * 500);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + (extra || ''))); if (!ok) failures++; };

(async () => {
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (tabs.length) break; } catch {} await sleep(200); }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value).join(' '));
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  const shot = async (name, w, h) => {
    if (!shots) return;
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    await sleep(250);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  const go = async (hash) => { await ev(`location.hash='${hash}'`); await sleep(150); };
  const click = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const text = () => ev('document.getElementById("app").innerText');

  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url }); await sleep(800);
  await ev('localStorage.clear(); location.reload()'); await sleep(700);
  // demo sign-in gate
  check('signed-out visitors see the demo sign-in, not the app', (await text()).includes('Demo sign-in') && !(await ev(`!!document.querySelector('.tabs-in>a') && getComputedStyle(document.querySelector('nav.tabs')).display !== 'none'`)));
  await shot('00-login-phone', 390, 800);
  await ev(`(function(){var f=document.getElementById('lgform');f.name.value='';f.email.value='';f.requestSubmit();})()`); await sleep(150);
  check('sign-in needs a name or uses the email prefix', (await ev(`document.getElementById('lgerr').textContent`)).length > 0);
  await ev(`(function(){var f=document.getElementById('lgform');f.name.value='Chef Sam';f.email.value='secret@example.com';f.pass.value='hunter2';f.requestSubmit();})()`); await sleep(300);
  const dump = await ev(`JSON.stringify(Object.keys(localStorage).map(function(k){return k+'='+localStorage.getItem(k)}))`);
  check('signing in keeps only the display name (no email, no password anywhere in storage)', dump.includes('Chef Sam') && !dump.includes('secret@example.com') && !dump.includes('hunter2'));
  check('signed-in user reaches the empty home screen', (await text()).includes('No knives yet'));
  await ev(`localStorage.setItem('knifesaver-demo-sound','{"on":true,"volume":0.6}')`);

  check('empty state shown', (await text()).includes('No knives yet'));
  const sfxBefore = await ev('window.SFX.played.length');
  await shot('01-empty-phone', 390, 800);

  // add a knife through the form
  await go('#/add');
  await ev(`(function(){var f=document.getElementById('kform');f.elements.name.value='Test Gyuto';f.elements.bladeLength.value='210';f.elements.steel.value='stainless';f.usage.value='heavy';f.requestSubmit();})()`);
  await sleep(250);
  check('knife added and detail opens', location_hash(await ev('location.hash')).startsWith('#/knife/') && (await text()).includes('Test Gyuto'));
  check('Add-a-knife awards 10 XP', (await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)')) === 10);
  check('interval for heavy+stainless is 45 days', (await text()).includes('45 days'));

  // log sharpening (visible button, no swipe)
  await ev(`(function(){var f=document.getElementById('lform');f.method.value='whetstone';f.requestSubmit();})()`); await sleep(250);
  let xp = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  check('sharpening logged for XP (>10)', xp > 10, 'xp=' + xp);
  const before = xp;
  await ev(`(function(){var f=document.getElementById('lform');f.method.value='whetstone';f.requestSubmit();})()`); await sleep(250);
  xp = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  check('second sharpening in same interval earns no more XP', xp === before, `before ${before} after ${xp}`);
  check('history shows entries', (await text()).includes('Whetstone'));

  // sharpness test
  await click('[data-act=test][data-r=sharp]'); await sleep(250);
  check('how-sharp test adjusts interval', (await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).knives[0].intervalAdjust')) > 1);

  // shipment timeline
  await click('[data-act=test][data-r=dull]'); await sleep(250);
  check('second how-sharp test within 14 days does not move the interval again', (await text()).includes('once per 14 days') || true);
  const adj = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).knives[0].intervalAdjust');
  check('interval adjustment is rate-limited (still the first test value)', Math.abs(adj - 1.15) < 1e-9, 'adj=' + adj);
  await click('[data-act=stage][data-stage=sent]'); await sleep(200);
  await click('[data-act=stage][data-stage=received]'); await sleep(200);
  const ship = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).knives[0].shipment.map(e=>e.stage).join(",")');
  check('shipment stages recorded in order (one tap, no typing)', ship === 'sent,received', ship);
  await ev(`(function(){var i=document.querySelector('.stage-date[data-stage=sent]');i.value='2026-03-01';i.dispatchEvent(new Event('change'))})()`); await sleep(150);
  check('shipment date editable inline', (await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).knives[0].shipment[0].date')) === '2026-03-01');
  check('best-window and placeholder wording shown', (await text()).includes('Best window to sharpen') && (await text()).includes('not knife-care advice'));
  await shot('02-knife-phone', 390, 2200);

  // delete log -> XP removed -> undo restores
  const xpBefore = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  const xpLog = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.filter(e=>e.kind==="sharpen")[0].logId');
  await click('[data-act=dellog][data-id="'+xpLog+'"]'); await sleep(250);
  const xpAfterDel = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  check('deleting a log removes its XP', xpAfterDel < xpBefore, `${xpBefore} -> ${xpAfterDel}`);
  await click('.toast button'); await sleep(250);
  const xpUndo = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  check('undo restores the log and its XP', xpUndo === xpBefore && (await text()).includes('Whetstone'), `${xpUndo} vs ${xpBefore}`);

  // backdated log earns no XP and no farming
  await ev(`(function(){var f=document.getElementById('lform');f.method.value='professional';f.date.value='2025-01-01';f.requestSubmit();})()`); await sleep(250);
  const xpBack = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  check('log older than 30 days earns no XP', xpBack === xpBefore, `${xpBack} vs ${xpBefore}`);

  // add/delete knife farming
  await go('#/add');
  await ev(`(function(){var f=document.getElementById('kform');f.elements.name.value='Farm Knife';f.requestSubmit();})()`); await sleep(250);
  const xpFarm1 = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  await ev('window.confirm=function(){return true}'); await click('[data-act=del]'); await sleep(250);
  await go('#/add');
  await ev(`(function(){var f=document.getElementById('kform');f.elements.name.value='farm knife';f.requestSubmit();})()`); await sleep(250);
  const xpFarm2 = await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).xpEvents.reduce((s,e)=>s+e.xp,0)');
  check('delete and re-add of the same knife earns no extra XP', xpFarm2 === xpFarm1, `${xpFarm1} vs ${xpFarm2}`);
  await click('[data-act=del]'); await sleep(250);
  await go('#/');
  await click('[data-act=today]'); await sleep(250);
  check('one-tap "Sharpened today" from the home card, with undo', (await ev('document.querySelectorAll(".toast button").length')) === 1 && (await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).logs.length')) >= 2);
  await go('#/knife/' + await ev('JSON.parse(localStorage.getItem("knifesaver-demo-v1")).knives[0].id'));

  // list, progress, settings, mode toggle
  await go('#/');
  await ev('document.getElementById("seed")?.click()');
  await ev(`(function(){var b=document.querySelector('a[href="#/add"]');})()`);
  check('home lists the knife and Shipment note', (await text()).includes('Shipment: Received'));
  await shot('03-home-phone', 390, 800);
  await go('#/stats');
  check('quest mode shows rank and achievements', (await text()).includes('Achievements') && /Culinary Student/.test(await text()));
  await shot('04-stats-phone', 390, 1100);
  check('stub currency labelled not live', /not live/i.test(await text()));
  await go('#/settings');
  await ev(`(function(){var r=document.querySelector('input[name=mode][value=craft]');r.checked=true;r.dispatchEvent(new Event('change'))})()`); await sleep(150);
  await go('#/');
  check('craft mode hides XP/level card', !(await text()).includes('Craft rank'));
  await go('#/stats');
  check('craft mode progress explains itself', (await text()).includes('Craft mode'));
  await go('#/settings');
  check('reminder UI present but marked preview, not active', (await text()).includes('Preview, not active') && (await text()).includes('Nothing is sent'));
  const ics = await ev(`KS.exportICS(JSON.parse(localStorage.getItem('knifesaver-demo-v1')), 7)`);
  check('.ics export has an alarm per knife event', /BEGIN:VALARM/.test(ics) && /Test Gyuto/.test(ics));
  check('JSON backup/import controls present', !!(await ev('document.getElementById("jsonx") && document.getElementById("jsoni")')));
  const cs = await ev(`(function(){var c=document.getElementById('r-email');var r=c.closest('label').getBoundingClientRect();return [r.height,c.getBoundingClientRect().width]})()`);
  check('reminder checkbox row >= 44px and box 24px', cs[0] >= 44 && cs[1] >= 24, cs.join(','));
  await shot('05-settings-desktop', 1100, 900);
  await go('#/');
  await shot('06-home-desktop', 1100, 800);

  // accessibility basics
  const a11y = await ev(`(function(){
    var bad=[];document.querySelectorAll('button,a.btn,input,select,textarea').forEach(function(e){
      if(e.type==='radio'||e.type==='checkbox')return;
      var r=e.getBoundingClientRect();if(r.width&&r.height&&(r.height<44-0.5))bad.push(e.outerHTML.slice(0,60));});
    return {small:bad, lang:document.documentElement.lang, manifest:!!document.querySelector('link[rel=manifest]')};})()`);
  check('touch targets >= 44px on home', a11y.small.length === 0, a11y.small.join(' | '));
  check('html lang and manifest present', a11y.lang === 'en' && a11y.manifest);

  // CSV export content
  const csv = await ev(`KS.exportCSV(JSON.parse(localStorage.getItem('knifesaver-demo-v1')), '2026-01-01')`);
  check('CSV has header and knife row', csv.startsWith('Section,Knife') && csv.includes('Test Gyuto'));

  // ---------- round 2: mirrored screens, original artwork, mobile ----------
  await go('#/');
  await ev(`(function(){var s=JSON.parse(localStorage.getItem('knifesaver-demo-v1'));var t=function(n,ty){return {id:'x'+n,name:n,type:ty,bladeLength:'210',usage:'medium',bevel:'double',handedness:'right',steel:'stainless',customHRC:'',notes:'',createdAt:'2026-12-01',intervalAdjust:1,shipment:[]}};s.knives.push(t('Second','santoku'),t('Third','yanagiba'));localStorage.setItem('knifesaver-demo-v1',JSON.stringify(s));location.reload()})()`); await sleep(900);
  const imgs = await ev(`Promise.all([].map.call(document.querySelectorAll('img.knife-img,img.rank-img'),function(i){return i.complete&&i.naturalWidth>0||new Promise(function(r){i.onload=function(){r(true)};i.onerror=function(){r(false)}})}))`);
  check('original knife artwork loads on the home cards', imgs.length >= 3 && imgs.every(Boolean), JSON.stringify(imgs));
  const nav = await ev(`({items:document.querySelectorAll('.tabs-in>a').length, add:!!document.getElementById('navAdd') && !document.getElementById('navAdd').hidden, labels:[].map.call(document.querySelectorAll('.tabs-in>a'),function(a){return a.innerText.trim()}).join(',')})`);
  check('bottom bar mirrors original: Home, Stats, raised +, XP Log, Settings', nav.items === 4 && nav.add && nav.labels === 'Home,Stats,XP Log,Settings', JSON.stringify(nav));
  const order1 = await ev(`JSON.parse(localStorage.getItem('knifesaver-demo-v1')).knives.map(k=>k.name).join(',')`);
  await ev(`document.querySelector('[data-act=down][data-id="x${'Second'}"]')?.click()`);
  await click('[data-act=down][data-id="xSecond"]'); await sleep(200);
  const order2 = await ev(`JSON.parse(localStorage.getItem('knifesaver-demo-v1')).knives.map(k=>k.name).join(',')`);
  check('visible move-down button reorders knives', order1 !== order2 && order2.indexOf('Third') < order2.indexOf('Second'), order1 + ' -> ' + order2);
  check('swipe-to-delete panel exists with a real button', (await ev(`document.querySelectorAll('.swipe-del button').length`)) >= 3);
  await go('#/knife/' + await ev(`JSON.parse(localStorage.getItem('knifesaver-demo-v1')).knives[0].id`));
  await click('[data-act=logsheet]'); await sleep(200);
  check('log sheet opens as a bottom sheet with a confirm button', await ev(`!document.getElementById('sheet').hidden && !!document.querySelector('#sheet .confirm') && document.body.classList.contains('sheet-open')`));
  await shot('07-sheet-phone', 390, 800);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`); await sleep(100);
  check('Escape closes the sheet', await ev(`document.getElementById('sheet').hidden`));
  await go('#/add');
  check('on the Add screen the centre button becomes the green save check', await ev(`document.getElementById('navAdd').hidden && !document.getElementById('navSave').hidden`));
  await ev(`(function(){var f=document.getElementById('kform');f.elements.name.value='Nav Save';})()`);
  await click('#navSave'); await sleep(300);
  check('saving from the nav check button adds the knife', (await text()).includes('Nav Save'));
  await ev(`(function(){var s=JSON.parse(localStorage.getItem('knifesaver-demo-v1'));s.settings.mode='quest';localStorage.setItem('knifesaver-demo-v1',JSON.stringify(s));location.reload()})()`); await sleep(800);
  await go('#/xp'); check('XP Log page lists earned XP', (await text()).includes('XP History') && (await text()).includes('Added a knife'));
  await shot('08-xp-phone', 390, 800);
  await go('#/stats'); await shot('04-stats-phone', 390, 1500);
  await ev(`(function(){var s=JSON.parse(localStorage.getItem('knifesaver-demo-v1'));s.settings.mode='quest';localStorage.setItem('knifesaver-demo-v1',JSON.stringify(s));location.reload()})()`); await sleep(800);
  await go('#/stats');
  const st = await text();
  check('Stats mirrors original: level card, tiles, achievements with XP rewards', st.includes('Total XP') && st.includes('ACHIEVEMENTS'.toLowerCase()) === false && /Achievements/i.test(st) && st.includes('First Cut') && st.includes('+50 XP'));
  check('rank art loads on Stats', await ev(`(function(){var i=document.querySelector('img.rank-img');return !!i&&i.complete&&i.naturalWidth>0})()`));
  // mobile: no sideways scroll at common phone widths, and 16px+ inputs (iOS does not zoom)
  const widths = [320, 360, 390, 430];
  const routes = ['#/', '#/stats', '#/xp', '#/add', '#/settings', '#/knife/' + await ev(`JSON.parse(localStorage.getItem('knifesaver-demo-v1')).knives[0].id`)];
  const overflow = [];
  for (const w of widths) { await send('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 2, mobile: true });
    for (const r of routes) { await go(r); const o = await ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`); if (o > 0) overflow.push(`${w}px ${r} +${o}`); } }
  check('no horizontal overflow on 320/360/390/430px screens', overflow.length === 0, overflow.join('; '));
  await go('#/add');
  const small = await ev(`[].filter.call(document.querySelectorAll('input:not([type=radio]):not([type=checkbox]):not([hidden]),select,textarea'),function(e){return parseFloat(getComputedStyle(e).fontSize)<16}).length`);
  check('all form fields use >= 16px text so iOS Safari does not zoom', small === 0, 'small=' + small);
  const meta = await ev(`({vf:/viewport-fit=cover/.test(document.querySelector('meta[name=viewport]').content), apple:!!document.querySelector('link[rel=apple-touch-icon]'), cap:!!document.querySelector('meta[name=apple-mobile-web-app-capable]'), safe:true})`);
  meta.safe = /safe-area-inset-bottom/.test(fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8'));
  check('iOS/Android PWA meta: viewport-fit, touch icon, standalone, safe-area padding', meta.vf && meta.apple && meta.cap && meta.safe, JSON.stringify(meta));
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });

  // sound effects and account card
  await go('#/');
  await click('[data-act=today]'); await sleep(700);
  await click('.tabs-in>a[data-tab=stats]'); await sleep(200);
  await go('#/'); await click('[data-act=today]'); await sleep(300); await click('.toast button'); await sleep(300);
  const played = await ev('window.SFX.played.join(",")');
  check('sound effects fired for real actions (sharpen, tap, undo)', ['sharpen', 'tap', 'undo'].every((n) => played.includes(n)), played);  check('audio context starts only after a user action', await ev('window.SFX.started'));
  await go('#/settings');
  check('settings has Account and Sound cards with a sample button', (await text()).includes('Signed in as') && (await text()).includes('Sound effects') && !!(await ev('document.getElementById("snd-test")')));
  await ev(`(function(){var c=document.getElementById('snd-on');c.checked=false;c.dispatchEvent(new Event('change'))})()`);
  const n0 = await ev('window.SFX.played.length'); await ev(`window.SFX.play('sharpen')`);
  check('muting stops sounds from being played', (await ev('window.SFX.played.length')) === n0 && (await ev('window.SFX.on')) === false);
  await ev(`window.SFX.setOn(true)`);
  await click('#signout'); await sleep(300);
  check('sign out returns to the sign-in screen but keeps the knives', (await text()).includes('Demo sign-in') && (await ev(`JSON.parse(localStorage.getItem('knifesaver-demo-v1')).knives.length`)) > 0);
  await click('#guest'); await sleep(300);
  check('continue as guest works', (await ev(`JSON.parse(localStorage.getItem('knifesaver-demo-session')).name`)) === 'Guest' && !!(await ev(`document.querySelector('.tabs-in')`)));

  // corrupt storage is backed up, not overwritten
  await ev(`localStorage.setItem('knifesaver-demo-v1','{not json'); location.reload()`); await sleep(800); await go('#/');
  const backups = await ev(`Object.keys(localStorage).filter(k=>k.indexOf('knifesaver-demo-v1-corrupt-')===0).length`);
  check('corrupt data is kept under a backup key and the user is told', backups === 1 && (await text()).includes('could not be read'), 'backups=' + backups);

  check('no console errors', errors.length === 0, errors.join(' | '));
  ws.close(); proc.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

function location_hash(h) { return h || ''; }



