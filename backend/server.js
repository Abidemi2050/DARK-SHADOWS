const http = require('node:http');

const PORT = process.env.PORT || 10000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const allowedOrigins = new Set([
  'https://abidemi2050.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
]);
const hits = new Map();
function send(res, status, data, origin) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': origin || 'https://abidemi2050.github.io',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS, GET',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 20000) { reject(new Error('Request too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (req.method === 'OPTIONS') {
    if (origin && !allowedOrigins.has(origin)) return send(res, 403, {error:'Origin not allowed'}, origin);
    return send(res, 204, {}, origin || 'https://abidemi2050.github.io');
  }
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, {ok:true, service:'DARK SHADOWS AI'}, origin);
  if (req.method !== 'POST' || req.url !== '/api/chat') return send(res, 404, {error:'Not found'}, origin);
  if (origin && !allowedOrigins.has(origin)) return send(res, 403, {error:'Origin not allowed'}, origin);
  const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 8) return send(res, 429, {error:'Too many messages. Wait a minute and try again.'}, origin);
  recent.push(now); hits.set(ip, recent);
  if (!API_KEY) return send(res, 503, {error:'AI is not configured yet. Add GEMINI_API_KEY in Render environment settings.'}, origin);
  try {
    const body = await readBody(req);
    const agentName = String(body.agentName || 'Assistant').slice(0, 60);
    const agentRole = String(body.agentRole || 'Helpful assistant').slice(0, 700);
    const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
    if (!messages.length) return send(res, 400, {error:'Write a message first.'}, origin);
    const contents = messages.map(m => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{text: String(m.text || '').slice(0, 4000)}]
    })).filter(m => m.parts[0].text.trim());
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(MODEL) + ':generateContent', {
      method: 'POST',
      headers: {'Content-Type':'application/json', 'x-goog-api-key':API_KEY},
      body: JSON.stringify({
        system_instruction: {parts:[{text:'You are '+agentName+', an AI agent inside DARK SHADOWS. Your role and purpose: '+agentRole+'. Be helpful, clear, and honest. Follow the user\'s request when safe and lawful. Do not claim to perform actions you cannot perform.'}]},
        contents,
        generationConfig: {temperature:0.7, maxOutputTokens:900}
      })
    });
    const result = await response.json();
    if (!response.ok) {
      const message = result?.error?.message || 'Gemini request failed.';
      return send(res, response.status === 429 ? 429 : 502, {error:message}, origin);
    }
    const reply = result?.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim();
    if (!reply) return send(res, 502, {error:'The AI returned an empty response. Try again.'}, origin);
    return send(res, 200, {reply, model:MODEL}, origin);
  } catch (err) {
    return send(res, 400, {error:err.message || 'Request failed.'}, origin);
  }
});
server.listen(PORT, '0.0.0.0', () => console.log('DARK SHADOWS AI API listening on '+PORT));
