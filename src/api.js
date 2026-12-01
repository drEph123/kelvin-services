/*
 * Kel Vin website backend (works as a Cloudflare Worker or Pages Function)
 * Handles: free-use limits, M-Pesa STK push payments, unlock codes, AI writing, AI chat.
 * Bindings needed in Cloudflare Pages settings:  DB (D1 database), AI (Workers AI)
 * Settings (environment variables / secrets): see README-SETUP.md
 */

const FREE = { data: 4, ai: 0, video: 1, poster: 2, writer: 3, va: 3, plan: 0, card: 0, chat: 20 };
const PACK = { data: 4, ai: 99, video: 1, poster: 5, writer: 5, va: 5, plan: 1, card: 1 };
const IP_FREE_FACTOR = 5; // a shared network (school, office) may use up to 5x the free amount per month
const CODE_HASHES = new Set(["2fbhvgl8wef","9qfehbk71c","2dkpu2mnuhv","s3rn0jinpz","1lygjidhwxk","1l2z9s4u8sd","152wenr05qc","1ehayztvdbl","24s89p4gi0y","1yqva0203m9","26160z0b5up","wsvmnxde2m","18085wa1zqy","hzk45sdp42","bldbanyxpu","2ed5yj0x77t","7lrarskway","19hhq42dvd3","dj3i5ubrbn","1ycxjmdygky","12umzapd3lz","1biqhq1fgf3","1htjxq7xzmb","n3lqwdhli1","17j6jqcevfv","qs8ojzgawm","29uigazrps9","24yodlok7kc","105xu2fnc8x","1g6pwc3980b","202a608cwss","232du506pe0","m9dicrd67y","r0p4q0fn7x","1o8dnpm7ad","ab0k9o0ppm","1d63z1wqoj1","vvnx4yz1au","27747lw2ael","1nh37zt1s1b","1tiwlnm2qjx","293y6znoxal","1epxuv9vuub","7s9reksnun","2dmo67gt12z","15x1zqz9nxx","vg25wc8nng","811yoiaoa","icu978luk6","c324183vl1","nxp7ut00z6","11yjg06g0nu","1166veslx2f","5545u2qup5","2356pbe177p","7q0sc54zhm","uehuts3di","aqws60g9m0","k8vkuufn8f","1de9vv6id3x"]);

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const now = () => Date.now();
const month = () => new Date().toISOString().slice(0, 7);
const day = () => new Date().toISOString().slice(0, 10);

let ready = false;
async function ensure(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, device TEXT, tool TEXT, phone TEXT, amount INTEGER, status TEXT, receipt TEXT, note TEXT, created INTEGER, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS credits(device TEXT, tool TEXT, extra INTEGER DEFAULT 0, used INTEGER DEFAULT 0, PRIMARY KEY(device, tool))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS freeuse(k TEXT PRIMARY KEY, used INTEGER DEFAULT 0, updated INTEGER)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS codes(h TEXT PRIMARY KEY, device TEXT, used_at INTEGER)'),
  ]);
  ready = true;
}

const h53 = (s, seed = 7) => { let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed; for (let i = 0, ch; i < s.length; i++) { ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32); }
const okDevice = d => typeof d === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(d);
const okTool = t => Object.prototype.hasOwnProperty.call(FREE, t);

async function getFree(env, k) { const r = await env.DB.prepare('SELECT used FROM freeuse WHERE k=?').bind(k).first(); return r ? r.used : 0; }
async function addFree(env, k) { await env.DB.prepare('INSERT INTO freeuse(k,used,updated) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET used=used+1, updated=excluded.updated').bind(k, now()).run(); }
async function getCred(env, device, tool) { return (await env.DB.prepare('SELECT extra, used FROM credits WHERE device=? AND tool=?').bind(device, tool).first()) || { extra: 0, used: 0 }; }
async function addCred(env, device, tool, n) { await env.DB.prepare('INSERT INTO credits(device,tool,extra,used) VALUES(?,?,?,0) ON CONFLICT(device,tool) DO UPDATE SET extra=extra+excluded.extra').bind(device, tool, n).run(); }

async function keys(request, device, tool) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const per = tool === 'chat' ? day() : month();
  return { dk: `d:${tool}:${device}:${per}`, ik: `i:${tool}:${await sha(ip)}:${per}` };
}
async function allowance(env, request, device, tool) {
  const { dk, ik } = await keys(request, device, tool);
  const [fd, fi, c] = await Promise.all([getFree(env, dk), getFree(env, ik), getCred(env, device, tool)]);
  const freeLeft = fi >= FREE[tool] * IP_FREE_FACTOR ? 0 : Math.max(0, FREE[tool] - fd);
  return { freeLeft, paidLeft: Math.max(0, c.extra - c.used), dk, ik };
}
async function consume(env, request, device, tool) {
  const a = await allowance(env, request, device, tool);
  if (a.freeLeft > 0) { await Promise.all([addFree(env, a.dk), addFree(env, a.ik)]); return true; }
  if (a.paidLeft > 0) { await env.DB.prepare('UPDATE credits SET used=used+1 WHERE device=? AND tool=?').bind(device, tool).run(); return true; }
  return false;
}
async function creditsFor(env, request, device) {
  const out = {};
  for (const t of Object.keys(PACK)) { const a = await allowance(env, request, device, t); out[t] = a.freeLeft + a.paidLeft; }
  return out;
}

