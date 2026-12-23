const test = require('node:test');
const assert = require('node:assert');
const KS = require('./logic.js');

const knife = (o) => Object.assign({ id: 'k1', name: 'Gyuto', usage: 'medium', steel: 'none', createdAt: '2026-01-01' }, o);
const state = (o) => Object.assign({ knives: [], logs: [], xpEvents: [], tests: [] }, o);

test('interval is always 30-180 days and varies with usage and steel', () => {
  for (const usage of ['light', 'medium', 'heavy'])
    for (const steel of Object.keys(KS.STEELS)) {
      const d = KS.intervalDays(knife({ usage, steel }));
      assert.ok(d >= 30 && d <= 180, `${usage}/${steel} -> ${d}`);
    }
  assert.ok(KS.intervalDays(knife({ usage: 'heavy' })) < KS.intervalDays(knife({ usage: 'light' })));
  assert.ok(KS.intervalDays(knife({ steel: 'powder' })) > KS.intervalDays(knife({ steel: 'soft_stainless' })));
  assert.equal(KS.intervalDays(knife({ usage: 'light', customHRC: 66, intervalAdjust: 1.4 })), 180);
  assert.equal(KS.intervalDays(knife({ usage: 'heavy', customHRC: 50, intervalAdjust: 0.6 })), 30);
});

test('custom HRC overrides the steel preset', () => {
  assert.equal(KS.knifeHRC(knife({ steel: 'stainless', customHRC: '64' })), 64);
  assert.equal(KS.knifeHRC(knife({ steel: 'stainless' })), 60);
  assert.equal(KS.knifeHRC(knife({})), null);
});

test('due date runs from the last sharpening, not honing', () => {
  const k = knife({});
  const logs = [{ knifeId: 'k1', method: 'whetstone', date: '2026-03-01' }, { knifeId: 'k1', method: 'honing_rod', date: '2026-04-01' }];
  assert.equal(KS.lastSharpened(logs, 'k1'), '2026-03-01');
  assert.equal(KS.dueDate(k, logs), KS.addDays('2026-03-01', 75));
  assert.equal(KS.dueDate(k, []), KS.addDays('2026-01-01', 75));
});

test('due status labels', () => {
  const k = knife({ createdAt: '2026-01-01' }); // due 2026-03-17
  assert.equal(KS.dueStatus(k, [], '2026-03-17').key, 'today');
  assert.equal(KS.dueStatus(k, [], '2026-03-10').key, 'soon');
  assert.equal(KS.dueStatus(k, [], '2026-02-01').key, 'ok');
  assert.match(KS.dueStatus(k, [], '2026-03-20').label, /Overdue by 3 days/);
});

test('sharpness test nudges the interval within bounds', () => {
  assert.ok(KS.applySharpnessTest(knife({}), 'sharp') > 1);
  assert.ok(KS.applySharpnessTest(knife({}), 'dull') < 1);
  assert.equal(KS.applySharpnessTest(knife({ intervalAdjust: 1.4 }), 'sharp'), 1.4);
  assert.equal(KS.applySharpnessTest(knife({ intervalAdjust: 0.6 }), 'dull'), 0.6);
});

test('on-time window is 7 days before to 14 days after due', () => {
  assert.ok(KS.inOnTimeWindow('2026-03-10', '2026-03-17'));
  assert.ok(!KS.inOnTimeWindow('2026-03-09', '2026-03-17'));
  assert.ok(KS.inOnTimeWindow('2026-03-31', '2026-03-17'));
  assert.ok(!KS.inOnTimeWindow('2026-04-01', '2026-03-17'));
});

test('sharpening XP is capped at one per knife per interval, on-time bonus included once', () => {
  const k = knife({ createdAt: '2026-01-01' });
  const s = state({ knives: [k] });
  const first = KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-03-15' });
  assert.deepEqual(first.map((e) => e.kind), ['sharpen', 'ontime']);
  s.xpEvents.push(...first);
  s.logs.push({ knifeId: 'k1', method: 'whetstone', date: '2026-03-15' });
  const again = KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-03-20' });
  assert.equal(again.length, 0, 'second sharpening inside the interval earns nothing');
  const later = KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-06-15' });
  assert.equal(later[0].kind, 'sharpen');
});

