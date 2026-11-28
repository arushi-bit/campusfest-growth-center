/* CampusFest 2027 Bengaluru plan model. Same maths as model/model.py.
   Priors come from the 2025 dataset; everything in BASE/STRETCH is an assumption. */
(function (root) {
  'use strict';
  const P25 = {
    club: { show: 385 / 450, cpr: 31000 / 450 }, amb: { show: 390 / 520, cpr: 42000 / 520 }, ref: { show: 275 / 350, cpr: 19000 / 350 },
    organic: { show: 195 / 250, cpr: 14000 / 250 }, community: { show: 165 / 200, cpr: 16000 / 200 },
    paid: { show: 340 / 680, cpr: 93000 / 680 }, creator: { show: 175 / 350, cpr: 59000 / 350 }
  };
  const WALKIN = 125 / 1925, PEAK_DAY = 1430 / 2050, PEAK_HOUR = 400 / 1430, BLOCKED = (88 + 30 + 30) / 2800, POOL = 1106 * 413;
  const NAMES = { club: 'Club Squad League', amb: 'Campus ambassadors', react: 'Past-attendee reactivation', organic: 'Organic + fest listings', community: 'Community groups', paid: 'Paid social (retarget only)', creator: 'Creators (paid per visitor)', ref: 'Squad referrals' };

  function run(a) {
    const ch = {};
    const clubRegs = a.colleges * a.students_per_college * a.club_reg_rate;
    ch.club = { regs: clubRegs, show: P25.club.show, spend: a.league_fixed + clubRegs * a.league_var };
    const ambRegs = a.ambassadors * a.regs_per_amb; ch.amb = { regs: ambRegs, show: P25.amb.show, spend: ambRegs * P25.amb.cpr };
    const reRegs = 2050 * a.still_student * a.return_rate; ch.react = { regs: reRegs, show: a.returner_show, spend: reRegs * a.react_cpr };
    ch.organic = { regs: a.organic_regs, show: P25.organic.show, spend: a.organic_regs * P25.organic.cpr };
    ch.community = { regs: a.community_regs, show: P25.community.show, spend: a.community_regs * P25.community.cpr };
    ch.paid = { regs: a.paid_spend / P25.paid.cpr, show: P25.paid.show, spend: a.paid_spend, deposit: true };
    ch.creator = { regs: (a.creator_spend / a.creator_cpv) / P25.creator.show, show: P25.creator.show, perVisit: true };
    let first = 0; for (const k in ch) first += ch[k].regs;
    const refRegs = first * a.ref_mult; ch.ref = { regs: refRegs, show: P25.ref.show, spend: refRegs * a.ref_cpr };
    const rows = []; let R = 0, V = 0, S = 0;
    for (const k in ch) {
      const c = ch[k]; let regs = c.regs, show = c.show;
      if (c.deposit && a.deposit_on) { regs *= (1 - a.deposit_reg_drop); show = 1 - (1 - show) * (1 - a.deposit_noshow_cut); }
      show = 1 - (1 - show) * (1 - a.reminder_noshow_cut);
      show = Math.min(0.97, show + BLOCKED * a.blocked_recovery);
      const vis = regs * show; const spend = c.perVisit ? vis * a.creator_cpv : c.spend;
      rows.push({ key: k, channel: NAMES[k], regs, show, visitors: vis, spend, cpv: vis ? spend / vis : null });
      R += regs; V += vis; S += spend;
    }
    const walk = V * WALKIN, total = V + walk, spend = S + a.ops_spend;
    return { rows, registrations: R, registered_visitors: V, walkins: walk, visitors: total, spend, budget: a.budget, cpv: spend / total,
      show: V / R, leads: R / 0.8, peak_day: total * PEAK_DAY, peak_hour: total * PEAK_DAY * PEAK_HOUR, penetration: total / POOL };
  }
  const BASE = { colleges: 45, students_per_college: 1500, club_reg_rate: 0.022, league_fixed: 40000, league_var: 30, ambassadors: 60, regs_per_amb: 9,
    still_student: 0.70, return_rate: 0.30, returner_show: 0.85, react_cpr: 15, organic_regs: 300, community_regs: 240, paid_spend: 30000,
    creator_spend: 15000, creator_cpv: 150, ref_mult: 0.22, ref_cpr: 35, deposit_on: true, deposit_reg_drop: 0.15, deposit_noshow_cut: 0.40,
    reminder_noshow_cut: 0.10, blocked_recovery: 0.5, ops_spend: 25000, budget: 300000 };
  const STRETCH = Object.assign({}, BASE, { colleges: 65, club_reg_rate: 0.026, league_fixed: 60000, ambassadors: 85, regs_per_amb: 10, return_rate: 0.40,
    returner_show: 0.88, organic_regs: 375, community_regs: 300, creator_spend: 22000, ref_mult: 0.30, reminder_noshow_cut: 0.15, blocked_recovery: 0.7, ops_spend: 30000, budget: 400000 });
  const DOWNSIDE = Object.assign({}, BASE, { club_reg_rate: 0.015, ref_mult: 0.15, return_rate: 0.20, reminder_noshow_cut: 0, blocked_recovery: 0 });
  const SLIDERS = [
    ['colleges', 'Partner colleges in the Squad League', 10, 100, 1, v => v],
    ['club_reg_rate', 'Registrations per partner-college student', 0.005, 0.04, 0.001, v => (v * 100).toFixed(1) + '%'],
    ['ambassadors', 'Campus ambassadors', 0, 150, 5, v => v],
    ['return_rate', 'Past visitors who come back (of those still students)', 0, 0.6, 0.01, v => Math.round(v * 100) + '%'],
    ['ref_mult', 'Referred registrations per registration', 0, 0.5, 0.01, v => v.toFixed(2)],
    ['reminder_noshow_cut', 'No-shows removed by reminders', 0, 0.4, 0.01, v => Math.round(v * 100) + '%'],
    ['paid_spend', 'Paid social budget (Rs)', 0, 120000, 5000, v => 'Rs ' + v.toLocaleString('en-IN')],
  ];
  const api = { run, BASE, STRETCH, DOWNSIDE, SLIDERS, P25 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GCPlan = api;
})(typeof window !== 'undefined' ? window : globalThis);
