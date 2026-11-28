// Vercel serverless function: keeps the Gemini key on the server so anyone with the link
// gets the full AI analyst without signing in or pasting a key.
// Set GEMINI_API_KEY (and optionally GEMINI_MODEL) in Vercel → Project → Settings → Environment Variables.
// The browser runs the tool loop; this forwards one generateContent call at a time and
// falls back to another model if one is unavailable or rate-limited.
const DEFAULT_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.6-flash'];
const clean = m => String(m || '').replace(/[^a-zA-Z0-9.\-_]/g, '');
let lastGood = ''; // remembered while the function instance stays warm

module.exports = async function handler(req, res) {
  if (req.method === 'GET') return res.status(200).json({ ok: Boolean(process.env.GEMINI_API_KEY), provider: 'gemini' });
  if (req.method !== 'POST') return res.status(405).json({ error: { message: 'POST only' } });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: { message: 'GEMINI_API_KEY is not set on the server' } });
  let payload = req.body;
  if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch (e) { payload = {}; } }
  const body = payload && payload.body;
  if (!body || !Array.isArray(body.contents)) return res.status(400).json({ error: { message: 'Expected { model, body: { contents, ... } }' } });
  if (JSON.stringify(body).length > 400000) return res.status(413).json({ error: { message: 'Request too large' } });

  const chain = [clean(payload.model), lastGood, clean(process.env.GEMINI_MODEL)].concat(DEFAULT_MODELS).filter((m, i, a) => m && a.indexOf(m) === i);
  let last = { status: 502, json: { error: { message: 'No model answered' } } };
  for (const model of chain) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body)
      });
      const j = await r.json().catch(() => ({ error: { message: 'Bad response from Gemini' } }));
      if (r.ok) { if (!payload.model) lastGood = model; res.setHeader('x-gemini-model', model); return res.status(200).json(j); }
      last = { status: r.status, json: j };
      const msg = String((j.error && j.error.message) || '').toLowerCase();
      const tryNext = r.status === 404 || r.status === 429 || r.status === 503 || (r.status === 400 && /not found|not supported|unsupported|model/.test(msg)) || (r.status === 403 && /model|access/.test(msg));
      if (!tryNext) break;
    } catch (e) { last = { status: 502, json: { error: { message: 'Could not reach Gemini: ' + e.message } } }; }
  }
  return res.status(last.status).json(last.json);
};
