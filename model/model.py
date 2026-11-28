"""CampusFest 2027 (Bengaluru) attendee model: base, stretch, downside + waterfall + sensitivity.

Every prior marked P25 is computed from the CampusFest 2025 dataset (see analysis/).
Everything in CASES is an assumption and is written down in the README.
"""
import json, copy

# ---- priors from the 2025 dataset (external people only, deduped) ----
P25 = {
    'club':      dict(regs=450, show=385/450, cpr=31000/450),   # College Partnerships
    'amb':       dict(regs=520, show=390/520, cpr=42000/520),   # Campus Ambassadors
    'ref':       dict(regs=350, show=275/350, cpr=19000/350),   # Student Referrals
    'organic':   dict(regs=250, show=195/250, cpr=14000/250),   # Organic Search
    'community': dict(regs=200, show=165/200, cpr=16000/200),   # Community Groups
    'paid':      dict(regs=680, show=340/680, cpr=93000/680),   # Paid Social
    'creator':   dict(regs=350, show=175/350, cpr=59000/350),   # Creator Partners
}
WALKIN_RATIO = 125 / 1925        # walk-ins per registered visitor (2025)
PEAK_DAY_SHARE = 1430 / 2050     # day-1 unique visitors / total unique (2025)
PEAK_HOUR_SHARE = 400 / 1430     # 18:00-19:00 arrivals / day-1 arrivals (2025)
BLOCKED_SHARE = (88 + 30 + 30) / 2800   # waitlisted never admitted + denied never admitted + pending unverified, per reg
BLR_COLLEGE_STUDENTS = 1106 * 413       # AISHE 2021-22: colleges in Bengaluru Urban x Karnataka avg enrolment/college

NAMES = {
    'club': 'Club Squad League (college clubs)', 'amb': 'Campus ambassadors (long-tail colleges)',
    'react': 'Past-attendee reactivation', 'organic': 'Organic search + fest listings',
    'community': 'Community groups', 'paid': 'Paid social (retarget only)',
    'creator': 'Creators (paid per verified visitor)', 'ref': 'Squad referrals',
}

def run(a):
    ch = {}
    club_regs = a['colleges'] * a['students_per_college'] * a['club_reg_rate']
    ch['club'] = dict(regs=club_regs, show=P25['club']['show'], spend=a['league_fixed'] + club_regs * a['league_var'])
    amb_regs = a['ambassadors'] * a['regs_per_amb']
    ch['amb'] = dict(regs=amb_regs, show=P25['amb']['show'], spend=amb_regs * P25['amb']['cpr'])
    react_regs = 2050 * a['still_student'] * a['return_rate']
    ch['react'] = dict(regs=react_regs, show=a['returner_show'], spend=react_regs * a['react_cpr'])
    ch['organic'] = dict(regs=a['organic_regs'], show=P25['organic']['show'], spend=a['organic_regs'] * P25['organic']['cpr'])
    ch['community'] = dict(regs=a['community_regs'], show=P25['community']['show'], spend=a['community_regs'] * P25['community']['cpr'])
    ch['paid'] = dict(regs=a['paid_spend'] / P25['paid']['cpr'], show=P25['paid']['show'], spend=a['paid_spend'], deposit=True)
    cr_vis = a['creator_spend'] / a['creator_cpv']
    ch['creator'] = dict(regs=cr_vis / P25['creator']['show'], show=P25['creator']['show'], spend=a['creator_spend'], fixed_vis=a['creator_pay_per_visit'])
    first = sum(c['regs'] for c in ch.values())
    ref_regs = first * a['ref_mult']
    ch['ref'] = dict(regs=ref_regs, show=P25['ref']['show'], spend=ref_regs * a['ref_cpr'])

    rows, T = [], dict(regs=0.0, vis=0.0, spend=0.0)
    for k, c in ch.items():
        regs, show = c['regs'], c['show']
        if c.get('deposit') and a['deposit_on']:
            regs *= (1 - a['deposit_reg_drop'])
            show = 1 - (1 - show) * (1 - a['deposit_noshow_cut'])
        # reminders + plan-your-day cut voluntary no-shows everywhere
        show = 1 - (1 - show) * (1 - a['reminder_noshow_cut'])
        # waitlist auto-release + gate fixes recover part of the blocked no-shows
        show = min(0.97, show + BLOCKED_SHARE * a['blocked_recovery'])
        vis = regs * show
        if c.get('fixed_vis') and a['creator_pay_per_visit']:
            c['spend'] = vis * a['creator_cpv']   # paid per verified visitor
        rows.append(dict(key=k, channel=NAMES[k], regs=round(regs), show=round(100 * show, 1), visitors=round(vis),
                         spend=round(c['spend']), cpv=round(c['spend'] / vis) if vis else None))
        T['regs'] += regs; T['vis'] += vis; T['spend'] += c['spend']
    walk = T['vis'] * WALKIN_RATIO
    total = T['vis'] + walk
    spend = T['spend'] + a['ops_spend']
    peak_day = total * PEAK_DAY_SHARE
    return dict(channels=rows, registrations=round(T['regs']), registered_visitors=round(T['vis']), walkins=round(walk),
                unique_visitors=round(total), spend=round(spend), budget=a['budget'], cost_per_visitor=round(spend / total),
                blended_show=round(100 * T['vis'] / T['regs'], 1), leads_needed=round(T['regs'] / (2800 / 3500)),
                peak_day=round(peak_day), peak_hour_arrivals=round(peak_day * PEAK_HOUR_SHARE),
                both_day_visitors=round(total * 725 / 2050),
                penetration_pct=round(100 * total / BLR_COLLEGE_STUDENTS, 2), ops_spend=a['ops_spend'])

