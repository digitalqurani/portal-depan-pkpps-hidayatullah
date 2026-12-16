// ENVIRONMENT-AWARE PORTAL PROXY
const IS_PRODUCTION = process.env.VERCEL_ENV === 'production';
const GAS_WEB_APP_URL = IS_PRODUCTION
  ? process.env.GAS_WEB_APP_URL
  : process.env.GAS_TEST_WEB_APP_URL;

const ENV_LABEL = IS_PRODUCTION ? 'PRODUCTION' : 'LOCALHOST-TEST';

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Portal-Environment', ENV_LABEL);

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({
      ok: false,
      error: 'Method not allowed'
    });
  }

  if (!GAS_WEB_APP_URL ||
      !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(GAS_WEB_APP_URL)) {
    return res.status(503).json({
      ok: false,
      error: IS_PRODUCTION
        ? 'PRODUCTION BELUM TERHUBUNG: periksa GAS_WEB_APP_URL pada Environment Production Vercel.'
        : 'LOCALHOST BELUM TERHUBUNG: periksa GAS_TEST_WEB_APP_URL pada Environment Development/Preview.'
    });
  }

  const started = Date.now();

  try {
    const payload = typeof req.body === 'string'
      ? JSON.parse(req.body)
      : (req.body || {});

    if (!payload.action || !Array.isArray(payload.args)) {
      return res.status(400).json({
        ok: false,
        error: 'Format permintaan tidak valid.'
      });
    }

    const upstream = await fetch(GAS_WEB_APP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload),
      redirect: 'follow'
    });

    const raw = await upstream.text();
    let data;

    try {
      data = JSON.parse(raw);
    } catch (_) {
      throw new Error('Respons Apps Script bukan JSON.');
    }

    res.setHeader(
      'Server-Timing',
      `gas-${ENV_LABEL.toLowerCase()};dur=${Date.now() - started}`
    );
    res.setHeader(
      'X-Portal-Proxy-Duration-Ms',
      String(Date.now() - started)
    );

    return res.status(upstream.ok ? 200 : upstream.status).json(data);

  } catch (err) {
    res.setHeader(
      'X-Portal-Proxy-Duration-Ms',
      String(Date.now() - started)
    );

    return res.status(502).json({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
};

module.exports.config = {
  api: {
    bodyParser: {
      sizeLimit: '3mb'
    }
  }
};
