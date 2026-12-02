// Vercel Serverless Function: browser -> same-origin Vercel -> Google Apps Script.
// Set GAS_WEB_APP_URL in Vercel Environment Variables to the deployed /exec URL.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const gasUrl = process.env.GAS_WEB_APP_URL;
  if (!gasUrl || !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec(?:\?.*)?$/.test(gasUrl)) {
    return res.status(500).json({ ok: false, error: 'Environment Variable GAS_WEB_APP_URL belum diisi dengan URL Web App Apps Script /exec yang benar.' });
  }

  const body = req.body;
  if (!body || typeof body.action !== 'string' || !Array.isArray(body.args)) {
    return res.status(400).json({ ok: false, error: 'Format permintaan API tidak valid.' });
  }

  // Explicit allowlist. Do not expose arbitrary Apps Script functions.
  const allowed = new Set([
    'aiqGetData', 'aiqExtractText', 'aiqGenerate', 'aiqSave',
    'aiqUpdate', 'aiqLoad', 'aiqMarkReviewed'
  ]);
  if (!allowed.has(body.action)) {
    return res.status(403).json({ ok: false, error: 'Aksi tidak diizinkan: ' + body.action });
  }

  try {
    const upstream = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: body.action, args: body.args }),
      redirect: 'follow'
    });
    const raw = await upstream.text();
    let result;
    try { result = JSON.parse(raw); }
    catch (_) { throw new Error('Apps Script tidak mengembalikan JSON. Pastikan deployment Web App aktif dan aksesnya sesuai.'); }
    return res.status(200).json(result);
  } catch (err) {
    return res.status(502).json({ ok: false, error: 'Koneksi ke Apps Script gagal: ' + (err.message || String(err)) });
  }
}