BASE = dict(colleges=45, students_per_college=1500, club_reg_rate=0.022, league_fixed=40000, league_var=30,
            ambassadors=60, regs_per_amb=9,
            still_student=0.70, return_rate=0.30, returner_show=0.85, react_cpr=15,
            organic_regs=300, community_regs=240,
            paid_spend=30000, creator_spend=15000, creator_cpv=150, creator_pay_per_visit=True,
            ref_mult=0.22, ref_cpr=35,
            deposit_on=True, deposit_reg_drop=0.15, deposit_noshow_cut=0.40,
            reminder_noshow_cut=0.10, blocked_recovery=0.5,
            ops_spend=25000, budget=300000)
STRETCH = dict(BASE, colleges=65, club_reg_rate=0.026, league_fixed=60000,
               ambassadors=85, regs_per_amb=10, return_rate=0.40, returner_show=0.88,
               organic_regs=375, community_regs=300, creator_spend=22000,
               ref_mult=0.30, reminder_noshow_cut=0.15, blocked_recovery=0.7, ops_spend=30000, budget=400000)
DOWNSIDE = dict(BASE, club_reg_rate=0.015, ref_mult=0.15, return_rate=0.20, reminder_noshow_cut=0.0, blocked_recovery=0.0)

# 2025 playbook replayed inside the same model (sanity check: must give 2,050 and Rs 2,74,000)
BAU = dict(BASE, colleges=1, students_per_college=450, club_reg_rate=1.0, league_fixed=0, league_var=31000/450,
           ambassadors=1, regs_per_amb=520, return_rate=0.0, organic_regs=250, community_regs=200,
           paid_spend=93000, creator_spend=59000, creator_cpv=59000/175, ref_mult=350/2450, ref_cpr=19000/350,
           deposit_on=False, reminder_noshow_cut=0.0, blocked_recovery=0.0, ops_spend=0)

STEPS = [
    ('Cut paid prospecting, pay creators per verified visitor', dict(paid_spend=30000, creator_spend=15000, creator_cpv=150)),
    ('Club Squad League: 45 colleges, starts 12 weeks out', dict(colleges=45, students_per_college=1500, club_reg_rate=0.022, league_fixed=40000, league_var=30)),
    ('Past-attendee reactivation on WhatsApp', dict(return_rate=0.30)),
    ('Squad referral unlock (0.14 -> 0.22 referred regs per reg)', dict(ref_mult=0.22, ref_cpr=35)),
    ('Show-up system: reminders, waitlist release, deposit on paid traffic', dict(deposit_on=True, reminder_noshow_cut=0.10, blocked_recovery=0.5, ops_spend=25000)),
    ('Scale ambassadors, listings, communities', dict(ambassadors=60, regs_per_amb=9, organic_regs=300, community_regs=240)),
]

def waterfall():
    p = copy.deepcopy(BAU); prev = run(p)
    out = [dict(step='CampusFest 2025 (actual)', visitors=prev['unique_visitors'], spend=prev['spend'])]
    for name, change in STEPS:
        p.update(change); r = run(p)
        out.append(dict(step=name, visitors=r['unique_visitors'], spend=r['spend'],
                        delta=r['unique_visitors'] - prev['unique_visitors'], dspend=r['spend'] - prev['spend']))
        prev = r
    return out

def sensitivity(case=BASE, keys=('club_reg_rate', 'colleges', 'students_per_college', 'ref_mult', 'regs_per_amb', 'return_rate', 'reminder_noshow_cut', 'deposit_reg_drop')):
    b = run(case)['unique_visitors']; out = []
    for k in keys:
        lo = dict(case); hi = dict(case); lo[k] = case[k] * 0.75; hi[k] = case[k] * 1.25
        out.append(dict(param=k, low=run(lo)['unique_visitors'] - b, high=run(hi)['unique_visitors'] - b))
    return sorted(out, key=lambda x: -abs(x['high'] - x['low']))

if __name__ == '__main__':
    R = dict(bau=run(BAU), base=run(BASE), stretch=run(STRETCH), downside=run(DOWNSIDE))
    for k, r in R.items():
        print('=====', k)
        for c in r['channels']:
            print(f"  {c['channel']:44s} regs={c['regs']:5d} show={c['show']:5.1f}% vis={c['visitors']:5d} spend={c['spend']:7d} cpv={c['cpv']}")
        print({x: y for x, y in r.items() if x != 'channels'})
    W = waterfall(); print('\nWATERFALL'); [print(w) for w in W]
    S = sensitivity(); print('\nSENSITIVITY'); [print(s) for s in S]
    json.dump(dict(results=R, waterfall=W, sensitivity=S, assumptions=dict(base=BASE, stretch=STRETCH, downside=DOWNSIDE, bau=BAU), priors=P25),
              open(__import__('os').path.join(__import__('os').path.dirname(__file__), 'model_out.json'), 'w'), indent=1)
