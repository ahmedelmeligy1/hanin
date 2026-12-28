/* Server-side helpers for the site admin.
 *
 * The GitHub token lives only in this project's environment variables
 * (GITHUB_TOKEN) and the cookie signing key only in SESSION_SECRET. Neither
 * is ever written into the repository or sent to the browser: this file and
 * the /api functions are the only place a token exists.
 *
 * The password itself is not stored anywhere in clear text - only a scrypt
 * hash of it, in admin-auth.json, which the dashboard can change. */

const crypto = require('crypto');

const OWNER = 'ahmedelmeligy1';
const REPO = 'hanin';
const BRANCH = 'main';
const DIR = 'hanin-portfolio';
const AUTH_PATH = DIR + '/admin-auth.json';

const COOKIE = 'hanin_admin';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

const IMAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.(jpg|jpeg|png|webp)$/;
const MAX_IMAGES = 12;
const MAX_IMAGE_CHARS = 3500000;   /* base64 characters in one request */
const MAX_HTML = 400000;

function token() {
  const t = process.env.GITHUB_TOKEN;
  if (!t) throw new Error('GITHUB_TOKEN is not set');
  return t;
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error('SESSION_SECRET is not set');
  return s;
}

async function gh(path, options) {
  const opts = options || {};
  const res = await fetch('https://api.github.com' + path, {
    method: opts.method || 'GET',
    headers: {
      Authorization: 'token ' + token(),
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'hanin-admin',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    body: opts.body
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok) {
    const err = new Error((data && data.message) || ('GitHub returned ' + res.status));
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ---------- reading and writing files in the repo ---------- */

async function readRepoFile(path) {
  const data = await gh('/repos/' + OWNER + '/' + REPO + '/contents/' + path + '?ref=' + BRANCH);
  return { text: Buffer.from(data.content || '', 'base64').toString('utf8'), sha: data.sha };
}

async function writeRepoFile(path, text, message, sha) {
  const body = {
    message: message,
    content: Buffer.from(text, 'utf8').toString('base64'),
    branch: BRANCH
  };
  if (sha) body.sha = sha;
  return gh('/repos/' + OWNER + '/' + REPO + '/contents/' + path, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
}

/* One commit for a whole set of changes: new or replaced files, and deletions.
   entries: [{ path, base64 }] or [{ path, delete: true }] */
async function commitFiles(entries, message) {
  const repoPath = '/repos/' + OWNER + '/' + REPO;
  const ref = await gh(repoPath + '/git/ref/heads/' + BRANCH);
  const head = ref.object.sha;
  const commit = await gh(repoPath + '/git/commits/' + head);

  const tree = [];
  for (const entry of entries) {
    if (entry.delete) {
      tree.push({ path: entry.path, mode: '100644', type: 'blob', sha: null });
      continue;
    }
    const blob = await gh(repoPath + '/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: entry.base64, encoding: 'base64' })
    });
    tree.push({ path: entry.path, mode: '100644', type: 'blob', sha: blob.sha });
  }

  const newTree = await gh(repoPath + '/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: commit.tree.sha, tree: tree })
  });
  const made = await gh(repoPath + '/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message: message, tree: newTree.sha, parents: [head] })
  });
  await gh(repoPath + '/git/refs/heads/' + BRANCH, {
    method: 'PATCH',
    body: JSON.stringify({ sha: made.sha })
  });
  return made.sha;
}

/* ---------- the password ---------- */

async function readAuth() {
  const file = await readRepoFile(AUTH_PATH);
  return { auth: JSON.parse(file.text), sha: file.sha };
}

function hashPassword(password, auth) {
  return crypto.scryptSync(
    String(password),
    Buffer.from(auth.salt, 'hex'),
    32,
    { N: auth.N, r: auth.r, p: auth.p, maxmem: 256 * 1024 * 1024 }
  ).toString('hex');
}

function checkPassword(password, auth) {
  const got = Buffer.from(hashPassword(password, auth), 'hex');
  const want = Buffer.from(String(auth.hash), 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

function newAuthRecord(password) {
  const N = 32768, r = 8, p = 1;
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 32, { N: N, r: r, p: p, maxmem: 256 * 1024 * 1024 });
  return {
    v: 1,
    algo: 'scrypt',
    N: N, r: r, p: p,
    salt: salt.toString('hex'),
    hash: hash.toString('hex'),
    updated: new Date().toISOString().slice(0, 10)
  };
}

/* ---------- the signed session cookie ---------- */

function sign(exp) {
  const payload = String(exp);
  const mac = crypto.createHmac('sha256', secret()).update(payload).digest('hex');
  return payload + '.' + mac;
}

function sessionCookie() {
  const exp = Date.now() + SESSION_MS;
  return COOKIE + '=' + sign(exp) +
    '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + Math.floor(SESSION_MS / 1000);
}

function expiredCookie() {
  return COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
}

function cookies(req) {
  const raw = (req.headers && req.headers.cookie) || '';
  const out = {};
  raw.split(';').forEach(function (part) {
    const i = part.indexOf('=');
    if (i < 0) return;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}

function signedIn(req) {
  const raw = cookies(req)[COOKIE];
  if (!raw) return false;
  const i = raw.lastIndexOf('.');
  if (i < 1) return false;
  const payload = raw.slice(0, i);
  const mac = raw.slice(i + 1);
  const exp = Number(payload);
  if (!isFinite(exp) || exp < Date.now()) return false;
  const want = crypto.createHmac('sha256', secret()).update(payload).digest('hex');
  const a = Buffer.from(mac);
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------- request helpers ---------- */

async function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (e) { return null; }
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  try { return JSON.parse(text); } catch (e) { return null; }
}

function clientKey(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '');
  return (fwd.split(',')[0] || '').trim() || 'unknown';
}

/* A small guard against guessing: 8 wrong passwords per address per 15 min.
   It lives in the warm function instance, which is enough to make guessing
   useless next to scrypt's own cost. */
const failures = new Map();
const LIMIT = 8;
const WINDOW_MS = 15 * 60 * 1000;

function tooMany(key) {
  const row = failures.get(key);
  if (!row) return false;
  if (Date.now() - row.first > WINDOW_MS) { failures.delete(key); return false; }
  return row.count >= LIMIT;
}

function noteFailure(key) {
  const row = failures.get(key);
  if (!row || Date.now() - row.first > WINDOW_MS) failures.set(key, { first: Date.now(), count: 1 });
  else row.count += 1;
}

function clearFailures(key) {
  failures.delete(key);
}

function isImageName(name) {
  return typeof name === 'string' && IMAGE_NAME.test(name) && name.indexOf('..') < 0;
}

module.exports = {
  OWNER, REPO, BRANCH, DIR, AUTH_PATH,
  IMAGE_NAME, MAX_IMAGES, MAX_IMAGE_CHARS, MAX_HTML,
  gh, readRepoFile, writeRepoFile, commitFiles,
  readAuth, checkPassword, hashPassword, newAuthRecord,
  sessionCookie, expiredCookie, signedIn,
  readBody, clientKey, tooMany, noteFailure, clearFailures, isImageName
};