/* ---------- M-Pesa (Daraja) ---------- */
const base = env => (env.MPESA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke');
function stamp() { const d = new Date(Date.now() + 3 * 3600e3).toISOString(); return d.slice(0, 19).replace(/[-T:]/g, ''); }
async function token(env) {
  const r = await fetch(`${base(env)}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: 'Basic ' + btoa(`${env.MPESA_KEY}:${env.MPESA_SECRET}`) } });
  if (!r.ok) throw new Error('M-Pesa login failed: ' + r.status);
  return (await r.json()).access_token;
}
function normPhone(p) { p = String(p || '').replace(/\D/g, ''); if (p.startsWith('0')) p = '254' + p.slice(1); if (p.startsWith('7') || p.startsWith('1')) p = '254' + p; return /^254[17]\d{8}$/.test(p) ? p : null; }
async function stkPush(env, origin, phone, amount, ref) {
  if (env.MPESA_MOCK === '1') return { CheckoutRequestID: 'MOCK-' + crypto.randomUUID(), ResponseCode: '0' };
  const ts = stamp(), sc = env.MPESA_SHORTCODE, till = (env.MPESA_TYPE || 'paybill') === 'till';
  const body = {
    BusinessShortCode: sc, Password: btoa(sc + env.MPESA_PASSKEY + ts), Timestamp: ts,
    TransactionType: till ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline', Amount: amount,
    PartyA: phone, PartyB: env.MPESA_PARTYB || sc, PhoneNumber: phone,
    CallBackURL: `${origin}/api/mpesa/callback?t=${encodeURIComponent(env.CALLBACK_TOKEN || '')}`,
    AccountReference: (env.ACCOUNT_REF || 'KelVin').slice(0, 12), TransactionDesc: 'Website unlock',
  };
  const r = await fetch(`${base(env)}/mpesa/stkpush/v1/processrequest`, { method: 'POST', headers: { Authorization: 'Bearer ' + (await token(env)), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ResponseCode !== '0') throw new Error(j.errorMessage || j.ResponseDescription || 'M-Pesa request failed');
  return j;
}
async function stkQuery(env, id) {
  if (env.MPESA_MOCK === '1') return { ResultCode: '0' };
  const ts = stamp(), sc = env.MPESA_SHORTCODE;
  const r = await fetch(`${base(env)}/mpesa/stkpushquery/v1/query`, { method: 'POST', headers: { Authorization: 'Bearer ' + (await token(env)), 'content-type': 'application/json' }, body: JSON.stringify({ BusinessShortCode: sc, Password: btoa(sc + env.MPESA_PASSKEY + ts), Timestamp: ts, CheckoutRequestID: id }) });
  return r.json().catch(() => ({}));
}
async function markPaid(env, id, receipt) {
  const p = await env.DB.prepare('SELECT * FROM payments WHERE id=?').bind(id).first();
  if (!p || p.status === 'paid') return p;
  const r = await env.DB.prepare("UPDATE payments SET status='paid', receipt=?, updated=? WHERE id=? AND status!='paid'").bind(receipt || '', now(), id).run();
  if (r.meta && r.meta.changes) await addCred(env, p.device, p.tool, PACK[p.tool]);
  return { ...p, status: 'paid', receipt };
}

/* ---------- AI ---------- */
const MODEL = env => env.AI_MODEL || '@cf/meta/llama-3.1-8b-instruct';
async function ai(env, system, messages, max = 900) {
  const r = await env.AI.run(MODEL(env), { messages: [{ role: 'system', content: system }, ...messages], max_tokens: max, temperature: 0.7 });
  return String((r && (r.response ?? r.result?.response)) || '').trim();
}
const WRITER_SYS = `You are a professional Kenyan writer working for Kel Vin's writing service. Write polished, warm, natural documents in clear English (British spelling). Use only the details the user gives; never invent names, dates, qualifications, employers or facts. Where a detail is missing, write around it gracefully or use a short [placeholder]. No markdown symbols like ** or #; use plain text with blank lines between paragraphs. Do not add notes before or after the document.`;
const CHAT_SYS = `You are the website assistant for Kelvin Muiga Maina, a web and app developer from Nairobi, Kenya.
Facts (use only these; if asked something not covered, say you don't know and suggest contacting Kelvin):
- Studying B.Sc. Industrial Mathematics at Jomo Kenyatta University of Agriculture and Technology (JKUAT), Juja, since September 2023. Thesis: DevOps and cybersecurity. KCSE at G.G Boys Rumuruti Secondary School (2019 to 2022).
- Certified in Cybersecurity and Digital Forensics.
- Skills: Django, HTML, CSS, JavaScript, PHP, React, Node.js, Python, C++, C, R (basic), MATLAB, SQL, Firebase (basic), Git and GitHub, DevOps, embedded systems, Linux and Windows, networking, security assessments with permission, log analysis, statistics and data analysis, AI response evaluation and data annotation, writing and editing, video editing (CapCut), graphic design (Inkscape).
- Projects: Technasi (app development, website design, graphics), PoetryHub (content-sharing app for poetry and literature; deployment affected by loss of equipment), plus working demo apps on the site: Security Center, HelpDesk app, responsive website, Data Analysis Lab, Survey Dashboard, AI Evaluation Workbench, Poster Designer, Editing Studio, Weekly Planner.
- Open to internships, freelance and remote work. Referees available on request.
- Contact: phone and WhatsApp +254 712 350 117, email kelvinmuiga727@gmail.com. LinkedIn, GitHub (drEph123) and X are linked on the site.
- Pricing: depends on the project; Kelvin sends a clear quote before starting.
Rules: be friendly, concise (under 110 words), professional; answer in the language the visitor uses (English or Swahili). Never invent experience, clients, prices or reviews.`;

async function body(request) { try { return await request.json(); } catch { return {}; } }

const CORS = env => ({ 'access-control-allow-origin': env.ALLOWED_ORIGIN || '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' });

export async function handle(request, env, path) {
  // Let the separate portfolio site use the AI chat and health check
  if (path === 'health' || path === 'ai/chat') {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS(env) });
    const res = await handleInner(request, env, path);
    const h = new Headers(res.headers); for (const [k, v] of Object.entries(CORS(env))) h.set(k, v);
    return new Response(res.body, { status: res.status, headers: h });
  }
  return handleInner(request, env, path);
}

async function handleInner(request, env, path) {
  const url = new URL(request.url);
  try {
    if (!env.DB) return json({ ok: false, error: 'Database (DB) is not connected. See README-SETUP.md' }, 500);
    await ensure(env);

    if (path === 'health') return json({ ok: true, price: +(env.PRICE_KES || 130), mpesa: !!(env.MPESA_KEY || env.MPESA_MOCK === '1'), ai: !!env.AI, env: env.MPESA_ENV || 'sandbox' });

    if (path === 'credits') { const d = url.searchParams.get('device'); if (!okDevice(d)) return json({ error: 'bad device' }, 400); return json({ credits: await creditsFor(env, request, d) }); }

    if (path === 'use' && request.method === 'POST') {
      const { device, tool } = await body(request); if (!okDevice(device) || !okTool(tool)) return json({ error: 'bad request' }, 400);
      const ok = await consume(env, request, device, tool);
      return json({ ok, needPay: !ok, credits: await creditsFor(env, request, device) });
    }

    if (path === 'redeem' && request.method === 'POST') {
      const { device, tool, code } = await body(request); if (!okDevice(device) || !okTool(tool) || !PACK[tool]) return json({ error: 'bad request' }, 400);
      const n = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), h = h53(n);
      if (!CODE_HASHES.has(h)) return json({ ok: false, reason: 'invalid' });
      const r = await env.DB.prepare('INSERT OR IGNORE INTO codes(h,device,used_at) VALUES(?,?,?)').bind(h, device, now()).run();
      if (!r.meta || !r.meta.changes) return json({ ok: false, reason: 'used' });
      await addCred(env, device, tool, PACK[tool]);
      return json({ ok: true, credits: await creditsFor(env, request, device) });
    }

    if (path === 'pay' && request.method === 'POST') {
      const { device, tool, phone } = await body(request);
      if (!okDevice(device) || !okTool(tool) || !PACK[tool]) return json({ error: 'bad request' }, 400);
      const ph = normPhone(phone); if (!ph) return json({ ok: false, error: 'Enter a valid Safaricom number, e.g. 0712 345 678' }, 400);
      if (!env.MPESA_KEY && env.MPESA_MOCK !== '1') return json({ ok: false, error: 'M-Pesa is not set up yet.' }, 503);
      const recent = await env.DB.prepare("SELECT COUNT(*) n FROM payments WHERE phone=? AND created>?").bind(ph, now() - 10 * 60e3).first();
      if (recent && recent.n >= 5) return json({ ok: false, error: 'Too many payment requests. Please wait a few minutes.' }, 429);
      const amount = Math.max(1, Math.round(+(env.PRICE_KES || 130)));
      const r = await stkPush(env, url.origin, ph, amount, tool);
      await env.DB.prepare("INSERT INTO payments(id,device,tool,phone,amount,status,created,updated) VALUES(?,?,?,?,?,'pending',?,?)").bind(r.CheckoutRequestID, device, tool, ph, amount, now(), now()).run();
      return json({ ok: true, id: r.CheckoutRequestID });
    }

    if (path === 'pay/status') {
      const id = url.searchParams.get('id'); if (!id) return json({ error: 'missing id' }, 400);
      let p = await env.DB.prepare('SELECT * FROM payments WHERE id=?').bind(id).first(); if (!p) return json({ status: 'unknown' }, 404);
      if (p.status === 'pending' && now() - p.created > 20e3) {
        const q = await stkQuery(env, id).catch(() => ({}));
        if (String(q.ResultCode) === '0') p = await markPaid(env, id, p.receipt || 'confirmed');
        else if (q.ResultCode !== undefined && !['4999', '500.001.1001'].includes(String(q.ResultCode))) { await env.DB.prepare("UPDATE payments SET status='failed', note=?, updated=? WHERE id=?").bind(String(q.ResultDesc || ''), now(), id).run(); p.status = 'failed'; p.note = q.ResultDesc; }
      }
      if (p.status === 'pending' && now() - p.created > 180e3) { await env.DB.prepare("UPDATE payments SET status='failed', note='timeout', updated=? WHERE id=?").bind(now(), id).run(); p.status = 'failed'; p.note = 'The payment request expired.'; }
      return json({ status: p.status, receipt: p.receipt || null, note: p.note || null, credits: p.status === 'paid' ? await creditsFor(env, request, p.device) : undefined });
    }

    if (path === 'mpesa/callback' && request.method === 'POST') {
      if ((env.CALLBACK_TOKEN || '') !== (url.searchParams.get('t') || '')) return json({ ResultCode: 1, ResultDesc: 'Rejected' }, 403);
      const b = await body(request), cb = b && b.Body && b.Body.stkCallback;
      if (cb && cb.CheckoutRequestID) {
        if (String(cb.ResultCode) === '0') {
          const items = (cb.CallbackMetadata && cb.CallbackMetadata.Item) || [], get = n => (items.find(i => i.Name === n) || {}).Value;
          const p = await env.DB.prepare('SELECT amount FROM payments WHERE id=?').bind(cb.CheckoutRequestID).first();
          if (p && +get('Amount') >= p.amount) await markPaid(env, cb.CheckoutRequestID, String(get('MpesaReceiptNumber') || ''));
        } else await env.DB.prepare("UPDATE payments SET status='failed', note=?, updated=? WHERE id=? AND status='pending'").bind(String(cb.ResultDesc || 'Cancelled'), now(), cb.CheckoutRequestID).run();
      }
      return json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }

    if (path === 'mock/complete' && env.MPESA_MOCK === '1') { const id = url.searchParams.get('id'); return json({ p: await markPaid(env, id, 'MOCK' + Math.floor(Math.random() * 1e6)) }); }

    if (path === 'ai/write' && request.method === 'POST') {
      if (!env.AI) return json({ ok: false, error: 'AI is not connected' }, 503);
      const { device, prompt } = await body(request);
      if (!okDevice(device) || typeof prompt !== 'string' || prompt.length < 5 || prompt.length > 4000) return json({ error: 'bad request' }, 400);
      const a = await allowance(env, request, device, 'writer'); if (a.freeLeft + a.paidLeft <= 0) return json({ ok: false, needPay: true });
      const text = await ai(env, WRITER_SYS, [{ role: 'user', content: prompt }], 1100);
      if (!text) return json({ ok: false, error: 'empty' }, 502);
      await consume(env, request, device, 'writer');
      return json({ ok: true, text, credits: await creditsFor(env, request, device) });
    }

    if (path === 'ai/chat' && request.method === 'POST') {
      if (!env.AI) return json({ ok: false, error: 'AI is not connected' }, 503);
      const { device, messages } = await body(request);
      if (!okDevice(device) || !Array.isArray(messages)) return json({ error: 'bad request' }, 400);
      const ok = await consume(env, request, device, 'chat'); if (!ok) return json({ ok: false, limit: true });
      const m = messages.slice(-8).filter(x => x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string').map(x => ({ role: x.role, content: x.content.slice(0, 1200) }));
      const text = await ai(env, CHAT_SYS, m, 300);
      return json({ ok: true, text });
    }

    return json({ error: 'not found' }, 404);
  } catch (e) {
    return json({ ok: false, error: String(e && e.message || e) }, 500);
  }
}
