/* POST /api/login  { password }
 * Checks the password against the scrypt hash in admin-auth.json and, when it
 * matches, sets a signed session cookie. The GitHub token is never involved
 * in this call and never reaches the browser. */

const A = require('../lib/admin');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const key = 'login:' + A.clientKey(req);
  if (A.tooMany(key)) {
    res.status(429).json({ error: 'too_many' });
    return;
  }

  const body = await A.readBody(req);
  const password = body && typeof body.password === 'string' ? body.password : '';

  if (!password || password.length > 200) {
    A.noteFailure(key);
    res.status(401).json({ error: 'bad_password' });
    return;
  }

  let auth;
  try {
    auth = (await A.readAuth()).auth;
  } catch (err) {
    res.status(503).json({ error: 'auth_unavailable' });
    return;
  }

  if (!A.checkPassword(password, auth)) {
    A.noteFailure(key);
    res.status(401).json({ error: 'bad_password' });
    return;
  }

  A.clearFailures(key);
  res.setHeader('Set-Cookie', A.sessionCookie());
  res.status(200).json({ ok: true });
};
