/* CampusFest Growth Center - UI, storage and charts. Depends on engine.js and plan.js. */
(function () {
  'use strict';
  const E = window.GCEngine, P = window.GCPlan;
  const $ = s => document.querySelector(s);
  const esc = v => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => (n === null || n === undefined || isNaN(n)) ? '–' : Math.round(n).toLocaleString('en-IN');
  const inr = n => (n === null || n === undefined || isNaN(n)) ? '–' : '₹' + Math.round(n).toLocaleString('en-IN');
  const pct = (n, d = 1) => (n === null || n === undefined || isNaN(n)) ? '–' : (n * 100).toFixed(d) + '%';
  const uid = p => (p || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const COLORS = { C01: '#3b6fd8', C02: '#d9467a', C03: '#8e5bd0', C04: '#0f9d8a', C05: '#e0a100', C06: '#6b8e23', C07: '#e0703a' };
  const EXTRA = ['#64748b', '#0891b2', '#be185d', '#4d7c0f', '#7c3aed'];
  const colorOf = (id, i) => COLORS[id] || EXTRA[(i || 0) % EXTRA.length];
  const TABS = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['funnel', 'Funnel & bottlenecks'], ['budget', 'Budget & forecast'], ['tasks', 'Tasks & decisions'], ['plan', '2027 plan'], ['data', 'Data']];

  // ---------------- storage ----------------
  const LS_KEY = 'gc:v1:state', LS_AI = 'gc:v1:ai', LS_DATASET = 'gc:v1:dataset';
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  const LocalStore = {
    mode: 'local', label: 'Saved in this browser',
    async load() { return lsGet(LS_KEY); },
    async saveAll(st) { if (!lsSet(LS_KEY, st)) toast('Could not save: browser storage is full or blocked'); },
    async saveTask() { return this.saveAll(snapshotState()); }, async deleteTask() { return this.saveAll(snapshotState()); },
    async saveEdits() { return this.saveAll(snapshotState()); }, async saveDecision() { return this.saveAll(snapshotState()); },
    async saveSettings() { return this.saveAll(snapshotState()); }, subscribe() { }
  };
  function DbStore(db) {
    return {
      mode: 'db', label: 'Saved to the shared artifact database', db,
      async load() {
        const [t, d, e, s] = await Promise.all([db.collection('tasks').get(), db.collection('decisions').get(), db.doc('gc/edits').get(), db.doc('gc/settings').get()]);
        return { tasks: t.docs.map(x => Object.assign({ id: x.id }, x.data())), decisions: d.docs.map(x => Object.assign({ id: x.id }, x.data())),
          edits: e.exists ? e.data() : {}, settings: s.exists ? s.data() : {} };
      },
      async saveTask(t) { await db.collection('tasks').doc(t.id).set(JSON.parse(JSON.stringify(t))); },
      async deleteTask(id) { await db.collection('tasks').doc(id).delete(); },
      async saveDecision(d) { await db.collection('decisions').doc(d.id).set(JSON.parse(JSON.stringify(d))); },
      async saveEdits(ed) { await db.doc('gc/edits').set(JSON.parse(JSON.stringify(ed))); },
      async saveSettings(s) { await db.doc('gc/settings').set(JSON.parse(JSON.stringify(s))); },
      subscribe(onTasks, onDecisions, onEdits, onSettings) {
        db.collection('tasks').onSnapshot(s => onTasks(s.docs.map(x => Object.assign({ id: x.id }, x.data()))), () => { });
        db.collection('decisions').onSnapshot(s => onDecisions(s.docs.map(x => Object.assign({ id: x.id }, x.data()))), () => { });
        db.doc('gc/edits').onSnapshot(s => onEdits(s.exists ? s.data() : {}), () => { });
        db.doc('gc/settings').onSnapshot(s => onSettings(s.exists ? s.data() : {}), () => { });
      }
    };
  }

  // ---------------- state ----------------
  const App = window.GCApp = {
    raw: null, base: null, db: null, snap: null, asOfDay: 0, tab: 'overview', edits: {}, tasks: [], decisions: [], settings: {},
    store: LocalStore, listeners: [], sel: null, sort: { key: 'spend', dir: -1 }, dataFilter: { campaign: '', from: '', to: '' }, planParams: null, planCase: 'base'
  };
  function snapshotState() { return { edits: App.edits, tasks: App.tasks, decisions: App.decisions, settings: App.settings }; }
  App.onChange = fn => App.listeners.push(fn);

  const SEED_TASKS = [
    { title: 'Pause Paid Social prospecting ads that fell below 1.5% CTR', owner_id: 'T04', campaign_id: 'C02', due: '2025-03-07', status: 'todo', priority: 'P1', notes: 'Registrations dropped sharply in the week of 3 Mar while spend held at ₹14,400/week.' },
    { title: 'Sign 10 more college clubs for group registrations', owner_id: 'T03', campaign_id: 'C04', due: '2025-03-12', status: 'doing', priority: 'P1', notes: 'Best show-up rate in the portfolio. Started late (first big week was 10 Mar).' },
    { title: 'Fix landing page form for College Partnerships traffic', owner_id: 'T04', campaign_id: 'C04', due: '2025-03-18', status: 'todo', priority: 'P2', notes: 'Form-start rate from landing page is the weakest stage for this campaign.' },
    { title: 'Move creator deals to pay per verified visitor', owner_id: 'T05', campaign_id: 'C03', due: '2025-03-20', status: 'blocked', priority: 'P2', notes: 'Waiting on two creators to accept the new terms.' },
    { title: 'Auto-release waitlisted registrations when someone cancels', owner_id: 'T06', campaign_id: '', due: '2025-04-05', status: 'todo', priority: 'P2', notes: 'Waitlisted people never got in last time.' },
    { title: 'Add 2 scanner lanes for the 6 pm headline slot on day 1', owner_id: 'T06', campaign_id: '', due: '2025-04-10', status: 'todo', priority: 'P3', notes: 'Peak arrivals are expected right before the evening show.' }
  ].map((t, i) => Object.assign({ id: 'seed-' + (i + 1), source: 'sample', created_at: '2025-03-01' }, t));

  // ---------------- helpers ----------------
  function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
  App.toast = toast;
  function modal(html, onMount) {
    const root = $('#modalRoot'); root.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="box">${html}</div></div>`;
    const close = () => { root.innerHTML = ''; };
    root.querySelector('.modal').addEventListener('click', e => { if (e.target.classList.contains('modal') || e.target.closest('[data-close]')) close(); });
    if (onMount) onMount(root.querySelector('.box'), close);
    return close;
  }
  App.modal = modal;
  const ownerName = id => (App.db && App.db.owners[id]) || id || 'Unassigned';
  const campName = id => { const c = App.db && App.db.campaigns.find(x => x.campaign_id === id); return c ? c.campaign_name : (id || 'General'); };
  App.ownerName = ownerName; App.campName = campName;
  function verdictBadge(v) { return `<span class="verdict v-${esc(v)}">${esc((v || '').toUpperCase())}</span>`; }

  // default per-campaign allocation (planning assumption, editable)
  function defaultAllocations(base) {
    const t = base.targets[base.targets.length - 1]; const cut = E.isoDay('2025-03-15');
    const sp = {}; let tot = 0; base.daily.forEach(r => { if (r.day <= cut) { sp[r.campaign_id] = (sp[r.campaign_id] || 0) + r.marketing_spend_inr; tot += r.marketing_spend_inr; } });
    const out = {}; base.campaigns.forEach(c => { out[c.campaign_id] = tot ? Math.round((t.budget * (sp[c.campaign_id] || 0) / tot) / 500) * 500 : 0; });
    return out;
  }

  function recompute() {
    const ed = JSON.parse(JSON.stringify(App.edits || {}));
    ed.campaigns = ed.campaigns || {};
    const alloc = App.defaultAlloc || {};
    App.base.campaigns.forEach(c => { ed.campaigns[c.campaign_id] = Object.assign({ budget_alloc_inr: alloc[c.campaign_id] || 0, budget_alloc_assumed: true }, ed.campaigns[c.campaign_id] || {}); });
    App.db = E.applyOverlay(App.base, ed);
    App.snap = E.snapshot(App.db, App.asOfDay, App.settings);
    App.listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  }
  App.recompute = () => { recompute(); render(); };

  // write through the active store; if the shared db refuses (view-only viewer), keep working in this browser
  async function persist(fn) {
    try { await fn(App.store); }
    catch (e) {
      if (App.store.mode === 'db') {
        App.store = LocalStore; LocalStore.saveAll(snapshotState());
        $('#storePill').innerHTML = '<span class="dot" style="background:var(--accent)"></span>This browser (read-only share)';
        toast('You have view access to the shared data, so your changes are saved in this browser only.');
      } else toast('Could not save: ' + (e && (e.message || e.code) || e));
    }
  }
  App.persist = persist;
  // ---------------- mutations (used by UI and the AI after confirmation) ----------------
  App.createTask = async function (t) {
    const task = Object.assign({ id: uid('task'), status: 'todo', priority: 'P2', source: 'manual', created_at: E.dayISO(App.asOfDay) }, t);
    App.tasks = App.tasks.concat([task]); await persist(s => s.saveTask(task)); App.recompute(); return task;
  };
  App.updateTask = async function (id, changes) {
    App.tasks = App.tasks.map(t => t.id === id ? Object.assign({}, t, changes) : t); const t = App.tasks.find(x => x.id === id);
    if (t) await persist(s => s.saveTask(t)); App.recompute(); return t;
  };
  App.deleteTask = async function (id) { App.tasks = App.tasks.filter(t => t.id !== id); await persist(s => s.deleteTask(id)); App.recompute(); };
  App.updateCampaign = async function (id, changes) {
    App.edits.campaigns = App.edits.campaigns || {};
    const clean = {}; Object.keys(changes).forEach(k => { if (changes[k] !== undefined) clean[k] = changes[k]; });
    if ('budget_alloc_inr' in clean) clean.budget_alloc_assumed = false;
    App.edits.campaigns[id] = Object.assign({}, App.edits.campaigns[id] || {}, clean);
    await persist(s => s.saveEdits(App.edits)); App.recompute();
  };
  App.addCampaign = async function (c) {
    App.edits.newCampaigns = (App.edits.newCampaigns || []).concat([Object.assign({ campaign_id: 'U' + Date.now().toString(36).slice(-5).toUpperCase(), status: 'planned', decision: 'none', source: 'user' }, c)]);
    await persist(s => s.saveEdits(App.edits)); App.recompute();
  };
  App.logDecision = async function (d) {
    const dec = Object.assign({ id: uid('dec'), date: E.dayISO(App.asOfDay), by: 'team' }, d);
    App.decisions = App.decisions.concat([dec]); await persist(s => s.saveDecision(dec)); App.recompute(); return dec;
  };
  App.setDaily = async function (id, field, value) {
    App.edits.daily = App.edits.daily || {};
    const added = (App.edits.dailyAdded || []).find(r => r.activity_id === id);
    if (added) added[field] = value; else App.edits.daily[id] = Object.assign({}, App.edits.daily[id] || {}, { [field]: value });
    await persist(s => s.saveEdits(App.edits)); App.recompute();
  };
  App.saveSettings = async function (s) { App.settings = Object.assign({}, App.settings, s); await persist(st => st.saveSettings(App.settings)); App.recompute(); };
  App.setAsOf = function (d) { App.asOfDay = Math.max(App.db.event.first_day, Math.min(App.db.event.last_day, d)); $('#asof').value = App.asOfDay; App.recompute(); };

  // ---------------- charts ----------------
  const ros = new WeakMap();
  function mountChart(el, draw) {
    if (!el) return; const svg = el.querySelector('svg') || el.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    const go = () => { const W = el.clientWidth, H = el.clientHeight; if (W > 0) svg.innerHTML = draw(W, H); };
    if (ros.has(el)) ros.get(el).disconnect(); const ro = new ResizeObserver(go); ro.observe(el); ros.set(el, ro); go();
  }
  function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
  function shortDay(iso) { const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return (+iso.slice(8, 10)) + ' ' + m[+iso.slice(5, 7) - 1]; }
  // line chart over days; series: {name,color,pts:[[day,val]],dash,area}; refs:[{y,label,color,from,to}] ; marks:[{x,label}]
  function lineSVG(W, H, o) {
    const pad = { l: 52, r: 14, t: 14, b: 26 }; const x0 = o.xmin, x1 = o.xmax;
    let ymax = 0; o.series.forEach(s => s.pts.forEach(p => { ymax = Math.max(ymax, p[1]); })); (o.refs || []).forEach(r => { ymax = Math.max(ymax, r.y); });
    ymax = niceMax(ymax * 1.05);
    const X = d => pad.l + (d - x0) / Math.max(1, x1 - x0) * (W - pad.l - pad.r), Y = v => H - pad.b - v / ymax * (H - pad.t - pad.b);
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = ymax * i / 4, y = Y(v); g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${pad.l - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${esc(o.yfmt ? o.yfmt(v) : fmt(v))}</text>`; }
    const nTicks = W < 520 ? 3 : 6;
    for (let i = 0; i <= nTicks; i++) { const d = Math.round(x0 + (x1 - x0) * i / nTicks); g += `<text x="${X(d)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--muted)">${esc(shortDay(E.dayISO(d)))}</text>`; }
    (o.marks || []).forEach(m => { if (m.x < x0 || m.x > x1) return; g += `<line x1="${X(m.x)}" x2="${X(m.x)}" y1="${pad.t}" y2="${H - pad.b}" stroke="var(--muted)" stroke-dasharray="2 3"/><text x="${X(m.x) + 4}" y="${pad.t + 10}" font-size="11" fill="var(--muted)">${esc(m.label)}</text>`; });
    (o.refs || []).forEach(r => { const xa = X(r.from !== undefined ? r.from : x0), xb = X(r.to !== undefined ? r.to : x1); g += `<line x1="${xa}" x2="${xb}" y1="${Y(r.y)}" y2="${Y(r.y)}" stroke="${r.color || 'var(--bad)'}" stroke-width="1.5" stroke-dasharray="6 4"/>${r.label ? `<text x="${xb - 4}" y="${Y(r.y) - 5}" text-anchor="end" font-size="11" font-weight="700" fill="${r.color || 'var(--bad)'}">${esc(r.label)}</text>` : ''}`; });
    o.series.forEach(s => {
      if (!s.pts.length) return; const d = s.pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
      if (s.area) g += `<path d="${d}L${X(s.pts[s.pts.length - 1][0])} ${Y(0)}L${X(s.pts[0][0])} ${Y(0)}Z" fill="${s.color}" opacity=".10"/>`;
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2.5}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round"/>`;
      if (s.endLabel) { const p = s.pts[s.pts.length - 1]; g += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="3.5" fill="${s.color}"/><text x="${Math.min(X(p[0]) + 6, W - 60)}" y="${Y(p[1]) - 8}" font-size="12" font-weight="800" fill="${s.color}">${esc(s.endLabel)}</text>`; }
    });
    return g;
  }
  // stacked weekly bars: weeks [{week, parts:{id:val}}]
  function stackSVG(W, H, weeks, ids, opts) {
    const pad = { l: 44, r: 10, t: 10, b: 26 }; let ymax = 0; weeks.forEach(w => { let s = 0; ids.forEach(id => { s += w.parts[id] || 0; }); ymax = Math.max(ymax, s); }); ymax = niceMax(ymax * 1.05);
    const bw = (W - pad.l - pad.r) / Math.max(1, weeks.length); const Y = v => H - pad.b - v / ymax * (H - pad.t - pad.b); let g = '';
    for (let i = 0; i <= 4; i++) { const v = ymax * i / 4; g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${esc(opts && opts.yfmt ? opts.yfmt(v) : fmt(v))}</text>`; }
    weeks.forEach((w, i) => {
      let acc = 0; const x = pad.l + i * bw + bw * 0.15, ww = bw * 0.7;
      ids.forEach((id, j) => { const v = w.parts[id] || 0; if (!v) return; const y1 = Y(acc), y2 = Y(acc + v); g += `<rect x="${x}" y="${y2}" width="${ww}" height="${Math.max(0, y1 - y2)}" fill="${colorOf(id, j)}"><title>${esc(campName(id))}: ${fmt(v)} (week of ${esc(w.week)})</title></rect>`; acc += v; });
      if (W > 520 || i % 2 === 0) g += `<text x="${x + ww / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="var(--muted)">${esc(shortDay(w.week))}</text>`;
    });
    return g;
  }
  function spark(vals, color) {
    const W = 90, H = 24, m = Math.max(1, ...vals); const pts = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1) * W).toFixed(1)},${(H - 2 - v / m * (H - 4)).toFixed(1)}`).join(' ');
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8"/></svg>`;
  }

  // ---------------- render: shell ----------------
  function renderTabs() {
    $('#tabs').innerHTML = TABS.map(([k, l]) => `<button role="tab" aria-selected="${App.tab === k}" data-tab="${k}">${esc(l)}</button>`).join('');
  }
  function render() {
    if (!App.snap) return;
    const s = App.snap; $('#asofLabel').textContent = shortDay(s.as_of) + ' 2025' + (s.phase === 'pre' ? ' · pre-event' : s.phase === 'live' ? ' · event live' : ' · post-event');
    renderTabs();
    const m = $('#main');
    const f = { overview: renderOverview, campaigns: renderCampaigns, funnel: renderFunnel, budget: renderBudget, tasks: renderTasks, plan: renderPlan, data: renderData }[App.tab];
    m.innerHTML = f(); afterRender[App.tab] && afterRender[App.tab]();
  }
  const afterRender = {};

  // ---------------- Overview ----------------
  function headline(s) {
    const t = s.totals, g = s.target, f = s.forecast;
    if (s.phase === 'post') { const gap = g.visitor_goal - t.unique_verified_visitors; return gap > 0 ? `${fmt(t.unique_verified_visitors)} verified visitors, ${fmt(gap)} short of the ${fmt(g.visitor_goal)} goal` : `${fmt(t.unique_verified_visitors)} verified visitors, ${fmt(-gap)} above the ${fmt(g.visitor_goal)} goal`; }
    if (s.phase === 'live') return `Event live: ${fmt(t.unique_verified_visitors)} verified visitors so far against a goal of ${fmt(g.visitor_goal)}`;
    const gap = g.visitor_goal - f.projected_visitors;
    return gap > 0 ? `Forecast ${fmt(f.projected_visitors)} visitors: ${fmt(gap)} short of the ${fmt(g.visitor_goal)} goal` : `Forecast ${fmt(f.projected_visitors)} visitors, on track for the ${fmt(g.visitor_goal)} goal`;
  }
  function kpi(lab, val, meta, prog, key) {
    return `<div class="card kpi${key ? ' key' : ''}"><div class="lab">${esc(lab)}</div><div class="val">${esc(val)}</div>${prog !== undefined && prog !== null ? `<div class="meter"><i style="width:${Math.max(0, Math.min(100, prog * 100)).toFixed(1)}%"></i></div>` : ''}<div class="meta">${meta}</div></div>`;
  }
  function renderOverview() {
    const s = App.snap, t = s.totals, g = s.target, f = s.forecast;
    const vis = s.phase === 'pre' ? f.projected_visitors : t.unique_verified_visitors;
    const top = s.insights.slice(0, 6);
    const verdicts = s.campaigns.map(c => `<button class="pill" data-open-campaign="${esc(c.campaign_id)}" title="${esc(c.verdict_reasons.join('; '))}"><span class="dot" style="background:${colorOf(c.campaign_id)}"></span>${esc(c.campaign_name)} ${verdictBadge(c.verdict)}</button>`).join(' ');
    return `
    <p class="note">${esc(s.event.name)} · ${esc(g.version)} in effect · data replayed as of the end of ${esc(s.as_of)} (IST). Nothing after this date is used.</p>
    <h1>${esc(headline(s))}</h1>
    <p class="sub">${s.phase === 'pre' ? `Registrations close ${esc(f.registration_deadline)}. Forecast method: ${esc(f.method)}.` : `Verified visitor = an external person with an admitted and verified gate scan. Walk-ins count; staff, internal and test records do not.`}</p>
    <div class="grid kpis">
      ${kpi(s.phase === 'pre' ? 'Expected verified visitors (forecast)' : 'Unique verified visitors', fmt(vis), `Goal ${fmt(g.visitor_goal)} · ${pct(vis / g.visitor_goal, 0)}${s.phase !== 'pre' ? ` · ${fmt(t.walkin_visitors)} walk-ins` : ''}`, vis / g.visitor_goal, true)}
      ${kpi('Registrations (external)', fmt(t.registrations_external), `Goal ${fmt(g.reg_goal)} · ${pct(t.registrations_external / g.reg_goal, 0)}${s.phase === 'pre' ? ` · projected ${fmt(f.projected_registrations)}` : ''}`, t.registrations_external / g.reg_goal)}
      ${kpi('Identified external people', fmt(t.identified_external_people), `Goal ${fmt(g.people_goal)} · ${pct(t.identified_external_people / g.people_goal, 0)}`, t.identified_external_people / g.people_goal)}
      ${kpi('Spend vs budget', inr(t.spend), `Budget ${inr(g.budget)} · ${pct(t.budget_used, 0)} used${s.phase === 'pre' ? ` · projected ${inr(f.projected_spend)}` : ''}`, t.budget_used)}
      ${kpi(s.phase === 'pre' ? 'Cost per expected visitor' : 'Cost per verified visitor', inr(s.phase === 'pre' ? t.spend / Math.max(1, vis) : t.cost_per_verified_visitor), `Cost per registration ${inr(t.cost_per_registration)}`)}
      ${kpi('Confirmed share of registrations', pct(s.portfolio.confirm_rate), `${fmt(t.status.cancelled)} cancelled · ${fmt(t.status.waitlisted)} waitlisted${s.phase !== 'pre' ? ` · show-up ${pct(s.portfolio.show_rate)}` : ''}`)}
    </div>
    <div class="grid two" style="margin-top:14px">
      <div class="card"><div class="split"><h2>Cumulative registrations vs goal</h2><span class="note">${s.phase === 'pre' ? 'dotted = forecast to deadline' : ''}</span></div>
        <div class="fig" id="cumFig"></div>
        <div class="legend"><span><i style="background:var(--ink)"></i>Registrations</span><span><i style="background:var(--accent)"></i>Forecast</span><span><i style="background:var(--bad)"></i>Registration goal</span></div></div>
      <div class="card"><div class="split"><h2>What needs attention</h2><button class="btn sm" data-tab="funnel">All diagnostics</button></div>
        <div class="ins">${top.map((x, i) => insightItem(x, i)).join('') || '<div class="empty">Nothing flagged.</div>'}</div></div>
    </div>
    <div class="grid two" style="margin-top:14px">
      <div class="card"><h2>Funnel as of ${esc(shortDay(s.as_of))}</h2>${funnelHTML(s.funnel)}<p class="note">The first four stages are anonymous platform counts, not people. Identified people onward are distinct external people.</p></div>
      <div class="card"><h2>Registrations per week, by campaign</h2><div class="fig sm" id="wkFig"></div><div class="legend">${s.campaigns.map(c => `<span><i style="background:${colorOf(c.campaign_id)}"></i>${esc(c.campaign_name)}</span>`).join('')}</div></div>
    </div>
    <div class="card" style="margin-top:14px"><div class="split"><h2>Scale, change or stop</h2><span class="note">Rules from Settings: scale ≤ ${s.settings.scale_cpv_ratio}x portfolio cost per visitor, stop ≥ ${s.settings.stop_cpv_ratio}x</span></div><div class="chips">${verdicts}</div></div>`;
  }
  function insightItem(x, i) {
    return `<div class="item"><span class="sev ${esc(x.sev)}" title="${esc(x.sev)} priority"></span><div><div class="t">${esc(x.title)}</div><div class="d">${esc(x.detail)}</div></div><button class="btn sm" data-insight-task="${i}">Make task</button></div>`;
  }
  function funnelHTML(fn) {
    const max = Math.max(...fn.map(x => x.value), 1);
    return `<div class="funnel">${fn.map((x, i) => {
      const prev = i ? fn[i - 1].value : null; const cv = prev && x.kind !== 'forecast' ? x.value / prev : null; const w = Math.max(1.5, Math.sqrt(x.value / max) * 100);
      return `<div class="row ${i >= 4 ? 'id' : ''} ${i === fn.length - 1 ? 'end' : ''}"><div class="lab"><b>${esc(x.stage)}</b><div class="cv">${esc(x.kind)}</div></div><div><div class="b" style="width:${w}%"></div></div><div class="num"><b>${fmt(x.value)}</b><div class="cv">${cv !== null ? pct(cv) + ' of prev' : ''}</div></div></div>`;
    }).join('')}</div><p class="note">Bar length uses a square-root scale so small stages stay visible.</p>`;
  }
  afterRender.overview = function () {
    const s = App.snap, db = App.db; const x0 = db.event.first_day;
    const xmax = s.phase === 'pre' ? db.event.start_day : db.event.last_day;
    // cumulative regs from registrations by day (external)
    const byDay = {}; db.registrations.forEach(r => { const p = db.pIndex.get(r.person_id); if (!p || p.person_type !== 'external') return; const d = E.dayOf(r.t); if (d <= s.as_of_day) byDay[d] = (byDay[d] || 0) + 1; });
    const pts = []; let acc = 0; for (let d = x0; d <= Math.min(s.as_of_day, xmax); d++) { acc += byDay[d] || 0; pts.push([d, acc]); }
    const series = [{ name: 'Registrations', color: 'var(--ink)', pts, area: true, endLabel: fmt(acc) }];
    if (s.phase === 'pre') series.push({ name: 'Forecast', color: 'var(--accent)', dash: '5 4', pts: [[s.as_of_day, acc], [E.isoDay(s.forecast.registration_deadline), s.forecast.projected_registrations]], endLabel: fmt(s.forecast.projected_registrations) });
    const cutoff = (s.as_of_day + 1) * E.DAY; const known = db.targets.filter(t => t.effective < cutoff);
    const refs = known.map((t, i) => { const nxt = known[i + 1]; return { y: t.reg_goal, from: Math.max(x0, E.dayOf(t.effective)), to: nxt ? E.dayOf(nxt.effective) : xmax, label: nxt ? '' : 'Goal ' + fmt(t.reg_goal) }; });
    mountChart($('#cumFig'), (W, H) => lineSVG(W, H, { xmin: x0, xmax, series, refs, marks: known.slice(1).map(t => ({ x: E.dayOf(t.effective), label: 'Plan revised' })) }));
    // weekly stacked
    const wk = {}; const ws = d => { const dow = (new Date(Date.UTC(2025, 0, 1) + d * 864e5).getUTCDay() + 6) % 7; return d - dow; };
    db.registrations.forEach(r => { const p = db.pIndex.get(r.person_id); if (!p || p.person_type !== 'external') return; const d = E.dayOf(r.t); if (d > s.as_of_day) return; const k = E.dayISO(ws(d)); (wk[k] = wk[k] || { week: k, parts: {} }).parts[r.campaign_id] = (wk[k].parts[r.campaign_id] || 0) + 1; });
    const weeks = Object.values(wk).sort((a, b) => a.week < b.week ? -1 : 1);
    mountChart($('#wkFig'), (W, H) => stackSVG(W, H, weeks, s.campaigns.map(c => c.campaign_id)));
  };

  // ---------------- Campaigns ----------------
  const COLS = [['campaign_name', 'Campaign', 0], ['owner_name', 'Owner', 0], ['status', 'Status', 0], ['spend', 'Spend', 1], ['budget_alloc_inr', 'Allocation', 1], ['leads', 'Leads', 1], ['regs', 'Regs', 1], ['confirm_rate', 'Confirmed', 1], ['visitors', 'Visitors', 1], ['show_rate', 'Show-up', 1], ['cost_per_reg', '₹/reg', 1], ['cost_per_visitor', '₹/visitor', 1], ['momentum', 'Regs WoW', 1], ['verdict', 'Verdict', 0]];
  function cellVal(c, k) {
    if (k === 'visitors') return App.snap.phase === 'pre' ? c.expected_visitors : c.visitors;
    return c[k];
  }
  function renderCampaigns() {
    const s = App.snap; const { key, dir } = App.sort;
    const rows = s.campaigns.slice().sort((a, b) => { const x = cellVal(a, key), y = cellVal(b, key); return (typeof x === 'string' ? String(x).localeCompare(String(y)) : ((x || 0) - (y || 0))) * dir; });
    const fmtCell = (c, k) => {
      const v = cellVal(c, k);
      if (k === 'campaign_name') return `<span class="dot" style="background:${colorOf(c.campaign_id)}"></span> <b>${esc(v)}</b>${c.source === 'user' ? ' <span class="tag">new</span>' : ''}`;
      if (k === 'spend' || k === 'cost_per_reg' || k === 'cost_per_visitor') return inr(v);
      if (k === 'budget_alloc_inr') { const ed = (App.edits.campaigns || {})[c.campaign_id]; const assumed = !(ed && 'budget_alloc_inr' in ed); return `${inr(v)}${assumed ? '<sup title="Planning assumption: revised budget split by spend share at 15 Mar. Edit in the campaign panel.">*</sup>' : ''}<div class="note">${v ? pct(c.spend / v, 0) + ' used' : ''}</div>`; }
      if (k === 'confirm_rate' || k === 'show_rate') return pct(v);
      if (k === 'momentum') return v === null ? '–' : `<span class="${v < -0.3 ? 'bad' : v > 0.1 ? 'ok' : ''}">${v > 0 ? '+' : ''}${Math.round(v * 100)}%</span>`;
      if (k === 'verdict') return verdictBadge(v) + `<div class="note">${esc(c.verdict_reasons[0] || '')}</div>`;
      if (k === 'visitors') return fmt(v) + (s.phase === 'pre' ? '<div class="note">expected</div>' : '');
      if (k === 'status') return `${esc(v)}${c.decision && c.decision !== 'none' ? `<div class="note">decided: ${esc(c.decision)}</div>` : ''}`;
      return typeof v === 'number' ? fmt(v) : esc(v);
    };
    const days = []; for (let d = s.as_of_day - 27; d <= s.as_of_day; d++) days.push(d);
    return `<h1>Campaigns as of ${esc(shortDay(s.as_of))}</h1>
    <p class="sub">Attribution: registration source campaign (identical to first-touch campaign in this dataset). ${s.phase === 'pre' ? 'Before the event, visitors and ₹/visitor are forecasts from registration status.' : 'Visitors are actual verified visitors.'} Click a row to edit it, log a decision or add a task.</p>
    <div class="split" style="margin-bottom:10px"><span class="note">Portfolio: ${inr(s.portfolio.cost_per_reg)} per registration · ${inr(s.portfolio.cost_per_visitor)} per ${s.phase === 'pre' ? 'expected ' : ''}visitor</span><button class="btn sm" id="addCampaign">Add campaign</button></div>
    <div class="card scroll"><table><thead><tr>${COLS.map(([k, l, n]) => `<th class="sort ${n ? 'n' : ''}" data-sort="${k}">${esc(l)}${App.sort.key === k ? (App.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}<th>28-day regs</th></tr></thead>
    <tbody>${rows.map(c => `<tr class="click" data-open-campaign="${esc(c.campaign_id)}">${COLS.map(([k, , n]) => `<td class="${n ? 'n' : ''}">${fmtCell(c, k)}</td>`).join('')}<td>${spark(days.map(d => c.regs_by_day[d] || 0), colorOf(c.campaign_id))}</td></tr>`).join('')}</tbody></table></div>
    ${s.unattributed.length ? `<p class="note">Unattributed: ${s.unattributed.map(u => `${esc(u.campaign_name)} (${fmt(u.regs)} regs, ${inr(u.spend)})`).join(', ')}. Walk-in visitors: ${fmt(s.totals.walkin_visitors)}.</p>` : `<p class="note">Walk-in visitors (no campaign): ${fmt(s.totals.walkin_visitors)}.</p>`}`;
  }
  function openCampaign(id) {
    const s = App.snap; const c = s.campaigns.find(x => x.campaign_id === id); if (!c) return;
    const src = App.db.campaigns.find(x => x.campaign_id === id) || {};
    const tasks = App.tasks.filter(t => t.campaign_id === id);
    const decs = App.decisions.filter(d => d.campaign_id === id);
    const ownerOpts = Object.entries(App.db.owners).map(([k, v]) => `<option value="${esc(k)}" ${k === c.owner_id ? 'selected' : ''}>${esc(v)}</option>`).join('');
    const stage = c.weakest_stage;
    modal(`<div class="split"><h2><span class="dot" style="background:${colorOf(id)}"></span> ${esc(c.campaign_name)} ${verdictBadge(c.verdict)}</h2><button class="btn sm" data-close>Close</button></div>
      <p class="note">${esc(src.objective || '')}${src.target_audience ? ' · Audience: ' + esc(src.target_audience) : ''}</p>
      <div class="grid kpis">${kpi('Spend', inr(c.spend), `${inr(c.cost_per_reg)} per registration`)}${kpi('Registrations', fmt(c.regs), `${fmt(c.leads)} leads · ${pct(c.lead_to_reg)} lead→reg`)}${kpi(s.phase === 'pre' ? 'Expected visitors' : 'Verified visitors', fmt(s.phase === 'pre' ? c.expected_visitors : c.visitors), `${inr(c.cost_per_visitor)} per visitor (${esc(c.cpv_basis)})`)}</div>
      <p><b>Why ${esc(c.verdict)}:</b> ${esc(c.verdict_reasons.join('; '))}.${stage ? ` Weakest stage: ${esc(stage.label)} ${pct(stage.value)} vs ${pct(stage.portfolio)} portfolio.` : ''}</p>
      <div class="scroll"><table><tbody>
        <tr><td>CTR</td><td class="n">${pct(c.ctr, 2)}</td><td>Landing page → form start</td><td class="n">${pct(c.start_rate)}</td></tr>
        <tr><td>Confirmed / cancelled / waitlisted</td><td class="n">${fmt(c.confirmed)} / ${fmt(c.cancelled)} / ${fmt(c.waitlisted)}</td><td>Opt-out per nurture email</td><td class="n">${pct(c.optout_rate)}</td></tr>
        <tr><td>Regs last 7d / previous 7d</td><td class="n">${fmt(c.regs_last7)} / ${fmt(c.regs_prev7)}</td><td>Forecast new regs to deadline</td><td class="n">${fmt(c.proj_new_regs)} (×${c.forecast_multiplier})</td></tr>
      </tbody></table></div>
      <h3 style="margin-top:14px">Manage</h3>
      <form class="form" id="campForm">
        <label class="f">Status<select name="status">${['active', 'paused', 'stopped', 'planned', 'completed'].map(v => `<option ${v === (c.status || 'active') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="f">Decision<select name="decision">${['none', 'scale', 'keep', 'change', 'stop'].map(v => `<option ${v === (c.decision || 'none') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="f">Owner<select name="owner_id">${ownerOpts}</select></label>
        <label class="f">Budget allocation (₹)<input type="number" name="budget_alloc_inr" value="${esc(c.budget_alloc_inr || 0)}" min="0" step="500"></label>
        <label class="f">Planned end<input type="date" name="planned_end_at" value="${esc(c.planned_end !== null && c.planned_end !== undefined ? E.dayISO(E.dayOf(c.planned_end)) : '')}"></label>
        <label class="f" style="grid-column:1/-1">Reason / note (saved to the decision log when the decision changes)<input type="text" name="reason" placeholder="e.g. cost per visitor 1.9x portfolio, show-up 50%"></label>
        <div style="grid-column:1/-1" class="chips"><button class="btn primary" type="submit">Save changes</button><button class="btn" type="button" id="campTask">Add task for this campaign</button></div>
      </form>
      <p class="note">Decision changes the forecast: scale ×${s.settings.decision_multiplier.scale}, stop ×0, paused/stopped status ×0. Edit the multipliers in Settings.</p>
      <h3>Tasks (${tasks.length})</h3>${tasks.map(t => `<div class="note">• ${esc(t.title)} · ${esc(ownerName(t.owner_id))} · due ${esc(t.due || '–')} · ${esc(t.status)}</div>`).join('') || '<div class="note">None yet.</div>'}
      <h3 style="margin-top:10px">Decision log</h3>${decs.map(d => `<div class="note">• ${esc(d.date)}: ${esc(d.decision)} — ${esc(d.reason || '')}</div>`).join('') || '<div class="note">No decisions logged.</div>'}`,
      (box, close) => {
        box.querySelector('#campForm').addEventListener('submit', async e => {
          e.preventDefault(); const fd = new FormData(e.target); const ch = { status: fd.get('status'), decision: fd.get('decision'), owner_id: fd.get('owner_id'), budget_alloc_inr: +fd.get('budget_alloc_inr') || 0 };
          if (fd.get('planned_end_at')) ch.planned_end_at = fd.get('planned_end_at') + 'T20:00:00';
          const decisionChanged = ch.decision !== (c.decision || 'none');
          await App.updateCampaign(id, ch);
          if (decisionChanged) await App.logDecision({ campaign_id: id, decision: ch.decision, reason: fd.get('reason') || c.verdict_reasons.join('; ') });
          close(); toast('Campaign saved. Forecast and verdicts updated.');
        });
        box.querySelector('#campTask').addEventListener('click', () => { close(); openTaskForm({ campaign_id: id, owner_id: c.owner_id, title: '' }); });
      });
  }
  App.openCampaign = openCampaign;
  function openNewCampaign() {
    const ownerOpts = Object.entries(App.db.owners).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
    modal(`<div class="split"><h2>Add a campaign</h2><button class="btn sm" data-close>Close</button></div><p class="note">New campaigns start as planned. Add daily activity in the Data tab to see them in the analytics.</p>
      <form class="form" id="ncForm"><label class="f">Name<input type="text" name="campaign_name" required></label><label class="f">Channel<input type="text" name="channel" placeholder="e.g. college_clubs"></label>
      <label class="f">Owner<select name="owner_id">${ownerOpts}</select></label><label class="f">Budget allocation (₹)<input type="number" name="budget_alloc_inr" min="0" step="500" value="0"></label>
      <label class="f" style="grid-column:1/-1">Objective<input type="text" name="objective"></label><div><button class="btn primary">Add</button></div></form>`, (box, close) => {
      box.querySelector('#ncForm').addEventListener('submit', async e => { e.preventDefault(); const fd = new FormData(e.target); await App.addCampaign({ campaign_name: fd.get('campaign_name'), channel: fd.get('channel') || 'other', owner_id: fd.get('owner_id'), budget_alloc_inr: +fd.get('budget_alloc_inr') || 0, objective: fd.get('objective') || '' }); close(); toast('Campaign added'); });
    });
  }

  // ---------------- Funnel & bottlenecks ----------------
  function renderFunnel() {
    const s = App.snap; const p = s.portfolio;
    const st = [['ctr', 'Impression → click', 2], ['lp_per_click', 'Click → landing page', 1], ['start_rate', 'Landing page → form start', 1], ['lead_to_reg', 'Lead → registration', 1], ['confirm_rate', 'Registration → confirmed', 1], ['show_rate', 'Registration → verified visit', 1]];
    const cell = (v, base, d) => { if (v === null || v === undefined || !base) return '<td class="h">–</td>'; const r = v / base; const col = r < 0.8 ? 'var(--bad)' : r > 1.15 ? 'var(--good)' : 'var(--keep)'; const a = Math.min(40, Math.abs(r - 1) * 80); return `<td class="h" style="background:color-mix(in srgb,${col} ${a.toFixed(0)}%,transparent)" title="${(r * 100).toFixed(0)}% of portfolio">${pct(v, d)}</td>`; };
    const t = s.totals;
    // engagement as predictor (post-event only)
    let eng = '';
    if (s.phase !== 'pre') {
      const types = ['brochure_download', 'event_question_submitted', 'nurture_email_opened', 'nurture_email_clicked', 'opted_out'];
      // compute show rate split by whether the person did the action
      const ia = {}; App.db.interactions.forEach(i => { if (i.t < (App.asOfDay + 1) * E.DAY) (ia[i.event_type] = ia[i.event_type] || new Set()).add(i.person_id); });
      const regs = App.db.registrations.filter(r => r.t < (App.asOfDay + 1) * E.DAY && (App.db.pIndex.get(r.person_id) || {}).person_type === 'external');
      const vis = new Set(); App.db.checkins.forEach(k => { if (k.t < (App.asOfDay + 1) * E.DAY && k.result === 'admitted' && k.verification === 'verified') vis.add(k.person_id); });
      eng = `<div class="card"><h2>Which early actions predict showing up?</h2><p class="note">Show-up rate of registrants who did vs did not do each action before the event. Correlation, not causation.</p><div class="scroll"><table><thead><tr><th>Action</th><th class="n">Did it</th><th class="n">Show-up if yes</th><th class="n">Show-up if no</th><th class="n">Lift</th></tr></thead><tbody>${types.map(ty => {
        const set = ia[ty] || new Set(); let y = 0, yv = 0, n = 0, nv = 0; regs.forEach(r => { if (set.has(r.person_id)) { y++; if (vis.has(r.person_id)) yv++; } else { n++; if (vis.has(r.person_id)) nv++; } });
        const a = y ? yv / y : null, b = n ? nv / n : null; return `<tr><td>${esc(ty.replace(/_/g, ' '))}</td><td class="n">${fmt(y)}</td><td class="n">${pct(a)}</td><td class="n">${pct(b)}</td><td class="n ${a - b > 0.03 ? 'ok' : ''}">${a !== null && b !== null ? ((a - b) * 100 > 0 ? '+' : '') + ((a - b) * 100).toFixed(1) + ' pts' : '–'}</td></tr>`;
      }).join('')}</tbody></table></div></div>`;
    }
    const leak = s.phase === 'pre' ? '' : `<div class="card"><h2>Where registrations leaked</h2><table><tbody>
      <tr><td>Registered (external)</td><td class="n">${fmt(t.registrations_external)}</td></tr>
      <tr><td>Cancelled (latest status)</td><td class="n">${fmt(t.status.cancelled)}</td></tr>
      <tr><td>Waitlisted, never released</td><td class="n">${fmt(t.status.waitlisted)}</td></tr>
      <tr><td>Still only "interested"</td><td class="n">${fmt(t.status.interested)}</td></tr>
      <tr><td>Confirmed but no verified visit</td><td class="n">${fmt(t.confirmed_no_visit)}</td></tr>
      <tr><td>Denied at gate, never admitted</td><td class="n">${fmt(t.gate.denied_never_admitted)}</td></tr>
      <tr><td>Pending/unverified scan, never admitted</td><td class="n">${fmt(t.gate.pending_never_admitted)}</td></tr>
      <tr><td><b>Registered visitors</b></td><td class="n"><b>${fmt(t.attributed_visitors)}</b></td></tr>
      <tr><td>+ walk-ins</td><td class="n">${fmt(t.walkin_visitors)}</td></tr></tbody></table>
      <p class="note">Peak hour: ${t.peak_hour ? esc(t.peak_hour[0]) + ' with ' + fmt(t.peak_hour[1]) + ' admissions' : '–'}. ${fmt(t.both_day_visitors)} people came both days. ${fmt(t.gate.manual_only_visitors)} visitors exist only on manual records.</p></div>`;
    return `<h1>Funnel and bottlenecks</h1><p class="sub">Each cell is a campaign's stage conversion. Red means well below the portfolio rate, green well above. Hover a cell for the ratio.</p>
    <div class="card scroll heat"><table><thead><tr><th>Campaign</th>${st.map(x => `<th class="n">${esc(x[1])}</th>`).join('')}<th>Weakest stage</th></tr></thead><tbody>
    ${s.campaigns.map(c => `<tr class="click" data-open-campaign="${esc(c.campaign_id)}"><td><span class="dot" style="background:${colorOf(c.campaign_id)}"></span> ${esc(c.campaign_name)}</td>${st.map(([k, , d]) => cell(c[k], p[k], d)).join('')}<td>${c.weakest_stage ? esc(c.weakest_stage.label) : '–'}</td></tr>`).join('')}
    <tr><td><b>Portfolio</b></td>${st.map(([k, , d]) => `<td class="h">${pct(p[k], d)}</td>`).join('')}<td></td></tr></tbody></table></div>
    <div class="grid half" style="margin-top:14px">${leak}${eng}</div>
    <div class="card" style="margin-top:14px"><h2>All diagnostics (${s.insights.length})</h2><div class="ins">${s.insights.map((x, i) => insightItem(x, i)).join('')}</div></div>`;
  }

  // ---------------- Budget & forecast ----------------
  function renderBudget() {
    const s = App.snap, f = s.forecast, g = s.target;
    const opts = s.campaigns.map(c => `<option value="${esc(c.campaign_id)}">${esc(c.campaign_name)}</option>`).join('');
    const S = s.settings;
    return `<h1>Budget and forecast</h1><p class="sub">Budget in effect: ${inr(g.budget)} (${esc(g.version)}). Spend is the net posted ledger, credits included.</p>
    <div class="grid kpis">${kpi('Spent to date', inr(s.totals.spend), pct(s.totals.budget_used, 0) + ' of budget', s.totals.budget_used, true)}${kpi('Projected spend at event', inr(f.projected_spend), f.budget_headroom >= 0 ? inr(f.budget_headroom) + ' headroom' : '<span class="bad">' + inr(-f.budget_headroom) + ' over</span>')}${kpi('Projected visitors', fmt(f.projected_visitors), 'Goal ' + fmt(g.visitor_goal) + (f.visitor_goal_gap > 0 ? ' · gap ' + fmt(f.visitor_goal_gap) : ' · covered'))}${kpi('Reg run-rate (last ' + S.runrate_window_days + 'd)', f.current_reg_runrate_per_day.toFixed(1) + '/day', f.required_reg_runrate_per_day !== null ? 'Need ' + f.required_reg_runrate_per_day.toFixed(1) + '/day for goal' : 'Registration closed')}</div>
    <div class="grid two" style="margin-top:14px"><div class="card"><h2>Cumulative spend vs budget</h2><div class="fig" id="spendFig"></div><div class="legend"><span><i style="background:var(--ink)"></i>Spend</span><span><i style="background:var(--accent)"></i>Projected</span><span><i style="background:var(--bad)"></i>Budget</span></div></div>
    <div class="card"><h2>Reallocation check</h2><p class="note">Directional estimate using average cost per ${s.phase === 'pre' ? 'expected ' : ''}visitor, with a 30% haircut for diminishing returns on the receiving side.</p>
      <form class="form" id="reForm"><label class="f">Move from<select name="from">${opts}</select></label><label class="f">To<select name="to">${opts}</select></label><label class="f">Amount (₹)<input type="number" name="amt" value="20000" step="1000" min="0"></label><div><button class="btn primary">Estimate</button></div></form><div id="reOut" style="margin-top:10px"></div></div></div>
    <div class="card scroll" style="margin-top:14px"><h2>Allocation vs spend</h2><table><thead><tr><th>Campaign</th><th class="n">Allocation</th><th class="n">Spent</th><th class="n">Used</th><th class="n">Daily run-rate</th><th class="n">Projected at event</th><th>Decision</th></tr></thead><tbody>
      ${s.campaigns.map(c => `<tr class="click" data-open-campaign="${esc(c.campaign_id)}"><td>${esc(c.campaign_name)}</td><td class="n">${inr(c.budget_alloc_inr)}</td><td class="n">${inr(c.spend)}</td><td class="n ${c.budget_alloc_inr && c.spend > c.budget_alloc_inr ? 'bad' : ''}">${c.budget_alloc_inr ? pct(c.spend / c.budget_alloc_inr, 0) : '–'}</td><td class="n">${inr(c.runrate_spend)}</td><td class="n">${inr(c.spend + c.proj_new_spend)}</td><td>${esc(c.decision || 'none')} ×${c.forecast_multiplier}</td></tr>`).join('')}
    </tbody></table><p class="note">Allocations marked * on the Campaigns tab are a planning assumption (the source only has a total budget). Set real ones in each campaign panel.</p></div>
    <div class="card" style="margin-top:14px"><h2>Forecast assumptions</h2><p class="note">These are priors, not data. They come from free-event no-show benchmarks and can be changed in Settings. ${esc(f.method)}.</p></div>`;
  }
  afterRender.budget = function () {
    const s = App.snap, db = App.db; const x0 = db.event.first_day, xmax = db.event.start_day;
    const by = {}; db.daily.forEach(r => { if (r.day <= s.as_of_day) by[r.day] = (by[r.day] || 0) + r.marketing_spend_inr; });
    const pts = []; let acc = 0; for (let d = x0; d <= Math.min(s.as_of_day, db.event.last_day); d++) { acc += by[d] || 0; pts.push([d, acc]); }
    const series = [{ color: 'var(--ink)', pts, area: true, endLabel: inr(acc) }];
    if (s.phase === 'pre') series.push({ color: 'var(--accent)', dash: '5 4', pts: [[s.as_of_day, acc], [xmax, s.forecast.projected_spend]], endLabel: inr(s.forecast.projected_spend) });
    const known = db.targets.filter(t => t.effective < (s.as_of_day + 1) * E.DAY);
    const refs = known.map((t, i) => { const nxt = known[i + 1]; return { y: t.budget, from: Math.max(x0, E.dayOf(t.effective)), to: nxt ? E.dayOf(nxt.effective) : Math.max(xmax, s.as_of_day), label: nxt ? '' : 'Budget ' + inr(t.budget) }; });
    mountChart($('#spendFig'), (W, H) => lineSVG(W, H, { xmin: x0, xmax: Math.max(xmax, Math.min(s.as_of_day, db.event.last_day)), series, refs, yfmt: v => '₹' + (v / 1000).toFixed(0) + 'k' }));
    const f = $('#reForm'); if (f) { f.to.selectedIndex = Math.min(3, f.to.options.length - 1); f.addEventListener('submit', e => { e.preventDefault(); const r = E.simulateReallocation(App.snap, f.from.value, f.to.value, +f.amt.value || 0); $('#reOut').innerHTML = r.error ? `<p class="bad">${esc(r.error)}</p>` : `<p><b>${esc(r.from)} → ${esc(r.to)}, ${inr(r.amount_inr)}</b>: lose about ${fmt(r.visitors_lost)} visitors (at ${inr(r.cpv_from)} each), gain ${fmt(r.visitors_gained_with_30pct_diminishing_returns)}–${fmt(r.visitors_gained_if_linear)} (at ${inr(r.cpv_to)} each). Net <b>${r.net_change_range[0] >= 0 ? '+' : ''}${fmt(r.net_change_range[0])} to ${r.net_change_range[1] >= 0 ? '+' : ''}${fmt(r.net_change_range[1])}</b>.</p><p class="note">${esc(r.caveat)}</p><button class="btn sm" id="reTask">Make this a task</button>`;
        const b = $('#reTask'); if (b) b.addEventListener('click', () => openTaskForm({ title: `Test moving ${inr(r.amount_inr)} from ${r.from} to ${r.to} for 2 weeks`, campaign_id: f.from.value, notes: `Estimated net ${r.net_change_range[0]} to ${r.net_change_range[1]} visitors. ${r.caveat}` }));
      }); }
  };

  // ---------------- Tasks & decisions ----------------
  function renderTasks() {
    const today = App.snap.as_of; const ff = App.taskFilter || {};
    const tasks = App.tasks.filter(t => (!ff.owner || t.owner_id === ff.owner) && (!ff.campaign || t.campaign_id === ff.campaign));
    const col = (k, l) => { const list = tasks.filter(t => t.status === k).sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9'))); return `<div class="col"><h3>${esc(l)} <span class="muted">${list.length}</span></h3>${list.map(t => taskCard(t, today)).join('') || '<div class="note" style="padding:8px">Empty</div>'}</div>`; };
    const overdue = App.tasks.filter(t => t.status !== 'done' && t.due && t.due < today).length;
    return `<h1>Tasks and decisions</h1><p class="sub">“Today” is the as-of date (${esc(today)}), so overdue follows the replay. ${overdue ? `<b class="bad">${overdue} overdue.</b>` : 'Nothing overdue.'} Tasks made by the analyst are tagged AI.</p>
    <div class="split" style="margin-bottom:10px"><div class="chips"><select id="fOwner" aria-label="Filter by owner"><option value="">All owners</option>${Object.entries(App.db.owners).map(([k, v]) => `<option value="${esc(k)}" ${ff.owner === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select><select id="fCamp" aria-label="Filter by campaign"><option value="">All campaigns</option>${App.db.campaigns.map(c => `<option value="${esc(c.campaign_id)}" ${ff.campaign === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></div><button class="btn primary" id="newTask">New task</button></div>
    <div class="kanban">${col('todo', 'To do')}${col('doing', 'In progress')}${col('blocked', 'Blocked')}${col('done', 'Done')}</div>
    <div class="card" style="margin-top:14px"><h2>Decision log</h2>${App.decisions.length ? `<div class="scroll"><table><thead><tr><th>Date</th><th>Campaign</th><th>Decision</th><th>Reason</th></tr></thead><tbody>${App.decisions.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map(d => `<tr><td>${esc(d.date)}</td><td>${esc(campName(d.campaign_id))}</td><td>${verdictBadge(d.decision)}</td><td>${esc(d.reason || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">No decisions yet. Change a campaign’s decision in its panel, or confirm one from the analyst.</p>'}</div>`;
  }
  function taskCard(t, today) {
    const od = t.status !== 'done' && t.due && t.due < today;
    const next = { todo: 'doing', doing: 'done', blocked: 'doing', done: 'todo' }[t.status];
    return `<div class="task ${od ? 'overdue' : ''}"><div class="tt">${esc(t.title)}</div><div class="tm"><span>${esc(ownerName(t.owner_id))}</span><span>due ${esc(t.due || '–')}${od ? ' <b class="bad">overdue</b>' : ''}</span><span>${esc(campName(t.campaign_id))}</span><span class="tag">${esc(t.priority || 'P2')}</span>${t.source === 'ai' ? '<span class="tag ai">AI</span>' : t.source === 'insight' ? '<span class="tag">from insight</span>' : t.source === 'sample' ? '<span class="tag">sample</span>' : ''}</div>${t.notes ? `<div class="note">${esc(t.notes)}</div>` : ''}
      <div class="acts"><button class="btn sm" data-task-move="${esc(t.id)}" data-to="${next}">${next === 'doing' ? 'Start' : next === 'done' ? 'Done' : 'Reopen'}</button>${t.status !== 'blocked' && t.status !== 'done' ? `<button class="btn sm" data-task-move="${esc(t.id)}" data-to="blocked">Block</button>` : ''}<button class="btn sm" data-task-edit="${esc(t.id)}">Edit</button><button class="btn sm danger" data-task-del="${esc(t.id)}">Delete</button></div></div>`;
  }
  function openTaskForm(pre) {
    pre = pre || {}; const editing = pre.id ? App.tasks.find(t => t.id === pre.id) : null; const t = Object.assign({ title: '', owner_id: '', campaign_id: '', due: E.dayISO(App.asOfDay + 7), priority: 'P2', status: 'todo', notes: '' }, editing || pre);
    modal(`<div class="split"><h2>${editing ? 'Edit task' : 'New task'}</h2><button class="btn sm" data-close>Close</button></div>
      <form class="form" id="tForm"><label class="f" style="grid-column:1/-1">Title<input type="text" name="title" required value="${esc(t.title)}"></label>
      <label class="f">Owner<select name="owner_id"><option value="">Unassigned</option>${Object.entries(App.db.owners).map(([k, v]) => `<option value="${esc(k)}" ${k === t.owner_id ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label class="f">Campaign<select name="campaign_id"><option value="">General</option>${App.db.campaigns.map(c => `<option value="${esc(c.campaign_id)}" ${c.campaign_id === t.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></label>
      <label class="f">Due<input type="date" name="due" value="${esc(t.due || '')}"></label>
      <label class="f">Priority<select name="priority">${['P1', 'P2', 'P3'].map(p => `<option ${p === t.priority ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="f">Status<select name="status">${['todo', 'doing', 'blocked', 'done'].map(p => `<option ${p === t.status ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="f" style="grid-column:1/-1">Notes<textarea name="notes">${esc(t.notes || '')}</textarea></label><div><button class="btn primary">Save task</button></div></form>`, (box, close) => {
      box.querySelector('#tForm').addEventListener('submit', async e => {
        e.preventDefault(); const fd = new FormData(e.target); const data = { title: fd.get('title'), owner_id: fd.get('owner_id'), campaign_id: fd.get('campaign_id'), due: fd.get('due'), priority: fd.get('priority'), status: fd.get('status'), notes: fd.get('notes') };
        if (editing) await App.updateTask(editing.id, data); else await App.createTask(Object.assign({ source: pre.source || 'manual' }, data));
        close(); toast(editing ? 'Task updated' : 'Task created');
      });
    });
  }
  App.openTaskForm = openTaskForm;

  // ---------------- 2027 plan ----------------
  function renderPlan() {
    const base = P[App.planCase === 'stretch' ? 'STRETCH' : App.planCase === 'downside' ? 'DOWNSIDE' : 'BASE'];
    if (!App.planParams || App.planParams._case !== App.planCase) App.planParams = Object.assign({ _case: App.planCase }, base);
    const r = P.run(App.planParams); const b = P.run(P.BASE), st = P.run(P.STRETCH), dn = P.run(P.DOWNSIDE);
    const over = r.spend > App.planParams.budget;
    return `<h1>CampusFest 2027, Bengaluru: ${fmt(b.visitors)} base, ${fmt(st.visitors)} stretch</h1>
    <p class="sub">The strategy model from the deck, live. Priors are 2025 channel conversion and cost (from this dataset). Sliders change assumptions, not data. 2025 actual: 2,050 verified visitors on ₹2,74,000.</p>
    <div class="chips" style="margin-bottom:12px">${['base', 'stretch', 'downside'].map(k => `<button class="btn ${App.planCase === k ? 'primary' : ''}" data-plan-case="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}<button class="btn ghost" data-plan-reset>Reset sliders</button></div>
    <div class="grid kpis">${kpi('Unique verified visitors', fmt(r.visitors), `${(r.visitors / 2050).toFixed(1)}× 2025 · ${pct(r.penetration, 2)} of Bengaluru college students`, null, true)}${kpi('Marketing spend', inr(r.spend), `Budget ${inr(App.planParams.budget)}${over ? ' · <b>over budget</b>' : ''}`)}${kpi('Cost per visitor', inr(r.cpv), '2025: ₹134')}${kpi('Registrations needed', fmt(r.registrations), `≈${fmt(r.leads)} identified leads · show-up ${pct(r.show)}`)}${kpi('Peak day / peak hour', fmt(r.peak_day) + ' / ' + fmt(r.peak_hour), 'Gate cap 5,000/day · plan 6 scanner lanes')}</div>
    <div class="grid two" style="margin-top:14px"><div class="card"><h2>Assumptions to test first</h2>${P.SLIDERS.map(([k, l, mn, mx, stp, f]) => `<label class="f">${esc(l)}<div class="slider-row"><input type="range" min="${mn}" max="${mx}" step="${stp}" value="${App.planParams[k]}" data-plan="${k}"><b class="num">${esc(f(App.planParams[k]))}</b></div></label>`).join('')}</div>
    <div class="card scroll"><h2>By channel</h2><table><thead><tr><th>Channel</th><th class="n">Regs</th><th class="n">Show-up</th><th class="n">Visitors</th><th class="n">Spend</th><th class="n">₹/visitor</th></tr></thead><tbody>${r.rows.map(x => `<tr><td>${esc(x.channel)}</td><td class="n">${fmt(x.regs)}</td><td class="n">${pct(x.show)}</td><td class="n">${fmt(x.visitors)}</td><td class="n">${inr(x.spend)}</td><td class="n">${inr(x.cpv)}</td></tr>`).join('')}<tr><td>Walk-ins (6.5% of registered visitors)</td><td></td><td></td><td class="n">${fmt(r.walkins)}</td><td class="n">–</td><td></td></tr><tr><td>Ops (deposit gateway, WhatsApp, prizes)</td><td></td><td></td><td></td><td class="n">${inr(App.planParams.ops_spend)}</td><td></td></tr><tr><td><b>Total</b></td><td class="n"><b>${fmt(r.registrations)}</b></td><td class="n">${pct(r.show)}</td><td class="n"><b>${fmt(r.visitors)}</b></td><td class="n"><b>${inr(r.spend)}</b></td><td class="n">${inr(r.cpv)}</td></tr></tbody></table>
    <p class="note">Scenarios: base ${fmt(b.visitors)} (${inr(b.spend)}), stretch ${fmt(st.visitors)} (${inr(st.spend)}), downside ${fmt(dn.visitors)} (${inr(dn.spend)}).</p></div></div>`;
  }

  // ---------------- Data ----------------
  function renderData() {
    const s = App.snap, ff = App.dataFilter; const dEd = App.edits.daily || {}, added = App.edits.dailyAdded || [], del = new Set(App.edits.dailyDeleted || []);
    let rows = App.db.daily.slice().sort((a, b) => b.day - a.day || a.campaign_id.localeCompare(b.campaign_id));
    if (ff.campaign) rows = rows.filter(r => r.campaign_id === ff.campaign);
    if (ff.from) rows = rows.filter(r => E.dayISO(r.day) >= ff.from); if (ff.to) rows = rows.filter(r => E.dayISO(r.day) <= ff.to);
    const shown = rows.slice(0, 120);
    const fields = ['impressions', 'clicks', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr'];
    const nEdits = Object.keys(dEd).length + added.length + del.size + Object.keys(App.edits.campaigns || {}).length + (App.edits.newCampaigns || []).length + (App.edits.targets || []).length;
    return `<h1>Data</h1><p class="sub">Source: ${esc(App.raw.source || 'uploaded dataset')}. Your edits sit on top of the source and never change it, so you can always reset. Every change re-runs the analytics and is visible to the analyst.</p>
    <div class="grid half"><div class="card"><h2>Cleaning applied</h2><div class="scroll"><table><thead><tr><th>Table</th><th class="n">Rows in</th><th class="n">Kept</th><th class="n">Exact repeats removed</th></tr></thead><tbody>${App.db.cleaning.map(c => `<tr><td>${esc(c.table)}</td><td class="n">${fmt(c.rows_in)}</td><td class="n">${fmt(c.rows_kept)}</td><td class="n">${fmt(c.exact_duplicates_removed + c.conflicting_ids_dropped)}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">Also: only external people count toward goals (${fmt(s.totals.people_by_type.internal || 0)} internal, ${fmt(s.totals.people_by_type.staff || 0)} staff, ${fmt(s.totals.people_by_type.test || 0)} test excluded); ${fmt(s.totals.registrations_internal_excluded)} internal registrations excluded; only admitted+verified scans count; status is the latest history version on or before the as-of date; negative spend rows are vendor credits and are netted.</p></div>
    <div class="card"><h2>Import, reset, export</h2><p class="note">Upload a modified copy of <b>Attendee Dataset.xlsx</b> (same sheet names) to replace the source. Stored in this browser only.</p>
      <div class="chips"><label class="btn">Upload .xlsx or .json<input type="file" id="fileIn" accept=".xlsx,.xls,.json" hidden></label><button class="btn" id="resetData" ${App.customDataset ? '' : 'disabled'}>Back to original dataset</button></div>
      <p class="note" style="margin-top:10px">${nEdits} edit group(s) saved.</p><div class="chips"><button class="btn danger" id="resetEdits">Clear all data edits</button><button class="btn" id="copyState">Copy state as JSON</button><button class="btn" id="dlState">Download state</button></div>
      <h3 style="margin-top:14px">Targets and budget versions</h3><table><thead><tr><th>Effective</th><th>Version</th><th class="n">People</th><th class="n">Regs</th><th class="n">Visitors</th><th class="n">Budget</th></tr></thead><tbody>${App.db.targets.map(t => `<tr><td>${esc(E.secISO(t.effective))}</td><td>${esc(t.version)}${t.source === 'user' ? ' <span class="tag">added</span>' : ''}</td><td class="n">${fmt(t.people_goal)}</td><td class="n">${fmt(t.reg_goal)}</td><td class="n">${fmt(t.visitor_goal)}</td><td class="n">${inr(t.budget)}</td></tr>`).join('')}</tbody></table>
      <form class="form" id="tgForm" style="margin-top:8px"><label class="f">Effective date<input type="date" name="d" required value="${esc(s.as_of)}"></label><label class="f">People goal<input type="number" name="p" value="${s.target.people_goal}"></label><label class="f">Registration goal<input type="number" name="r" value="${s.target.reg_goal}"></label><label class="f">Visitor goal<input type="number" name="v" value="${s.target.visitor_goal}"></label><label class="f">Budget (₹)<input type="number" name="b" value="${s.target.budget}"></label><div><button class="btn primary">Add target version</button></div></form></div></div>
    <div class="card" style="margin-top:14px"><div class="split"><h2>Daily marketing (editable)</h2><div class="chips"><select id="dfCamp"><option value="">All campaigns</option>${App.db.campaigns.map(c => `<option value="${esc(c.campaign_id)}" ${ff.campaign === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select><input type="date" id="dfFrom" value="${esc(ff.from)}" aria-label="From"><input type="date" id="dfTo" value="${esc(ff.to)}" aria-label="To"><button class="btn primary" id="addRow">Add row</button></div></div>
      <p class="note">Showing ${fmt(shown.length)} of ${fmt(rows.length)} rows. Edited rows are highlighted. Rows dated after the as-of date are editable but not counted until the slider reaches them.</p>
      <div class="scroll"><table><thead><tr><th>Date</th><th>Campaign</th>${fields.map(f => `<th class="n">${esc(f.replace(/_/g, ' ').replace('marketing spend inr', 'spend ₹'))}</th>`).join('')}<th></th></tr></thead><tbody>
      ${shown.map(r => `<tr class="${r.source !== 'dataset' ? 'edited' : ''}"><td>${esc(E.dayISO(r.day))}</td><td>${esc(campName(r.campaign_id))}</td>${fields.map(f => `<td class="n"><input type="number" value="${esc(r[f])}" data-daily="${esc(r.activity_id)}" data-field="${f}" aria-label="${esc(f)}"></td>`).join('')}<td>${r.source === 'edited' ? `<button class="btn sm" data-daily-revert="${esc(r.activity_id)}">Revert</button>` : ''}<button class="btn sm danger" data-daily-del="${esc(r.activity_id)}" title="Exclude row">✕</button></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card" style="margin-top:14px"><h2>What the data can and cannot answer</h2><p class="note">Not in this dataset: ${esc(E.DICTIONARY.not_in_data.join('; '))}.</p></div>`;
  }

  // ---------------- settings ----------------
  function openSettings() {
    const S = Object.assign({}, E.DEFAULT_SETTINGS, App.settings); const m = Object.assign({}, E.DEFAULT_SETTINGS.decision_multiplier, (App.settings || {}).decision_multiplier || {});
    const ai = lsGet(LS_AI) || {};
    const num = (k, l, step) => `<label class="f">${esc(l)}<input type="number" step="${step || 0.01}" name="${k}" value="${esc(S[k])}"></label>`;
    modal(`<div class="split"><h2>Settings</h2><button class="btn sm" data-close>Close</button></div>
      <form id="setForm"><h3>Scale / change / stop thresholds</h3><div class="form">${num('scale_cpv_ratio', 'Scale if ₹/visitor ≤ x portfolio')}${num('stop_cpv_ratio', 'Stop if ₹/visitor ≥ x portfolio')}${num('min_regs', 'Min registrations before judging', 1)}${num('max_cancel_rate', 'Max cancellation rate')}${num('max_optout_rate', 'Max opt-out rate')}${num('momentum_drop', 'Flag WoW registration drop below')}${num('weak_stage_ratio', 'Weak stage if below x portfolio rate')}</div>
      <h3 style="margin-top:12px">Forecast priors</h3><div class="form">${num('p_confirmed_show', 'Confirmed → visit')}${num('p_interested_show', 'Interested → visit')}${num('p_waitlisted_show', 'Waitlisted → visit')}${num('walkin_rate', 'Walk-ins as share of registered visitors')}${num('runrate_window_days', 'Run-rate window (days)', 1)}
      ${['scale', 'keep', 'change', 'stop'].map(k => `<label class="f">Decision “${k}” multiplier<input type="number" step="0.05" name="m_${k}" value="${m[k]}"></label>`).join('')}</div>
      <div class="chips" style="margin-top:10px"><button class="btn primary">Save thresholds</button><button class="btn" type="button" id="setDefaults">Restore defaults</button></div></form>
      <h3 style="margin-top:16px">AI analyst</h3><p class="note">On the deployed site the analyst uses the server's Gemini key automatically, so nobody needs to sign in or paste anything. You can also paste your own free Google AI Studio key or an OpenAI-compatible key here. Keys stay in this browser's local storage.</p>
      <form class="form" id="aiForm"><label class="f">Provider<select name="provider">${[['auto', 'Automatic (server proxy → your key → offline)'], ['proxy', 'Server proxy (/api/chat)'], ['gemini', 'Gemini API key'], ['openai', 'OpenAI-compatible'], ['offline', 'Offline analyst (rules)']].map(([k, l]) => `<option value="${k}" ${ai.provider === k || (!ai.provider && k === 'auto') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="f">Gemini API key<input type="password" name="gemini_key" value="${esc(ai.gemini_key || '')}" autocomplete="off"></label><label class="f">Gemini model<input type="text" name="gemini_model" value="${esc(ai.gemini_model || '')}" placeholder="auto: gemini-3.8-flash, then fallbacks"></label>
      <label class="f">OpenAI-compatible base URL<input type="text" name="openai_base" value="${esc(ai.openai_base || 'https://api.openai.com/v1')}"></label><label class="f">API key<input type="password" name="openai_key" value="${esc(ai.openai_key || '')}" autocomplete="off"></label><label class="f">Model<input type="text" name="openai_model" value="${esc(ai.openai_model || 'gpt-4.1-mini')}"></label>
      <div><button class="btn primary">Save AI settings</button></div></form>
      <p class="note" style="margin-top:12px">Storage: ${esc(App.store.label)}.</p>`, (box, close) => {
      box.querySelector('#setForm').addEventListener('submit', async e => {
        e.preventDefault(); const fd = new FormData(e.target); const out = {}; ['scale_cpv_ratio', 'stop_cpv_ratio', 'min_regs', 'max_cancel_rate', 'max_optout_rate', 'momentum_drop', 'weak_stage_ratio', 'p_confirmed_show', 'p_interested_show', 'p_waitlisted_show', 'walkin_rate', 'runrate_window_days'].forEach(k => { out[k] = +fd.get(k); });
        out.decision_multiplier = { scale: +fd.get('m_scale'), keep: +fd.get('m_keep'), change: +fd.get('m_change'), stop: +fd.get('m_stop'), none: 1 };
        await App.saveSettings(out); close(); toast('Thresholds saved. Verdicts and forecast updated.');
      });
      box.querySelector('#setDefaults').addEventListener('click', async () => { App.settings = {}; await persist(s => s.saveSettings({})); App.recompute(); close(); toast('Defaults restored'); });
      box.querySelector('#aiForm').addEventListener('submit', e => { e.preventDefault(); const fd = new FormData(e.target); const o = {}; fd.forEach((v, k) => { o[k] = String(v).trim(); }); lsSet(LS_AI, o); close(); toast('AI settings saved'); window.GCAI && window.GCAI.refreshMode(); });
    });
  }
  App.getAISettings = () => lsGet(LS_AI) || {};

  // ---------------- events ----------------
  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-tab],[data-open-campaign],[data-sort],[data-insight-task],[data-task-move],[data-task-edit],[data-task-del],[data-daily-revert],[data-daily-del],[data-plan-case],[data-plan-reset],[data-jump]');
    if (!t) return;
    if (t.dataset.tab && t.closest('#tabs, main')) { App.tab = t.dataset.tab; try { history.replaceState(null, '', '#' + App.tab); } catch (_) { } render(); window.scrollTo(0, 0); return; }
    if (t.dataset.jump) { App.setAsOf(E.isoDay(t.dataset.jump)); return; }
    if (t.dataset.openCampaign) { openCampaign(t.dataset.openCampaign); return; }
    if (t.dataset.sort) { const k = t.dataset.sort; App.sort = { key: k, dir: App.sort.key === k ? -App.sort.dir : -1 }; render(); return; }
    if (t.dataset.insightTask !== undefined) { const x = App.snap.insights[+t.dataset.insightTask]; const c = x.campaign_id && App.snap.campaigns.find(z => z.campaign_id === x.campaign_id); openTaskForm({ title: 'Act on: ' + x.title, campaign_id: x.campaign_id || '', owner_id: c ? c.owner_id : '', priority: x.sev === 'high' ? 'P1' : 'P2', notes: x.detail, source: 'insight' }); return; }
    if (t.dataset.taskMove) { await App.updateTask(t.dataset.taskMove, { status: t.dataset.to }); return; }
    if (t.dataset.taskEdit) { openTaskForm({ id: t.dataset.taskEdit }); return; }
    if (t.dataset.taskDel) { const task = App.tasks.find(x => x.id === t.dataset.taskDel); modal(`<h2>Delete task?</h2><p>${esc(task ? task.title : '')}</p><div class="chips"><button class="btn danger" id="yesDel">Delete</button><button class="btn" data-close>Cancel</button></div>`, (box, close) => { box.querySelector('#yesDel').addEventListener('click', async () => { await App.deleteTask(t.dataset.taskDel); close(); toast('Task deleted'); }); }); return; }
    if (t.dataset.dailyRevert) { delete App.edits.daily[t.dataset.dailyRevert]; await persist(s => s.saveEdits(App.edits)); App.recompute(); toast('Row reverted'); return; }
    if (t.dataset.dailyDel) { App.edits.dailyDeleted = (App.edits.dailyDeleted || []).concat([t.dataset.dailyDel]); await persist(s => s.saveEdits(App.edits)); App.recompute(); toast('Row excluded. Clear edits to bring it back.'); return; }
    if (t.dataset.planCase) { App.planCase = t.dataset.planCase; App.planParams = null; render(); return; }
    if (t.dataset.planReset !== undefined) { App.planParams = null; render(); return; }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset && t.dataset.plan) { App.planParams[t.dataset.plan] = +t.value; const sc = window.scrollY; render(); window.scrollTo(0, sc); const el = document.querySelector(`[data-plan="${t.dataset.plan}"]`); if (el) el.focus(); }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset && t.dataset.daily) { await App.setDaily(t.dataset.daily, t.dataset.field, +t.value || 0); toast('Saved. Analytics updated.'); return; }
    if (t.id === 'fOwner' || t.id === 'fCamp') { App.taskFilter = { owner: $('#fOwner').value, campaign: $('#fCamp').value }; render(); return; }
    if (t.id === 'dfCamp' || t.id === 'dfFrom' || t.id === 'dfTo') { App.dataFilter = { campaign: $('#dfCamp').value, from: $('#dfFrom').value, to: $('#dfTo').value }; render(); return; }
    if (t.id === 'fileIn' && t.files[0]) { importFile(t.files[0]); }
  });
  document.addEventListener('submit', async e => {
    if (e.target.id === 'tgForm') { e.preventDefault(); const fd = new FormData(e.target); App.edits.targets = (App.edits.targets || []).concat([{ effective_at: fd.get('d') + 'T00:00:00', people_goal: +fd.get('p'), reg_goal: +fd.get('r'), visitor_goal: +fd.get('v'), budget: +fd.get('b'), version: 'User target ' + fd.get('d') }]); await persist(s => s.saveEdits(App.edits)); App.recompute(); toast('Target version added'); }
  });
  document.addEventListener('click', async e => {
    const id = e.target.id;
    if (id === 'addCampaign') openNewCampaign();
    if (id === 'newTask') openTaskForm({});
    if (id === 'settingsBtn') openSettings();
    if (id === 'resetEdits') modal(`<h2>Clear all data edits?</h2><p>Spend edits, added rows, campaign changes and added targets go back to the source. Tasks and decisions stay.</p><div class="chips"><button class="btn danger" id="yesReset">Clear edits</button><button class="btn" data-close>Cancel</button></div>`, (box, close) => box.querySelector('#yesReset').addEventListener('click', async () => { App.edits = {}; await persist(s => s.saveEdits({})); App.recompute(); close(); toast('Edits cleared'); }));
    if (id === 'copyState') { try { await navigator.clipboard.writeText(JSON.stringify(snapshotState(), null, 1)); toast('State copied'); } catch (_) { toast('Clipboard blocked here'); } }
    if (id === 'dlState') { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshotState(), null, 1)], { type: 'application/json' })); a.download = 'growth-center-state.json'; a.click(); } catch (_) { toast('Downloads are blocked here. Use Copy.'); } }
    if (id === 'resetData') { try { localStorage.removeItem(LS_DATASET); } catch (_) { } location.reload(); }
    if (id === 'addRow') openAddRow();
    if (id === 'playBtn') togglePlay();
  });
  function openAddRow() {
    modal(`<div class="split"><h2>Add daily marketing row</h2><button class="btn sm" data-close>Close</button></div><form class="form" id="arForm"><label class="f">Campaign<select name="c">${App.db.campaigns.map(c => `<option value="${esc(c.campaign_id)}">${esc(c.campaign_name)}</option>`).join('')}</select></label><label class="f">Date<input type="date" name="d" required value="${esc(App.snap.as_of)}"></label>
      ${['impressions', 'clicks', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr'].map(f => `<label class="f">${esc(f.replace(/_/g, ' '))}<input type="number" name="${f}" value="0"></label>`).join('')}<div><button class="btn primary">Add row</button></div></form>`, (box, close) => {
      box.querySelector('#arForm').addEventListener('submit', async e => { e.preventDefault(); const fd = new FormData(e.target); const r = { activity_id: 'AD-USER-' + Date.now().toString(36), campaign_id: fd.get('c'), activity_date: fd.get('d') }; ['impressions', 'clicks', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr'].forEach(f => { r[f] = +fd.get(f) || 0; }); App.edits.dailyAdded = (App.edits.dailyAdded || []).concat([r]); await persist(s => s.saveEdits(App.edits)); App.recompute(); close(); toast('Row added'); });
    });
  }
  let playT = null;
  function togglePlay() {
    if (playT) { clearInterval(playT); playT = null; $('#playBtn').textContent = 'Replay'; return; }
    if (App.asOfDay >= App.db.event.last_day) App.asOfDay = App.db.event.first_day;
    $('#playBtn').textContent = 'Pause';
    playT = setInterval(() => { if (App.asOfDay >= App.db.event.last_day) { togglePlay(); return; } App.setAsOf(App.asOfDay + 1); }, 160);
  }

  async function importFile(file) {
    try {
      let raw;
      if (/\.json$/i.test(file.name)) raw = JSON.parse(await file.text());
      else {
        if (!window.XLSX) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load the Excel reader')); document.head.appendChild(s); });
        const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
        raw = { source: file.name + ' (uploaded)', tables: {} };
        wb.SheetNames.forEach(n => { raw.tables[n] = window.XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null }); });
      }
      const need = ['Event', 'Targets', 'Campaigns', 'Daily Marketing', 'People', 'Registrations', 'Registration History', 'Check-ins'];
      const missing = need.filter(n => !(raw.tables || {})[n]); if (missing.length) throw new Error('Missing sheets: ' + missing.join(', '));
      const base = E.prepare(raw); // validate
      if (!lsSet(LS_DATASET, raw)) toast('Dataset is too big to keep after reload; using it for this session.');
      App.raw = raw; App.base = base; App.customDataset = true; App.defaultAlloc = defaultAllocations(base);
      $('#asof').min = base.event.first_day; $('#asof').max = base.event.last_day; App.recompute(); toast('Dataset loaded: ' + file.name);
    } catch (err) { modal(`<h2>Could not import</h2><p>${esc(err.message)}</p><button class="btn" data-close>OK</button>`); }
  }

  // ---------------- boot ----------------
  async function boot() {
    renderTabs();
    try {
      const custom = lsGet(LS_DATASET);
      App.raw = custom || await (await fetch('data/attendee.json')).json(); App.customDataset = !!custom;
    } catch (e) { $('#main').innerHTML = `<div class="empty">Could not load data/attendee.json (${esc(e.message)}). If you opened index.html from disk, serve the folder instead: <code>npx serve .</code></div>`; return; }
    App.base = E.prepare(App.raw); App.defaultAlloc = defaultAllocations(App.base);
    const ev = App.base.event; $('#evname').textContent = `${ev.name} · ${E.dayISO(ev.start_day)} to ${E.dayISO(ev.end_day)} · replay of the 2025 campaign`;
    const r = $('#asof'); r.min = ev.first_day; r.max = ev.last_day; App.asOfDay = ev.last_day; r.value = ev.last_day;
    r.addEventListener('input', () => { App.asOfDay = +r.value; App.recompute(); });
    const jumps = [['2025-02-15', '15 Feb'], ['2025-03-15', '15 Mar · plan revised'], ['2025-04-11', '11 Apr · eve'], ['2025-04-20', 'Final']];
    $('#jumpChips').innerHTML = jumps.map(([d, l]) => `<button class="btn sm" data-jump="${d}">${esc(l)}</button>`).join('');
    const h = (location.hash || '').slice(1); if (TABS.some(t => t[0] === h)) App.tab = h;
    // storage: shared db on claude.ai, else localStorage
    let st = null;
    try {
      const dbp = window.claude && window.claude.use ? window.claude.use('db') : Promise.resolve(null);
      const db = await Promise.race([dbp, new Promise(res => setTimeout(() => res(null), 4000))]);
      if (db) { App.store = DbStore(db); st = await Promise.race([App.store.load(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000))]); }
    } catch (e) { App.store = LocalStore; st = null; }
    if (App.store.mode === 'local') { st = await LocalStore.load(); if (!st) st = { tasks: SEED_TASKS, edits: {}, decisions: [], settings: {} }; }
    App.tasks = st.tasks || []; App.edits = st.edits || {}; App.decisions = st.decisions || []; App.settings = st.settings || {};
    $('#storePill').innerHTML = `<span class="dot" style="background:${App.store.mode === 'db' ? 'var(--good)' : 'var(--accent)'}"></span>${App.store.mode === 'db' ? 'Shared database' : 'This browser'}`;
    $('#storePill').title = App.store.label;
    if (App.store.mode === 'db') App.store.subscribe(t => { App.tasks = t; App.recompute(); }, d => { App.decisions = d; App.recompute(); }, ed => { App.edits = ed || {}; App.recompute(); }, s => { App.settings = s || {}; App.recompute(); });
    if (App.store.mode === 'local') LocalStore.saveAll(snapshotState());
    App.recompute();
    window.dispatchEvent(new Event('gc-ready'));
  }
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.some(t => t[0] === h) && h !== App.tab) { App.tab = h; render(); } });
  boot();
})();
