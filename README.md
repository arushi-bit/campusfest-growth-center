# CampusFest Growth Center: RISA Labs Growth APM assignment

**Arushi Gupta, IIT Kanpur.** **Challenge A: Attendee growth.** City: **Bengaluru**. Festival: CampusFest 2027, Sat–Sun 13–14 March 2027.

| What | Where |
|---|---|
| 3-slide strategy (PDF) | `Arushi_Gupta_RISA_Growth_APM.pdf` (source: `deck/deck.html`) |
| Working product (dashboard + campaign/task manager + AI analyst) | **Live: https://campusfest-growth-center-pearl.vercel.app/** (no sign-in or key needed). To run it yourself, see [Setup](#7-setup) |
| Model behind the numbers | `model/model.py` (Python) and `plan.js` (the same maths, live in the app's 2027 plan tab) |
| 2025 analysis | `analysis/explore_2025.py` |
| Tests | `tests/engine.test.js` |

The short version: last edition got **2,050** verified visitors on ₹2.74L and missed its 2,200 goal. I think Bengaluru can do **6,150 (stretch)**, and I'm committing to **3,700 (base)** on the same ₹3L budget. Most of the gain comes from moving money out of paid social and creators (56% of spend, 25% of visitors) into college clubs, referrals and last year's crowd, which all showed up at 79–86%.

---

## 1. Why Bengaluru

| Claim | Number | Source | Type |
|---|---|---|---|
| Most colleges of any district in India | 1,106 in Bengaluru Urban; Jaipur 703, Hyderabad 491, Pune 475 | AISHE 2021-22, via [PTI/Careers360](https://news.careers360.com/up-has-highest-number-of-colleges-in-country-followed-maharashtra-karnataka-aishe-report/amp) | Sourced |
| Average enrolment per college in Karnataka | 413 | AISHE 2021-22, via [The Hindu/inkl](https://inkl.com/news/ger-in-higher-education-up-by-0-2-in-karnataka-aishe) | Sourced |
| College students in Bengaluru Urban | ~4.57 lakh (1,106 × 413) | My estimate | Assumption (state average applied to the city) |
| Big college fests already draw crowds | Mount Carmel's Cul-Ah: ~10,000 footfall | [Times of India via inkl](https://www.inkl.com/news/bengaluru-campuses-abuzz-as-college-festivals-return-in-offline-mode-after-2-years) | Sourced |
| Metro reach | ~10.5 lakh average daily riders | CAG report via [The Hans India](https://www.thehansindia.com/news/cities/bengaluru/namma-metro-ridership-falls-short-of-dpr-targets-cag-1136216) | Sourced |
| Weather | March ~7 mm rain, April ~40 mm and the hottest month (35.8°C average high) | [weather-atlas.com](https://www.weather-atlas.com/en/india/bengaluru-climate) | Sourced |

Why not the others? Delhi NCR has a big pool too, but colleges are spread across a much larger area, and April heat there is a real risk (IMD put Delhi's April 2026 mean maximum at 37.1°C). Mumbai and Chennai don't appear in AISHE's top 10 districts by college count. Hyderabad is the closest Tier-1 alternative, with less than half of Bengaluru's colleges (491 vs 1,106).

I moved the dates from mid-April (where the dataset's event sits) to mid-March because April is Bengaluru's hottest and the start of pre-monsoon showers.

## 2. What the 2025 data says

All numbers below come from the supplied `Attendee Dataset.xlsx`. The same logic runs in `engine.js` (the app) and `analysis/explore_2025.py` (pandas), and both give identical results. `tests/engine.test.js` checks this.

**Cleaning and definitions**
- Exact import repeats removed by stable ID: 2 daily marketing rows, 4 status-history rows, 20 check-ins. No conflicting duplicates.
- Only `person_type = external` counts toward goals: 40 internal, 10 staff and 10 test people excluded, along with 40 internal registrations.
- **Verified visitor** = distinct external person with at least one `admitted` + `verified` scan. Walk-ins (no registration) count; denied and pending scans don't.
- **Registration status at a date** = the latest history version on or before the end of that day (IST). No later record leaks into an earlier snapshot. The app's date slider replays this day by day.
- **Spend** = net ledger, including two vendor credits.
- **Targets** are versioned. The revised plan (₹3L budget, 2,200 visitors) takes effect 15 March 2025 09:00, and the app switches to it from that day.
- **Attribution** = the registration's source campaign. In this dataset it matches the person's first-touch campaign for all 2,840 registrations, so the choice doesn't change any number. Walk-ins are unattributed.

**Outcome:** 3,625 identified people (goal 3,600), 2,800 registrations (goal 3,200), **2,050 verified visitors (goal 2,200)**, ₹2,74,000 spent of ₹3,00,000.

| Campaign | Spend | Regs | Visitors | Show-up | ₹/reg | ₹/visitor | Spend share | Visitor share |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Student Referrals | ₹19,000 | 350 | 275 | 78.6% | 54 | **69** | 7% | 13% |
| Organic Search | ₹14,000 | 250 | 195 | 78.0% | 56 | 72 | 5% | 10% |
| College Partnerships | ₹31,000 | 450 | 385 | **85.6%** | 69 | 81 | 11% | 19% |
| Community Groups | ₹16,000 | 200 | 165 | 82.5% | 80 | 97 | 6% | 8% |
| Campus Ambassadors | ₹42,000 | 520 | 390 | 75.0% | 81 | 108 | 15% | 19% |
| Paid Social | ₹93,000 | 680 | 340 | 50.0% | 137 | **274** | **34%** | 17% |
| Creator Partners | ₹59,000 | 350 | 175 | 50.0% | 169 | **337** | **22%** | 9% |

(Visitor share here is of all 2,050 visitors, walk-ins included. The app uses attributed visitors, 1,925, so it shows 18% and 9% for the last two.)

**What I took from it**
1. **The money went to the leakiest channels.** Paid social and creators took 56% of spend and returned 25% of visitors, with half their registrants never showing up.
2. **Paid social fatigued in March.** From 1 March, its registrations per day fell 58% against the previous four weeks while spend per day fell only 17%. Cost per registration roughly doubled (₹80 → ₹157). 26% of its nurture emails ended in an opt-out.
3. **The best channel started late.** College partnerships had its first real week (64 registrations) on 10 March, about five weeks before the event.
4. **No-shows are the main loss.** 875 registrants never came: 88 were still waitlisted at the end, 30 were denied and never admitted, and 30 had pending scans and never got in.
5. **Leading indicators exist, but email isn't one.** Brochure downloaders showed up 74.7% vs 61.9%, and people who submitted a question 79.4% vs 68.0%. Opening a nurture email made no difference (68.9% vs 68.7%). This is correlation, not proof.
6. **Capacity:** 400 admissions in the 6–7 pm hour on day 1 (headline slot); 725 people came both days.

## 3. The model (slide 1)

`model/model.py` (and `plan.js`) builds 2027 channel by channel. For each channel: **registrations × show-up rate = registered visitors**, plus walk-ins at 6.5% of registered visitors (the 2025 ratio).

**Priors from 2025 (data):** each channel's show-up rate and cost per registration (table above), the walk-in ratio, the peak-day share (69.8% of unique visitors come on day 1), the peak-hour share (28% of day-1 arrivals in the 6 pm hour), and the "blocked" no-shows (waitlisted, denied or pending: 5.3% of registrations).

**Assumptions (mine, to be tested):**

| Lever | Base | Stretch | Downside | Reasoning |
|---|---:|---:|---:|---|
| Partner colleges in the club league | 45 | 65 | 45 | ~110 Bengaluru colleges likely have 1,500+ students; signing 40–60% of them in 4 weeks with 2 people |
| Students per partner college | 1,500 | 1,500 | 1,500 | Targeting large colleges |
| Registrations per partner-college student | 2.2% | 2.6% | 1.5% | About 33 per college. The biggest risk, so it's tested first |
| League cost | ₹40k prizes + ₹30/reg | ₹60k + ₹30/reg | same as base | Prize pool is fixed, kits are variable |
| Ambassadors × regs each | 60 × 9 | 85 × 10 | 60 × 9 | 2025 brought 520 ambassador registrations |
| 2025 visitors still students × return rate | 70% × 30% | 70% × 40% | 70% × 20% | ~3-year UG cycle; repeat rate is a guess, so it gets a holdout test |
| Returner show-up | 85% | 88% | 85% | Below college partnerships' 85.6%. They've come before |
| Referred regs per registration | 0.22 | 0.30 | 0.15 | 2025 was 0.14 (350 / 2,450) |
| Referral reward cost | ₹35 per referred reg | same | same | ₹100 merch per 3 verified referrals |
| Reminder effect on voluntary no-shows | −10% | −15% | 0 | Conservative. Measured with a 10% holdout |
| Blocked no-shows recovered (waitlist release, gate fix) | 50% | 70% | 0 | Process fixes |
| Deposit (paid traffic only) | −15% sign-ups, −40% no-shows | same | same | Free events average ~28% no-shows vs ~17% for paid ones ([PheedLoop](https://pheedloop.com/blog/event-data-lab-report-5)), a 39% relative cut |
| Paid social / creators | ₹30k / ₹150 per verified visitor | ₹30k / ₹150 | same | Retargeting only; pay on outcome |
| Organic + listings / communities | 300 / 240 regs | 375 / 300 | 300 / 240 | Small growth on 2025's 250 / 200 |
| Ops (WhatsApp, gateway, scanners) | ₹25k | ₹30k | ₹25k | |

**Results**

| | 2025 actual | 2027 base | 2027 stretch | Downside |
|---|---:|---:|---:|---:|
| Registrations | 2,800 | 4,133 | 6,658 | 3,186 |
| Show-up | 68.8% | 84.4% | 86.9% | 78.7% |
| Unique verified visitors | **2,050** | **3,714** | **6,161** | **2,670** |
| Spend | ₹2,74,000 | ₹2,69,210 | ₹3,99,282 | ₹2,38,989 |
| Cost per visitor | ₹134 | ₹72 | ₹65 | ₹89 |
| Peak day / 6 pm hour | 1,430 / 400 | 2,591 / 725 | 4,298 / 1,202 | 1,863 / 521 |

**Why I trust it more than a top-down number**
- **It replays 2025 exactly.** Feed it 2025's channel volumes and costs (`BAU` in `model.py`) and it returns 2,050 visitors and ₹2,74,000.
- **Waterfall (base), one change at a time:** 2,050 → shrink paid and creators **−398** (saves ₹1.12L) → club league **+1,067** → returners **+441** → referrals **+213** → show-up system **+221** → long-tail scaling **+120** → **3,714**. Stretch, same order: −337, +2,149, +606, +604, +440, +649 → 6,161.
- **Sensitivity (base, ±25% on each input):** registrations per partner college ±427, partner colleges ±427, referrals ±167, ambassadors ±142, return rate ±123, reminder effect ±23. The club league is the riskiest lever, so it's piloted with 10 clubs first.
- **Penetration:** stretch is 1.35% of Bengaluru's estimated college students, below what one big college fest (Cul-Ah, ~10k) draws today.
- **Capacity:** stretch peak day ~4,300 against an assumed 5,000/day gate cap; ~1,200 arrivals in the 6 pm hour means ~20 scans a minute, so I plan 6 scanner lanes.

## 4. Prioritisation (slide 2)

**Framework:** risk-adjusted visitors = incremental visitors (base) × my confidence. Visitors per extra ₹1,000 decides funding order. I also checked dependencies and overlap.

| # | Bet | +Visitors (base / stretch) | Confidence | Risk-adjusted | Extra spend | Visitors per ₹1k |
|---|---|---:|---:|---:|---:|---:|
| 1 | Club Squad League | +1,067 / +2,149 | 60% | 640 | ₹61.6k | 17 |
| 2 | Bring back 2025 visitors | +441 / +606 | 50% | 220 | ₹9.8k | 45 |
| 3 | Squad referrals, paid on entry | +213 / +604 | 60% | 128 | ≈₹0 | n/a (cheaper reward design) |
| 4 | Show-up system | +221 / +440 | 50% | 110 | ₹27.3k | 8 |
| 5 | Shrink paid and creators | −398 / −337 | n/a | enabler | −₹1.12L | frees money for 1–3 |

Confidence reflects how much of each bet rests on 2025 evidence vs guesses. The league and referrals sit on proven channels, but the per-college yield and multiplier are assumed. Returners and the show-up system have no internal precedent.

**Not doing:** celebrity headliner (likely costs more than the whole marketing budget, piles onto a slot already at 400 arrivals an hour, and the crowd isn't ours to re-engage); school students (board exams, consent); young-professional passes and out-of-city buses (low intent, high cost per head); more email nurture (no lift in 2025); hoardings (can't attribute them inside 12 weeks).

**Base budget (₹2.69L of ₹3.0L):** league ₹84.6k, ambassadors ₹43.6k, paid ₹30k, referrals ₹26.3k, show-up ops ₹25k, community ₹19.2k, creators ₹17.3k, listings ₹16.8k, returners ₹6.5k. ₹31k is held back.

## 5. Experiments and thresholds (slide 3)

Stage gates: week 3 (9 Jan) first reads, **week 4 (16 Jan) stretch gate** (release the extra ₹1L or not), week 8 reallocation, week 11 final push.

| Bet | Decides it | Scale | Change | Stop |
|---|---|---|---|---|
| Club league | Median sign-ups per pilot college in its first 14 days | ≥10 | 5–10 | <5 and flat |
| Returners | Re-registration after 2 waves vs holdout | ≥20% | 8–20% | <8% or opt-outs >5% |
| Referrals | Referred regs per reg (week 5) | ≥0.22 | 0.15–0.22 | <0.12 |
| Show-up | Visit-rate gap vs a 10% no-reminder holdout; deposit A/B | gap ≥5 pts | 2–5 pts | deposit cuts sign-ups >15% |
| Paid | ₹ per registration per ad set after ₹5k | ≤₹120 | ₹120–200 | >₹200 for 2 weeks |

The dashboard's verdicts use editable thresholds (defaults: scale ≤ 0.7× portfolio cost per visitor, stop ≥ 1.8×, judged only after 30 registrations; "change" if the weakest stage is below 0.8× the portfolio rate, cancellations >8%, opt-outs >20%, or registrations down >30% week on week).

**Backtest of the dashboard on 2025** (date slider):

| As of | Registrations | Forecast visitors | Actual final | Error |
|---|---:|---:|---:|---:|
| 15 Feb | 587 | 1,538 | 2,050 | −25% |
| 1 Mar | 1,144 | 1,868 | 2,050 | −9% |
| 15 Mar | 1,562 | 1,604 | 2,050 | −22% |
| 22 Mar | 1,890 | 1,829 | 2,050 | −11% |
| 1 Apr | 2,383 | 1,994 | 2,050 | −3% |
| 11 Apr | 2,800 | 1,997 | 2,050 | −3% |

The forecast is a 14-day run-rate. It runs low early because sign-ups accelerate in the last month. For 2027 I'd shape it with 2025's cumulative sign-up curve. On 8 March 2025 the dashboard flags "Paid Social registrations fell 64% week on week", five weeks before the event.

## 6. The product

One page app, no build step. Everything is computed in the browser from the raw records, so changing data changes every number.

**1. Measure.** Date slider (15 Jan–20 Apr 2025) with jump buttons and a day-by-day replay. KPIs vs the target version in force; full funnel from impressions to verified visitors; cumulative registrations vs goal with forecast; weekly registrations by campaign; per-campaign table (spend, allocation, leads, registrations, confirmed, visitors or expected visitors, show-up, ₹/reg, ₹/visitor, week-on-week momentum, 28-day sparkline); budget pacing and projected spend.

**2. Diagnose.** Stage-conversion heatmap per campaign vs portfolio, with the weakest stage named; "where registrations leaked" (cancelled, waitlisted, no-show, gate failures); engagement actions that predict show-up; rule-based insights with evidence (pacing gap, forecast gap, spend vs visitor share, momentum drops, opt-outs, bottlenecks, leakage, gate problems).

**3. Decide.** Scale/keep/change/stop verdict per campaign with reasons; editable thresholds and forecast priors; reallocation estimate (₹X from A to B, with a 30% diminishing-returns haircut and caveats); decisions feed the forecast (scale ×1.25, stop or pause ×0).

**4. Execute.** Campaign panel (status, decision, owner, budget allocation, planned end, reason, which goes to the decision log); add campaigns; tasks board (to do, in progress, blocked, done) with owner, due date, priority, campaign and an overdue flag relative to the replay date; "Make task" on every insight; editable daily marketing rows (edit, add, exclude, revert); add target versions; import a modified `.xlsx` with the same sheets; clear edits; copy or download state. Edits sit on top of the source data and never overwrite it.

**Persistence.** Tasks, decisions, data edits and settings are saved in the browser (localStorage) and survive reloads. You can also copy or download the whole state as JSON. The code has a storage adapter, so a shared database can be plugged in without touching the UI.

**5. AI growth analyst.** A chat drawer available on every tab.
- **Grounded:** the model gets 10 tools that run against the live app state: `get_overview`, `get_campaigns`, `get_timeseries`, `query_records` (filter, group and aggregate over people, interactions, registrations, status history, check-ins, daily marketing, campaigns and tasks, as of any date), `calculate` (exact arithmetic), `get_data_dictionary` (including what the data does *not* contain), `list_tasks`, `simulate_reallocation`, `propose_task` and `propose_campaign_change`.
- **Human in the loop:** the two `propose_*` tools only create a card in the chat. Nothing changes until someone clicks Confirm. Then the task lands on the board, or the campaign changes and the decision log, verdicts and forecast update. The next model turn is told what was confirmed.
- **Honest about uncertainty:** the system prompt requires every number to come from a tool result or `calculate`, labels forecasts and assumptions, and says "the data can't answer" with the closest answerable question (college, demographics, revenue, reasons for not attending, unique reach).
- **Evidence trail:** every answer has an expandable list of the tool calls it made and what they returned.
- **Model:** Google Gemini through the `/api/chat` serverless proxy. The API key lives on the server, so anyone with the link gets the full analyst without signing in or pasting a key. The proxy tries `gemini-3.8-flash` first and falls back to other Gemini models if one is unavailable or rate-limited. You can also paste your own Gemini key, or any OpenAI-compatible endpoint, in Settings.
- **Fallback:** if no model is reachable, an offline rules-based analyst answers through the same tools. It covers status, forecast, recommendations, bottlenecks, comparisons, trends, counts, budget, reallocation, tasks, campaign changes, follow-ups and unanswerable questions.

**One complete workflow to try**
1. Set the date to **8 Mar**. The overview flags Paid Social's 64% week-on-week drop.
2. Ask: *"Why did Paid Social slow down?"* The answer comes from time-series tools, with the evidence list.
3. Ask: *"What should we do about it?"* You get verdicts, thresholds and a reallocation estimate.
4. Ask: *"Pause paid social"* (or *"Create a task for the most urgent issue"*), then click **Confirm** on the card.
5. The campaign shows paused, the decision log has an entry, and the projected registrations drop. On 15 Mar, pausing takes the forecast from 2,368 to 2,208 registrations.
6. Ask: *"Which college sent the most visitors?"* It says the data can't answer and why.

## 7. Setup

**Deploy (this is the shared link):**
1. Get a free Gemini API key at [Google AI Studio](https://aistudio.google.com/apikey).
2. Put this folder in a GitHub repository.
3. On [Vercel](https://vercel.com), choose *Add New → Project*, import the repository, and keep the defaults (no build step, no framework).
4. Under *Environment Variables*, add `GEMINI_API_KEY` with your key (optionally `GEMINI_MODEL`), then deploy.
5. Open the `.vercel.app` URL. The analyst header should read *Gemini · answers from live app data*.

**Run locally:** the app fetches `data/attendee.json`, so serve the folder instead of opening the file.
```bash
python3 -m http.server 8000      # or: npx serve .   then open http://localhost:8000
```
Locally there's no server key: paste a Gemini key in Settings → AI analyst, or use the offline analyst.

**Tests and reproduction:**
```bash
node tests/engine.test.js                                         # 26 checks against the pandas numbers
python3 analysis/explore_2025.py "Attendee Dataset.xlsx"          # 2025 tables
python3 model/model.py                                            # base, stretch, downside, waterfall, sensitivity
cd deck && npm i && pip install playwright && python3 build_deck.py "Arushi Gupta"   # rebuild the PDF
```

## 8. Testing I did
- **Numbers:** the engine matches pandas on totals and every per-campaign figure (spend, leads, registrations, visitors), on the 15 Mar spend (₹1,89,575), on the target switch (14 Mar launch plan vs 15 Mar revised), and on day 1 alone (1,430 visitors). There are no visitors before the event.
- **Edits:** changing one spend row moves total spend by exactly that amount; stopping a campaign lowers the forecast; adding a target version is picked up from its date. All of these survive a reload.
- **Browser** (Playwright + Chrome, desktop and 390px mobile): every tab renders with no script errors; the offline analyst passes the workflow above; confirm creates the task and the campaign change.
- **Gemini loop:** tested with Google's API mocked. The request carries the function declarations, later requests echo the model's parts (thought signatures kept) and send `functionResponse` parts, and a confirmable task card comes back.
- **Server proxy:** ran `api/chat.js` behind a local stand-in for Vercel. The app detects the proxy on its own, the key never reaches the browser, and when the first model returns "not found" the proxy moves to the next one and remembers it.
- **Read-only fallback:** if a shared store refuses a write, the app keeps working and saves to the browser instead.
- **Not yet verified:** a call to the real Gemini API. That's the first thing to check after deploying.

## 9. Tools used
- **Claude (Anthropic):** AI assistant for the data analysis, code and drafting. I reviewed, ran and checked everything it produced (tests in section 8).
- **Python 3 + pandas:** data cleaning, the 2025 analysis and the growth model.
- **Node 22:** the analytics engine tests.
- **Playwright + Google Chrome:** UI tests on desktop and mobile, screenshots, and rendering the deck to PDF.
- **Web app:** plain HTML, CSS and JavaScript with hand-drawn SVG charts; no framework and no build step. Manrope font (Google Fonts; `@fontsource/manrope` for the PDF). SheetJS 0.18.5 is loaded from cdnjs only when someone imports an `.xlsx`.
- **Google Gemini API** (AI Studio free tier) for the analyst, behind a **Vercel** serverless function (Hobby plan, free).
- **Research:** AISHE reports, news coverage and event benchmarks, all linked in section 1 and in the deck.
- Nothing was reused from templates; all code was written for this assignment.

## 10. Known limitations
- The dashboard replays the 2025 dataset; there is no live data feed. The 2027 plan is a model, not data.
- Before the event, expected visitors use the same show-up priors for every campaign (confirmed ×0.75, interested ×0.30), so pre-event cost per visitor understates the gap between channels. For 2027 I would use 2025's per-channel show-up as priors.
- The forecast is a run-rate and runs low early (see backtest).
- Per-campaign budget allocations don't exist in the source; the app seeds them by splitting the ₹3L revised budget by spend share at 15 March and marks them with an asterisk until someone edits them.
- Reallocation uses average cost per visitor, not marginal cost, and says so.
- "Engagement predicts show-up" is correlational.
- State is saved per browser (localStorage), so two reviewers don't see each other's edits. Swapping in a shared database (e.g. Supabase) only needs a new storage adapter.
- The Gemini free tier has rate limits. If a reviewer hits one, the app says so and answers with the offline analyst instead.
- An imported `.xlsx` is kept in that browser only.
- The offline analyst understands a fixed set of question types; open-ended questions need a model.
- Assumptions about Bengaluru (students per partner college, number of large colleges, gate capacity of 5,000/day) are estimates and are the first things the experiments test.
