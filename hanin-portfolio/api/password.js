/* POST /api/password  { current, next }
 * Changes the dashboard password. The new password is stored only as a scrypt
 * hash in admin-auth.json, so it can be changed from the dashboard without
 * anyone touching Vercel settings. */

const A = require('../lib/admin');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  if (!A.signedIn(req)) {
    res.status(401).json({ error: 'not_signed_in' });
    return;
  }

  const key = 'password:' + A.clientKey(req);
  if (A.tooMany(key)) {
    res.status(429).json({ error: 'too_many' });
    return;
  }

  const body = await A.readBody(req);
  const current = body && typeof body.current === 'string' ? body.current : '';
  const next = body && typeof body.next === 'string' ? body.next : '';

  if (next.length < 10 || next.length > 200) {
    res.status(400).json({ error: 'weak_password' });
    return;
  }

  let file;
  try {
    file = await A.readAuth();
  } catch (err) {
    res.status(503).json({ error: 'auth_unavailable' });
    return;
  }

  if (!A.checkPassword(current, file.auth)) {
    A.noteFailure(key);
    res.status(401).json({ error: 'bad_password' });
    return;
  }

  const record = A.newAuthRecord(next);
  try {
    await A.writeRepoFile(
      A.AUTH_PATH,
      JSON.stringify(record, null, 2) + '\n',
      'Dashboard: change the admin password',
      file.sha
    );
  } catch (err) {
    res.status(502).json({ error: 'publish_failed' });
    return;
  }

  A.clearFailures(key);
  res.status(200).json({ ok: true });
};
