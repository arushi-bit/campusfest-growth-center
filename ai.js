/* CampusFest Growth Center - embedded AI growth analyst.
   One tool layer, several brains:
   - Claude via the claude.ai artifact runtime (claude.use("sample") with page tools)
   - Gemini (browser key) or a server proxy at /api/chat (key on the server)
   - any OpenAI-compatible endpoint
   - an offline rule-based analyst that calls the same tools
   Writes never happen from the model: propose_* tools create a card the user must confirm. */
(function () {
  'use strict';
  const E = window.GCEngine; const A = () => window.GCApp;
  const $ = s => document.querySelector(s);
  const esc = v => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r0 = n => n === null || n === undefined ? null : Math.round(n);
  const r1 = n => n === null || n === undefined ? null : Math.round(n * 10) / 10;
  const r3 = n => n === null || n === undefined ? null : Math.round(n * 1000) / 1000;
  const inr = n => n === null || n === undefined ? 'n/a' : '₹' + Math.round(n).toLocaleString('en-IN');
  const fmt = n => n === null || n === undefined ? 'n/a' : Math.round(n).toLocaleString('en-IN');
  const pct = (n, d = 1) => n === null || n === undefined ? 'n/a' : (n * 100).toFixed(d) + '%';

  // ---------- entity resolution ----------
  const ALIASES = [[/ambassador/i, 'C01'], [/paid|social|meta|instagram|ads?\b/i, 'C02'], [/creator|influencer/i, 'C03'], [/college|partnership|club/i, 'C04'], [/referr|friend/i, 'C05'], [/organic|search|seo|google/i, 'C06'], [/communit/i, 'C07']];
  function resolveCampaign(x) {
    if (x === null || x === undefined || x === '') return null; const s = String(x).trim(); const app = A();
    const exact = app.db.campaigns.find(c => c.campaign_id.toLowerCase() === s.toLowerCase() || c.campaign_name.toLowerCase() === s.toLowerCase()); if (exact) return exact.campaign_id;
    const part = app.db.campaigns.find(c => c.campaign_name.toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(c.campaign_name.toLowerCase())); if (part) return part.campaign_id;
    for (const [re, id] of ALIASES) if (re.test(s) && app.db.campaigns.some(c => c.campaign_id === id)) return id;
    return null;
  }
  function findCampaignsIn(text) {
    const app = A(); const out = []; const t = text.toLowerCase();
    app.db.campaigns.forEach(c => { if (t.includes(c.campaign_name.toLowerCase()) || new RegExp('\\b' + c.campaign_id.toLowerCase() + '\\b').test(t)) out.push(c.campaign_id); });
    for (const [re, id] of ALIASES) { if (re.test(text) && !out.includes(id)) { const g = new RegExp(re.source, 'gi'); if (g.test(text)) out.push(id); } }
    return out;
  }
  function resolveOwner(x) {
    if (!x) return ''; const app = A(); const s = String(x).toLowerCase();
    for (const [id, name] of Object.entries(app.db.owners)) if (id.toLowerCase() === s || name.toLowerCase() === s || name.toLowerCase().split(' ')[0] === s || s.includes(name.toLowerCase().split(' ')[0])) return id;
    return '';
  }
  function snapFor(asOf) {
    const app = A(); if (!asOf) return app.snap;
    const d = E.isoDay(asOf); if (d === null) throw new Error('as_of must be YYYY-MM-DD');
    const day = Math.max(app.db.event.first_day, Math.min(app.db.event.last_day, d));
    return day === app.asOfDay ? app.snap : E.snapshot(app.db, day, app.settings);
  }

  // ---------- tools ----------
  const CAMPAIGN_FIELDS = ['campaign_id', 'campaign_name', 'owner_name', 'status', 'decision', 'verdict', 'verdict_reasons', 'spend', 'budget_alloc_inr', 'impressions', 'clicks', 'landing_page_sessions', 'registration_starts', 'leads', 'regs', 'confirmed', 'interested', 'cancelled', 'waitlisted', 'visitors', 'expected_visitors', 'ctr', 'lp_per_click', 'start_rate', 'lead_to_reg', 'confirm_rate', 'cancel_rate', 'show_rate', 'optout_rate', 'cost_per_lead', 'cost_per_reg', 'cost_per_visitor', 'cpv_ratio', 'spend_share', 'visitor_share', 'regs_last7', 'regs_prev7', 'momentum', 'runrate_regs', 'runrate_spend', 'proj_new_regs', 'weakest_stage'];
  function compactCampaign(c, fields) {
    const o = {}; (fields && fields.length ? fields.filter(f => CAMPAIGN_FIELDS.includes(f)).concat(['campaign_id', 'campaign_name']) : CAMPAIGN_FIELDS).forEach(f => {
      let v = c[f];
      if (f === 'weakest_stage' && v) v = { stage: v.label, value: r3(v.value), portfolio: r3(v.portfolio) };
      else if (typeof v === 'number') v = (Math.abs(v) < 5 && !Number.isInteger(v)) ? r3(v) : r1(v);
      o[f] = v;
    }); return o;
  }
  const TOOLS = [
    { name: 'get_overview', description: 'Headline state of the attendee campaign at an as-of date: targets in effect, totals vs goals, budget, forecast (with method and assumptions), portfolio conversion rates, every campaign verdict, and the top diagnostic insights. Start here for most questions.',
      parameters: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD between 2025-01-15 and 2025-04-20. Omit to use the date selected in the app.' } } },
      run(a) {
        const s = snapFor(a.as_of), t = s.totals;
        return { as_of: s.as_of, phase: s.phase, event: s.event, target_in_effect: s.target,
          totals: { identified_external_people: t.identified_external_people, registrations_external: t.registrations_external, status: t.status, unique_verified_visitors: t.unique_verified_visitors, attributed_visitors: t.attributed_visitors, walkin_visitors: t.walkin_visitors, both_day_visitors: t.both_day_visitors, visitors_by_day: t.visitors_by_day, peak_hour: t.peak_hour, spend_inr: t.spend, budget_inr: t.budget, budget_used: r3(t.budget_used), cost_per_registration: r1(t.cost_per_registration), cost_per_verified_visitor: r1(t.cost_per_verified_visitor), gate: t.gate, excluded: { internal_registrations: t.registrations_internal_excluded, people_by_type: t.people_by_type } },
          forecast: { projected_registrations: r0(s.forecast.projected_registrations), projected_visitors: r0(s.forecast.projected_visitors), projected_spend: r0(s.forecast.projected_spend), visitor_goal_gap: r0(s.forecast.visitor_goal_gap), budget_headroom: r0(s.forecast.budget_headroom), current_reg_runrate_per_day: r1(s.forecast.current_reg_runrate_per_day), required_reg_runrate_per_day: r1(s.forecast.required_reg_runrate_per_day), days_left_to_register: s.forecast.days_left_to_register, method: s.forecast.method, assumptions: s.forecast.assumptions },
          portfolio_rates: { ctr: r3(s.portfolio.ctr), start_rate: r3(s.portfolio.start_rate), lead_to_reg: r3(s.portfolio.lead_to_reg), confirm_rate: r3(s.portfolio.confirm_rate), cancel_rate: r3(s.portfolio.cancel_rate), show_rate: r3(s.portfolio.show_rate), cost_per_reg: r1(s.portfolio.cost_per_reg), cost_per_visitor: r1(s.portfolio.cost_per_visitor) },
          verdicts: s.campaigns.map(c => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, verdict: c.verdict, why: c.verdict_reasons })),
          verdict_rules: { scale_if_cpv_ratio_at_most: s.settings.scale_cpv_ratio, stop_if_cpv_ratio_at_least: s.settings.stop_cpv_ratio, min_regs: s.settings.min_regs, max_cancel_rate: s.settings.max_cancel_rate, max_optout_rate: s.settings.max_optout_rate, momentum_drop: s.settings.momentum_drop },
          insights: s.insights.slice(0, 10).map(i => ({ severity: i.sev, title: i.title, detail: i.detail, campaign_id: i.campaign_id || null })) };
      } },
    { name: 'get_campaigns', description: 'Per-campaign metrics at an as-of date: spend, funnel counts, stage conversion rates, cost per lead/registration/visitor, momentum, forecast, verdict and weakest stage. Rates are fractions (0.25 = 25%). Before the event, visitors are 0 and expected_visitors is a forecast.',
      parameters: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD, optional' }, campaigns: { type: 'array', items: { type: 'string' }, description: 'Campaign ids or names; omit for all' }, fields: { type: 'array', items: { type: 'string' }, description: 'Optional subset of fields' } } },
      run(a) {
        const s = snapFor(a.as_of); let list = s.campaigns;
        if (a.campaigns && a.campaigns.length) { const ids = a.campaigns.map(resolveCampaign).filter(Boolean); if (!ids.length) throw new Error('No campaign matched ' + JSON.stringify(a.campaigns) + '. Known: ' + s.campaigns.map(c => c.campaign_id + ' ' + c.campaign_name).join(', ')); list = list.filter(c => ids.includes(c.campaign_id)); }
        return { as_of: s.as_of, phase: s.phase, cpv_basis: s.phase === 'post' ? 'actual verified visitors' : 'expected visitors (forecast)', campaigns: list.map(c => compactCampaign(c, a.fields)) };
      } },
    { name: 'get_timeseries', description: 'Daily or weekly series of one metric, optionally for one campaign, limited to the as-of date. Metrics: registrations, spend, impressions, clicks, landing_page_sessions, registration_starts, identified_people, cancellations, visitors.',
      parameters: { type: 'object', properties: { metric: { type: 'string', enum: ['registrations', 'spend', 'impressions', 'clicks', 'landing_page_sessions', 'registration_starts', 'identified_people', 'cancellations', 'visitors'] }, campaign: { type: 'string', description: 'Campaign id or name, optional' }, grain: { type: 'string', enum: ['day', 'week'] }, from: { type: 'string' }, to: { type: 'string' } }, required: ['metric'] },
      run(a) {
        const app = A(), db = app.db; const s = app.snap; const cid = a.campaign ? resolveCampaign(a.campaign) : null;
        if (a.campaign && !cid) throw new Error('Unknown campaign ' + a.campaign);
        const last = Math.min(s.as_of_day, a.to ? E.isoDay(a.to) : 1e9), first = a.from ? E.isoDay(a.from) : db.event.first_day; const cut = (last + 1) * E.DAY;
        const ext = pid => (db.pIndex.get(pid) || {}).person_type === 'external'; const by = {};
        const add = (d, v) => { if (d < first || d > last) return; by[d] = (by[d] || 0) + v; };
        const m = a.metric;
        if (['spend', 'impressions', 'clicks', 'landing_page_sessions', 'registration_starts'].includes(m)) db.daily.forEach(r => { if (!cid || r.campaign_id === cid) add(r.day, m === 'spend' ? r.marketing_spend_inr : r[m]); });
        else if (m === 'registrations') db.registrations.forEach(r => { if (r.t < cut && ext(r.person_id) && (!cid || r.campaign_id === cid)) add(E.dayOf(r.t), 1); });
        else if (m === 'identified_people') db.people.forEach(p => { if (p.first_seen !== null && p.first_seen < cut && p.person_type === 'external' && (!cid || p.first_campaign_id === cid)) add(E.dayOf(p.first_seen), 1); });
        else if (m === 'cancellations') db.history.forEach(h => { if (h.t < cut && h.status === 'cancelled') { const r = db.regIndex.get(h.registration_id); if (r && ext(r.person_id) && (!cid || r.campaign_id === cid)) add(E.dayOf(h.t), 1); } });
        else if (m === 'visitors') { const seen = new Set(); db.checkins.slice().sort((x, y) => x.t - y.t).forEach(k => { if (k.t < cut && k.result === 'admitted' && k.verification === 'verified' && ext(k.person_id) && !seen.has(k.person_id)) { const r = k.registration_id && db.regIndex.get(k.registration_id); const c = r ? r.campaign_id : (k.campaign_id || ''); if (!cid || c === cid) { seen.add(k.person_id); add(E.dayOf(k.t), 1); } } }); }
        else throw new Error('Unknown metric');
        let series = Object.entries(by).map(([d, v]) => ({ date: E.dayISO(+d), value: v })).sort((x, y) => x.date < y.date ? -1 : 1);
        if ((a.grain || 'week') === 'week') { const w = {}; series.forEach(p => { const d = E.isoDay(p.date); const dow = (new Date(Date.UTC(2025, 0, 1) + d * 864e5).getUTCDay() + 6) % 7; const k = E.dayISO(d - dow); w[k] = (w[k] || 0) + p.value; }); series = Object.entries(w).map(([k, v]) => ({ week_starting: k, value: v })).sort((x, y) => x.week_starting < y.week_starting ? -1 : 1); }
        return { metric: m, campaign: cid ? A().campName(cid) : 'all', grain: a.grain || 'week', as_of: s.as_of, total: series.reduce((x, p) => x + p.value, 0), series: series.slice(-60) };
      } },
    { name: 'query_records', description: 'Flexible count/sum/avg/min/max/count_distinct or list over cleaned record tables as of a date, with filters and up to two group_by fields. Tables: people, interactions, registrations, status_history, checkins, daily_marketing, campaigns, tasks. Use for questions the other tools do not cover. Call get_data_dictionary first if unsure about fields.',
      parameters: { type: 'object', properties: { table: { type: 'string' }, filters: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, op: { type: 'string', enum: ['eq', 'neq', 'in', 'gt', 'gte', 'lt', 'lte', 'contains'] }, value: { type: 'string' } }, required: ['field', 'value'] } }, group_by: { type: 'array', items: { type: 'string' } }, metric: { type: 'string', enum: ['count', 'count_distinct', 'sum', 'avg', 'min', 'max', 'list'] }, field: { type: 'string' }, limit: { type: 'integer' }, as_of: { type: 'string' } }, required: ['table'] },
      run(a) {
        const app = A(); const s = snapFor(a.as_of); const filters = (a.filters || []).map(f => ({ field: f.field, op: f.op || 'eq', value: f.value === 'true' ? true : f.value === 'false' ? false : f.value }));
        const res = E.query(app.db, s.as_of_day, s, { table: a.table, filters, group_by: a.group_by, metric: a.metric, field: a.field, limit: a.limit }, { tasks: app.tasks });
        res.as_of = s.as_of; return res;
      } },
    { name: 'calculate', description: 'Evaluate an arithmetic expression exactly (numbers, + - * / ( ) ^ and % meaning divide by 100). Use for every derived number you state.',
      parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
      run(a) { const v = E.calc(a.expression); return { expression: a.expression, result: Math.round(v * 10000) / 10000 }; } },
    { name: 'get_data_dictionary', description: 'Tables, fields, metric definitions, and the list of things this dataset does NOT contain. Use it before saying the data cannot answer something.',
      parameters: { type: 'object', properties: {} },
      run() { const app = A(); const s = app.snap; const T = {}; ['people', 'interactions', 'registrations', 'status_history', 'checkins', 'daily_marketing', 'campaigns', 'tasks'].forEach(t => { try { const r = E.query(app.db, s.as_of_day, s, { table: t, metric: 'list', limit: 1 }, { tasks: app.tasks }); T[t] = r.fields; } catch (e) { T[t] = []; } }); return Object.assign({ fields: T, owners: app.db.owners, campaigns: app.db.campaigns.map(c => ({ id: c.campaign_id, name: c.campaign_name, owner_id: c.owner_id })), date_range: [E.dayISO(app.db.event.first_day), E.dayISO(app.db.event.last_day)] }, E.DICTIONARY); } },
    { name: 'list_tasks', description: 'Tasks in the management tool, with owner, due date, status, campaign and whether overdue relative to the as-of date.',
      parameters: { type: 'object', properties: { status: { type: 'string', enum: ['todo', 'doing', 'blocked', 'done'] }, owner: { type: 'string' }, campaign: { type: 'string' }, overdue_only: { type: 'boolean' } } },
      run(a) {
        const app = A(); const today = app.snap.as_of; const oid = a.owner ? resolveOwner(a.owner) : ''; const cid = a.campaign ? resolveCampaign(a.campaign) : '';
        const list = app.tasks.filter(t => (!a.status || t.status === a.status) && (!oid || t.owner_id === oid) && (!cid || t.campaign_id === cid)).map(t => ({ id: t.id, title: t.title, owner: app.ownerName(t.owner_id), campaign: app.campName(t.campaign_id), due: t.due, status: t.status, priority: t.priority, source: t.source, overdue: t.status !== 'done' && !!t.due && t.due < today }))
          .filter(t => !a.overdue_only || t.overdue);
        return { today_in_replay: today, count: list.length, tasks: list, decisions: app.decisions.slice(-10) };
      } },
    { name: 'simulate_reallocation', description: 'Directional estimate of moving budget from one campaign to another using average cost per visitor (actual after the event, expected before), with a 30% diminishing-returns haircut. Returns a range and caveats.',
      parameters: { type: 'object', properties: { from_campaign: { type: 'string' }, to_campaign: { type: 'string' }, amount_inr: { type: 'number' }, as_of: { type: 'string' } }, required: ['from_campaign', 'to_campaign', 'amount_inr'] },
      run(a) { const f = resolveCampaign(a.from_campaign), t = resolveCampaign(a.to_campaign); if (!f || !t) throw new Error('Unknown campaign'); return E.simulateReallocation(snapFor(a.as_of), f, t, +a.amount_inr); } },
    { name: 'propose_task', description: 'Propose a task for the management tool. It is NOT created until the user clicks Confirm on the card shown in the chat. Returns the proposal id.',
      parameters: { type: 'object', properties: { title: { type: 'string' }, owner: { type: 'string', description: 'Owner id (T03) or name' }, campaign: { type: 'string', description: 'Campaign id or name, optional' }, due: { type: 'string', description: 'YYYY-MM-DD' }, priority: { type: 'string', enum: ['P1', 'P2', 'P3'] }, notes: { type: 'string', description: 'Why, with the evidence numbers' } }, required: ['title'] },
      run(a, ctx) {
        const app = A(); const cid = a.campaign ? resolveCampaign(a.campaign) : ''; let oid = a.owner ? resolveOwner(a.owner) : '';
        if (!oid && cid) oid = (app.db.campaigns.find(c => c.campaign_id === cid) || {}).owner_id || '';
        const due = a.due && E.isoDay(a.due) !== null ? a.due.slice(0, 10) : E.dayISO(app.asOfDay + 7);
        const p = { id: 'P' + (++Chat.pid), type: 'task', status: 'pending', payload: { title: String(a.title).slice(0, 160), owner_id: oid, campaign_id: cid || '', due, priority: a.priority || 'P2', notes: String(a.notes || '').slice(0, 600), source: 'ai' } };
        ctx.proposals.push(p); Chat.pending[p.id] = p;
        return { proposal_id: p.id, status: 'awaiting_user_confirmation', preview: { title: p.payload.title, owner: app.ownerName(oid), campaign: app.campName(cid), due, priority: p.payload.priority }, note: 'Tell the user to review and confirm the card. Do not say it has been created.' };
      } },
    { name: 'propose_campaign_change', description: 'Propose changing a campaign (status, decision scale/keep/change/stop, budget allocation, owner). Nothing changes until the user confirms the card. Confirmed decisions are written to the decision log and change the forecast.',
      parameters: { type: 'object', properties: { campaign: { type: 'string' }, status: { type: 'string', enum: ['active', 'paused', 'stopped', 'planned', 'completed'] }, decision: { type: 'string', enum: ['scale', 'keep', 'change', 'stop', 'none'] }, budget_alloc_inr: { type: 'number' }, owner: { type: 'string' }, reason: { type: 'string' } }, required: ['campaign', 'reason'] },
      run(a, ctx) {
        const app = A(); const cid = resolveCampaign(a.campaign); if (!cid) throw new Error('Unknown campaign ' + a.campaign);
        const ch = {}; if (a.status) ch.status = a.status; if (a.decision) ch.decision = a.decision; if (a.budget_alloc_inr !== undefined && a.budget_alloc_inr !== null && a.budget_alloc_inr !== '') ch.budget_alloc_inr = +a.budget_alloc_inr; if (a.owner) { const o = resolveOwner(a.owner); if (o) ch.owner_id = o; }
        if (!Object.keys(ch).length) throw new Error('Nothing to change. Give status, decision, budget_alloc_inr or owner.');
        const cur = app.snap.campaigns.find(c => c.campaign_id === cid) || {};
        const p = { id: 'P' + (++Chat.pid), type: 'campaign', status: 'pending', payload: { campaign_id: cid, changes: ch, reason: String(a.reason || '').slice(0, 400) }, before: { status: cur.status, decision: cur.decision, budget_alloc_inr: cur.budget_alloc_inr, owner_id: cur.owner_id } };
        ctx.proposals.push(p); Chat.pending[p.id] = p;
        return { proposal_id: p.id, status: 'awaiting_user_confirmation', campaign: app.campName(cid), changes: ch, current: p.before };
      } },
  ];
  const TOOLMAP = Object.fromEntries(TOOLS.map(t => [t.name, t]));
  function runTool(name, args, ctx) {
    const t = TOOLMAP[name]; if (!t) throw new Error('Unknown tool ' + name);
    const started = Date.now(); let out, err = null;
    try { out = t.run(args || {}, ctx); } catch (e) { err = e.message || String(e); }
    ctx.trace.push({ name, args: args || {}, ok: !err, ms: Date.now() - started, preview: err ? 'Error: ' + err : JSON.stringify(out).slice(0, 900) });
    if (ctx.onStep) ctx.onStep(ctx.trace);
    if (err) throw new Error(err);
    return out;
  }

  // ---------- the system prompt ----------
  function systemPrompt() {
    const app = A(), s = app.snap;
    return `You are the Growth Analyst embedded in "CampusFest Growth Center", the command center a festival marketing team uses to run attendee acquisition.

DATA YOU WORK ON
- The CampusFest 2025 attendee acquisition dataset (synthetic; event ${s.event.start} to ${s.event.end}; records 2025-01-15 to 2025-04-20), cleaned (import duplicates removed), plus any edits the team made in the app (edited spend rows, added rows, campaign status/decision/budget changes, new target versions). The tools always return the current edited state.
- The app is replaying the campaign. The selected as-of date is ${s.as_of} (phase: ${s.phase}). Treat it as "today" unless the user names another date. Records after that date do not exist yet for that snapshot.
- Primary goal metric: unique verified external visitors (admitted + verified gate scan, external people only; walk-ins count). Registrations = distinct external people with a registration. Spend = net ledger in INR. Attribution = registration source campaign (equal to first touch in this data).
- A separate 2027 Bengaluru plan model exists in the app (Plan tab), but there is no data for 2027.

RULES
1. Every number you state must come from a tool result in this conversation or from the calculate tool. Do not use outside or remembered figures. For any derived number (difference, ratio, share, per-unit cost), call calculate.
2. Name the as-of date when it matters, and say "forecast" whenever a number is projected. Separate clearly: what the data shows, what is an assumption (forecast priors, thresholds, allocations marked as assumed), and your interpretation.
3. If the data cannot answer (for example college names, age, gender, ticket revenue, reasons for not attending, unique reach across days), say so plainly, cite get_data_dictionary, and offer the closest question the data can answer. Never guess.
4. When evidence is thin (few registrations, early dates, correlation only), say so.
5. Recommendations: say what to scale, change or stop, the evidence, the expected effect as a range, the owner, and the first test. Use the verdict rules from get_overview.
6. To create or change anything, call propose_task or propose_campaign_change. They do not execute. Tell the user to confirm the card. Never claim something was created or changed unless a later message says it was confirmed.
7. Style: answer first in one or two sentences, then up to 5 short bullets of evidence, then one next step. Plain language. Use ₹ with Indian digit grouping. Small markdown tables are fine for comparisons. No filler.
8. Prefer one or two well-chosen tool calls over many. get_overview and get_campaigns cover most questions; query_records covers the rest.`;
  }

  // ---------- providers ----------
  const Chat = { turns: [], busy: false, pid: 0, pending: {}, ctl: null, mode: 'offline', modeLabel: '', notes: [], last: {} };
  window.GCAI = Chat;

  async function detectMode() {
    const ai = A().getAISettings(); const pref = ai.provider || 'auto';
    if (pref === 'offline') return 'offline';
    if (pref === 'gemini') return ai.gemini_key ? 'gemini' : 'offline';
    if (pref === 'openai') return ai.openai_key ? 'openai' : 'offline';
    if (pref === 'proxy') return 'proxy';
    if (pref === 'claude' || pref === 'auto') {
      const sample = window.claude && window.claude.use ? await Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(() => r(null), 6000))]).catch(() => null) : null;
      if (sample) { Chat.sample = sample; try { const lim = await sample.limits(); Chat.sampleTools = !!(lim && lim.tools); } catch (e) { Chat.sampleTools = false; } return 'claude'; }
      if (pref === 'claude') return 'offline';
    }
    if (location.protocol.startsWith('http') && !/claude\.ai|claudeusercontent/.test(location.host)) {
      try { const r = await fetch('api/chat', { method: 'GET' }); if (r.ok) { const j = await r.json(); if (j && j.ok) return 'proxy'; } } catch (e) { }
    }
    if (ai.gemini_key) return 'gemini';
    if (ai.openai_key) return 'openai';
    return 'offline';
  }
  const MODE_LABEL = { claude: 'Built-in model · answers from live app data', gemini: 'Gemini (your key) · answers from live app data', proxy: 'Gemini · answers from live app data', openai: 'OpenAI-compatible · answers from live app data', offline: 'Offline analyst (rules) · add an AI key in Settings for open questions' };
  Chat.refreshMode = async function () { Chat.mode = await detectMode(); $('#aiMode').textContent = MODE_LABEL[Chat.mode] + (Chat.mode === 'claude' && !Chat.sampleTools ? ' (no tool support in this view: data is packed into the prompt)' : ''); };

  function historyTurns(limit) { return Chat.turns.filter(t => t.role === 'user' || t.role === 'assistant').slice(-(limit || 12)).map(t => ({ role: t.role, content: t.content || '(empty)' })); }

  async function askClaude(msg, ctx, onText) {
    const turns = [{ role: 'user', content: systemPrompt() + (Chat.sampleTools ? '' : '\n\nCURRENT DATA (tools unavailable in this view):\n' + JSON.stringify({ overview: runTool('get_overview', {}, ctx), campaigns: runTool('get_campaigns', { fields: ['spend', 'leads', 'regs', 'confirmed', 'cancelled', 'waitlisted', 'visitors', 'expected_visitors', 'cost_per_reg', 'cost_per_visitor', 'show_rate', 'ctr', 'start_rate', 'lead_to_reg', 'momentum', 'verdict', 'verdict_reasons', 'weakest_stage', 'owner_name'] }, ctx), tasks: runTool('list_tasks', {}, ctx) })) }].concat(historyTurns(10), [{ role: 'user', content: notesPrefix() + msg }]);
    const opts = { cache: false, signal: ctx.signal, onText: ({ text }) => onText(text) };
    if (Chat.sampleTools) opts.tools = TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.parameters, execute: input => runTool(t.name, input, ctx) }));
    const res = await Chat.sample(turns, opts);
    return res.text;
  }
  function geminiSchema(s) {
    if (!s || typeof s !== 'object') return s; const o = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === 'additionalProperties' || k === 'default') continue;
      if (k === 'type') o.type = String(v).toUpperCase();
      else if (k === 'properties') { o.properties = {}; for (const [pk, pv] of Object.entries(v)) o.properties[pk] = geminiSchema(pv); }
      else if (k === 'items') o.items = geminiSchema(v);
      else o[k] = v;
    }
    if (o.type === 'OBJECT' && !o.properties) o.properties = {};
    return o;
  }
  const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.6-flash'];
  async function geminiCall(body, ctx, viaProxy) {
    const ai = A().getAISettings();
    if (viaProxy) {
      const res = await fetch('api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: ai.gemini_model || '', body }), signal: ctx.signal });
      const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + res.status)); return j;
    }
    const chain = [ai.gemini_model].concat(GEMINI_MODELS).filter((m, i, arr) => m && arr.indexOf(m) === i);
    let lastErr = null;
    for (const model of chain) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ai.gemini_key }, body: JSON.stringify(body), signal: ctx.signal });
      const j = await res.json().catch(() => ({}));
      if (res.ok) return j;
      lastErr = new Error((j.error && j.error.message) || ('HTTP ' + res.status));
      const msg = String((j.error && j.error.message) || '').toLowerCase();
      if (!(res.status === 404 || res.status === 429 || res.status === 503 || (res.status === 400 && /not found|not supported|unsupported|model/.test(msg)))) break;
    }
    throw lastErr || new Error('No Gemini model answered');
  }
  async function askGemini(msg, ctx, viaProxy) {
    const contents = historyTurns(10).map(t => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] }));
    contents.push({ role: 'user', parts: [{ text: notesPrefix() + msg }] });
    const decls = TOOLS.map(t => { const d = { name: t.name, description: t.description }; const p = geminiSchema(t.parameters); if (p && Object.keys(p.properties || {}).length) d.parameters = p; return d; });
    for (let round = 0; round < 8; round++) {
      const body = { systemInstruction: { parts: [{ text: systemPrompt() }] }, contents, tools: [{ functionDeclarations: decls }], generationConfig: { temperature: 0.2 } };
      const j = await geminiCall(body, ctx, viaProxy);
      const cand = (j.candidates || [])[0]; const parts = (cand && cand.content && cand.content.parts) || [];
      const calls = parts.filter(p => p.functionCall);
      if (!calls.length) { const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim(); if (!text) throw new Error('Empty answer' + (cand && cand.finishReason ? ' (' + cand.finishReason + ')' : '')); return text; }
      contents.push({ role: 'model', parts }); // echo as-is (keeps thought signatures)
      const out = calls.map(p => { let result; try { result = runTool(p.functionCall.name, p.functionCall.args || {}, ctx); } catch (e) { result = { error: e.message }; } const fr = { name: p.functionCall.name, response: { result } }; if (p.functionCall.id) fr.id = p.functionCall.id; return { functionResponse: fr }; });
      contents.push({ role: 'user', parts: out });
    }
    throw new Error('Too many tool rounds');
  }
  async function askOpenAI(msg, ctx) {
    const ai = A().getAISettings(); const base = (ai.openai_base || 'https://api.openai.com/v1').replace(/\/$/, '');
    const messages = [{ role: 'system', content: systemPrompt() }].concat(historyTurns(10), [{ role: 'user', content: notesPrefix() + msg }]);
    const tools = TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    for (let round = 0; round < 8; round++) {
      const res = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ai.openai_key }, body: JSON.stringify({ model: ai.openai_model || 'gpt-4.1-mini', messages, tools, temperature: 0.2 }), signal: ctx.signal });
      const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + res.status));
      const m = j.choices[0].message; if (!m.tool_calls || !m.tool_calls.length) return (m.content || '').trim();
      messages.push(m);
      m.tool_calls.forEach(tc => { let result; try { result = runTool(tc.function.name, JSON.parse(tc.function.arguments || '{}'), ctx); } catch (e) { result = { error: e.message }; } messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(result) }); });
    }
    throw new Error('Too many tool rounds');
  }
  function notesPrefix() { if (!Chat.notes.length) return ''; const n = '[App notes since your last answer: ' + Chat.notes.join(' | ') + ']\n'; Chat.notes = []; return n; }

  // ---------- offline analyst: rules over the same tools ----------
  function parseAmount(t) { const m = t.match(/(?:₹|rs\.?|inr)\s*([\d,.]+)\s*(k|lakh|lac|l)?|([\d,.]+)\s*(k|lakh|lac)\b/i); if (!m) return null; let v = parseFloat((m[1] || m[3]).replace(/,/g, '')); const u = (m[2] || m[4] || '').toLowerCase(); if (u === 'k') v *= 1000; if (u.startsWith('la') || u === 'l') v *= 100000; return v; }
  function parseDate(t) {
    const iso = t.match(/20\d\d-\d\d-\d\d/); if (iso) return iso[0];
    const mon = { jan: 1, feb: 2, mar: 3, apr: 4 }; let m = t.match(/(\d{1,2})\s*(jan|feb|mar|apr)[a-z]*/i) || null; if (m) return `2025-${String(mon[m[2].toLowerCase().slice(0, 3)]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = t.match(/(jan|feb|mar|apr)[a-z]*\s*(\d{1,2})/i); if (m) return `2025-${String(mon[m[1].toLowerCase().slice(0, 3)]).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    return null;
  }
  const sgn = n => (n > 0 ? '+' : '') + fmt(n);
  function monthAnchor(t) {
    const m = t.match(/(early|mid|middle of|late|end of|start of|beginning of)?\s*(jan|feb|mar|apr)[a-z]*/i); if (!m || /\d/.test(t.slice(m.index, m.index + m[0].length + 3))) return null;
    const mon = { jan: 1, feb: 2, mar: 3, apr: 4 }[m[2].toLowerCase().slice(0, 3)]; const q = (m[1] || '').toLowerCase();
    const day = /late|end/.test(q) ? 21 : /mid|middle/.test(q) ? 11 : 1; return `2025-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  function table(rows, cols) { return '| ' + cols.map(c => c[0]).join(' | ') + ' |\n|' + cols.map(() => '---').join('|') + '|\n' + rows.map(r => '| ' + cols.map(c => c[1](r)).join(' | ') + ' |').join('\n'); }
  const UNSUPPORTED = [[/college|universit|institut|school/i, 'which college or institution people come from'], [/\bage\b|gender|male|female|\bcourse|year of study|semester/i, 'demographics (age, gender, course or year)'], [/\bcity\b|locality|area|pin ?code|where .*live|distance/i, 'where attendees live or how far they travelled'], [/revenue|profit|ticket price|on-?site spend|sales/i, 'ticket revenue or on-site spend'], [/sponsor/i, 'sponsorship deals (that is a separate dataset, not loaded here)'], [/creative|ad copy|which ad|which post|reel/i, 'creative or ad-level performance (only campaign-day totals exist)'], [/unique reach|reached .*unique|how many people saw/i, 'unique reach across days (daily reach cannot be summed into unique people)'], [/why .*(not|didn.?t) (come|attend|show)/i, 'the reasons people did not attend'], [/weather|competitor|other fest/i, 'external factors like weather or competing events']];
  async function offline(msg, ctx) {
    const t = msg.trim(); const low = t.toLowerCase(); const app = A();
    let camps = findCampaignsIn(t); const asOf = parseDate(t); const amt = parseAmount(t);
    const follow = /^(and|what about|how about|same for|now for|ok,? and)\b/i.test(low) || (camps.length && t.split(/\s+/).length <= 5);
    let intent = null;
    if (/^(hi|hello|hey|help|what can you do)\b/i.test(low)) intent = 'help';
    else if (UNSUPPORTED.some(([re]) => re.test(t)) && !/task/i.test(low)) intent = 'unsupported';
    else if (/(create|add|make|open|assign|set up|log)\b.*\btask|^task\b|remind/i.test(low)) intent = 'task';
    else if (/^(pause|stop|kill|scale|mark|set)\b/i.test(low) && camps.length) intent = 'change';
    else if (/(move|shift|realloc|transfer|put)\b/i.test(low) && amt && camps.length >= 2) intent = 'realloc';
    else if (/on track|hit the|reach the|\bgoal|target|forecast|project|will we|gap/i.test(low)) intent = 'forecast';
    else if (/should|recommend|priorit|focus|double down|what.*(stop|scale|cut)|which.*(stop|scale|cut|kill)|next step|what do we do/i.test(low)) intent = 'recommend';
    else if (/bottleneck|weak|leak|drop.?off|stage|losing|funnel/i.test(low)) intent = 'bottleneck';
    else if (/compare|\bvs\b|versus|better than/i.test(low) || camps.length >= 2) intent = 'compare';
    else if (/trend|week|over time|slow|declin|drop|fell|fall|why|change/i.test(low)) intent = 'trend';
    else if (/overdue|tasks?\b|todo|to-do|who owns|assigned/i.test(low)) intent = 'tasks';
    else if (/how many|number of|count|total/i.test(low)) intent = 'count';
    else if (/budget|spend|spent|cost|cac|cpa|cpl|money|₹|rupee/i.test(low)) intent = 'budget';
    else if (camps.length === 1) intent = 'campaign';
    else if (follow && Chat.last.intent) intent = Chat.last.intent;
    else intent = 'overview';
    if (follow && Chat.last.intent && camps.length === 1 && ['compare', 'recommend', 'overview', 'forecast', 'budget', 'campaign', 'help'].includes(intent)) intent = ['trend', 'bottleneck', 'count'].includes(Chat.last.intent) ? Chat.last.intent : 'campaign';
    if (!camps.length && follow && Chat.last.camps) camps = Chat.last.camps;
    Chat.last = { intent, camps };
    const ov = () => runTool('get_overview', asOf ? { as_of: asOf } : {}, ctx);
    const cs = (ids, fields) => runTool('get_campaigns', Object.assign({}, asOf ? { as_of: asOf } : {}, ids ? { campaigns: ids } : {}, fields ? { fields } : {}), ctx).campaigns;
    const visKey = o => o.phase === 'pre' ? 'expected_visitors' : 'visitors';
    switch (intent) {
      case 'help': return 'I answer from the live app data: goals vs actuals, forecast, campaign economics, funnel bottlenecks, budget moves and tasks. I can also draft tasks or campaign changes for you to confirm.\n\nTry: "Are we on track?", "Which campaign should we stop?", "Compare paid social vs college partnerships", "Move ₹20k from creators to referrals", "Create a task for the top issue".\n\nThis is the offline analyst (rules). For open-ended questions, add a Gemini key in Settings or use the deployed site.';
      case 'unsupported': {
        const d = runTool('get_data_dictionary', {}, ctx); const what = UNSUPPORTED.find(([re]) => re.test(t))[1];
        return `The data can't answer that: it has no record of ${what}.\n\nWhat it does have: identified people with type and first campaign, engagement actions, registrations with status history, gate check-ins, and daily campaign activity and spend (${d.date_range.join(' to ')}).\n\nClosest answerable question: "which campaign brought the most verified visitors?" If you need ${what.split(' (')[0]}, it has to be captured on the registration form.`;
      }
      case 'forecast': {
        const o = ov(); const g = o.target_in_effect;
        if (o.phase === 'post') { const gap = runTool('calculate', { expression: `${g.visitor_goal}-${o.totals.unique_verified_visitors}` }, ctx).result; return `As of ${o.as_of} the event is over: **${fmt(o.totals.unique_verified_visitors)} verified visitors** against a goal of ${fmt(g.visitor_goal)}, so ${gap > 0 ? fmt(gap) + ' short' : fmt(-gap) + ' ahead'}.\n\n- Registrations: ${fmt(o.totals.registrations_external)} vs goal ${fmt(g.reg_goal)}\n- Walk-ins: ${fmt(o.totals.walkin_visitors)}\n- Spend: ${inr(o.totals.spend_inr)} of ${inr(g.budget)}\n\nMove the date slider back to see what the forecast said before the event.`; }
        const f = o.forecast;
        return `As of ${o.as_of}, the **forecast is ${fmt(f.projected_visitors)} verified visitors** against a goal of ${fmt(g.visitor_goal)} (${f.visitor_goal_gap > 0 ? fmt(f.visitor_goal_gap) + ' short' : 'covered'}). This is a forecast, not data.\n\n- Registrations ${fmt(o.totals.registrations_external)} of ${fmt(g.reg_goal)}; running at ${f.current_reg_runrate_per_day}/day, need ${f.required_reg_runrate_per_day === null ? 'n/a' : f.required_reg_runrate_per_day + '/day'} for ${f.days_left_to_register} days\n- Projected spend ${inr(f.projected_spend)} vs budget ${inr(g.budget)}\n- Method: ${f.method}\n\nNext step: ask "what should we scale?" to see where the gap can be closed.`;
      }
      case 'recommend': {
        const o = ov(); const list = cs(null); const key = visKey(o);
        const by = v => list.filter(c => c.verdict === v);
        const line = c => `${c.campaign_name}: ${inr(c.cost_per_visitor)} per ${o.phase === 'pre' ? 'expected ' : ''}visitor (${c.cpv_ratio === null ? 'n/a' : (+c.cpv_ratio).toFixed(2)}x portfolio), ${fmt(c[key])} ${o.phase === 'pre' ? 'expected visitors' : 'visitors'}`;
        const stop = by('stop'), scale = by('scale'), change = by('change');
        let txt = `Based on the verdict rules (scale ≤ ${o.verdict_rules.scale_if_cpv_ratio_at_most}x, stop ≥ ${o.verdict_rules.stop_if_cpv_ratio_at_least}x portfolio cost per visitor) as of ${o.as_of}:\n\n`;
        if (stop.length) txt += `**Stop or rebuild:**\n${stop.map(c => '- ' + line(c)).join('\n')}\n\n`;
        if (scale.length) txt += `**Scale:**\n${scale.map(c => '- ' + line(c)).join('\n')}\n\n`;
        if (change.length) txt += `**Change:**\n${change.map(c => `- ${c.campaign_name}: ${c.verdict_reasons.join('; ')}`).join('\n')}\n\n`;
        if (stop.length && scale.length) { const sim = runTool('simulate_reallocation', { from_campaign: stop[0].campaign_id, to_campaign: scale.slice().sort((a, b) => a.cost_per_visitor - b.cost_per_visitor)[0].campaign_id, amount_inr: 20000 }, ctx); if (!sim.error) txt += `Moving ₹20,000 from ${sim.from} to ${sim.to} would change visitors by roughly ${sgn(sim.net_change_range[0])} to ${sgn(sim.net_change_range[1])} (directional; average cost is not marginal cost).\n\n`; }
        txt += 'These are rules applied to the data, not causal proof. Want me to draft the tasks?';
        return txt;
      }
      case 'bottleneck': {
        const list = cs(camps.length ? camps : null, ['weakest_stage', 'regs', 'verdict']);
        const rows = list.filter(c => c.weakest_stage).sort((a, b) => (a.weakest_stage.value / a.weakest_stage.portfolio) - (b.weakest_stage.value / b.weakest_stage.portfolio));
        return `Weakest stage per campaign, compared with the portfolio rate:\n\n${table(rows, [['Campaign', r => r.campaign_name], ['Weakest stage', r => r.weakest_stage.stage], ['Rate', r => pct(r.weakest_stage.value)], ['Portfolio', r => pct(r.weakest_stage.portfolio)]])}\n\nThe biggest relative gap is **${rows[0] ? rows[0].campaign_name + ' at "' + rows[0].weakest_stage.stage + '"' : 'n/a'}**. Stage rates for the first four stages come from anonymous platform counts, so treat them as directional.`;
      }
      case 'compare': {
        const ids = camps.length >= 2 ? camps.slice(0, 4) : null; const o = ov(); const list = cs(ids); const key = visKey(o);
        return `Comparison as of ${o.as_of}:\n\n${table(list, [['Campaign', r => r.campaign_name], ['Spend', r => inr(r.spend)], ['Regs', r => fmt(r.regs)], [o.phase === 'pre' ? 'Exp. visitors' : 'Visitors', r => fmt(r[key])], ['₹/reg', r => inr(r.cost_per_reg)], ['₹/visitor', r => inr(r.cost_per_visitor)], ['Show-up', r => pct(r.show_rate)], ['Verdict', r => r.verdict]])}\n\n${o.phase === 'pre' ? 'Visitors and ₹/visitor are forecasts before the event.' : ''}`;
      }
      case 'trend': {
        const cid = camps[0]; const anchor = monthAnchor(t);
        const ts = runTool('get_timeseries', { metric: 'registrations', campaign: cid || undefined, grain: 'day' }, ctx); const sp = runTool('get_timeseries', { metric: 'spend', campaign: cid || undefined, grain: 'day' }, ctx);
        const R = {}, Sp = {}; ts.series.forEach(x => { R[x.date] = x.value; }); sp.series.forEach(x => { Sp[x.date] = x.value; });
        const sum = (M, d0, d1) => { let s = 0; for (let d = d0; d <= d1; d++) s += M[E.dayISO(d)] || 0; return s; };
        const app2 = A(); const last = Math.min(app2.snap.as_of_day, app2.db.event.start_day - 2);
        let a0;
        if (anchor) a0 = E.isoDay(anchor);
        else { let best = null; for (let d = app2.db.event.first_day + 28; d <= last - 13; d += 7) { const b = sum(R, d - 14, d - 1), f = sum(R, d, d + 13); if (b >= 20) { const ch = (f - b) / b; if (!best || ch < best.ch) best = { d, ch }; } } a0 = best ? best.d : last - 13; }
        const bR = sum(R, a0 - 28, a0 - 1), aR = sum(R, a0, Math.min(a0 + 27, last)), bS = sum(Sp, a0 - 28, a0 - 1), aS = sum(Sp, a0, Math.min(a0 + 27, last));
        const days = Math.min(a0 + 27, last) - a0 + 1; if (days < 7) return `There is not enough data after ${E.dayISO(a0)} (as of ${ts.as_of}) to judge a change. Move the date slider forward or pick an earlier period.`;
        const rch = runTool('calculate', { expression: `(${aR}/${days}-${bR}/28)/(${bR}/28)*100` }, ctx).result; const sch = bS ? runTool('calculate', { expression: `(${aS}/${days}-${bS}/28)/(${bS}/28)*100` }, ctx).result : null;
        const wk = runTool('get_timeseries', { metric: 'registrations', campaign: cid || undefined, grain: 'week' }, ctx); const wsp = Object.fromEntries(runTool('get_timeseries', { metric: 'spend', campaign: cid || undefined, grain: 'week' }, ctx).series.map(x => [x.week_starting, x.value]));
        const rows = wk.series.filter(x => x.week_starting >= E.dayISO(a0 - 35) && x.week_starting <= E.dayISO(a0 + 28)).map(x => ({ w: x.week_starting, r: x.value, s: wsp[x.week_starting] || 0 }));
        return `${cid ? ts.campaign : 'All campaigns'}: from ${E.dayISO(a0)}, registrations ran **${Math.round(rch)}%** per day versus the previous 4 weeks (${fmt(bR)} in 28 days before, ${fmt(aR)} in ${days} days after)${sch !== null ? `, while spend per day changed ${Math.round(sch)}% (${inr(bS)} → ${inr(aS)})` : ''}. ${bS && aR ? `Cost per registration went from ${inr(bS / Math.max(1, bR))} to ${inr(aS / aR)}.` : ''}

${table(rows, [['Week of', r => r.w], ['Regs', r => fmt(r.r)], ['Spend posted', r => inr(r.s)]])}

Spend posts to the ledger in lumps, so compare multi-week totals, not single weeks. The data shows when and how much, not why: there is no creative or audience data. ${rch < -25 && (sch === null || sch > rch + 20) ? 'Registrations fell much faster than spend, which looks like audience saturation or creative fatigue rather than a budget cut. Check frequency and creative age with the owner.' : ''}`;
      }
      case 'tasks': { const r = runTool('list_tasks', /overdue/i.test(low) ? { overdue_only: true } : {}, ctx); if (!r.count) return 'No matching tasks.'; return `${r.count} task(s) (overdue is relative to the replay date ${r.today_in_replay}):\n\n${table(r.tasks.slice(0, 12), [['Task', x => x.title], ['Owner', x => x.owner], ['Due', x => x.due + (x.overdue ? ' (overdue)' : '')], ['Status', x => x.status]])}`; }
      case 'count': {
        const map = [[/walk.?in/i, () => ({ n: ov().totals.walkin_visitors, l: 'walk-in visitors (verified, no registration)' })], [/both days/i, () => ({ n: ov().totals.both_day_visitors, l: 'people who came both days' })], [/cancel/i, () => ({ n: ov().totals.status.cancelled, l: 'registrations whose latest status is cancelled' })], [/waitlist/i, () => ({ n: ov().totals.status.waitlisted, l: 'registrations currently waitlisted' })], [/denied/i, () => ({ n: ov().totals.gate.denied, l: 'denied gate scans' })], [/opt.?out/i, () => ({ n: runTool('query_records', { table: 'interactions', filters: [{ field: 'event_type', value: 'opted_out' }, { field: 'person_type', value: 'external' }], metric: 'count_distinct', field: 'person_id' }, ctx).value, l: 'people who opted out' })], [/brochure/i, () => ({ n: runTool('query_records', { table: 'interactions', filters: [{ field: 'event_type', value: 'brochure_download' }], metric: 'count_distinct', field: 'person_id' }, ctx).value, l: 'people who downloaded the brochure' })], [/visitor|attend|came|footfall/i, () => ({ n: ov().totals.unique_verified_visitors, l: 'unique verified external visitors' })], [/registr|sign.?up/i, () => ({ n: ov().totals.registrations_external, l: 'external registrations' })], [/people|lead|identified/i, () => ({ n: ov().totals.identified_external_people, l: 'identified external people' })]];
        const hit = map.find(([re]) => re.test(low));
        if (!hit) return 'I could not map that count to a field. Try registrations, visitors, walk-ins, cancellations, waitlisted, opt-outs or brochure downloads, or connect an AI model in Settings for free-form queries.';
        let res = hit[1](); let extra = '';
        if (camps.length === 1) { const c = cs([camps[0]])[0]; extra = `\n\nFor ${c.campaign_name}: ${fmt(c.regs)} registrations, ${fmt(c.visitors)} visitors, ${fmt(c.cancelled)} cancelled.`; }
        return `**${fmt(res.n)}** ${res.l}, as of ${A().snap.as_of}${asOf ? ' (snapshot ' + asOf + ')' : ''}.${extra}`;
      }
      case 'budget': {
        const o = ov(); const list = cs(null, ['spend', 'budget_alloc_inr', 'cost_per_reg', 'cost_per_visitor', 'spend_share', 'visitor_share']);
        return `As of ${o.as_of}: **${inr(o.totals.spend_inr)} spent of ${inr(o.target_in_effect.budget)}** (${pct(o.totals.budget_used, 0)}).${o.phase === 'pre' ? ` Projected at event: ${inr(o.forecast.projected_spend)}.` : ''}\n\n${table(list.sort((a, b) => b.spend - a.spend), [['Campaign', r => r.campaign_name], ['Spend', r => inr(r.spend)], ['Share of spend', r => pct(r.spend_share, 0)], ['Share of visitors', r => pct(r.visitor_share, 0)], ['₹/visitor', r => inr(r.cost_per_visitor)]])}\n\nPer-campaign allocations in the app are planning inputs; the source only has a total budget.`;
      }
      case 'realloc': { const sim = runTool('simulate_reallocation', { from_campaign: camps[0], to_campaign: camps[1], amount_inr: amt }, ctx); if (sim.error) return sim.error; return `Moving **${inr(sim.amount_inr)} from ${sim.from} to ${sim.to}**: lose about ${fmt(sim.visitors_lost)} visitors (at ${inr(sim.cpv_from)} each) and gain ${fmt(sim.visitors_gained_with_30pct_diminishing_returns)} to ${fmt(sim.visitors_gained_if_linear)} (at ${inr(sim.cpv_to)} each). Net: **${sgn(sim.net_change_range[0])} to ${sgn(sim.net_change_range[1])} visitors**.\n\n${sim.caveat}`; }
      case 'task': {
        const o = ov(); let ins = o.insights.find(i => camps.length ? i.campaign_id === camps[0] : i.campaign_id) || o.insights[0];
        const cid = camps[0] || (ins && ins.campaign_id) || ''; const ownerMatch = Object.values(app.db.owners).find(n => low.includes(n.toLowerCase().split(' ')[0]));
        const due = parseDate(t) || E.dayISO(app.asOfDay + 5);
        const title = (t.match(/(?:task|to)\s*(?:to|:)\s*(.+)$/i) || [])[1] || (ins ? 'Act on: ' + ins.title : 'Follow up');
        const p = runTool('propose_task', { title: title.replace(/[.?!]$/, ''), campaign: cid, owner: ownerMatch || '', due, priority: ins && ins.severity === 'high' ? 'P1' : 'P2', notes: ins ? ins.detail : '' }, ctx);
        return `I drafted a task: **${p.preview.title}** for ${p.preview.owner}, due ${p.preview.due} (${p.preview.priority}). Review it below and click Confirm to add it to the board.`;
      }
      case 'change': {
        const dec = /pause/i.test(low) ? { status: 'paused' } : /stop|kill/i.test(low) ? { decision: 'stop', status: 'stopped' } : /scale/i.test(low) ? { decision: 'scale' } : { decision: 'change' };
        const p = runTool('propose_campaign_change', Object.assign({ campaign: camps[0], reason: 'Requested in chat: ' + t }, dec, amt ? { budget_alloc_inr: amt } : {}), ctx);
        return `Drafted a change to **${p.campaign}**: ${Object.entries(p.changes).map(([k, v]) => k + ' → ' + v).join(', ')}. Nothing has changed yet. Confirm the card to apply it; the forecast will update.`;
      }
      case 'campaign': {
        const o = ov(); const c = cs([camps[0]])[0]; const key = visKey(o);
        return `**${c.campaign_name}** (${c.owner_name}) as of ${o.as_of}: verdict **${c.verdict.toUpperCase()}** because ${c.verdict_reasons.join('; ')}.\n\n- Spend ${inr(c.spend)}, ${fmt(c.leads)} leads, ${fmt(c.regs)} registrations (${pct(c.lead_to_reg)} lead→reg)\n- ${o.phase === 'pre' ? 'Expected visitors' : 'Verified visitors'} ${fmt(c[key])}, ${inr(c.cost_per_visitor)} each (portfolio ${inr(o.portfolio_rates.cost_per_visitor)})\n- Confirmed ${fmt(c.confirmed)}, cancelled ${fmt(c.cancelled)}, waitlisted ${fmt(c.waitlisted)}\n${o.phase === 'pre' ? `- Last 7 days ${fmt(c.regs_last7)} regs vs ${fmt(c.regs_prev7)} the week before\n` : ''}- Weakest stage: ${c.weakest_stage ? c.weakest_stage.stage + ' ' + pct(c.weakest_stage.value) + ' vs ' + pct(c.weakest_stage.portfolio) : 'n/a'}`;
      }
      default: {
        const o = ov(); const g = o.target_in_effect; const v = o.phase === 'pre' ? o.forecast.projected_visitors : o.totals.unique_verified_visitors;
        return `As of ${o.as_of} (${o.phase}-event): ${o.phase === 'pre' ? 'forecast' : 'actual'} **${fmt(v)} verified visitors** vs goal ${fmt(g.visitor_goal)}; ${fmt(o.totals.registrations_external)} registrations vs ${fmt(g.reg_goal)}; ${inr(o.totals.spend_inr)} spent of ${inr(g.budget)}.\n\nTop issues:\n${o.insights.slice(0, 3).map(i => '- ' + i.title).join('\n')}\n\nAsk me about a campaign, the forecast, bottlenecks, or say "create a task".`;
      }
    }
  }

  // ---------- chat UI ----------
  function md(s) {
    const lines = esc(s).split('\n'); let html = '', inList = false, tbl = [];
    const inline = x => x.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    const flushT = () => { if (!tbl.length) return; const rows = tbl.filter(r => !/^\|\s*-{2,}/.test(r) && !/^\|(\s*:?-+:?\s*\|)+$/.test(r)).map(r => r.replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()))); html += '<div class="scroll"><table><thead><tr>' + rows[0].map(c => `<th>${c}</th>`).join('') + '</tr></thead><tbody>' + rows.slice(1).map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>'; tbl = []; };
    for (const ln of lines) {
      if (/^\s*\|/.test(ln)) { if (inList) { html += '</ul>'; inList = false; } tbl.push(ln.trim()); continue; } else flushT();
      const li = ln.match(/^\s*[-*•]\s+(.*)/) || ln.match(/^\s*\d+[.)]\s+(.*)/);
      if (li) { if (!inList) { html += '<ul>'; inList = true; } html += '<li>' + inline(li[1]) + '</li>'; continue; }
      if (inList) { html += '</ul>'; inList = false; }
      const h = ln.match(/^#{1,4}\s+(.*)/); if (h) { html += `<p><b>${inline(h[1])}</b></p>`; continue; }
      if (ln.trim()) html += '<p>' + inline(ln) + '</p>';
    }
    flushT(); if (inList) html += '</ul>'; return html;
  }
  function proposalCard(p) {
    const app = A(); let body;
    if (p.type === 'task') { const x = p.payload; body = `<b>New task:</b> ${esc(x.title)}<div class="note">Owner ${esc(app.ownerName(x.owner_id))} · ${esc(app.campName(x.campaign_id))} · due ${esc(x.due)} · ${esc(x.priority)}</div>${x.notes ? `<div class="note">${esc(x.notes)}</div>` : ''}`; }
    else { const x = p.payload; body = `<b>Change ${esc(app.campName(x.campaign_id))}:</b> ${Object.entries(x.changes).map(([k, v]) => `${esc(k)}: ${esc(p.before[k] === undefined ? '–' : p.before[k])} → <b>${esc(k === 'owner_id' ? app.ownerName(v) : v)}</b>`).join(', ')}<div class="note">Reason: ${esc(x.reason)}</div>`; }
    const st = p.status === 'pending' ? `<div class="acts"><button class="btn sm primary" data-confirm="${esc(p.id)}">Confirm</button>${p.type === 'task' ? `<button class="btn sm" data-edit-prop="${esc(p.id)}">Edit first</button>` : ''}<button class="btn sm" data-dismiss="${esc(p.id)}">Dismiss</button></div>` : `<div class="note"><b>${p.status === 'done' ? '✓ Confirmed and saved' : 'Dismissed'}</b></div>`;
    return `<div class="proposal" id="prop-${esc(p.id)}">${body}${st}</div>`;
  }
  function renderMsgs() {
    const box = $('#msgs');
    box.innerHTML = Chat.turns.map((t, i) => {
      if (t.role === 'user') return `<div class="msg user">${esc(t.content)}</div>`;
      if (t.role === 'sys') return `<div class="msg sys">${esc(t.content)}</div>`;
      const props = (t.proposals || []).map(id => Chat.pending[id]).filter(Boolean).map(proposalCard).join('');
      const tr = (t.trace || []).length ? `<details class="trace"><summary>Evidence: ${t.trace.length} tool call${t.trace.length > 1 ? 's' : ''} on app data${t.mode ? ' · ' + esc(t.mode) : ''}</summary>${t.trace.map(x => `<code>${esc(x.name)}(${esc(JSON.stringify(x.args))})\n→ ${esc(x.preview)}</code>`).join('')}</details>` : '';
      return `<div class="msg bot">${t.pending ? `<p class="muted">${esc(t.status || 'Thinking…')}</p>` : ''}${md(t.content || '')}${props}${tr}</div>`;
    }).join('') || `<div class="msg sys">Ask anything about the campaign. Answers use the live app data as of the selected date, and any change you confirm is saved and reflected in the dashboard.</div>`;
    box.scrollTop = box.scrollHeight;
  }
  const SUGGEST = ['How are we doing against the goal?', 'Which campaign should we stop, and where should the money go?', 'Why did Paid Social slow down in early March?', 'Where is the biggest funnel bottleneck?', 'Create a task for the most urgent issue', 'Which college sent the most visitors?'];
  function renderSuggest() { $('#suggest').innerHTML = SUGGEST.map(s => `<button type="button" data-suggest="${esc(s)}">${esc(s)}</button>`).join(''); }

  async function send(msg) {
    if (Chat.busy || !msg.trim()) return; Chat.busy = true; $('#sendBtn').textContent = 'Stop';
    Chat.turns.push({ role: 'user', content: msg });
    const bot = { role: 'assistant', content: '', pending: true, status: 'Thinking…', trace: [], proposals: [], mode: Chat.mode }; Chat.turns.push(bot); renderMsgs();
    const ctl = new AbortController(); Chat.ctl = ctl;
    const ctx = { trace: bot.trace, proposals: [], signal: ctl.signal, onStep: tr => { bot.status = 'Checking data: ' + tr.map(x => x.name).join(', ') + '…'; renderMsgs(); } };
    try {
      let text;
      if (Chat.mode === 'claude') text = await askClaude(msg, ctx, tx => { bot.content = tx; bot.pending = false; renderMsgs(); });
      else if (Chat.mode === 'gemini') text = await askGemini(msg, ctx, false);
      else if (Chat.mode === 'proxy') text = await askGemini(msg, ctx, true);
      else if (Chat.mode === 'openai') text = await askOpenAI(msg, ctx);
      else text = await offline(msg, ctx);
      bot.content = text;
    } catch (e) {
      const code = e && e.code;
      if (code === 'cancelled') bot.content = (e.text || bot.content || '') + '\n\n_Stopped._';
      else if (code === 'not_granted' || code === 'sampling_disabled') { bot.content = 'The built-in model is not available in this view, so I switched to the offline analyst. Ask again.'; Chat.mode = 'offline'; $('#aiMode').textContent = MODE_LABEL.offline; }
      else if (code === 'rate_limited') bot.content = 'The model is rate-limited right now. Try again in a minute, or switch to the offline analyst in Settings.';
      else { bot.content = (bot.content ? bot.content + '\n\n' : '') + `The model call failed (${esc((e && (e.message || e.code)) || e)}). Here is the offline analyst instead:\n\n` + await offline(msg, ctx).catch(() => ''); }
    }
    bot.proposals = ctx.proposals.map(p => p.id); bot.pending = false; Chat.busy = false; $('#sendBtn').textContent = 'Send'; Chat.ctl = null;
    save(); renderMsgs();
  }
  function save() { try { localStorage.setItem('gc:v1:chat', JSON.stringify({ turns: Chat.turns.slice(-40), pending: Chat.pending, pid: Chat.pid })); } catch (e) { } }
  function load() { try { const j = JSON.parse(localStorage.getItem('gc:v1:chat')); if (j) { Chat.turns = j.turns || []; Chat.pending = j.pending || {}; Chat.pid = j.pid || 0; } } catch (e) { } }

  async function confirm(id) {
    const p = Chat.pending[id]; if (!p || p.status !== 'pending') return; const app = A();
    if (p.type === 'task') { const t = await app.createTask(p.payload); p.status = 'done'; Chat.notes.push(`user confirmed ${id}: task "${t.title}" created with id ${t.id}`); app.toast('Task added to the board'); }
    else { await app.updateCampaign(p.payload.campaign_id, p.payload.changes); if (p.payload.changes.decision || p.payload.changes.status) await app.logDecision({ campaign_id: p.payload.campaign_id, decision: p.payload.changes.decision || p.payload.changes.status, reason: p.payload.reason, by: 'analyst (confirmed by user)' }); p.status = 'done'; Chat.notes.push(`user confirmed ${id}: ${app.campName(p.payload.campaign_id)} changed ${JSON.stringify(p.payload.changes)}`); app.toast('Campaign updated. Forecast recalculated.'); }
    Chat.turns.push({ role: 'sys', content: `✓ ${p.type === 'task' ? 'Task saved to the board' : 'Campaign change saved and logged'}. The dashboard has been updated.` });
    save(); renderMsgs();
  }

  // ---------- wiring ----------
  function open(v) { document.body.classList.toggle('copilot-open', v); $('#copilotBtn').setAttribute('aria-expanded', v); if (v) setTimeout(() => $('#ask').focus(), 50); }
  $('#copilotBtn').addEventListener('click', () => open(!document.body.classList.contains('copilot-open')));
  $('#closeCopilot').addEventListener('click', () => open(false));
  $('#newChat').addEventListener('click', () => { Chat.turns = []; Chat.pending = {}; Chat.last = {}; save(); renderMsgs(); });
  $('#composer').addEventListener('submit', e => { e.preventDefault(); if (Chat.busy) { Chat.ctl && Chat.ctl.abort(); return; } const v = $('#ask').value; $('#ask').value = ''; send(v); });
  $('#ask').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#composer').requestSubmit(); } });
  document.addEventListener('click', e => {
    const s = e.target.closest('[data-suggest]'); if (s) { open(true); send(s.dataset.suggest); return; }
    const c = e.target.closest('[data-confirm]'); if (c) { confirm(c.dataset.confirm); return; }
    const d = e.target.closest('[data-dismiss]'); if (d) { const p = Chat.pending[d.dataset.dismiss]; if (p) { p.status = 'dismissed'; Chat.notes.push(`user dismissed ${p.id}`); save(); renderMsgs(); } return; }
    const ed = e.target.closest('[data-edit-prop]'); if (ed) { const p = Chat.pending[ed.dataset.editProp]; if (p) { p.status = 'dismissed'; save(); renderMsgs(); A().openTaskForm(Object.assign({}, p.payload, { source: 'ai' })); } }
  });
  window.addEventListener('gc-ready', async () => { load(); renderSuggest(); renderMsgs(); await Chat.refreshMode(); });
  Chat.send = send; Chat.offline = offline; Chat.TOOLS = TOOLS; Chat.runTool = runTool; Chat.systemPrompt = systemPrompt; Chat.confirm = confirm;
})();
