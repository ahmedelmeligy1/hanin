/* GET /api/session -> { signedIn: true|false }
 * The dashboard asks this when it opens, so a browser that signed in before
 * goes straight to the editor. */

const A = require('../lib/admin');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  let ok = false;
  try {
    ok = A.signedIn(req);
  } catch (err) {
    ok = false;
  }
  res.status(200).json({ signedIn: ok });
};
