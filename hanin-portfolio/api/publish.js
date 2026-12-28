/* POST /api/publish
 *   { images: [{ name, data }] }            add or replace case photos
 *   { html: "...", deletes: ["x.jpg"] }     write the page and drop photos
 *
 * Only a signed-in browser gets here. The commit itself is made with the
 * GITHUB_TOKEN environment variable on the server. */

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

  const body = await A.readBody(req);
  if (!body || typeof body !== 'object') {
    res.status(400).json({ error: 'bad_request' });
    return;
  }

  const entries = [];
  const bits = [];

  const images = Array.isArray(body.images) ? body.images : [];
  if (images.length > A.MAX_IMAGES) {
    res.status(413).json({ error: 'too_big' });
    return;
  }
  let imageChars = 0;
  for (const image of images) {
    if (!image || !A.isImageName(image.name)) {
      res.status(400).json({ error: 'bad_image_name' });
      return;
    }
    const data = typeof image.data === 'string' ? image.data : '';
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
      res.status(400).json({ error: 'bad_image_data' });
      return;
    }
    imageChars += data.length;
    entries.push({ path: A.DIR + '/images/' + image.name, base64: data });
  }
  if (imageChars > A.MAX_IMAGE_CHARS) {
    res.status(413).json({ error: 'too_big' });
    return;
  }
  if (entries.length) bits.push('add ' + entries.length + (entries.length === 1 ? ' case photo' : ' case photos'));

  const deletes = Array.isArray(body.deletes) ? body.deletes : [];
  if (deletes.length > 200) {
    res.status(400).json({ error: 'bad_request' });
    return;
  }
  for (const name of deletes) {
    if (!A.isImageName(name)) {
      res.status(400).json({ error: 'bad_image_name' });
      return;
    }
    entries.push({ path: A.DIR + '/images/' + name, delete: true });
  }
  if (deletes.length) bits.push('remove ' + deletes.length + (deletes.length === 1 ? ' photo' : ' photos'));

  if (body.html != null) {
    if (typeof body.html !== 'string' || body.html.length > A.MAX_HTML) {
      res.status(413).json({ error: 'too_big' });
      return;
    }
    if (body.html.indexOf('cases:start') < 0 || body.html.indexOf('<!doctype html') < 0) {
      res.status(400).json({ error: 'bad_html' });
      return;
    }
    entries.push({ path: A.DIR + '/index.html', base64: Buffer.from(body.html, 'utf8').toString('base64') });
    bits.push('update the site text');
  }

  if (!entries.length) {
    res.status(400).json({ error: 'nothing_to_publish' });
    return;
  }

  const message = 'Dashboard: ' + bits.join(', ');

  try {
    const sha = await A.commitFiles(entries, message);
    res.status(200).json({ ok: true, commit: sha, short: sha.slice(0, 7) });
  } catch (err) {
    res.status(502).json({ error: 'publish_failed', detail: String(err.message || err).slice(0, 200) });
  }
};
