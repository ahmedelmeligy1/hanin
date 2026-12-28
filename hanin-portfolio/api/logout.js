/* POST /api/logout - forget the session cookie on this browser. */

const A = require('../lib/admin');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  res.setHeader('Set-Cookie', A.expiredCookie());
  res.status(200).json({ ok: true });
};
