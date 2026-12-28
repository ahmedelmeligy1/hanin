/* Small relay for GitHub's device-login endpoints.
 *
 * GitHub's login pages (github.com/login/device/code and
 * /login/oauth/access_token) do not send CORS headers, so a browser on this
 * site cannot call them directly. This function makes the two fixed calls for
 * it and returns the answer. It talks to nothing else, takes no free-form URL,
 * and holds no secret: an OAuth app's client id is public, and device login
 * needs no client secret.
 *
 * Used by /admin.html. */

const CLIENT_ID = 'Ov23lil17u6aDzqBUaYl';

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = null; }
  }
  if (!body || typeof body !== 'object') {
    res.status(400).json({ error: 'bad_request' });
    return;
  }

  let url, params;
  if (body.action === 'start') {
    url = 'https://github.com/login/device/code';
    params = { client_id: CLIENT_ID, scope: 'public_repo' };
  } else if (body.action === 'poll') {
    if (!body.device_code || typeof body.device_code !== 'string') {
      res.status(400).json({ error: 'missing_device_code' });
      return;
    }
    url = 'https://github.com/login/oauth/access_token';
    params = {
      client_id: CLIENT_ID,
      device_code: body.device_code,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
    };
  } else {
    res.status(400).json({ error: 'unknown_action' });
    return;
  }

  try {
    const upstream = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json'
      },
      body: new URLSearchParams(params)
    });
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', 'application/json');
    res.send(text);
  } catch (err) {
    res.status(502).json({ error: 'upstream_unreachable' });
  }
};
