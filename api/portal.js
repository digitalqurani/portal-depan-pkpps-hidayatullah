// LOCALHOST TEST PROXY — deliberately does not read GAS_WEB_APP_URL.
const GAS_TEST_WEB_APP_URL = process.env.GAS_TEST_WEB_APP_URL;
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Portal-Environment', 'LOCALHOST-TEST');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  if (!GAS_TEST_WEB_APP_URL ||
      !/^https:\/\/script\.google\.com\/macros\/s\//.test(GAS_TEST_WEB_APP_URL)) {
    return res.status(503).json({
      ok: false,
      error: 'LOCALHOST BELUM TERHUBUNG: isi GAS_TEST_WEB_APP_URL dengan URL Web App Apps Script KHUSUS PENGUJIAN. Proxy ini tidak membaca GAS_WEB_APP_URL produksi.'
    });
  }
  const started = Date.now();
  try {
    const payload = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    if (!payload.action || !Array.isArray(payload.args)) {
      return res.status(400).json({ ok: false, error: 'Format permintaan tidak valid.' });
    }
    const upstream = await fetch(GAS_TEST_WEB_APP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    });
    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); }
    catch (_) { throw new Error('Respons Apps Script pengujian bukan JSON.'); }
    res.setHeader('Server-Timing', `gas-test;dur=${Date.now()-started}`);
    res.setHeader('X-Portal-Proxy-Duration-Ms', String(Date.now()-started));
    return res.status(upstream.ok ? 200 : upstream.status).json(data);
  } catch (err) {
    res.setHeader('X-Portal-Proxy-Duration-Ms', String(Date.now()-started));
    return res.status(502).json({ ok: false, error: err && err.message ? err.message : String(err) });
  }
};
module.exports.config = { api: { bodyParser: { sizeLimit: '3mb' } } };
