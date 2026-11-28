import sys, json, pandas as pd, numpy as np
F=sys.argv[1]; OUT=sys.argv[2]
keep = {
 'Event': None, 'Targets': None, 'Campaigns': None,
 'Daily Marketing': ['activity_id','campaign_id','activity_date','impressions','clicks','reported_reach','landing_page_sessions','registration_starts','marketing_spend_inr','platform'],
 'People': ['person_id','person_name','person_type','first_seen_at','first_touch_source','first_campaign_id','owner_id'],
 'Interest and Engagement': ['interaction_id','person_id','campaign_id','occurred_at','event_type'],
 'Registrations': ['registration_id','person_id','campaign_id','registered_at'],
 'Registration History': ['history_id','registration_id','person_id','campaign_id','effective_at','status'],
 'Check-ins': ['event_id','person_id','registration_id','campaign_id','occurred_at','result','verification','source'],
}
def conv(v):
    if v is None or (isinstance(v,float) and np.isnan(v)): return None
    if isinstance(v,pd.Timestamp): return v.strftime('%Y-%m-%dT%H:%M:%S')
    if isinstance(v,(np.integer,)): return int(v)
    if isinstance(v,(np.floating,)): return float(v)
    if isinstance(v,(np.bool_,)): return bool(v)
    return v
out={'source':'Attendee Dataset.xlsx (CampusFest 2025, synthetic)','tables':{}}
for s,cols in keep.items():
    df=pd.read_excel(F,sheet_name=s)
    if cols: df=df[cols]
    rows=[[conv(v) for v in r] for r in df.itertuples(index=False)]
    out['tables'][s]={'cols':list(df.columns),'rows':rows}
# owners dictionary from campaigns + people owner names
x=pd.read_excel(F,sheet_name='People')[['owner_id','owner_name']].drop_duplicates()
y=pd.read_excel(F,sheet_name='Campaigns')[['owner_id','owner_name']].drop_duplicates()
own=pd.concat([x,y]).drop_duplicates().dropna()
out['tables']['Owners']={'cols':['owner_id','owner_name'],'rows':own.values.tolist()}
json.dump(out,open(OUT,'w'),separators=(',',':'))
