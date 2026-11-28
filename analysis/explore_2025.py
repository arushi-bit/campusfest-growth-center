"""Reproduces every 2025 number used in the deck and README.
Usage: python3 analysis/explore_2025.py "path/to/Attendee Dataset.xlsx"
"""
import sys, pandas as pd
pd.set_option('display.width', 250); pd.set_option('display.max_columns', 40)
F = sys.argv[1]
S = lambda s: pd.read_excel(F, sheet_name=s).drop_duplicates()   # exact import repeats share the same stable id
p, r, rh, ck, dm, ie = S('People'), S('Registrations'), S('Registration History'), S('Check-ins'), S('Daily Marketing'), S('Interest and Engagement')
ptype = p.set_index('person_id').person_type
r = r[r.person_id.map(ptype) == 'external']                      # internal registrations do not count
rh = rh.sort_values(['registration_id', 'effective_at'])
r['final'] = r.registration_id.map(rh.groupby('registration_id').tail(1).set_index('registration_id').status)
ok = ck[(ck.result == 'admitted') & (ck.verification == 'verified') & (ck.person_id.map(ptype) == 'external')]
vis = set(ok.person_id); r['att'] = r.person_id.isin(vis)
print('Identified external people:', (p.person_type == 'external').sum())
print('External registrations:', len(r), '| final status:', r.final.value_counts().to_dict())
print('Unique verified external visitors:', len(vis), '| walk-ins (no registration):', ok[ok.registration_id.isna()].person_id.nunique())
print('Net spend:', dm.marketing_spend_inr.sum())
T = dm.groupby('campaign_name')[['impressions', 'clicks', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr']].sum()
pe = p[p.person_type == 'external']
T['leads'] = pe.groupby('first_campaign_name').size(); T['regs'] = r.groupby('campaign_name').size(); T['visitors'] = r[r.att].groupby('campaign_name').size()
T['show_rate'] = T.visitors / T.regs; T['cost_per_reg'] = T.marketing_spend_inr / T.regs; T['cost_per_visitor'] = T.marketing_spend_inr / T.visitors
T['spend_share'] = T.marketing_spend_inr / T.marketing_spend_inr.sum(); T['visitor_share'] = T.visitors / len(vis)
print(T.round(3).sort_values('cost_per_visitor').to_string())
x = pd.crosstab(ie.campaign_name, ie.event_type); print('\nOpt-out per nurture email:\n', (x.opted_out / x.nurture_email_sent).round(3).to_string())
piv = ie.pivot_table(index='person_id', columns='event_type', values='interaction_id', aggfunc='count').fillna(0)
rr = r.set_index('person_id').join(piv)
print('\nShow-up if the registrant did the action (True) or not (False):')
for c in ['brochure_download', 'event_question_submitted', 'nurture_email_opened', 'opted_out']:
    print(' ', c, rr.groupby(rr[c] > 0).att.mean().round(3).to_dict())
r['wk'] = r.registered_at.dt.to_period('W-SUN').dt.start_time.dt.date
print('\nWeekly registrations by campaign:\n', pd.crosstab(r.wk, r.campaign_name, margins=True).to_string())
okd = ok.copy(); okd['h'] = okd.occurred_at.dt.floor('h'); print('\nPeak admission hour:', okd.groupby('h').size().idxmax(), okd.groupby('h').size().max())
print('Both-day visitors:', (ok.assign(d=ok.occurred_at.dt.date).groupby('person_id').d.nunique() > 1).sum())
print('Waitlisted at the end:', (r.final == 'waitlisted').sum(), '| denied never admitted:', len(set(ck[ck.result == 'denied'].person_id) - vis), '| pending never admitted:', len(set(ck[ck.result == 'pending'].person_id) - vis))