test('early or very late sharpening gets base XP but no on-time bonus', () => {
  const k = knife({ createdAt: '2026-01-01' });
  const s = state({ knives: [k] });
  assert.deepEqual(KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-01-20' }).map((e) => e.kind), ['sharpen']);
  assert.deepEqual(KS.xpForSharpening(s, k, { method: 'professional', date: '2026-06-01' }).map((e) => e.kind), ['sharpen']);
});

test('honing XP is small and limited to once a week per knife', () => {
  const k = knife({});
  const s = state({ knives: [k] });
  const a = KS.xpForSharpening(s, k, { method: 'honing_rod', date: '2026-02-01' });
  assert.equal(a[0].xp, KS.XP.hone);
  s.xpEvents.push(...a);
  assert.equal(KS.xpForSharpening(s, k, { method: 'strop', date: '2026-02-05' }).length, 0);
  assert.equal(KS.xpForSharpening(s, k, { method: 'honing_rod', date: '2026-02-08' }).length, 1);
});

test('levels cost about 100*L and titles climb Deshi to Master', () => {
  assert.equal(KS.levelInfo(0).level, 1);
  assert.equal(KS.levelInfo(99).level, 1);
  assert.equal(KS.levelInfo(100).level, 2);
  assert.equal(KS.levelInfo(300).level, 3);
  assert.equal(KS.levelInfo(300).into, 0);
  assert.deepEqual([1, 2, 3, 5, 6, 9, 10, 20].map(KS.titleFor),
    ['Deshi', 'Deshi', 'Apprentice', 'Apprentice', 'Journeyman', 'Journeyman', 'Master', 'Master']);
  assert.ok(!['Dishwasher'].includes(KS.titleFor(1)));
});

test('weekly care streak forgives a single missed week and ignores an empty current week', () => {
  const logs = (dates) => dates.map((date) => ({ knifeId: 'k1', method: 'honing_rod', date }));
  // weeks of Mon 2026-02-02, 02-09, 02-16 all active; today is Wed of the next (empty) week
  assert.equal(KS.careStreak(state({ logs: logs(['2026-02-03', '2026-02-10', '2026-02-17']) }), '2026-02-25'), 3);
  // one gap week forgiven
  assert.equal(KS.careStreak(state({ logs: logs(['2026-02-03', '2026-02-17']) }), '2026-02-18'), 2);
  // two empty weeks in a row end the run
  assert.equal(KS.careStreak(state({ logs: logs(['2026-01-06', '2026-02-17']) }), '2026-02-18'), 1);
  assert.equal(KS.careStreak(state(), '2026-02-18'), 0);
});

test('week bonus is awarded once per week and only with a streak of 2+', () => {
  const s = state({ logs: [{ knifeId: 'k1', method: 'honing_rod', date: '2026-02-03' }, { knifeId: 'k1', method: 'honing_rod', date: '2026-02-10' }] });
  const b = KS.weekBonusDue(s, '2026-02-10');
  assert.equal(b.length, 1);
  s.xpEvents.push(b[0]);
  assert.equal(KS.weekBonusDue(s, '2026-02-11').length, 0);
  assert.equal(KS.weekBonusDue(state({ logs: [{ knifeId: 'k1', method: 'honing_rod', date: '2026-02-03' }] }), '2026-02-03').length, 0);
});

test('shipment timeline orders stages and reports the current one', () => {
  let k = knife({});
  k.shipment = KS.setStage(k, 'received', '2026-03-05');
  k.shipment = KS.setStage(k, 'sent', '2026-03-01');
  assert.deepEqual(k.shipment.map((e) => e.stage), ['sent', 'received']);
  assert.equal(KS.currentStage(k), 'received');
  k.shipment = KS.setStage(k, 'received', '2026-03-06');
  assert.equal(k.shipment.length, 2);
  assert.equal(KS.currentStage(knife({})), null);
});

test('CSV quotes cells and neutralises formula injection', () => {
  assert.equal(KS.csvCell('a,b'), '"a,b"');
  assert.equal(KS.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(KS.csvCell('=1+1'), "'=1+1");
  const s = state({ knives: [knife({ name: '=HYPERLINK("x")', type: 'gyuto', bladeLength: 210, bevel: 'double', handedness: 'right' })] });
  const csv = KS.exportCSV(s, '2026-02-01');
  assert.ok(csv.split('\r\n').length === 2);
  assert.ok(csv.includes("'=HYPERLINK"));
});

test('achievements mirror the original list and are counted from XP events, not raw logs', () => {
  assert.equal(KS.ACHIEVEMENTS.length, 17);
  assert.equal(KS.ACHIEVEMENTS.find((a) => a.id === 'first_sharpen').xp, 50);
  const s = state({ knives: [knife({})] });
  assert.equal(KS.newAchievements(s, '2026-03-01').length, 0);
  // 100 backdated logs with no XP events earn nothing
  for (let i = 0; i < 100; i++) s.logs.push({ knifeId: 'k1', method: 'professional', date: '2024-01-01' });
  assert.equal(KS.newAchievements(s, '2026-03-01').length, 0, 'backdated logs cannot farm achievements');
  s.xpEvents.push({ kind: 'sharpen', xp: 50, knifeId: 'k1', date: '2026-02-20', method: 'professional', logId: 'L1' });
  const got = KS.newAchievements(s, '2026-03-01').map((a) => a.key).sort();
  assert.deepEqual(got, ['first_professional_sharpening', 'first_sharpen']);
  s.xpEvents.push(...KS.newAchievements(s, '2026-03-01'));
  assert.equal(KS.newAchievements(s, '2026-03-01').length, 0, 'each achievement pays out once');
});

test('on-time run counts consecutive on-time sharpenings', () => {
  const s = state({ knives: [knife({})] });
  const add = (d, id, on) => { s.xpEvents.push({ kind: 'sharpen', xp: 50, knifeId: 'k1', date: d, logId: id, method: 'whetstone' }); if (on) s.xpEvents.push({ kind: 'ontime', xp: 25, knifeId: 'k1', date: d, logId: id }); };
  add('2026-01-01', 'a', true); add('2026-02-01', 'b', true); add('2026-03-01', 'c', true);
  assert.ok(KS.newAchievements(s, '2026-03-02').some((a) => a.key === 'streak_3'));
  const t = state({ knives: [knife({})] });
  t.xpEvents.push({ kind: 'sharpen', xp: 50, knifeId: 'k1', date: '2026-01-01', logId: 'x', method: 'whetstone' });
  assert.ok(!KS.newAchievements(t, '2026-03-02').some((a) => a.key === 'streak_3'));
});

test('chef ranks follow the original bands of five levels', () => {
  assert.equal(KS.rankFor(1).title, 'Culinary Student');
  assert.equal(KS.rankFor(5).title, 'Culinary Student');
  assert.equal(KS.rankFor(6).title, 'Dishwasher');
  assert.equal(KS.rankFor(26).title, 'Owner Chef');
  assert.equal(KS.rankFor(99).title, 'Owner Chef');
  assert.equal(KS.RANKS.length, 6);
});
test('theme colour pairs meet WCAG AA 4.5:1', () => {
  const pairs = [
    ['#ECE7DF', '#12100F'], ['#B8AFA1', '#12100F'], ['#B8AFA1', '#1C1917'],
    ['#FF7A62', '#12100F'], ['#FF7A62', '#1C1917'], ['#12100F', '#FF7A62'],
    ['#ECE7DF', '#1C1917'], ['#E8C874', '#1C1917']
  ];
  for (const [fg, bg] of pairs) assert.ok(KS.contrast(fg, bg) >= 4.5, `${fg} on ${bg} = ${KS.contrast(fg, bg).toFixed(2)}`);
});

// ---------- review fixes ----------
test('backdating cannot dodge the per-interval cap (cap is symmetric)', () => {
  const k = knife({ createdAt: '2026-01-01' });
  const s = state({ knives: [k] });
  s.xpEvents.push(...KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-03-15' }, '2026-03-15'));
  assert.equal(KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-03-01' }, '2026-03-16').length, 0);
});

test('logs older than 30 days are recorded but earn no XP', () => {
  const k = knife({ createdAt: '2025-01-01' });
  const s = state({ knives: [k] });
  assert.equal(KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-01-01' }, '2026-03-01').length, 0);
  assert.ok(KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-02-15' }, '2026-03-01').length > 0);
  assert.equal(KS.xpForSharpening(s, k, { method: 'whetstone', date: '2026-03-05' }, '2026-03-01').length, 0, 'future dates earn nothing');
});

test('backfilled weeks earn no streak bonus', () => {
  const s = state({ logs: [{ knifeId: 'k1', method: 'honing_rod', date: '2026-02-03' }, { knifeId: 'k1', method: 'honing_rod', date: '2026-02-10' }] });
  assert.equal(KS.weekBonusDue(s, '2026-02-10', '2026-02-12').length, 1);
  assert.equal(KS.weekBonusDue(s, '2026-02-10', '2026-03-30').length, 0);
});

test('add-knife XP is once per distinct name and type', () => {
  const a = knife({ id: 'a', name: 'My Gyuto', type: 'gyuto' });
  const first = KS.xpForNewKnife(a, []);
  assert.equal(first.length, 1);
  assert.equal(KS.xpForNewKnife(knife({ id: 'b', name: ' my gyuto ', type: 'gyuto' }), first).length, 0);
  assert.equal(KS.xpForNewKnife(knife({ id: 'c', name: 'My Gyuto', type: 'santoku' }), first).length, 1);
});

test('deleting a log takes back exactly the XP tied to it', () => {
  const s = state({ xpEvents: [{ kind: 'add', xp: 10 }, { kind: 'sharpen', xp: 50, logId: 'L1' }, { kind: 'ontime', xp: 25, logId: 'L1' }, { kind: 'hone', xp: 5, logId: 'L2' }] });
  const gone = KS.removeLogXp(s, 'L1');
  assert.equal(gone.length, 2);
  assert.equal(KS.totalXp(s.xpEvents), 15);
});

test('due window is 7 days before to 14 days after the due date', () => {
  const w = KS.dueWindow(knife({ createdAt: '2026-01-01' }), []);
  assert.equal(w.due, '2026-03-17');
  assert.equal(w.from, '2026-03-10');
  assert.equal(w.to, '2026-03-31');
});

test('.ics export has one event per knife with an alarm and escaped text', () => {
  const s = state({ knives: [knife({ id: 'k1', name: 'Gyuto, 210; "main"' })] });
  const ics = KS.exportICS(s, 7, '20260101T000000Z');
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.ok(ics.includes('TRIGGER:-P7D'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20260317'));
  assert.ok(ics.includes('Gyuto\\, 210\\; "main"'));
});

test('backup validation accepts good data and rejects junk', () => {
  assert.equal(KS.validateBackup(state({ knives: [knife({})], schemaVersion: 1 })), null);
  assert.ok(KS.validateBackup(null));
  assert.ok(KS.validateBackup({ knives: 'x' }));
  assert.ok(KS.validateBackup(state({ knives: [{ id: 5 }] })));
  assert.ok(KS.validateBackup(Object.assign(state(), { schemaVersion: 99 })));
});

test('control border and new accent colours meet contrast targets', () => {
  for (const bg of ['#0C0B0A', '#1C1917', '#12100F']) assert.ok(KS.contrast('#8A8076', bg) >= 3, bg);
});

test('restyled (original-look) palette: text >= 4.5:1, controls >= 3:1', () => {
  const bgs = ['#0A0A0A', '#141414'];
  const text = { white: '#FFFFFF', muted: '#A3A3A3', subtle: '#8F8F8F', red400: '#F87171', amber: '#FBBF24', emerald: '#34D399' };
  for (const bg of bgs) for (const [n, c] of Object.entries(text)) assert.ok(KS.contrast(c, bg) >= 4.5, `${n} on ${bg} = ${KS.contrast(c, bg).toFixed(2)}`);
  assert.ok(KS.contrast('#FFFFFF', '#DC2626') >= 4.5, 'white on red-600 button');
  assert.ok(KS.contrast('#0A0A0A', '#FBBF24') >= 4.5, 'dark text on amber "due today" pill');
  for (const bg of ['#0A0A0A', '#141414', '#1A1A1A']) assert.ok(KS.contrast('#8A8A8A', bg) >= 3, `control border on ${bg}`);
});

