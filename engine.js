/* CampusFest Growth Center - analytics engine.
   Pure functions, no DOM. Runs in the browser and in Node (tests).
   All source timestamps are IST wall-clock; we store them as seconds from
   2025-01-01 00:00 IST, so "end of selected day" is just (day+1)*86400. */
(function (root) {
  'use strict';
  const DAY = 86400;
  const EPOCH = Date.UTC(2025, 0, 1);

  // ---------- time helpers ----------
  function toSec(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) { // SheetJS gives local-time Dates; rebuild the wall clock
      return Math.round((Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds()) - EPOCH) / 1000);
    }
    if (typeof v === 'number') { // Excel serial date
      if (v > 20000 && v < 80000) return Math.round(((v - 25569) * 86400000 - EPOCH) / 1000);
      return null;
    }
    const m = String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) return null;
    return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) - EPOCH) / 1000);
  }
  const dayOf = s => Math.floor(s / DAY);
  function dayISO(d) { const t = new Date(EPOCH + d * DAY * 1000); return t.toISOString().slice(0, 10); }
  function secISO(s) { const t = new Date(EPOCH + s * 1000); return t.toISOString().slice(0, 16).replace('T', ' '); }
  function isoDay(iso) { const s = toSec(iso); return s === null ? null : dayOf(s); }
  function weekStart(d) { // Monday-based weeks
    const dow = (new Date(EPOCH + d * DAY * 1000).getUTCDay() + 6) % 7; return d - dow;
  }

  // ---------- table normalisation ----------
  function rowsOf(t) {
    if (!t) return [];
    if (Array.isArray(t)) return t;
    const { cols, rows } = t; return rows.map(r => { const o = {}; cols.forEach((c, i) => { o[c] = r[i]; }); return o; });
  }
  const num = v => (v === null || v === undefined || v === '' || isNaN(+v)) ? 0 : +v;
  const str = v => (v === null || v === undefined) ? '' : String(v).trim();

  function dedupe(rows, idField, label, report) {
    const seen = new Map(); const out = []; let exact = 0, conflict = 0;
    for (const r of rows) {
      const id = str(r[idField]);
      if (!id) { out.push(r); continue; }
      if (seen.has(id)) {
        if (JSON.stringify(seen.get(id)) === JSON.stringify(r)) exact++; else conflict++;
        continue;
      }
      seen.set(id, r); out.push(r);
    }
    report.push({ table: label, rows_in: rows.length, rows_kept: out.length, exact_duplicates_removed: exact, conflicting_ids_dropped: conflict });
    return out;
  }

  // ---------- prepare: raw source -> clean DB ----------
  function prepare(raw) {
    const T = raw.tables || raw; const rep = [];
    const ev = rowsOf(T['Event'])[0] || {};
    const event = {
      name: str(ev.event_name) || 'Event', start: toSec(ev.event_starts_at), end: toSec(ev.event_ends_at),
      history_start: toSec(ev.history_start), history_end: toSec(ev.history_end), currency: str(ev.currency) || 'INR'
    };
    event.start_day = dayOf(event.start); event.end_day = dayOf(event.end);
    event.first_day = dayOf(event.history_start); event.last_day = dayOf(event.history_end);

    const owners = {}; rowsOf(T['Owners']).forEach(o => { owners[str(o.owner_id)] = str(o.owner_name); });
    const campaigns = rowsOf(T['Campaigns']).map(c => {
      if (c.owner_id && c.owner_name) owners[str(c.owner_id)] = str(c.owner_name);
      return {
        campaign_id: str(c.campaign_id), campaign_name: str(c.campaign_name), channel: str(c.channel),
        target_audience: str(c.target_audience), objective: str(c.objective), owner_id: str(c.owner_id),
        planned_start: toSec(c.planned_start_at), planned_end: toSec(c.planned_end_at), created: toSec(c.created_at), source: 'dataset'
      };
    });
    const targets = rowsOf(T['Targets']).map(t => ({
      effective: toSec(t.effective_at), people_goal: num(t.identified_external_people_goal), reg_goal: num(t.registration_goal),
      visitor_goal: num(t.unique_external_visitors_goal), budget: num(t.marketing_budget_inr), version: str(t.target_version), source: 'dataset'
    })).sort((a, b) => a.effective - b.effective);

    const daily = dedupe(rowsOf(T['Daily Marketing']), 'activity_id', 'Daily Marketing', rep).map(r => ({
      activity_id: str(r.activity_id), campaign_id: str(r.campaign_id), day: isoDay(r.activity_date),
      impressions: num(r.impressions), clicks: num(r.clicks), reported_reach: num(r.reported_reach),
      landing_page_sessions: num(r.landing_page_sessions), registration_starts: num(r.registration_starts),
      marketing_spend_inr: num(r.marketing_spend_inr), platform: str(r.platform), source: 'dataset'
    })).filter(r => r.day !== null);

    const people = dedupe(rowsOf(T['People']), 'person_id', 'People', rep).map(p => {
      if (p.owner_id && p.owner_name) owners[str(p.owner_id)] = str(p.owner_name);
      return {
        person_id: str(p.person_id), person_name: str(p.person_name), person_type: str(p.person_type) || 'external',
        first_seen: toSec(p.first_seen_at), first_touch_source: str(p.first_touch_source), first_campaign_id: str(p.first_campaign_id)
      };
    });
    const interactions = dedupe(rowsOf(T['Interest and Engagement']), 'interaction_id', 'Interest and Engagement', rep).map(r => ({
      interaction_id: str(r.interaction_id), person_id: str(r.person_id), campaign_id: str(r.campaign_id), t: toSec(r.occurred_at), event_type: str(r.event_type)
    })).filter(r => r.t !== null);
    const registrations = dedupe(rowsOf(T['Registrations']), 'registration_id', 'Registrations', rep).map(r => ({
      registration_id: str(r.registration_id), person_id: str(r.person_id), campaign_id: str(r.campaign_id), t: toSec(r.registered_at)
    })).filter(r => r.t !== null);
    const history = dedupe(rowsOf(T['Registration History']), 'history_id', 'Registration History', rep).map(r => ({
      history_id: str(r.history_id), registration_id: str(r.registration_id), t: toSec(r.effective_at), status: str(r.status)
    })).filter(r => r.t !== null).sort((a, b) => a.t - b.t || (a.history_id < b.history_id ? -1 : 1));
    const checkins = dedupe(rowsOf(T['Check-ins']), 'event_id', 'Check-ins', rep).map(r => ({
      event_id: str(r.event_id), person_id: str(r.person_id), registration_id: str(r.registration_id), campaign_id: str(r.campaign_id),
      t: toSec(r.occurred_at), result: str(r.result), verification: str(r.verification), source: str(r.source)
    })).filter(r => r.t !== null);

    const pIndex = new Map(people.map(p => [p.person_id, p]));
    const histByReg = new Map();
    history.forEach(h => { if (!histByReg.has(h.registration_id)) histByReg.set(h.registration_id, []); histByReg.get(h.registration_id).push(h); });
    const regIndex = new Map(registrations.map(r => [r.registration_id, r]));
    return { event, owners, campaigns, targets, daily, people, interactions, registrations, history, checkins, pIndex, histByReg, regIndex, cleaning: rep };
  }

  // ---------- overlay: user edits on top of the source ----------
  // edits = { campaigns:{id:{...}}, newCampaigns:[...], daily:{activity_id:{field:val}}, dailyAdded:[...], dailyDeleted:[ids], targets:[...] }
  function applyOverlay(base, edits) {
    edits = edits || {};
    const db = Object.assign({}, base);
    const cEd = edits.campaigns || {};
    db.campaigns = base.campaigns.map(c => Object.assign({}, c, sanitizeCampaignEdit(cEd[c.campaign_id])))
      .concat((edits.newCampaigns || []).map(c => Object.assign({ source: 'user', channel: 'other', target_audience: '', objective: '' }, c, sanitizeCampaignEdit(cEd[c.campaign_id]))));
    const dEd = edits.daily || {}; const del = new Set(edits.dailyDeleted || []);
    db.daily = base.daily.filter(r => !del.has(r.activity_id)).map(r => dEd[r.activity_id] ? Object.assign({}, r, coerceDaily(dEd[r.activity_id]), { source: 'edited' }) : r)
      .concat((edits.dailyAdded || []).filter(r => !del.has(r.activity_id)).map(r => Object.assign({ impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0, registration_starts: 0, marketing_spend_inr: 0, platform: 'manual entry' }, coerceDaily(r), { source: 'added' })));
    db.targets = base.targets.concat((edits.targets || []).map(t => Object.assign({ source: 'user' }, t, { effective: typeof t.effective === 'number' ? t.effective : toSec(t.effective_at) })))
      .sort((a, b) => a.effective - b.effective);
    return db;
  }
  function sanitizeCampaignEdit(e) {
    if (!e) return {};
    const o = Object.assign({}, e);
    if (o.planned_end_at !== undefined) { o.planned_end = toSec(o.planned_end_at); delete o.planned_end_at; }
    if (o.planned_start_at !== undefined) { o.planned_start = toSec(o.planned_start_at); delete o.planned_start_at; }
    if (o.budget_alloc_inr !== undefined) o.budget_alloc_inr = num(o.budget_alloc_inr);
    return o;
  }
  function coerceDaily(r) {
    const o = Object.assign({}, r);
    ['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr'].forEach(k => { if (o[k] !== undefined) o[k] = num(o[k]); });
    if (o.activity_date !== undefined) { o.day = isoDay(o.activity_date); delete o.activity_date; }
    return o;
  }

  const DEFAULT_SETTINGS = {
    // forecast priors (assumptions, editable in the app)
    p_confirmed_show: 0.75, p_interested_show: 0.30, p_waitlisted_show: 0.0, walkin_rate: 0.06,
    decision_multiplier: { scale: 1.25, keep: 1.0, change: 1.0, stop: 0.0, none: 1.0 },
    runrate_window_days: 14,
    // scale / change / stop thresholds
    scale_cpv_ratio: 0.70, stop_cpv_ratio: 1.80, min_regs: 30, max_cancel_rate: 0.08, max_optout_rate: 0.20, momentum_drop: -0.30,
    weak_stage_ratio: 0.80
  };

  // ---------- registration status as of a cutoff ----------
  function statusAt(db, regId, cutoff) {
    const hs = db.histByReg.get(regId); if (!hs) return 'interested';
    let s = null; for (const h of hs) { if (h.t < cutoff) s = h.status; else break; }
    return s || 'interested';
  }

  function safeDiv(a, b) { return b ? a / b : null; }

  // ---------- the snapshot ----------
  function snapshot(db, asOfDay, settings) {
    const S = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    S.decision_multiplier = Object.assign({}, DEFAULT_SETTINGS.decision_multiplier, (settings || {}).decision_multiplier || {});
    const cutoff = (asOfDay + 1) * DAY;
    const ev = db.event;
    const phase = asOfDay < ev.start_day ? 'pre' : (asOfDay <= ev.end_day ? 'live' : 'post');
    const target = db.targets.filter(t => t.effective < cutoff).slice(-1)[0] || db.targets[0] || { people_goal: 0, reg_goal: 0, visitor_goal: 0, budget: 0, version: 'none' };
    const ext = pid => { const p = db.pIndex.get(pid); return p ? p.person_type === 'external' : false; };

    const C = {}; const order = [];
    const blank = (id, name, extra) => Object.assign({
      campaign_id: id, campaign_name: name, impressions: 0, clicks: 0, reported_reach: 0, landing_page_sessions: 0, registration_starts: 0, spend: 0,
      leads: 0, regs: 0, confirmed: 0, interested: 0, cancelled: 0, waitlisted: 0, visitors: 0, ev: {}, regs_by_day: {}, spend_by_day: {}, active_days: 0
    }, extra || {});
    db.campaigns.forEach(c => { C[c.campaign_id] = blank(c.campaign_id, c.campaign_name, { owner_id: c.owner_id, owner_name: db.owners[c.owner_id] || c.owner_id, channel: c.channel, status: c.status || 'active', decision: c.decision || 'none', budget_alloc_inr: c.budget_alloc_inr || 0, planned_end: c.planned_end, planned_start: c.planned_start, source: c.source }); order.push(c.campaign_id); });
    const get = id => { if (!C[id]) { C[id] = blank(id, id ? 'Unknown campaign ' + id : 'Unattributed', { owner_name: '' }); order.push(id); } return C[id]; };

    // anonymous daily activity
    let totSpend = 0; const spendByDay = {};
    for (const r of db.daily) {
      if (r.day > asOfDay) continue;
      const c = get(r.campaign_id);
      c.impressions += r.impressions; c.clicks += r.clicks; c.reported_reach += r.reported_reach; c.landing_page_sessions += r.landing_page_sessions;
      c.registration_starts += r.registration_starts; c.spend += r.marketing_spend_inr; c.spend_by_day[r.day] = (c.spend_by_day[r.day] || 0) + r.marketing_spend_inr;
      if (r.impressions || r.clicks || r.marketing_spend_inr) c.active_days++;
      totSpend += r.marketing_spend_inr; spendByDay[r.day] = (spendByDay[r.day] || 0) + r.marketing_spend_inr;
    }
    // identified people
    const typeCounts = {}; let identified = 0; let walkinsIdentified = 0;
    for (const p of db.people) {
      if (p.first_seen === null || p.first_seen >= cutoff) continue;
      typeCounts[p.person_type] = (typeCounts[p.person_type] || 0) + 1;
      if (p.person_type !== 'external') continue;
      identified++;
      if (p.first_campaign_id) get(p.first_campaign_id).leads++; else walkinsIdentified++;
    }
    // engagement
    const evTotals = {}; const evPeople = {};
    for (const i of db.interactions) {
      if (i.t >= cutoff || !ext(i.person_id)) continue;
      const c = get(i.campaign_id); c.ev[i.event_type] = (c.ev[i.event_type] || 0) + 1;
      evTotals[i.event_type] = (evTotals[i.event_type] || 0) + 1;
      (evPeople[i.event_type] = evPeople[i.event_type] || new Set()).add(i.person_id);
    }
    // registrations + status as of cutoff
    let regs = 0, internalRegs = 0; const statusTot = { interested: 0, confirmed: 0, cancelled: 0, waitlisted: 0 };
    const regsByDay = {}; const regStatus = new Map();
    for (const r of db.registrations) {
      if (r.t >= cutoff) continue;
      if (!ext(r.person_id)) { internalRegs++; continue; }
      const st = statusAt(db, r.registration_id, cutoff); regStatus.set(r.registration_id, st);
      const c = get(r.campaign_id); c.regs++; c[st] = (c[st] || 0) + 1; statusTot[st] = (statusTot[st] || 0) + 1; regs++;
      const d = dayOf(r.t); c.regs_by_day[d] = (c.regs_by_day[d] || 0) + 1; regsByDay[d] = (regsByDay[d] || 0) + 1;
    }
    // check-ins: only admitted + verified + external count as a visit
    const visitors = new Map(); const gate = { events: 0, admitted_verified: 0, denied: 0, pending: 0, unverified: 0, non_external_admissions: 0, manual: 0, scanner: 0 };
    const byDayVisitors = {}; const hourly = {}; const deniedPeople = new Set(), pendingPeople = new Set();
    for (const k of db.checkins) {
      if (k.t >= cutoff) continue;
      gate.events++;
      if (k.result === 'denied') { gate.denied++; deniedPeople.add(k.person_id); }
      if (k.result === 'pending') { gate.pending++; pendingPeople.add(k.person_id); }
      if (k.verification !== 'verified') gate.unverified++;
      if (k.result !== 'admitted' || k.verification !== 'verified') continue;
      if (!ext(k.person_id)) { gate.non_external_admissions++; continue; }
      gate.admitted_verified++; gate[k.source] = (gate[k.source] || 0) + 1;
      const d = dayOf(k.t); (byDayVisitors[d] = byDayVisitors[d] || new Set()).add(k.person_id);
      const hk = dayISO(d) + ' ' + String(Math.floor((k.t % DAY) / 3600)).padStart(2, '0') + ':00';
      hourly[hk] = (hourly[hk] || 0) + 1;
      if (!visitors.has(k.person_id)) visitors.set(k.person_id, { first: k.t, reg: k.registration_id, ck_campaign: k.campaign_id, sources: new Set() });
      visitors.get(k.person_id).sources.add(k.source);
    }
    let walkins = 0, attributed = 0, bothDays = 0;
    const visitorDays = {};
    Object.entries(byDayVisitors).forEach(([d, set]) => set.forEach(pid => { visitorDays[pid] = (visitorDays[pid] || 0) + 1; }));
    Object.values(visitorDays).forEach(n => { if (n > 1) bothDays++; });
    const attendedReg = new Set();
    visitors.forEach((v, pid) => {
      const reg = v.reg && db.regIndex.get(v.reg);
      const cid = reg ? reg.campaign_id : (v.ck_campaign || '');
      if (reg) attendedReg.add(reg.registration_id);
      if (!cid) { walkins++; return; }
      get(cid).visitors++; attributed++;
    });
    const deniedNeverAdmitted = [...deniedPeople].filter(p => !visitors.has(p)).length;
    const pendingNeverAdmitted = [...pendingPeople].filter(p => !visitors.has(p)).length;
    let manualOnly = 0; visitors.forEach(v => { if (v.sources.size === 1 && v.sources.has('manual')) manualOnly++; });
    let confirmedNoVisit = 0; regStatus.forEach((st, rid) => { if (st === 'confirmed') { const r = db.regIndex.get(rid); if (r && !visitors.has(r.person_id)) confirmedNoVisit++; } });

    // ---------- per-campaign derived metrics ----------
    const W = S.runrate_window_days;
    const regDeadline = ev.start_day - 1;
    const daysLeft = Math.max(0, regDeadline - asOfDay);
    const list = order.map(id => C[id]).filter(c => c.campaign_id !== '' || c.regs || c.spend);
    let expTotal = 0;
    for (const c of list) {
      c.ctr = safeDiv(c.clicks, c.impressions); c.lp_per_click = safeDiv(c.landing_page_sessions, c.clicks);
      c.start_rate = safeDiv(c.registration_starts, c.landing_page_sessions); c.lead_to_reg = safeDiv(c.regs, c.leads);
      c.confirm_rate = safeDiv(c.confirmed, c.regs); c.cancel_rate = safeDiv(c.cancelled, c.regs); c.waitlist_rate = safeDiv(c.waitlisted, c.regs);
      c.show_rate = phase === 'pre' ? null : safeDiv(c.visitors, c.regs);
      c.optout_rate = safeDiv(c.ev.opted_out || 0, c.ev.nurture_email_sent || 0);
      c.email_open_rate = safeDiv(c.ev.nurture_email_opened || 0, c.ev.nurture_email_sent || 0);
      c.cost_per_lead = safeDiv(c.spend, c.leads); c.cost_per_reg = safeDiv(c.spend, c.regs);
      let r7 = 0, p7 = 0, rW = 0, sW = 0;
      for (let d = asOfDay - 6; d <= asOfDay; d++) r7 += c.regs_by_day[d] || 0;
      for (let d = asOfDay - 13; d <= asOfDay - 7; d++) p7 += c.regs_by_day[d] || 0;
      for (let d = asOfDay - W + 1; d <= asOfDay; d++) { rW += c.regs_by_day[d] || 0; sW += c.spend_by_day[d] || 0; }
      c.regs_last7 = r7; c.regs_prev7 = p7; c.momentum = phase !== 'pre' ? null : (p7 ? (r7 - p7) / p7 : (r7 ? 1 : null));
      c.runrate_regs = rW / W; c.runrate_spend = sW / W;
      const stopped = c.status === 'stopped' || c.status === 'paused';
      const mult = stopped ? 0 : (S.decision_multiplier[c.decision] !== undefined ? S.decision_multiplier[c.decision] : 1);
      let activeLeft = daysLeft;
      if (c.planned_end !== undefined && c.planned_end !== null) activeLeft = Math.max(0, Math.min(daysLeft, dayOf(c.planned_end) - asOfDay));
      c.forecast_multiplier = mult;
      c.proj_new_regs = phase === 'pre' ? c.runrate_regs * activeLeft * mult : 0;
      c.proj_new_spend = phase === 'pre' ? c.runrate_spend * activeLeft * mult : 0;
      const confShare = c.regs ? c.confirmed / c.regs : 0.85, intShare = c.regs ? c.interested / c.regs : 0.05;
      if (phase === 'post') c.expected_visitors = c.visitors;
      else {
        const pending = (c.confirmed + c.proj_new_regs * confShare) * S.p_confirmed_show + (c.interested + c.proj_new_regs * intShare) * S.p_interested_show + c.waitlisted * S.p_waitlisted_show;
        // during the event: actual so far + the confirmed who have not come yet (scaled down by day)
        c.expected_visitors = phase === 'live' ? Math.max(c.visitors, pending) : pending;
      }
      c.cost_per_visitor = safeDiv(c.spend, phase === 'post' ? c.visitors : c.expected_visitors);
      c.cpv_basis = phase === 'post' ? 'actual verified visitors' : 'expected visitors (forecast)';
      c.proj_regs_final = c.regs + c.proj_new_regs;
      if (c.campaign_id) expTotal += c.expected_visitors;
    }
    const camp = list.filter(c => c.campaign_id);
    const sumC = k => camp.reduce((a, c) => a + (c[k] || 0), 0);
    const port = {
      spend: totSpend, impressions: sumC('impressions'), clicks: sumC('clicks'), landing_page_sessions: sumC('landing_page_sessions'), registration_starts: sumC('registration_starts'),
      leads: sumC('leads'), regs: regs, confirmed: statusTot.confirmed, visitors_attr: attributed, expected_attr: expTotal
    };
    port.ctr = safeDiv(port.clicks, port.impressions); port.lp_per_click = safeDiv(port.landing_page_sessions, port.clicks);
    port.start_rate = safeDiv(port.registration_starts, port.landing_page_sessions); port.lead_to_reg = safeDiv(sumC('regs'), port.leads);
    port.confirm_rate = safeDiv(statusTot.confirmed, regs); port.show_rate = phase === 'pre' ? null : safeDiv(attributed, sumC('regs'));
    port.cancel_rate = safeDiv(statusTot.cancelled, regs);
    const portCpv = safeDiv(sumC('spend'), phase === 'post' ? attributed : expTotal);
    port.cost_per_visitor = portCpv; port.cost_per_reg = safeDiv(sumC('spend'), sumC('regs'));

    // verdicts + weakest stage
    const stages = [['ctr', 'Impression to click (CTR)'], ['lp_per_click', 'Click to landing page'], ['start_rate', 'Landing page to form start'], ['lead_to_reg', 'Lead to registration'], ['confirm_rate', 'Registration to confirmed'], ['show_rate', 'Registration to verified visit']];
    for (const c of camp) {
      let worst = null;
      for (const [k, label] of stages) {
        if (c[k] === null || c[k] === undefined || !port[k]) continue;
        const ratio = c[k] / port[k];
        if (!worst || ratio < worst.ratio) worst = { stage: k, label, value: c[k], portfolio: port[k], ratio };
      }
      c.weakest_stage = worst;
      c.spend_share = safeDiv(c.spend, sumC('spend')); c.visitor_share = phase === 'post' ? safeDiv(c.visitors, attributed) : safeDiv(c.expected_visitors, expTotal);
      c.cpv_ratio = (c.cost_per_visitor !== null && portCpv) ? c.cost_per_visitor / portCpv : null;
      const reasons = []; let v = 'keep';
      if (c.regs < S.min_regs) { v = 'watch'; reasons.push(`only ${c.regs} registrations so far (minimum ${S.min_regs} before judging)`); }
      else if (c.cpv_ratio !== null && c.cpv_ratio >= S.stop_cpv_ratio) { v = 'stop'; reasons.push(`cost per visitor is ${c.cpv_ratio.toFixed(2)}x the portfolio`); }
      else if (c.cpv_ratio !== null && c.cpv_ratio <= S.scale_cpv_ratio && (c.momentum === null || c.momentum >= S.momentum_drop || phase !== 'pre') && (c.cancel_rate || 0) <= S.max_cancel_rate) { v = 'scale'; reasons.push(`cost per visitor is ${c.cpv_ratio.toFixed(2)}x the portfolio`); }
      else {
        if (worst && worst.ratio < S.weak_stage_ratio) { v = 'change'; reasons.push(`weakest stage "${worst.label}" at ${(worst.value * 100).toFixed(1)}% vs ${(worst.portfolio * 100).toFixed(1)}% portfolio`); }
        if ((c.optout_rate || 0) > S.max_optout_rate) { v = 'change'; reasons.push(`opt-out rate ${(c.optout_rate * 100).toFixed(1)}% of nurture emails`); }
        if ((c.cancel_rate || 0) > S.max_cancel_rate) { v = 'change'; reasons.push(`cancellation rate ${(c.cancel_rate * 100).toFixed(1)}%`); }
        if (phase === 'pre' && c.momentum !== null && c.momentum < S.momentum_drop && c.regs_prev7 >= 10) { v = 'change'; reasons.push(`registrations down ${Math.round(-c.momentum * 100)}% week on week`); }
        if (!reasons.length) reasons.push(c.cpv_ratio !== null ? `cost per visitor ${c.cpv_ratio.toFixed(2)}x portfolio, no stage clearly broken` : 'no spend recorded');
      }
      c.verdict = v; c.verdict_reasons = reasons;
    }

    // ---------- totals & forecast ----------
    const projNewRegs = camp.reduce((a, c) => a + c.proj_new_regs, 0);
    const projSpend = totSpend + camp.reduce((a, c) => a + c.proj_new_spend, 0);
    let projVisitors;
    if (phase === 'post') projVisitors = visitors.size;
    else { const reg = camp.reduce((a, c) => a + c.expected_visitors, 0); projVisitors = Math.max(visitors.size, reg * (1 + S.walkin_rate)); }
    // required run-rate to hit the registration goal
    let regRun = 0; for (let d = asOfDay - W + 1; d <= asOfDay; d++) regRun += regsByDay[d] || 0; regRun /= W;
    const regGap = Math.max(0, target.reg_goal - regs);
    const forecast = {
      phase, days_left_to_register: daysLeft, registration_deadline: dayISO(regDeadline),
      current_reg_runrate_per_day: regRun, required_reg_runrate_per_day: daysLeft ? regGap / daysLeft : null,
      projected_registrations: regs + projNewRegs, projected_visitors: projVisitors, projected_spend: projSpend,
      visitor_goal_gap: target.visitor_goal - projVisitors, budget_headroom: target.budget - projSpend,
      method: phase === 'post' ? 'actual verified visitors (event over)' : `last ${W}-day registration run-rate per campaign x days left x decision multiplier; visitors = confirmed x ${S.p_confirmed_show} + interested x ${S.p_interested_show} + waitlisted x ${S.p_waitlisted_show}, plus walk-ins at ${(S.walkin_rate * 100).toFixed(0)}%`,
      assumptions: { p_confirmed_show: S.p_confirmed_show, p_interested_show: S.p_interested_show, p_waitlisted_show: S.p_waitlisted_show, walkin_rate: S.walkin_rate, decision_multiplier: S.decision_multiplier }
    };

    const totals = {
      identified_external_people: identified, identified_walkins: walkinsIdentified, people_by_type: typeCounts,
      registrations_external: regs, registrations_internal_excluded: internalRegs, status: statusTot, confirmed_no_visit: confirmedNoVisit,
      unique_verified_visitors: visitors.size, attributed_visitors: attributed, walkin_visitors: walkins, both_day_visitors: bothDays,
      visitors_by_day: Object.fromEntries(Object.entries(byDayVisitors).map(([d, s]) => [dayISO(+d), s.size])),
      peak_hour: Object.entries(hourly).sort((a, b) => b[1] - a[1])[0] || null,
      gate: Object.assign(gate, { denied_never_admitted: deniedNeverAdmitted, pending_never_admitted: pendingNeverAdmitted, manual_only_visitors: manualOnly }),
      spend: totSpend, budget: target.budget, budget_used: safeDiv(totSpend, target.budget),
      engagement_events: evTotals, engagement_people: Object.fromEntries(Object.entries(evPeople).map(([k, s]) => [k, s.size])),
      cost_per_registration: safeDiv(totSpend, regs), cost_per_verified_visitor: safeDiv(totSpend, visitors.size)
    };
    const funnel = [
      { stage: 'Impressions', value: port.impressions, kind: 'anonymous events' },
      { stage: 'Clicks', value: port.clicks, kind: 'anonymous events' },
      { stage: 'Landing-page sessions', value: port.landing_page_sessions, kind: 'anonymous sessions' },
      { stage: 'Form starts', value: port.registration_starts, kind: 'anonymous events' },
      { stage: 'Identified people', value: identified, kind: 'distinct external people' },
      { stage: 'Registrations', value: regs, kind: 'distinct external people' },
      { stage: 'Confirmed', value: statusTot.confirmed, kind: 'registrations, latest status' },
      { stage: phase === 'pre' ? 'Expected visitors' : 'Verified visitors', value: phase === 'pre' ? Math.round(projVisitors) : visitors.size, kind: phase === 'pre' ? 'forecast' : 'distinct verified external' }
    ];

    // weekly series
    const weeks = {};
    const wk = d => dayISO(weekStart(d));
    Object.entries(regsByDay).forEach(([d, n]) => { const k = wk(+d); (weeks[k] = weeks[k] || { week: k, regs: 0, spend: 0 }).regs += n; });
    Object.entries(spendByDay).forEach(([d, n]) => { const k = wk(+d); (weeks[k] = weeks[k] || { week: k, regs: 0, spend: 0 }).spend += n; });
    const weekly = Object.values(weeks).sort((a, b) => a.week < b.week ? -1 : 1);

    const snap = { as_of: dayISO(asOfDay), as_of_day: asOfDay, event: { name: ev.name, start: dayISO(ev.start_day), end: dayISO(ev.end_day) }, phase, target, totals, portfolio: port, campaigns: camp, unattributed: list.filter(c => !c.campaign_id), funnel, weekly, forecast, settings: S };
    snap.insights = insights(snap, db);
    return snap;
  }

  // ---------- diagnosis: rule-based insights with evidence ----------
  function pct(x, d) { return x === null || x === undefined ? 'n/a' : (x * 100).toFixed(d === undefined ? 1 : d) + '%'; }
  function inr(x) { return x === null || x === undefined ? 'n/a' : '₹' + Math.round(x).toLocaleString('en-IN'); }
  function insights(s, db) {
    const out = []; const t = s.totals, f = s.forecast, g = s.target;
    if (s.phase === 'pre') {
      if (f.required_reg_runrate_per_day !== null && f.current_reg_runrate_per_day < f.required_reg_runrate_per_day) {
        out.push({ sev: 'high', kind: 'pacing', title: 'Registrations are behind the pace needed for the goal',
          detail: `${t.registrations_external} of ${g.reg_goal} registrations. Need ${f.required_reg_runrate_per_day.toFixed(1)}/day for ${f.days_left_to_register} days; last ${s.settings.runrate_window_days} days averaged ${f.current_reg_runrate_per_day.toFixed(1)}/day.`,
          evidence: { registrations: t.registrations_external, goal: g.reg_goal, required_per_day: +f.required_reg_runrate_per_day.toFixed(2), current_per_day: +f.current_reg_runrate_per_day.toFixed(2) } });
      }
      if (f.visitor_goal_gap > 0) out.push({ sev: 'high', kind: 'forecast', title: `Forecast is ${Math.round(f.visitor_goal_gap)} visitors short of goal`,
        detail: `Projected ${Math.round(f.projected_visitors)} verified visitors vs goal ${g.visitor_goal}. This is a forecast built on assumptions (see method).`, evidence: { projected: Math.round(f.projected_visitors), goal: g.visitor_goal } });
      if (f.budget_headroom < 0) out.push({ sev: 'med', kind: 'budget', title: 'Projected spend exceeds the approved budget',
        detail: `At current daily spend, total reaches ${inr(f.projected_spend)} vs budget ${inr(g.budget)}.`, evidence: { projected_spend: Math.round(f.projected_spend), budget: g.budget } });
    } else {
      const gap = g.visitor_goal - t.unique_verified_visitors;
      out.push({ sev: gap > 0 ? 'high' : 'low', kind: 'outcome', title: gap > 0 ? `Missed the visitor goal by ${gap}` : `Beat the visitor goal by ${-gap}`,
        detail: `${t.unique_verified_visitors} unique verified external visitors vs goal ${g.visitor_goal} (${t.walkin_visitors} walk-ins included).`, evidence: { visitors: t.unique_verified_visitors, goal: g.visitor_goal } });
    }
    const camps = s.campaigns.filter(c => c.spend > 0 && c.spend_share !== null && c.visitor_share !== null);
    camps.forEach(c => {
      if (c.spend_share - c.visitor_share > 0.10) out.push({ sev: 'high', kind: 'efficiency', campaign_id: c.campaign_id, title: `${c.campaign_name} takes ${pct(c.spend_share, 0)} of spend but brings ${pct(c.visitor_share, 0)} of ${s.phase === 'post' ? 'visitors' : 'expected visitors'}`,
        detail: `Cost per ${s.phase === 'post' ? 'verified' : 'expected'} visitor ${inr(c.cost_per_visitor)} vs portfolio ${inr(s.portfolio.cost_per_visitor)}.`, evidence: { spend_share: +c.spend_share.toFixed(3), visitor_share: +c.visitor_share.toFixed(3), cpv: Math.round(c.cost_per_visitor || 0) } });
    });
    s.campaigns.forEach(c => {
      if (s.phase === 'pre' && c.momentum !== null && c.momentum < s.settings.momentum_drop && c.regs_prev7 >= 10) {
        let sp7 = 0; for (let d = s.as_of_day - 6; d <= s.as_of_day; d++) sp7 += c.spend_by_day[d] || 0;
        out.push({ sev: 'med', kind: 'momentum', campaign_id: c.campaign_id, title: `${c.campaign_name} registrations fell ${Math.round(-c.momentum * 100)}% week on week`,
          detail: `${c.regs_last7} in the last 7 days vs ${c.regs_prev7} the week before; spend in the last 7 days ${inr(sp7)}.`, evidence: { last7: c.regs_last7, prev7: c.regs_prev7, spend_last7: sp7 } });
      }
      if ((c.optout_rate || 0) > s.settings.max_optout_rate) out.push({ sev: 'med', kind: 'quality', campaign_id: c.campaign_id, title: `${c.campaign_name}: ${pct(c.optout_rate, 0)} of nurture emails end in an opt-out`,
        detail: `${c.ev.opted_out || 0} opt-outs on ${c.ev.nurture_email_sent || 0} nurture emails. Audience fit or frequency problem.`, evidence: { opted_out: c.ev.opted_out || 0, sent: c.ev.nurture_email_sent || 0 } });
      if (c.weakest_stage && c.weakest_stage.ratio < s.settings.weak_stage_ratio && c.regs >= s.settings.min_regs) out.push({ sev: 'low', kind: 'bottleneck', campaign_id: c.campaign_id, title: `${c.campaign_name} bottleneck: ${c.weakest_stage.label}`,
        detail: `${pct(c.weakest_stage.value)} vs portfolio ${pct(c.weakest_stage.portfolio)} (${(c.weakest_stage.ratio * 100).toFixed(0)}% of portfolio rate).`, evidence: c.weakest_stage });
    });
    const leak = t.status.waitlisted + t.status.cancelled;
    if (leak > 0 && t.registrations_external) out.push({ sev: 'low', kind: 'leakage', title: `${leak} registrations currently cancelled or waitlisted`,
      detail: `${t.status.cancelled} cancelled, ${t.status.waitlisted} waitlisted (${pct(leak / t.registrations_external)} of registrations). Waitlisted people cannot attend unless released.`, evidence: { cancelled: t.status.cancelled, waitlisted: t.status.waitlisted } });
    if (t.gate.events) out.push({ sev: 'low', kind: 'gate', title: `Gate: ${t.gate.denied_never_admitted + t.gate.pending_never_admitted} people tried to enter and were never admitted`,
      detail: `${t.gate.denied} denied scans (${t.gate.denied_never_admitted} never admitted), ${t.gate.pending} pending/unverified (${t.gate.pending_never_admitted} never admitted), ${t.gate.manual_only_visitors} visitors only on manual records.`, evidence: t.gate });
    const rank = { high: 0, med: 1, low: 2 };
    return out.sort((a, b) => rank[a.sev] - rank[b.sev]);
  }

  // ---------- record-level query engine (used by the AI tools) ----------
  function tables(db, asOfDay, snap, extra) {
    const cutoff = (asOfDay + 1) * DAY; const cname = {}; db.campaigns.forEach(c => { cname[c.campaign_id] = c.campaign_name; });
    const ptype = pid => (db.pIndex.get(pid) || {}).person_type || 'unknown';
    const visited = new Set(); db.checkins.forEach(k => { if (k.t < cutoff && k.result === 'admitted' && k.verification === 'verified' && ptype(k.person_id) === 'external') visited.add(k.person_id); });
    const T = {
      people: () => db.people.filter(p => p.first_seen !== null && p.first_seen < cutoff).map(p => ({ person_id: p.person_id, person_name: p.person_name, person_type: p.person_type, first_seen_date: dayISO(dayOf(p.first_seen)), first_touch_source: p.first_touch_source, first_campaign_id: p.first_campaign_id, first_campaign_name: cname[p.first_campaign_id] || '', visited: visited.has(p.person_id) })),
      interactions: () => db.interactions.filter(i => i.t < cutoff).map(i => ({ interaction_id: i.interaction_id, person_id: i.person_id, person_type: ptype(i.person_id), campaign_id: i.campaign_id, campaign_name: cname[i.campaign_id] || '', date: dayISO(dayOf(i.t)), event_type: i.event_type })),
      registrations: () => db.registrations.filter(r => r.t < cutoff).map(r => ({ registration_id: r.registration_id, person_id: r.person_id, person_type: ptype(r.person_id), campaign_id: r.campaign_id, campaign_name: cname[r.campaign_id] || '', registered_date: dayISO(dayOf(r.t)), status: statusAt(db, r.registration_id, cutoff), visited: visited.has(r.person_id), days_before_event: db.event.start_day - dayOf(r.t) })),
      status_history: () => db.history.filter(h => h.t < cutoff).map(h => ({ history_id: h.history_id, registration_id: h.registration_id, date: dayISO(dayOf(h.t)), status: h.status })),
      checkins: () => db.checkins.filter(k => k.t < cutoff).map(k => ({ event_id: k.event_id, person_id: k.person_id, person_type: ptype(k.person_id), registration_id: k.registration_id, campaign_id: k.campaign_id || '', campaign_name: cname[k.campaign_id] || '(unattributed)', date: dayISO(dayOf(k.t)), hour: Math.floor((k.t % DAY) / 3600), result: k.result, verification: k.verification, source: k.source, verified_admission: k.result === 'admitted' && k.verification === 'verified' })),
      daily_marketing: () => db.daily.filter(r => r.day <= asOfDay).map(r => ({ activity_id: r.activity_id, campaign_id: r.campaign_id, campaign_name: cname[r.campaign_id] || '', date: dayISO(r.day), impressions: r.impressions, clicks: r.clicks, reported_reach: r.reported_reach, landing_page_sessions: r.landing_page_sessions, registration_starts: r.registration_starts, marketing_spend_inr: r.marketing_spend_inr, platform: r.platform, row_source: r.source })),
      campaigns: () => (snap ? snap.campaigns : []).map(c => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, owner_name: c.owner_name, channel: c.channel, status: c.status, decision: c.decision, verdict: c.verdict, budget_alloc_inr: c.budget_alloc_inr, spend: c.spend, regs: c.regs, visitors: c.visitors, expected_visitors: Math.round(c.expected_visitors) })),
      tasks: () => ((extra && extra.tasks) || []).map(t => Object.assign({}, t)),
    };
    return T;
  }
  const FIELD_NOTE = 'Dates are YYYY-MM-DD strings in IST. Everything is limited to records that exist by the end of the as-of date.';
  function query(db, asOfDay, snap, spec, extra) {
    const T = tables(db, asOfDay, snap, extra);
    if (!T[spec.table]) throw new Error('Unknown table "' + spec.table + '". Tables: ' + Object.keys(T).join(', '));
    let rows = T[spec.table]();
    const cols = rows.length ? Object.keys(rows[0]) : [];
    const checkField = f => { if (f && rows.length && !(f in rows[0])) throw new Error(`Field "${f}" not in ${spec.table}. Fields: ${cols.join(', ')}`); };
    (spec.filters || []).forEach(fl => {
      checkField(fl.field);
      const v = fl.value; const op = fl.op || 'eq';
      const cmp = x => {
        if (op === 'eq') return String(x) === String(v); if (op === 'neq') return String(x) !== String(v);
        if (op === 'in') return (Array.isArray(v) ? v : String(v).split(',')).map(s => String(s).trim()).includes(String(x));
        if (op === 'contains') return String(x).toLowerCase().includes(String(v).toLowerCase());
        const a = typeof x === 'number' ? x : String(x), b = typeof x === 'number' ? +v : String(v);
        if (op === 'gt') return a > b; if (op === 'gte') return a >= b; if (op === 'lt') return a < b; if (op === 'lte') return a <= b;
        throw new Error('Unknown op ' + op);
      };
      rows = rows.filter(r => cmp(r[fl.field]));
    });
    const metric = spec.metric || 'count'; const field = spec.field;
    if (metric !== 'count' && metric !== 'list') checkField(field);
    const group = (spec.group_by || []).slice(0, 2); group.forEach(checkField);
    if (metric === 'list') return { table: spec.table, matched: rows.length, rows: rows.slice(0, Math.min(spec.limit || 20, 50)), fields: cols, note: FIELD_NOTE };
    const agg = rs => {
      if (metric === 'count') return rs.length;
      if (metric === 'count_distinct') return new Set(rs.map(r => r[field])).size;
      const vals = rs.map(r => +r[field]).filter(x => !isNaN(x));
      if (metric === 'sum') return vals.reduce((a, b) => a + b, 0);
      if (metric === 'avg') return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      if (metric === 'min') return vals.length ? Math.min.apply(null, vals) : null;
      if (metric === 'max') return vals.length ? Math.max.apply(null, vals) : null;
      throw new Error('Unknown metric ' + metric);
    };
    if (!group.length) return { table: spec.table, matched: rows.length, metric, field: field || null, value: agg(rows), note: FIELD_NOTE };
    const groups = new Map();
    rows.forEach(r => { const k = group.map(g => r[g]).join(' | '); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
    let res = [...groups.entries()].map(([k, rs]) => { const o = {}; k.split(' | ').forEach((v, i) => { o[group[i]] = v; }); o.value = agg(rs); o.rows = rs.length; return o; });
    res.sort((a, b) => (b.value || 0) - (a.value || 0));
    return { table: spec.table, matched: rows.length, metric, field: field || null, group_by: group, groups: res.slice(0, Math.min(spec.limit || 40, 60)), total_groups: res.length, note: FIELD_NOTE };
  }

  // ---------- safe arithmetic ----------
  function calc(expr) {
    const s = String(expr).replace(/,/g, '').replace(/\s+/g, '');
    if (!/^[0-9+\-*/().%^]+$/.test(s)) throw new Error('Only numbers and + - * / ( ) % ^ are allowed');
    let i = 0;
    const peek = () => s[i], eat = c => { if (s[i] === c) { i++; return true; } return false; };
    function expr_() { let v = term(); for (;;) { if (eat('+')) v += term(); else if (eat('-')) v -= term(); else return v; } }
    function term() { let v = pow(); for (;;) { if (eat('*')) v *= pow(); else if (eat('/')) { const d = pow(); if (d === 0) throw new Error('Division by zero'); v /= d; } else if (eat('%')) v = v / 100; else return v; } }
    function pow() { let b = unary(); if (eat('^')) return Math.pow(b, pow()); return b; }
    function unary() { if (eat('-')) return -unary(); if (eat('+')) return unary(); return prim(); }
    function prim() { if (eat('(')) { const v = expr_(); if (!eat(')')) throw new Error('Missing )'); return v; } const m = s.slice(i).match(/^\d*\.?\d+/); if (!m) throw new Error('Bad number at ' + i); i += m[0].length; return parseFloat(m[0]); }
    const v = expr_(); if (i < s.length) throw new Error('Unexpected "' + peek() + '"'); return v;
  }

  // ---------- reallocation estimate ----------
  function simulateReallocation(snap, fromId, toId, amount) {
    const a = snap.campaigns.find(c => c.campaign_id === fromId), b = snap.campaigns.find(c => c.campaign_id === toId);
    if (!a || !b) throw new Error('Unknown campaign id');
    const cpvA = a.cost_per_visitor, cpvB = b.cost_per_visitor;
    if (!cpvA || !cpvB) return { error: 'One of the campaigns has no cost per visitor yet (no spend or no visitors).' };
    const lost = amount / cpvA;
    const gainedLinear = amount / cpvB;
    const gainedDiminished = gainedLinear * 0.7; // assume 30% diminishing returns on the receiving channel
    return { from: a.campaign_name, to: b.campaign_name, amount_inr: amount, cpv_from: Math.round(cpvA), cpv_to: Math.round(cpvB), visitors_lost: Math.round(lost),
      visitors_gained_if_linear: Math.round(gainedLinear), visitors_gained_with_30pct_diminishing_returns: Math.round(gainedDiminished),
      net_change_range: [Math.round(gainedDiminished - lost), Math.round(gainedLinear - lost)], basis: snap.campaigns[0] ? snap.campaigns[0].cpv_basis : '',
      caveat: 'Average cost per visitor is not marginal cost. Receiving channel capacity (colleges, ambassadors, referral graph) may cap gains. Treat as a directional estimate and test with a 1-2 week budget shift.' };
  }

  const DICTIONARY = {
    tables: {
      people: 'Identified people (one row per person_id). person_type external/internal/staff/test; only external count toward goals.',
      interactions: 'Identified engagement actions: page_visit, brochure_download, registration_start, event_question_submitted, nurture_email_sent/opened/clicked, opted_out.',
      registrations: 'One row per registration with status as of the selected date (interested/confirmed/cancelled/waitlisted) and whether the person was a verified visitor.',
      status_history: 'Every registration status version (full-state history).',
      checkins: 'Gate scans. Only result=admitted AND verification=verified by an external person counts as a visit. Manual and scanner records can overlap.',
      daily_marketing: 'Daily anonymous counts per campaign (impressions, clicks, reach, landing-page sessions, form starts) and net spend in INR.',
      campaigns: 'Campaign list with owner, status, decision, budget allocation and headline metrics.',
      tasks: 'Execution tasks in the management tool.'
    },
    not_in_data: ['college or institution of a person', 'age, gender, course or year of study', 'city/locality of attendees', 'ticket price, revenue or on-site spend', 'sponsor deals (separate dataset, not loaded)', 'creative or ad-level data (only campaign-day aggregates)', 'unique reach across days (daily reach cannot be summed into unique people)', 'per-campaign budget allocations in the source (allocations in this app are user-entered)', 'why someone did not attend', 'any data for CampusFest 2027 (the 2027 plan is a model, not data)'],
    definitions: {
      visitor: 'Distinct external person with at least one admitted + verified check-in by end of as-of date.',
      registration: 'Distinct external person with a registration created by end of as-of date (internal registrations excluded).',
      identified_person: 'Distinct external person whose first_seen_at is by end of as-of date.',
      attribution: 'Registration source campaign (registrations.campaign_id). In this dataset it equals first-touch campaign for all 2,840 registrations. Walk-ins have no campaign.',
      spend: 'Net posted marketing ledger (debits minus credits). Duplicated import rows counted once.',
      show_rate: 'Verified visitors / registrations for the campaign (only after the event starts).'
    }
  };

  const api = { DAY, toSec, dayOf, dayISO, secISO, isoDay, prepare, applyOverlay, snapshot, query, calc, simulateReallocation, DEFAULT_SETTINGS, DICTIONARY, pct, inr, statusAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GCEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
