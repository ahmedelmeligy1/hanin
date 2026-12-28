/* Dr. Hanin Elmligy - site admin
   ------------------------------
   Reads index.html, lets you change the bio, education, experience and the
   clinical case photos, then commits the result (plus any new photos) straight
   to the GitHub repo. Vercel rebuilds the site from that commit by itself.

   Nothing secret lives in this file: writing needs a GitHub token, and the
   token only ever exists in this browser's localStorage. */

(function () {
  'use strict';

  /* ---------- where the site lives ---------- */
  var OWNER = 'ahmedelmeligy1';
  var REPO = 'hanin';
  var BRANCH = 'main';
  var DIR = 'hanin-portfolio';          /* the site folder inside the repo */

  var TOKEN_KEY = 'hanin_admin_token';
  var DRAFT_KEY = 'hanin_admin_draft';

  /* photos are resized down to this before they are committed */
  var MAX_W = 1000, MAX_H = 1400, QUALITY = 0.8;

  var state = {
    token: '',
    login: '',
    html: '',
    baseline: '',
    bio: [],
    edu: [],
    exp: [],
    cases: [],        /* what is on the site now: {file, label, small} */
    pending: [],      /* new photos not published yet */
    removed: []       /* image files to delete on publish */
  };

  /* ---------- tiny helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function pad2(n) { return ('0' + n).slice(-2); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  /* base64 of a UTF-8 string, for the GitHub blob API */
  function b64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '', CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    }
    return btoa(bin);
  }

  /* ---------- GitHub ---------- */
  function token() { return state.token || localStorage.getItem(TOKEN_KEY) || ''; }
  function setToken(t) {
    state.token = t || '';
    if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
  }

  function api(method, path, body) {
    return fetch('https://api.github.com' + path, {
      method: method,
      headers: {
        'Authorization': 'token ' + token(),
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (!r.ok) {
          throw new Error((data && data.message) ? data.message : ('GitHub said ' + r.status));
        }
        return data;
      });
    });
  }

  /* the small relay on this site that lets the browser talk to GitHub's
     device-login endpoints (they do not allow cross-site calls) */
  function relay(payload) {
    return fetch('api/gh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.text().then(function (txt) {
        var data = null;
        try { data = JSON.parse(txt); } catch (e) { data = null; }
        if (!data) throw new Error('the sign-in helper is not available');
        return data;
      });
    });
  }

  function verify() {
    return api('GET', '/user').then(function (user) {
      return api('GET', '/repos/' + OWNER + '/' + REPO).then(function (repo) {
        if (!repo.permissions || !repo.permissions.push) {
          throw new Error(user.login + ' cannot edit ' + OWNER + '/' + REPO);
        }
        state.login = user.login;
        return user.login;
      });
    });
  }

  /* ---------- reading the page we already have ---------- */
  function loadContent() {
    return fetch('index.html?ts=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('could not read index.html (' + r.status + ')');
      return r.text();
    }).then(function (html) {
      state.html = html;
      var doc = new DOMParser().parseFromString(html, 'text/html');

      state.bio = [].map.call(doc.querySelectorAll('.about-p p'), function (p) {
        return p.textContent.trim();
      });

      var cols = doc.querySelectorAll('.edu-card .edu-col');
      state.edu = readEdu(cols[0]);
      state.exp = readExp(cols[1]);
      state.cases = readCases(doc);
      /* the page as this editor would write it back, so "changed?" ignores
         harmless differences such as &ndash; versus the dash itself */
      state.baseline = buildHtml();
    });
  }

  function readEdu(col) {
    var out = [], cur = null;
    if (!col) return out;
    [].forEach.call(col.children, function (el) {
      if (el.classList.contains('edu-line')) {
        cur = { title: el.textContent.trim(), subs: [] };
        out.push(cur);
      } else if (el.classList.contains('edu-sub') && cur) {
        cur.subs.push(el.textContent.trim());
      }
    });
    return out;
  }

  function readExp(col) {
    var out = [], cur = null;
    if (!col) return out;
    [].forEach.call(col.children, function (el) {
      if (el.classList.contains('edu-line')) {
        cur = { title: el.textContent.trim(), sub: '', bullets: [] };
        out.push(cur);
      } else if (el.classList.contains('edu-sub') && cur) {
        if (!cur.sub) cur.sub = el.textContent.trim();
        else cur.bullets.push(el.textContent.trim());
      } else if (el.classList.contains('edu-li') && cur) {
        var s = el.querySelector('span');
        cur.bullets.push((s || el).textContent.trim());
      }
    });
    return out;
  }

  function readCases(doc) {
    var out = [];
    function take(sel, small) {
      [].forEach.call(doc.querySelectorAll(sel), function (btn) {
        var img = btn.querySelector('img');
        if (!img) return;
        var src = img.getAttribute('src') || '';
        out.push({
          file: src.split('/').pop(),
          label: img.getAttribute('alt') || btn.getAttribute('aria-label') || '',
          small: small
        });
      });
    }
    take('.grid .case', false);
    take('.grid-more .case', true);
    return out;
  }

  /* ---------- writing the page back ---------- */
  function region(html, name, lines, indent) {
    var re = new RegExp('<!-- ' + name + ':start -->[\\s\\S]*?<!-- ' + name + ':end -->');
    return html.replace(re, function () {
      return '<!-- ' + name + ':start -->\n' + lines.join('\n') + '\n' + indent + '<!-- ' + name + ':end -->';
    });
  }

  function caseLines(small, list) {
    return (list || state.cases).filter(function (c) { return !!c.small === small; }).map(function (c) {
      var label = c.label || 'Clinical case';
      var attr = ' aria-label="Open ' + esc(label) + '"';
      return '      <button class="case" type="button"' + (small ? '' : ' data-st="zoom"') + attr +
        '><img src="images/' + esc(c.file) + '" alt="' + esc(label) + '" loading="lazy"></button>';
    });
  }

  function eduLines() {
    var out = [];
    state.edu.forEach(function (e) {
      out.push('        <div class="edu-line" data-st="left">' + esc(e.title) + '</div>');
      (e.subs || []).forEach(function (s) {
        if (String(s).trim()) out.push('        <div class="edu-sub" data-st="left">' + esc(s) + '</div>');
      });
    });
    return out;
  }

  function expLines() {
    var out = [];
    state.exp.forEach(function (e) {
      out.push('        <div class="edu-line" data-st="right">' + esc(e.title) + '</div>');
      if (String(e.sub || '').trim()) {
        out.push('        <div class="edu-sub" data-st="right">' + esc(e.sub) + '</div>');
      }
      (e.bullets || []).forEach(function (b) {
        if (String(b).trim()) {
          out.push('        <div class="edu-li" data-st="right"><i></i><span>' + esc(b) + '</span></div>');
        }
      });
    });
    return out;
  }

  function buildHtml(list) {
    var h = state.html;
    h = region(h, 'bio', state.bio.map(function (p) {
      return '          <p>' + esc(p) + '</p>';
    }), '          ');
    h = region(h, 'edu', eduLines(), '        ');
    h = region(h, 'exp', expLines(), '        ');
    h = region(h, 'cases', caseLines(false, list), '      ');
    h = region(h, 'more', caseLines(true, list), '      ');
    return h;
  }

  /* ---------- the editor ---------- */
  function renderCases() {
    var main = $('#casesMain'), more = $('#casesMore');
    main.innerHTML = ''; more.innerHTML = '';

    state.cases.forEach(function (c) {
      (c.small ? more : main).appendChild(thumb(c.file, c.label, c.small, 'images/' + c.file, false, {
        onLabel: function (v) { c.label = v; touch(); },
        onRemove: function () {
          var i = state.cases.indexOf(c);
          if (i > -1) state.cases.splice(i, 1);
          if (state.removed.indexOf(c.file) < 0) state.removed.push(c.file);
          renderCases(); touch();
        }
      }));
    });

    state.pending.forEach(function (p) {
      (p.small ? more : main).appendChild(thumb(p.file, p.label, p.small, p.dataUrl, true, {
        onLabel: function (v) { p.label = v; touch(); },
        onRemove: function () {
          var i = state.pending.indexOf(p);
          if (i > -1) state.pending.splice(i, 1);
          renderCases(); touch();
        }
      }));
    });

    $('#casesCount').textContent = '(' + (state.cases.length + state.pending.length) + ')';
  }

  function thumb(file, label, small, src, isNew, handlers) {
    var box = document.createElement('div');
    box.className = 'ad-thumb' + (isNew ? ' is-pending' : '');

    var img = document.createElement('img');
    img.src = src;
    img.alt = label || file;
    img.loading = 'lazy';
    box.appendChild(img);

    if (isNew) {
      var badge = document.createElement('span');
      badge.className = 'ad-new';
      badge.textContent = 'New';
      box.appendChild(badge);
    }

    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'ad-x';
    x.title = 'Remove this photo';
    x.setAttribute('aria-label', 'Remove this photo');
    x.innerHTML = '&times;';
    x.addEventListener('click', function () {
      armConfirm(x, handlers.onRemove);
    });
    box.appendChild(x);

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'ad-lab';
    input.value = label || '';
    input.title = 'Description used for the image (alt text)';
    input.addEventListener('input', function () { handlers.onLabel(input.value); });
    box.appendChild(input);

    return box;
  }

  function renderBio() {
    var box = $('#bioList');
    box.innerHTML = '';
    state.bio.forEach(function (text, i) {
      var item = document.createElement('div');
      item.className = 'ad-item';

      var top = document.createElement('div');
      top.className = 'ad-item-top';
      top.innerHTML = '<span>Paragraph ' + (i + 1) + '</span>';
      top.appendChild(miniButtons(i, state.bio.length, function (d) { move(state.bio, i, d); renderBio(); touch(); },
        function () { state.bio.splice(i, 1); renderBio(); touch(); }));
      item.appendChild(top);

      var ta = document.createElement('textarea');
      ta.value = text;
      ta.rows = 3;
      ta.addEventListener('input', function () { state.bio[i] = ta.value; touch(); });
      item.appendChild(ta);

      box.appendChild(item);
    });
  }

  function renderEdu() {
    var box = $('#eduList');
    box.innerHTML = '';
    state.edu.forEach(function (e, i) {
      var item = document.createElement('div');
      item.className = 'ad-item';

      var top = document.createElement('div');
      top.className = 'ad-item-top';
      top.innerHTML = '<span>Entry ' + (i + 1) + '</span>';
      top.appendChild(miniButtons(i, state.edu.length, function (d) { move(state.edu, i, d); renderEdu(); touch(); },
        function () { state.edu.splice(i, 1); renderEdu(); touch(); }));
      item.appendChild(top);

      item.appendChild(field('Title', e.title, function (v) { e.title = v; touch(); }, 'Bachelor of Dentistry (2025)'));
      item.appendChild(field('Line under it', (e.subs || []).join('\n'), function (v) {
        e.subs = v.split('\n');
        touch();
      }, 'Faculty of Dentistry, Mansoura University, Egypt.', true));

      box.appendChild(item);
    });
  }

  function renderExp() {
    var box = $('#expList');
    box.innerHTML = '';
    state.exp.forEach(function (e, i) {
      var item = document.createElement('div');
      item.className = 'ad-item';

      var top = document.createElement('div');
      top.className = 'ad-item-top';
      top.innerHTML = '<span>Job ' + (i + 1) + '</span>';
      top.appendChild(miniButtons(i, state.exp.length, function (d) { move(state.exp, i, d); renderExp(); touch(); },
        function () { state.exp.splice(i, 1); renderExp(); touch(); }));
      item.appendChild(top);

      item.appendChild(field('Title', e.title, function (v) { e.title = v; touch(); }, 'General Dentist - Operator'));
      item.appendChild(field('Under it', e.sub, function (v) { e.sub = v; touch(); }, 'Private Dental Clinic | 4 Years'));
      item.appendChild(field('Points (one per line)', (e.bullets || []).join('\n'), function (v) {
        e.bullets = v.split('\n');
        touch();
      }, 'Performing various dental procedures.', true));

      box.appendChild(item);
    });
  }

  function field(label, value, onChange, placeholder, multiline) {
    var wrap = document.createElement('div');
    var lab = document.createElement('label');
    lab.textContent = label;
    wrap.appendChild(lab);

    var el = document.createElement(multiline ? 'textarea' : 'input');
    if (!multiline) el.type = 'text';
    el.value = value || '';
    if (placeholder) el.placeholder = placeholder;
    if (multiline) el.rows = 4;
    el.addEventListener('input', function () { onChange(el.value); });
    wrap.appendChild(el);
    return wrap;
  }

  function miniButtons(i, total, onMove, onRemove) {
    var wrap = document.createElement('div');
    wrap.className = 'ad-mini';

    var up = document.createElement('button');
    up.type = 'button'; up.innerHTML = '&uarr;'; up.title = 'Move up';
    up.disabled = i === 0;
    up.addEventListener('click', function () { onMove(-1); });
    wrap.appendChild(up);

    var down = document.createElement('button');
    down.type = 'button'; down.innerHTML = '&darr;'; down.title = 'Move down';
    down.disabled = i === total - 1;
    down.addEventListener('click', function () { onMove(1); });
    wrap.appendChild(down);

    var del = document.createElement('button');
    del.type = 'button'; del.innerHTML = '&times;'; del.title = 'Delete';
    del.addEventListener('click', function () {
      armConfirm(del, onRemove);
    });
    wrap.appendChild(del);

    return wrap;
  }

  /* two taps instead of a native confirm() box: works the same on a phone,
     and no dialog can swallow the tap */
  function armConfirm(btn, run) {
    if (btn.dataset.armed === '1') {
      delete btn.dataset.armed;
      run();
      return;
    }
    var label = btn.innerHTML, title = btn.title;
    btn.dataset.armed = '1';
    btn.classList.add('armed');
    btn.innerHTML = 'Sure?';
    btn.title = 'Press again to confirm';
    setTimeout(function () {
      if (btn.dataset.armed === '1') {
        delete btn.dataset.armed;
        btn.classList.remove('armed');
        btn.innerHTML = label;
        btn.title = title;
      }
    }, 4000);
  }

  function move(arr, i, d) {
    var j = i + d;
    if (j < 0 || j >= arr.length) return;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }

  function renderAll() {
    renderCases();
    renderBio();
    renderEdu();
    renderExp();
    updateBar();
  }

  /* ---------- the publish bar ---------- */
  var touchTimer = null;
  function touch() {
    clearTimeout(touchTimer);
    touchTimer = setTimeout(function () {
      updateBar();
      saveDraft();
    }, 180);
  }

  function changeSummary() {
    var parts = [];
    if (buildHtml() !== state.baseline) parts.push('text edits');
    if (state.pending.length) parts.push(plural(state.pending.length, 'new photo'));
    if (state.removed.length) parts.push(plural(state.removed.length, 'photo to remove'));
    return parts;
  }

  function updateBar() {
    var parts = changeSummary();
    var msg = $('#barMsg');
    msg.className = 'ad-bar-msg';
    if (!parts.length) {
      msg.textContent = 'No changes yet';
      $('#publishBtn').disabled = true;
    } else {
      msg.textContent = 'Ready to publish: ' + parts.join(', ');
      $('#publishBtn').disabled = false;
    }
  }

  function barMsg(text, kind) {
    var msg = $('#barMsg');
    msg.className = 'ad-bar-msg' + (kind ? ' ' + kind : '');
    msg.innerHTML = text;
  }

  /* ---------- saving to GitHub ---------- */
  function nextNumber() {
    var max = 0;
    state.cases.concat(state.pending).forEach(function (c) {
      var m = /(\d+)/.exec(c.file || '');
      if (m) { var n = parseInt(m[1], 10); if (n > max) max = n; }
    });
    return max + 1;
  }

  function compress(file) {
    return loadBitmap(file).then(function (bmp) {
      var w = bmp.width || bmp.naturalWidth;
      var h = bmp.height || bmp.naturalHeight;
      var s = Math.min(1, MAX_W / w, MAX_H / h);
      var cw = Math.max(1, Math.round(w * s));
      var ch = Math.max(1, Math.round(h * s));

      var canvas = document.createElement('canvas');
      canvas.width = cw; canvas.height = ch;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(bmp, 0, 0, cw, ch);
      if (bmp.close) bmp.close();

      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (!blob) { reject(new Error('could not compress ' + file.name)); return; }
          var fr = new FileReader();
          fr.onload = function () {
            var dataUrl = String(fr.result);
            resolve({ dataUrl: dataUrl, base64: dataUrl.split(',')[1], bytes: blob.size });
          };
          fr.onerror = function () { reject(new Error('could not read ' + file.name)); };
          fr.readAsDataURL(blob);
        }, 'image/jpeg', QUALITY);
      });
    });
  }

  function loadBitmap(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () {
        return createImageBitmap(file);
      });
    }
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('not an image: ' + file.name)); };
      img.src = url;
    });
  }

  function addFiles(fileList, small) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return Promise.resolve();
    var num = nextNumber();
    var chain = Promise.resolve();

    files.forEach(function (f) {
      chain = chain.then(function () {
        if (!/^image\//.test(f.type)) return;
        barMsg('Compressing ' + esc(f.name) + '…');
        return compress(f).then(function (out) {
          state.pending.push({
            file: 'case-' + pad2(num) + '.jpg',
            label: 'Clinical case ' + num,
            small: small,
            dataUrl: out.dataUrl,
            base64: out.base64,
            bytes: out.bytes
          });
          num++;
          renderCases();
          updateBar();
          barMsg(plural(state.pending.length, 'new photo') + ' ready to publish');
        }).catch(function (e) {
          barMsg('Skipped ' + esc(f.name) + ': ' + esc(e.message), 'bad');
        });
      });
    });

    return chain.then(function () { saveDraft(); });
  }

  function commitMessage() {
    var bits = [];
    if (state.pending.length) bits.push('add ' + plural(state.pending.length, 'case photo'));
    if (state.removed.length) bits.push('remove ' + plural(state.removed.length, 'photo'));
    if (buildHtml() !== state.baseline) bits.push('update the site text');
    return 'Dashboard: ' + (bits.join(', ') || 'update');
  }

  /* the photos waiting to go up are part of the page that gets written */
  function mergedCases() {
    return state.cases.concat(state.pending.map(function (p) {
      return { file: p.file, label: p.label, small: p.small };
    }));
  }

  function publish() {
    var btn = $('#publishBtn');
    var cases = mergedCases();
    var html = buildHtml(cases);
    var textChanged = html !== state.baseline;
    if (!textChanged && !state.pending.length && !state.removed.length) return;

    btn.disabled = true;
    barMsg('Publishing…');

    var base = '/repos/' + OWNER + '/' + REPO;

    api('GET', base + '/git/ref/heads/' + BRANCH).then(function (ref) {
      var head = ref.object.sha;
      return api('GET', base + '/git/commits/' + head).then(function (commit) {
        var tree = [];
        var chain = Promise.resolve();

        state.pending.forEach(function (p) {
          chain = chain.then(function () {
            return api('POST', base + '/git/blobs', { content: p.base64, encoding: 'base64' })
              .then(function (blob) {
                tree.push({ path: DIR + '/images/' + p.file, mode: '100644', type: 'blob', sha: blob.sha });
              });
          });
        });

        if (textChanged) {
          chain = chain.then(function () {
            return api('POST', base + '/git/blobs', { content: b64(html), encoding: 'base64' })
              .then(function (blob) {
                tree.push({ path: DIR + '/index.html', mode: '100644', type: 'blob', sha: blob.sha });
              });
          });
        }

        state.removed.forEach(function (file) {
          tree.push({ path: DIR + '/images/' + file, mode: '100644', type: 'blob', sha: null });
        });

        return chain.then(function () {
          return api('POST', base + '/git/trees', { base_tree: commit.tree.sha, tree: tree });
        }).then(function (newTree) {
          return api('POST', base + '/git/commits', {
            message: commitMessage(),
            tree: newTree.sha,
            parents: [head]
          });
        }).then(function (made) {
          return api('PATCH', base + '/git/refs/heads/' + BRANCH, { sha: made.sha }).then(function () {
            return made.sha;
          });
        });
      });
    }).then(function (sha) {
      state.cases = cases;
      state.html = html;
      state.baseline = html;
      state.pending = [];
      state.removed = [];
      localStorage.removeItem(DRAFT_KEY);
      renderAll();
      barMsg('Published (' + sha.slice(0, 7) + '). The live site updates in about a minute — ' +
        '<a href="./?v=' + Date.now() + '" target="_blank" rel="noopener">open it</a>', 'ok');
      btn.disabled = true;
    }).catch(function (e) {
      barMsg('Could not publish: ' + esc(e.message), 'bad');
      btn.disabled = false;
    });
  }

  /* ---------- drafts (so a closed tab does not lose typing) ---------- */
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        bio: state.bio, edu: state.edu, exp: state.exp,
        cases: state.cases, removed: state.removed
      }));
    } catch (e) { /* storage full or blocked: not important */ }
  }

  function restoreDraft() {
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (!d) return false;
      if (d.bio) state.bio = d.bio;
      if (d.edu) state.edu = d.edu;
      if (d.exp) state.exp = d.exp;
      if (d.cases) state.cases = d.cases;
      if (d.removed) state.removed = d.removed;
      return true;
    } catch (e) { return false; }
  }

  /* ---------- sign in ---------- */
  function signIn() {
    var btn = $('#signInBtn');
    btn.disabled = true;
    $('#deviceBox').hidden = false;
    $('#deviceCode').textContent = '…';
    $('#deviceHint').textContent = 'Starting GitHub sign-in…';

    relay({ action: 'start' }).then(function (start) {
      if (!start || !start.user_code) throw new Error('no code from GitHub');

      $('#deviceCode').textContent = start.user_code;
      $('#deviceHint').textContent = 'Waiting for you to approve…';

      var wait = (start.interval || 5) * 1000;
      var until = Date.now() + (start.expires_in || 900) * 1000;

      function poll() {
        if (Date.now() > until) throw new Error('the code expired — press Sign in again');
        return sleep(wait).then(function () {
          return relay({ action: 'poll', device_code: start.device_code });
        }).then(function (r) {
          if (r.access_token) {
            setToken(r.access_token);
            return startApp();
          }
          if (r.error === 'authorization_pending') return poll();
          if (r.error === 'slow_down') { wait += 5000; return poll(); }
          throw new Error(r.error_description || r.error || 'sign-in failed');
        });
      }

      return poll();
    }).catch(function (e) {
      $('#deviceHint').textContent = 'Could not sign in: ' + e.message +
        '. You can paste a token below instead.';
      $('#deviceBox').hidden = false;
    }).then(function () {
      btn.disabled = false;
    });
  }

  function useToken(value) {
    var v = String(value || '').trim();
    if (!v) return;
    setToken(v);
    verify().then(function (login) {
      return startApp().then(function () {
        $('#deviceBox').hidden = true;
        $('#deviceHint').textContent = '';
      });
    }).catch(function (e) {
      setToken('');
      $('#deviceHint').textContent = 'That token did not work: ' + e.message;
      $('#deviceBox').hidden = false;
    });
  }

  function startApp() {
    return verify().then(function () {
      return loadContent();
    }).then(function () {
      restoreDraft();
      $('#gate').hidden = true;
      $('#editor').hidden = false;
      $('#bar').hidden = false;
      $('#who').innerHTML = '';
      var span = document.createElement('span');
      span.textContent = 'Signed in as ' + state.login;
      $('#who').appendChild(span);
      var out = document.createElement('button');
      out.type = 'button';
      out.textContent = 'Sign out';
      out.addEventListener('click', function () {
        setToken('');
        location.reload();
      });
      $('#who').appendChild(out);
      renderAll();
    });
  }

  /* ---------- start ---------- */
  function bind() {
    $('#signInBtn').addEventListener('click', signIn);
    $('#copyCode').addEventListener('click', function () {
      var code = $('#deviceCode').textContent;
      if (navigator.clipboard) navigator.clipboard.writeText(code);
      $('#deviceHint').textContent = 'Code copied — paste it on the GitHub page.';
    });
    $('#patBtn').addEventListener('click', function () { useToken($('#patInput').value); });
    $('#fileMain').addEventListener('change', function (e) {
      addFiles(e.target.files, false).then(function () { e.target.value = ''; });
    });
    $('#fileMore').addEventListener('change', function (e) {
      addFiles(e.target.files, true).then(function () { e.target.value = ''; });
    });
    $('#addBio').addEventListener('click', function () { state.bio.push(''); renderBio(); touch(); });
    $('#addEdu').addEventListener('click', function () { state.edu.push({ title: '', subs: [''] }); renderEdu(); touch(); });
    $('#addExp').addEventListener('click', function () { state.exp.push({ title: '', sub: '', bullets: [''] }); renderExp(); touch(); });
    $('#publishBtn').addEventListener('click', publish);
    window.addEventListener('beforeunload', function (e) {
      if (changeSummary().length) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  /* a handle for checking the page round-trip from a test page; it exposes
     nothing that is not already in the page */
  window.__admin = { state: state, load: loadContent, build: buildHtml };

  document.addEventListener('DOMContentLoaded', function () {
    bind();
    if (!token()) return;
    verify().then(function () { return startApp(); }).catch(function () {
      setToken('');
      $('#deviceHint').textContent = 'Your sign-in expired. Press Sign in with GitHub.';
      $('#deviceBox').hidden = false;
    });
  });
})();
