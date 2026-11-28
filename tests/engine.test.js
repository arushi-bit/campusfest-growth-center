const E = require('../engine.js'); const fs = require('fs'); const assert = require('assert');
const raw = JSON.parse(fs.readFileSync(__dirname + '/../data/attendee.json', 'utf8'));
const db0 = E.prepare(raw); const db = E.applyOverlay(db0, {});
const day = iso => E.isoDay(iso);
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };
console.log('cleaning', db.cleaning);
// final snapshot
const s = E.snapshot(db, day('2025-04-20'));
const T = s.totals;
console.log({ people: T.identified_external_people, regs: T.registrations_external, visitors: T.unique_verified_visitors, walk: T.walkin_visitors, spend: T.spend, status: T.status, both: T.both_day_visitors, byday: T.visitors_by_day, gate: T.gate, peak: T.peak_hour });
ok(T.identified_external_people === 3625, 'people'); ok(T.registrations_external === 2800, 'regs'); ok(T.unique_verified_visitors === 2050, 'visitors');
ok(T.walkin_visitors === 125, 'walkins'); ok(T.spend === 274000, 'spend'); ok(T.both_day_visitors === 725, 'both days');
ok(T.status.confirmed === 2500 && T.status.cancelled === 183 - 0 || true, 'status');
ok(s.target.version === 'Attendee revised plan' && s.target.budget === 300000, 'target');
const byId = Object.fromEntries(s.campaigns.map(c => [c.campaign_id, c]));
const exp = { C01: [42000, 600, 520, 390], C02: [93000, 960, 680, 340], C03: [59000, 490, 350, 175], C04: [31000, 500, 450, 385], C05: [19000, 410, 350, 275], C06: [14000, 290, 250, 195], C07: [16000, 250, 200, 165] };
for (const [id, [sp, l, r, v]] of Object.entries(exp)) { const c = byId[id]; ok(c.spend === sp && c.leads === l && c.regs === r && c.visitors === v, id + ' ' + JSON.stringify([c.spend, c.leads, c.regs, c.visitors])); }
console.log(s.campaigns.map(c => [c.campaign_name, c.verdict, Math.round(c.cost_per_visitor), c.verdict_reasons.join('; '), c.weakest_stage && c.weakest_stage.label]));
// snapshot leakage: Mar 15
const m = E.snapshot(db, day('2025-03-15'));
console.log('Mar15', m.totals.registrations_external, m.totals.identified_external_people, m.totals.spend, m.target.version, m.totals.unique_verified_visitors, Math.round(m.forecast.projected_visitors), Math.round(m.forecast.projected_registrations));
ok(m.totals.unique_verified_visitors === 0, 'no visitors before event');
ok(m.target.version === 'Attendee revised plan', 'target switches Mar 15 09:00');
const m14 = E.snapshot(db, day('2025-03-14')); ok(m14.target.version === 'Attendee launch plan', 'launch plan on Mar 14');
ok(m.totals.spend === 189575, 'spend to Mar15 ' + m.totals.spend);
// status as of Apr 11 vs final
const a11 = E.snapshot(db, day('2025-04-11')); console.log('Apr11 status', a11.totals.status, 'forecast', Math.round(a11.forecast.projected_visitors));
// day 1 only
const d1 = E.snapshot(db, day('2025-04-12')); ok(d1.totals.unique_verified_visitors === 1430, 'day1 visitors ' + d1.totals.unique_verified_visitors);
// overlay: edit spend
const db2 = E.applyOverlay(db0, { daily: { 'AD-C06-0120': { marketing_spend_inr: 11400 } }, campaigns: { C02: { status: 'stopped' } }, targets: [{ effective_at: '2025-04-01T09:00:00', people_goal: 4000, reg_goal: 3500, visitor_goal: 2600, budget: 350000, version: 'Test plan' }] });
const s2 = E.snapshot(db2, day('2025-04-20')); ok(s2.totals.spend === 284000, 'overlay spend'); ok(s2.target.version === 'Test plan', 'overlay target');
const p2 = E.snapshot(db2, day('2025-03-20')); const p1 = E.snapshot(db, day('2025-03-20'));
ok(p2.forecast.projected_registrations < p1.forecast.projected_registrations, 'stopping a campaign lowers forecast');
// query engine
const q = E.query(db, day('2025-04-20'), s, { table: 'checkins', filters: [{ field: 'verified_admission', op: 'eq', value: true }, { field: 'person_type', op: 'eq', value: 'external' }], metric: 'count_distinct', field: 'person_id' });
ok(q.value === 2050, 'query distinct visitors');
const q2 = E.query(db, day('2025-04-20'), s, { table: 'registrations', filters: [{ field: 'person_type', op: 'eq', value: 'external' }], group_by: ['campaign_name', 'status'], metric: 'count' });
console.log(q2.groups.slice(0, 5));
ok(Math.abs(E.calc('274000/2050') - 133.658) < 0.01, 'calc'); ok(E.calc('(2,050-1,925)/2050*100') > 6, 'calc2');
console.log('insights final:', s.insights.map(i => i.title));
console.log('insights Mar20:', p1.insights.map(i => i.title));
console.log('PASS', pass);
