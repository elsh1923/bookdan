// BOOKADDIS admin page. Plain JavaScript, no libraries. Every piece of text from the server is put on the page with textContent,
// never as HTML, so a hotel name can never run code.
(function () {
  'use strict';

  var API = '/v1';
  var AMENITIES = [['generator', 'Generator'], ['hot_water', 'Hot water'], ['wifi', 'Wi-Fi'], ['parking', 'Parking'], ['pay_at_hotel', 'Pay at hotel'], ['ac', 'Air conditioning'], ['pool', 'Swimming pool'], ['restaurant', 'Restaurant'], ['gym', 'Gym'], ['spa', 'Spa'], ['airport_shuttle', 'Airport shuttle'], ['laundry', 'Laundry'], ['front_desk_24h', '24-hour front desk'], ['water_tank', '24-hour water']];
  var TYPES = [['hotel', 'Hotel'], ['guesthouse', 'Guesthouse'], ['lodge', 'Lodge'], ['resort', 'Resort']];
  // Offered in the area field, so hotels in one neighbourhood are spelled alike (the server's areaAliases).
  var AREAS = ['Bole', 'Piassa', 'Kazanchis', 'Sarbet', 'Megenagna', 'Arat Kilo', 'Merkato', 'CMC', 'Gerji'];
  var STATUSES = [['draft', 'Draft (not shown to guests)'], ['active', 'Published'], ['hidden', 'Hidden']];

  var state = { token: null, role: null, contact: '', adminRole: '', can: {}, mfa: false, hasAccount: false, mustChange: false, mustSetupMfa: false, mfaRequired: false, mustCreateAccount: false, recoveryLeft: 0, config: { password: false, owners: false } };
  try { state.token = sessionStorage.getItem('admin-token'); state.role = sessionStorage.getItem('admin-role'); } catch (e) { /* private mode */ }
  var app = document.getElementById('app');

  // ---- tiny DOM helper: h('div', {class: 'x', onclick: fn}, 'text', child, ...)
  function h(tag, props) {
    var el = document.createElement(tag);
    for (var k in (props || {})) {
      var v = props[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'style') el.style.cssText = v; // set through the style object: the page's content policy blocks inline style attributes
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  // add(el, a, b, ...) appends every child it is given (a list, a text, an element); nothing, null and false are skipped.
  function add(el) {
    for (var i = 1; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === undefined || c === null || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
      else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function msg(kind, text) { return h('div', { class: 'msg ' + kind, role: kind === 'err' ? 'alert' : 'status' }, text); }
  // A short confirmation that stays visible although the page is redrawn right after a save.
  function toast(text) {
    var old = document.querySelector('.toast');
    if (old) old.remove();
    var el = h('div', { class: 'toast', role: 'status' }, text);
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 4000);
  }
  function saved(text, next) { return function (res) { toast(text); return next(res); }; }
  // An error shown beside the button that failed, instead of a pop-up. It sits in the button's parent, replaces an earlier one, and is cleared by passing ''.
  function inlineError(from, text) {
    var host = from && from.parentElement ? from.parentElement : document.querySelector('main') || document.body;
    var old = host.querySelector(':scope > .inline-err');
    if (old) old.remove();
    if (!text) return;
    var el = h('div', { class: 'inline-err', role: 'alert' }, text);
    host.appendChild(el);
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }
  // "You signed in with a recovery code": a notice at the top of the page that stays until it is dismissed (a pop-up was easy to click away unread).
  function recoveryNotice() {
    if (state.recoveryNote === null || state.recoveryNote === undefined) return null;
    var el = h('div', { class: 'msg warn notice recovery-note', role: 'status' },
      h('span', {}, 'You signed in with a recovery code. ' + state.recoveryNote + (state.recoveryNote === 1 ? ' is' : ' are') + ' left. Open My account to make a new set.'),
      h('span', { class: 'acts' },
        h('button', { class: 'secondary', onclick: function () { state.recoveryNote = null; el.remove(); go('#/account'); } }, 'Open My account'),
        h('button', { class: 'ghost', onclick: function () { state.recoveryNote = null; el.remove(); } }, 'Dismiss')));
    return el;
  }
  function birr(santim) { return santim == null ? '' : String(Math.round(santim / 100)); }

  // ---- server calls
  function call(method, path, body) {
    var opts = { method: method, headers: {} };
    if (state.token) opts.headers.Authorization = 'Bearer ' + state.token;
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API + path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (res.ok) return json;
        if (res.status === 401 && state.token && !reauth) {
          sessionEnded(method);
          var x = new Error('Your session has ended. Sign in again in the box on top, then try again.');
          x.status = 401; x.code = 'SESSION_ENDED';
          throw x;
        }
        var e = new Error((json.error && json.error.message) || 'Something went wrong (' + res.status + ')');
        e.status = res.status;
        e.code = json.error && json.error.code;
        throw e;
      });
    }, function () { throw new Error('No connection to the server'); });
  }
  function signOut() {
    state.token = state.role = null; state.recoveryNote = null;
    try { sessionStorage.removeItem('admin-token'); sessionStorage.removeItem('admin-role'); } catch (e) { /* ignore */ }
    render();
  }
  // An admin session lasts 8 hours with no renewal. When it runs out while a page is open, the page and anything typed
  // on it stay: a sign-in box opens on top, and after signing in the person carries on where they were.
  var reauth = null, reauthWrite = false, endedNote = null;
  function sessionEnded(method) {
    if (method !== 'GET') reauthWrite = true;
    if (reauth) return;
    if (!document.querySelector('nav.side')) { endedNote = 'Your session has ended. Please sign in again.'; signOut(); return; }
    reauth = h('div', { class: 'reauth', role: 'dialog', 'aria-modal': 'true' },
      loginView('Your session has ended. Sign in again to carry on: this page and anything you typed stay as they are.'));
    document.body.appendChild(reauth); app.inert = true;
  }
  function signedIn(res) {
    var before = state.contact; endedNote = null;
    state.token = res.token; state.role = res.role;
    state.recoveryNote = res.used_recovery_code ? (res.recovery_codes_left || 0) : null;
    try { sessionStorage.setItem('admin-token', res.token); sessionStorage.setItem('admin-role', res.role); } catch (e) { /* ignore */ }
    if (reauth) {
      var wrote = reauthWrite;
      reauth.remove(); reauth = null; reauthWrite = false; app.inert = false;
      loadMe().then(function () {
        if (state.contact !== before || state.mustChange || state.mustSetupMfa || state.mustCreateAccount) go('#/');
        else if (wrote) toast('Signed in again. Nothing you typed was lost: press the button again to save it.');
        else render();
        // the page was not redrawn (what was typed stays): put the notice on top of it
        var mainEl = document.querySelector('main');
        if (mainEl && !mainEl.querySelector('.recovery-note')) { var note = recoveryNotice(); if (note) mainEl.insertBefore(note, mainEl.firstChild); }
      });
      return;
    }
    loadMe().then(function () {
      go(location.hash || '#/');
    });
  }
  // loadMe reads who is signed in and what their role may do, so the page shows the right tabs.
  function loadMe() {
    return call('GET', '/admin/me').then(function (me) {
      state.contact = me.contact; state.role = me.role; state.adminRole = me.admin_role || ''; state.can = me.can || {};
      state.mfa = !!me.mfa; state.hasAccount = !!me.has_account; state.mustChange = !!me.must_change_password;
      state.mustSetupMfa = !!me.must_setup_mfa; state.recoveryLeft = me.recovery_codes_left || 0;
      state.mfaRequired = !!me.mfa_required; state.mustCreateAccount = !!me.must_create_account;
    }, function () { /* signed out by call() */ });
  }
  // 'bookings' is the booking lookup: support, finance and super admins (the server decides again on every request).
  function can(what) {
    if (what === 'bookings') return state.role === 'admin' && !!(state.can.support || state.can.finance);
    return state.role === 'admin' && !!state.can[what];
  }

  // ---- login
  function loginView(banner) {
    banner = banner || endedNote;
    var tab = state.config.password ? 'admin' : 'owner';
    var box = h('div', { class: 'card login' });
    function paint(note) {
      clear(box);
      add(box, h('h1', {}, 'BOOKADDIS Admin'));
      add(box, h('p', { class: 'soft' }, 'Manage hotels, rooms, prices and photos.'));
      if (banner) add(box, msg('warn', banner));
      if (state.config.password && state.config.owners) {
        add(box, h('div', { class: 'tabs' },
          h('button', { class: tab === 'admin' ? 'on' : '', onclick: function () { tab = 'admin'; paint(); } }, 'Platform admin'),
          h('button', { class: tab === 'owner' ? 'on' : '', onclick: function () { tab = 'owner'; paint(); } }, 'Hotel owner')));
      }
      add(box, tab === 'admin' ? adminForm() : ownerForm());
      if (note) add(box, msg('err', note));
    }
    function adminForm() {
      var email = h('input', { type: 'email', autocomplete: 'username', required: true });
      var pass = h('input', { type: 'password', autocomplete: 'current-password', required: true });
      var btn = h('button', { type: 'submit' }, 'Sign in');
      var code = h('input', { type: 'text', maxlength: '14', placeholder: '6-digit code, or a recovery code', autocomplete: 'one-time-code' });
      var codeField = h('div', { class: 'field', style: 'display:none' }, h('label', {}, 'Code from your authenticator app, or one of your recovery codes'), code);
      var note = h('div', {});
      return h('form', { onsubmit: function (e) {
        e.preventDefault(); btn.disabled = true; clear(note);
        call('POST', '/admin/login', { email: email.value, password: pass.value, code: code.value }).then(signedIn, function (err) {
          btn.disabled = false;
          if (err.code === 'MFA_REQUIRED') { codeField.style.display = ''; code.focus(); return; }
          add(note, msg('err', err.message));
        });
      } },
        h('div', { class: 'field' }, h('label', {}, 'Email'), email),
        h('div', { class: 'field' }, h('label', {}, 'Password'), pass),
        codeField, note,
        h('div', { class: 'field' }, btn));
    }
    // Sign in with a code sent to an email or phone (hotel owners). Step two can send the code again (after 30 seconds) or go back to change the contact.
    function ownerForm() {
      var RESEND_SECONDS = 30;
      var contact = h('input', { type: 'text', placeholder: 'name@example.com or +2519…', autocomplete: 'username' });
      var code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code', autocomplete: 'one-time-code' });
      var stage = 1, sentTo = '', resendAt = 0, timer = null;
      var note = h('div', {});
      var btn = h('button', { type: 'submit' }, 'Send me a code');
      var codeField = h('div', { class: 'field' }, h('label', {}, 'Code we sent you'), code); codeField.hidden = true;
      var resend = h('button', { type: 'button', class: 'ghost' }, 'Resend code');
      var change = h('button', { type: 'button', class: 'ghost' }, 'Change contact');
      var extras = h('div', { class: 'field' }, resend, ' ', change); extras.hidden = true;
      function identOf(c) { return { type: c.indexOf('@') >= 0 ? 'email' : 'phone', value: c }; }
      function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
      function tick(checkAttached) {
        if (checkAttached && !document.body.contains(form)) { stopTimer(); return; } // the box was replaced (a page change, or signing in): stop counting
        var left = Math.ceil((resendAt - Date.now()) / 1000);
        resend.disabled = left > 0;
        resend.textContent = left > 0 ? 'Resend code in ' + left + 's' : 'Resend code';
        if (left <= 0) stopTimer();
      }
      function startCountdown() { resendAt = Date.now() + RESEND_SECONDS * 1000; stopTimer(); tick(false); timer = setInterval(function () { tick(true); }, 1000); }
      resend.addEventListener('click', function () {
        resend.disabled = true; clear(note);
        call('POST', '/admin/otp/request', identOf(sentTo)).then(function () {
          startCountdown(); add(note, msg('ok', 'We sent a new code to ' + sentTo + '. Use the newest one.'));
        }, function (err) { tick(false); add(note, msg('err', err.message)); });
      });
      change.addEventListener('click', function () {
        stopTimer(); stage = 1; sentTo = ''; clear(note);
        contact.readOnly = false; code.value = ''; codeField.hidden = true; extras.hidden = true; btn.textContent = 'Send me a code'; btn.disabled = false;
        contact.focus(); contact.select();
      });
      var form = h('form', { onsubmit: function (e) {
        e.preventDefault(); clear(note);
        if (stage === 1) {
          var c = contact.value.trim();
          if (!c) { add(note, msg('err', 'Enter your email or phone.')); return; }
          btn.disabled = true;
          call('POST', '/admin/otp/request', identOf(c)).then(function () {
            stage = 2; sentTo = c; contact.readOnly = true; codeField.hidden = false; extras.hidden = false; btn.textContent = 'Sign in'; btn.disabled = false;
            startCountdown(); add(note, msg('ok', 'We sent a code to ' + c + '. It is valid for a few minutes.')); code.focus();
          }, function (err) { btn.disabled = false; add(note, msg('err', err.message)); });
        } else {
          if (!code.value.trim()) { add(note, msg('err', 'Enter the 6-digit code.')); return; }
          btn.disabled = true; var id = identOf(sentTo);
          call('POST', '/admin/otp/verify', { type: id.type, value: id.value, code: code.value.trim() }).then(signedIn, function (err) { btn.disabled = false; add(note, msg('err', err.message)); });
        }
      } });
      add(form, [h('div', { class: 'field' }, h('label', {}, 'Your email or phone'), contact), codeField, extras, note, h('div', { class: 'field' }, btn)]);
      return form;
    }
    paint();
    return h('div', {}, box);
  }

  // ---- shell: a navy sidebar with the pages this person's role may open (the server checks the role again on every request), and the page beside it
  function navGroups() {
    if (state.role !== 'admin') return [['', [['Hotels', '#/', null]]]];
    return [
      ['Hotels', [['All hotels', '#/', null], ['Add a hotel', '#/new', 'hotels_write'], ['Applications', '#/applications', 'applications'], ['Hotel changes', '#/activity', 'admins']]],
      ['Guests', [['Bookings', '#/bookings', 'bookings'], ['Support', '#/support', 'support'], ['Users', '#/users', 'users'], ['Reviews', '#/reviews', 'reviews'], ['Payment issues', '#/issues', 'finance']]],
      ['Money', [['Payouts', '#/payouts', 'finance'], ['Coupons', '#/coupons', null], ['Member tiers', '#/loyalty', null], ['Rates', '#/rates', null]]],
      ['Insights', [['Analytics', '#/analytics', null], ['Calls', '#/calls', null]]],
      ['Settings', [['Admins', '#/admins', 'admins'], ['My account', '#/account', null]]]
    ];
  }
  // which sidebar link a page belongs to (a hotel's page and a support request open from their lists)
  function activeNav() {
    var hsh = location.hash || '#/';
    if (hsh.indexOf('#/hotel/') === 0) return '#/';
    if (hsh.indexOf('#/support/') === 0 || hsh.indexOf('#/support?') === 0) return '#/support';
    return hsh;
  }
  function shell(content) {
    var active = activeNav();
    var nav = h('nav', { class: 'side' });
    navGroups().forEach(function (g) {
      var links = g[1].filter(function (l) { return !l[2] || can(l[2]); });
      if (!links.length || ((state.mustChange || state.mustSetupMfa || state.mustCreateAccount) && g[0] !== 'Settings')) return;
      if (g[0]) add(nav, h('h4', {}, g[0]));
      links.forEach(function (l) { add(nav, h('a', { href: l[1], class: l[1] === active ? 'on' : '' }, l[0])); });
    });
    var roleName = state.role === 'admin' ? { super: 'Super admin', support: 'Support', finance: 'Finance' }[state.adminRole] || 'Platform admin' : 'Hotel owner';
    return h('div', { class: 'layout' },
      h('aside', {}, h('div', { class: 'brand' }, h('b', {}, 'BOOKADDIS', h('span', {}, 'Admin'))), nav,
        h('div', { class: 'who' }, h('div', { class: 'soft' }, state.contact), h('div', {}, h('span', { class: 'chip' }, roleName)), h('button', { class: 'ghost', onclick: signOut }, 'Sign out'))),
      h('main', {}, recoveryNotice(), content));
  }

  // A row of filter buttons (one is on). options: [value, label, optional count function]; get() is the chosen value, set(v) is told the new one.
  function pills(options, get, set, label) {
    var wrap = h('div', { class: 'pills', role: 'group', 'aria-label': label || 'Filter' });
    function draw() {
      clear(wrap);
      options.forEach(function (o) {
        var on = get() === o[0];
        add(wrap, h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': on ? 'true' : 'false', onclick: function () { set(o[0]); draw(); } }, o[1] + (o[2] ? ' (' + o[2]() + ')' : '')));
      });
    }
    draw();
    return { el: wrap, draw: draw };
  }
  // Does every word of the search appear in one of the texts? (case ignored; an empty search matches all)
  function textMatches(q, texts) {
    var words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    var hay = texts.join(' ').toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  }

  // ---- hotel list
  function listView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading hotels…'));
    var all = [], q = '', status = 'all';
    var search = h('input', { type: 'search', placeholder: 'Search by hotel name, city or area', 'aria-label': 'Search hotels', maxlength: '100', autocomplete: 'off' });
    var counts = function (s) { return all.filter(function (x) { return s === 'all' || x.status === s; }).length; };
    var bar = pills([['all', 'All', function () { return counts('all'); }], ['active', 'Published', function () { return counts('active'); }], ['draft', 'Draft', function () { return counts('draft'); }], ['hidden', 'Hidden', function () { return counts('hidden'); }]],
      function () { return status; }, function (v) { status = v; paint(); }, 'Show hotels that are');
    var toolbar = h('div', { class: 'toolbar' }, search, bar.el); toolbar.hidden = true;
    var summary = h('p', { class: 'muted' }), list = h('div', {});
    search.addEventListener('input', function () { q = search.value; paint(); });
    function paint() {
      clear(list);
      var shown = all.filter(function (x) { return (status === 'all' || x.status === status) && textMatches(q, [x.name, x.city, x.area || '']); });
      summary.textContent = shown.length === all.length ? '' : shown.length + ' of ' + all.length + ' hotels';
      if (!shown.length && all.length) add(list, h('div', { class: 'card' }, h('p', {}, 'No hotel matches.' + (q || status !== 'all' ? ' Change the search or the filter.' : ''))));
      shown.forEach(function (x) {
        add(list, h('div', { class: 'card hotel', tabindex: '0', onclick: function () { go('#/hotel/' + x.id); },
          onkeydown: function (e) { if (e.key === 'Enter') go('#/hotel/' + x.id); } },
          h('div', { class: 'avatar' }, (x.name || '?').trim().charAt(0).toUpperCase()),
          h('div', { class: 'grow' }, h('h3', {}, x.name), h('div', { class: 'soft' }, (x.area ? x.area + ', ' : '') + x.city + ' · ' + x.type + ' · ' + x.room_types + ' room type' + (x.room_types === 1 ? '' : 's') + ' · ' + x.photos + ' photo' + (x.photos === 1 ? '' : 's'))),
          h('span', { class: 'chip ' + x.status }, x.status === 'active' ? 'Published' : x.status === 'draft' ? 'Draft' : 'Hidden'),
          h('span', { class: 'go', 'aria-hidden': 'true' }, '→')));
      });
    }
    call('GET', '/admin/hotels').then(function (res) {
      clear(holder);
      all = res.items;
      if (!all.length) { add(holder, h('div', { class: 'card' }, h('p', {}, state.role === 'admin' ? 'No hotels yet. Add the first one.' : 'You do not own any hotel yet.'))); return; }
      toolbar.hidden = all.length < 4; bar.draw(); paint();
      add(holder, summary, list);
    }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    return shell(h('div', {},
      h('div', { class: 'pagehead' }, h('div', {}, h('h1', {}, 'Hotels'), h('p', {}, state.role === 'admin' ? 'Every hotel on BOOKADDIS. Open one to manage its rooms, prices, photos and team.' : 'Your hotels.')),
        can('hotels_write') ? h('button', { onclick: function () { go('#/new'); } }, '+ Add a hotel') : null),
      toolbar, holder));
  }

  // ---- map pin: tap the map, drag the pin, use the phone's location, or paste a Google Maps link. The number boxes stay in step (tucked away, still typeable).
  function locationPicker(latBox, lngBox) {
    var holder = h('div', { class: 'mappick' });
    var mapEl = h('div', { class: 'mappick-map' });
    var coords = h('details', { class: 'mappick-numbers' }, h('summary', {}, 'Type the numbers instead'), h('div', { class: 'grid' }, field('Latitude', latBox), field('Longitude', lngBox)));
    if (!window.L) { add(holder, coords); return holder; }
    var status = h('div', { class: 'mappick-status' });
    var note = h('div', { class: 'mappick-msg', role: 'status' });
    // One clear message under the paste box: blue while working, green when it worked, red when it did not.
    function say(text) { note.textContent = text; note.className = 'mappick-msg ' + (!text ? '' : /^(Looking|Finding)/.test(text) ? 'busy' : /^(Pin placed|Placed)/.test(text) ? 'good' : 'bad'); }
    var paste = h('input', { placeholder: 'Or paste a Google Maps link (short links work), or numbers like 9.0108, 38.7613' });
        var here = h('button', { type: 'button', class: 'secondary' }, 'Use my current location');
    add(holder, h('div', { class: 'mappick-bar' }, here), h('div', { class: 'mappick-bar' }, paste), note, mapEl, status, coords);
    var ADDIS = [9.0108, 38.7613];
    function valid() { var a = parseFloat(latBox.value), b = parseFloat(lngBox.value); return isNaN(a) || isNaN(b) || a < -90 || a > 90 || b < -180 || b > 180 ? null : [a, b]; }
    function showStatus() {
      var v = valid();
      status.textContent = v ? '✓ Pin set: ' + v[0].toFixed(5) + ', ' + v[1].toFixed(5) + '. Drag the pin to adjust it.' : 'No pin yet. Tap the map where the hotel is.';
      status.className = 'mappick-status' + (v ? ' ok' : '');
    }
    showStatus();
    var start = valid();
    setTimeout(function () {
      var map = L.map(mapEl).setView(start || ADDIS, start ? 16 : 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
      var pin = null;
      function set(ll) { latBox.value = ll.lat.toFixed(6); lngBox.value = ll.lng.toFixed(6); showStatus(); }
      function put(ll, fly) {
        if (!pin) {
          pin = L.marker(ll, { draggable: true }).addTo(map);
          pin.on('dragend', function () { set(pin.getLatLng()); });
        } else pin.setLatLng(ll);
        if (fly) map.setView(ll, Math.max(map.getZoom(), 16));
      }
      if (start) put(start, false);
      map.on('click', function (e) { set(e.latlng); put(e.latlng, false); });
      function typed() { var v = valid(); if (v) put(v, true); showStatus(); }
      latBox.addEventListener('change', typed); lngBox.addEventListener('change', typed);
      // The map is built before the page has settled, which left it half drawn: redraw whenever its box changes size.
      if (window.ResizeObserver) new ResizeObserver(function () { map.invalidateSize(); }).observe(mapEl);
      map.invalidateSize(); setTimeout(function () { map.invalidateSize(); }, 300);

      here.addEventListener('click', function () {
        say('');
        if (!navigator.geolocation) { say('This browser cannot share its location. Tap the map instead.'); return; }
        here.disabled = true; here.textContent = 'Finding you…';
        navigator.geolocation.getCurrentPosition(function (p) {
          here.disabled = false; here.textContent = 'Use my current location';
          var ll = L.latLng(p.coords.latitude, p.coords.longitude); set(ll); put(ll, true);
          say('Placed at your current location. If you are not at the hotel, tap the map or drag the pin.');
        }, function () {
          here.disabled = false; here.textContent = 'Use my current location';
          say('Could not get your location (you may have said no). Tap the map instead.');
        }, { enableHighAccuracy: true, timeout: 15000 });
      });
      // Pasted text: "9.0108, 38.7613", or a Google Maps link containing @lat,lng, !3dLAT!4dLNG, or q=lat,lng.
      function fromText(s) {
        var m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/[?&](?:q|ll|query)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/) || s.match(/^\s*(-?\d+\.\d+)\s*[,\s]\s*(-?\d+\.\d+)\s*$/);
        return m ? L.latLng(parseFloat(m[1]), parseFloat(m[2])) : null;
      }
      var lastPlaced = '';
      function pasted() {
        var s = paste.value.trim();
        // Pasting already places the pin, so pressing the button afterwards must not undo that message.
        if (!s) { if (valid()) say('Pin placed. It is on the map below; drag it to adjust.'); else say('Paste a Google Maps link in the box above.'); return; }
        if (s === lastPlaced) { say('Pin placed. It is on the map below; drag it to adjust.'); return; }
        var ll = fromText(s);
        if (!ll || Math.abs(ll.lat) > 90 || Math.abs(ll.lng) > 180) {
          // A short link (maps.app.goo.gl) holds no position itself: the server opens it and reads where it leads.
          if (/^https:\/\/(maps\.app\.goo\.gl|goo\.gl|(www\.)?google\.[a-z.]+|maps\.google\.com)\//i.test(s)) {
            say('Looking up the link…');
            call('POST', '/admin/geo/resolve', { url: s }).then(function (r) {
              var found = L.latLng(r.lat, r.lng); set(found); put(found, true); lastPlaced = s; say('Pin placed from your link. Check it is on the right building, and drag it if not.');
            }, function (err) { say(err.message); });
            return;
          }
          say('Could not find a position in that text. Tap the map instead.');
          return;
        }
        set(ll); put(ll, true); lastPlaced = s; say('Pin placed from what you pasted.');
      }
      paste.addEventListener('change', pasted);
      paste.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); pasted(); } });
      paste.addEventListener('paste', function () { setTimeout(pasted, 0); });
    }, 0);
    return holder;
  }

  // ---- hotel form (shared by create and edit)
  function detailsForm(hotel, onSaved) {
    var isNew = !hotel;
    hotel = hotel || { name: '', type: 'hotel', city: '', area: '', address: '', phone: '', description: '', lat: '', lng: '', amenities: [], house_rules: [], pay_at_hotel: false, verified: true, status: 'draft', check_in_time: '14:00', check_out_time: '12:00', description_am: '', directions: '', directions_am: '' };
    var f = {
      name: h('input', { value: hotel.name, maxlength: '120', placeholder: 'For example: Lake View Lodge' }),
      type: select(TYPES, hotel.type),
      city: h('input', { value: hotel.city, placeholder: 'For example: Bahir Dar' }),
      area: h('input', { value: hotel.area, list: 'area-names', placeholder: 'For example: Bole' }),
      address: h('input', { value: hotel.address, placeholder: 'For example: Papyrus Road, Bahir Dar' }),
      phone: h('input', { value: hotel.phone, placeholder: '+251 11 123 4567' }),
      lat: h('input', { value: hotel.lat === '' ? '' : String(hotel.lat), inputmode: 'decimal', placeholder: '9.0108' }),
      lng: h('input', { value: hotel.lng === '' ? '' : String(hotel.lng), inputmode: 'decimal', placeholder: '38.7613' }),
      description: h('textarea', { maxlength: '2000', placeholder: 'For example: A quiet, clean lodge 5 minutes from the lake. Rooms have hot showers, free Wi-Fi and a balcony. Breakfast is served from 6:30 to 10:00. Airport pick-up on request.' }, hotel.description),
      rules: h('textarea', { placeholder: 'One rule per line, for example:\nNo smoking in rooms\nQuiet hours after 10 pm\nGuests must show ID at check-in' }, (hotel.house_rules || []).join('\n')),
      pay: h('input', { type: 'checkbox', checked: hotel.pay_at_hotel }),
      verified: h('input', { type: 'checkbox', checked: hotel.verified }),
      status: select(STATUSES, hotel.status),
      descAm: h('textarea', { maxlength: '2000', placeholder: 'ምሳሌ፦ ከሐይቁ 5 ደቂቃ ርቀት ላይ የሚገኝ ጸጥ ያለ ንጹህ ሎጅ። ክፍሎች ሙቅ ውሃ፣ ነጻ ዋይፋይ እና በረንዳ አላቸው። ቁርስ ከ12:30 እስከ 4:00 ሰዓት ይቀርባል።' }, hotel.description_am || ''),
      directions: h('textarea', { maxlength: '600', placeholder: 'For example: Behind the blue church, next to the pharmacy' }, hotel.directions || ''),
      directionsAm: h('textarea', { maxlength: '600', placeholder: 'ምሳሌ፦ ከሰማያዊው ቤተ ክርስቲያን ጀርባ፣ ከፋርማሲው አጠገብ' }, hotel.directions_am || ''),
      checkIn: h('input', { type: 'time', value: hotel.check_in_time || '14:00' }),
      checkOut: h('input', { type: 'time', value: hotel.check_out_time || '12:00' })
    };
    // "Pay at hotel" is not a box of its own: it follows the "Guests may choose to pay at the hotel" switch.
    var amen = AMENITIES.filter(function (a) { return a[0] !== 'pay_at_hotel'; }).map(function (a) { return { key: a[0], box: h('input', { type: 'checkbox', checked: (hotel.amenities || []).indexOf(a[0]) >= 0 }), label: a[1] }; });
    var out = h('div', {});
    var btn = h('button', { type: 'submit' }, isNew ? 'Create hotel' : 'Save changes');
    var form = h('form', { onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; clear(out);
      var body = {
        name: f.name.value, type: f.type.value, city: f.city.value, area: f.area.value, address: f.address.value, phone: f.phone.value,
        description: f.description.value, lat: parseFloat(f.lat.value), lng: parseFloat(f.lng.value),
        amenities: amen.filter(function (a) { return a.box.checked; }).map(function (a) { return a.key; }),
        house_rules: f.rules.value.split('\n'), pay_at_hotel: f.pay.checked, status: isNew ? 'draft' : f.status.value,
        check_in_time: f.checkIn.value, check_out_time: f.checkOut.value,
        description_am: f.descAm.value, directions: f.directions.value, directions_am: f.directionsAm.value
      };
      if (isNaN(body.lat)) body.lat = null;
      if (isNaN(body.lng)) body.lng = null;
      if (state.role === 'admin') body.verified = f.verified.checked;
      var req = isNew ? call('POST', '/admin/hotels', body) : call('PUT', '/admin/hotels/' + hotel.id, body).catch(function (err) {
        // Taking a hotel off the list while guests have bookings to come: show who is affected, and go ahead only on a clear yes.
        if (err.code !== 'HAS_UPCOMING_BOOKINGS' || !confirm(err.message + '\n\nTake the hotel off the list anyway? Those bookings stay valid.')) throw err;
        body.confirm_hide = true;
        return call('PUT', '/admin/hotels/' + hotel.id, body);
      });
      req.then(function (res) { btn.disabled = false; if (isNew) { toast('Hotel created as a draft.'); go('#/hotel/' + res.id); } else { toast('Saved.'); onSaved && onSaved(); } },
        function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
    } },
      h('div', { class: 'grid' },
        field('Name', f.name), field('Type', f.type), field('City', f.city), field('Area or neighbourhood', f.area),
        h('datalist', { id: 'area-names' }, AREAS.map(function (a) { return h('option', { value: a }); })),
        field('Street address', f.address), field('Phone for guests', f.phone),
        field('Check-in from', f.checkIn, 'Shown to guests on the hotel page and in their booking (Addis Ababa time).'), field('Check-out until', f.checkOut)),
      field('Location on the map', locationPicker(f.lat, f.lng), 'Guests see this pin on the hotel page and in the map view.'),
      field('Description', f.description, 'Two or three short sentences guests will read first: what the place is like, what is nearby, and what is included (breakfast, Wi-Fi, parking).'),
      field('Description in Amharic (shown to guests who use the app in Amharic)', f.descAm, 'Optional. The same text as above, written in Amharic.'),
      field('How to find us, in words', f.directions, 'Addresses here are often landmarks. Example: "Behind the blue church, next to the pharmacy". Shown on the hotel page.'),
      field('How to find us, in Amharic', f.directionsAm),
      field('House rules', f.rules, 'Type each rule on its own line. Guests see these before they book.'),
      h('div', { class: 'field' }, h('label', {}, 'Features'), h('div', { class: 'checks' }, amen.map(function (a) { return h('label', { class: 'check' }, a.box, a.label); }))),
      h('div', { class: 'field' }, h('label', { class: 'check' }, f.pay, 'Guests may choose to pay at the hotel (also shows the "Pay at hotel" label to guests)')),
      state.role === 'admin' ? h('div', { class: 'field' }, h('label', { class: 'check' }, f.verified, 'Verified by BOOKADDIS (shows a "Verified" badge)')) : null,
      isNew ? null : field('Status', f.status, 'To publish a hotel it needs at least one room with a price, and (set by a platform admin) its business and payout details.'),
      h('div', { class: 'field' }, btn), out);
    return form;
  }
  function select(options, value) {
    var el = h('select', {}, options.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
    el.value = value; return el;
  }
  function field(label, input, hint) { return h('div', { class: 'field' }, h('label', {}, label), input, hint ? h('div', { class: 'hint' }, hint) : null); }

  function newView() {
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Add a hotel'),
      h('p', { class: 'soft' }, 'It starts as a draft. Add rooms, prices and photos, then publish it.'), h('div', { class: 'card' }, detailsForm(null))));
  }

  // ---- hotel editor
  function hotelView(id, tab) {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    function load() {
      call('GET', '/admin/hotels/' + id).then(function (hotel) { paint(hotel); }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    function paint(hotel) {
      clear(holder);
      var tabs = [['details', 'Details'], ['rooms', 'Rooms & prices'], ['photos', 'Photos (' + hotel.photos.length + ')']];
      tabs.push(['staff', 'Staff (' + hotel.staff.length + ')']);
      tabs.push(['alerts', 'Booking alerts']);
      if (can('bookings')) tabs.push(['bookings', 'Bookings']);
      if (state.role === 'admin') tabs.push(['business', hotel.business ? 'Business' : hotel.status === 'active' ? 'Business (not set)' : 'Business (needed to publish)']);
      add(holder, [
        h('div', { class: 'row between' }, h('h1', {}, hotel.name), h('span', { class: 'chip ' + hotel.status }, hotel.status === 'active' ? 'Published' : hotel.status === 'draft' ? 'Draft' : 'Hidden')),
        h('div', { class: 'tabs' }, tabs.map(function (t) { return h('button', { class: tab === t[0] ? 'on' : '', onclick: function () { tab = t[0]; paint(hotel); } }, t[1]); })),
        h('div', { class: 'card' }, tab === 'details' ? detailsForm(hotel, load) : tab === 'rooms' ? roomsPanel(hotel, load) : tab === 'photos' ? photosPanel(hotel, load) : tab === 'business' ? businessPanel(hotel, load) : tab === 'alerts' ? alertsPanel(hotel, load) : tab === 'bookings' ? bookingsLookup(hotel.id) : staffPanel(hotel, load))
      ]);
    }
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), holder));
  }

  // Empty means "not offered"; otherwise the amount in birr as santim, or a percent as basis points.
  function optionalBirr(v) { var n = parseFloat(String(v).replace(/,/g, '')); return isNaN(n) || n <= 0 ? null : Math.round(n * 100); }
  function optionalPercent(v) { var n = parseFloat(v); return isNaN(n) || n <= 0 ? null : Math.round(n * 100); }

  // What is wrong with the numbers typed for a room, or '' when all are fine. Without this a word such as "available" would be
  // silently saved as "not offered". Commas and a % sign are accepted.
  function roomProblem(price, breakfast, discount) {
    var clean = function (v) { return String(v).replace(/[,%\s]/g, ''); };
    var p = clean(price), b = clean(breakfast), d = clean(discount);
    if (String(price).trim() && !(/^\d+$/.test(p) && +p >= 100 && +p <= 1000000)) return 'Price per night: type a whole number of birr between 100 and 1,000,000, for example 3200.';
    if (String(breakfast).trim() && !(/^\d+(\.\d{1,2})?$/.test(b) && +b > 0)) return 'Breakfast per night: type its price in birr, for example 300, or leave it empty if you do not offer breakfast.';
    if (String(discount).trim() && !(/^\d+(\.\d{1,2})?$/.test(d) && +d >= 1 && +d <= 50)) return 'Non-refundable discount: type a percent from 1 to 50, for example 10, or leave it empty.';
    return '';
  }

  function roomsPanel(hotel, reload) {
    var wrap = h('div', {});
    add(wrap, h('p', { class: 'soft' }, 'Set how many rooms of each kind you have and the base price per night in birr. The base price applies from today and never expires; weekend, seasonal and single-date prices are set below. Bookings already made keep the price they were sold at.'));
    add(wrap, h('p', { class: 'soft' }, 'Optional extras guests can choose: a price for breakfast (added per room per night) and a discount for guests who accept no refund. Leave them empty to offer neither.'));
    var out = h('div', {});
    if (hotel.rooms.length) {
      var table = h('table', {}, h('thead', {}, h('tr', {}, ['Room name', 'Guests per room', 'Rooms', 'Features (comma separated)', 'Base price per night (ETB, never expires)', 'Breakfast per night (ETB)', 'Non-refundable discount (%)', ''].map(function (t) { return h('th', {}, t); }))));
      var body = h('tbody', {});
      hotel.rooms.forEach(function (r) {
        var name = h('input', { value: r.name }), cap = h('input', { value: r.capacity, inputmode: 'numeric', style: 'width:80px' }),
          total = h('input', { value: r.total_rooms, inputmode: 'numeric', style: 'width:80px' }),
          feat = h('input', { value: r.amenities.join(', ') }), price = h('input', { value: birr(r.price_santim), inputmode: 'numeric', style: 'width:120px', placeholder: 'e.g. 3200' }),
          bf = h('input', { value: r.breakfast_santim ? birr(r.breakfast_santim) : '', inputmode: 'numeric', style: 'width:110px', placeholder: 'not offered' }),
          nr = h('input', { value: r.nonrefundable_bps ? String(r.nonrefundable_bps / 100) : '', inputmode: 'numeric', style: 'width:110px', placeholder: 'not offered' });
        var photosRow = h('tr', { style: 'display:none' }, h('td', { colspan: '8' }, roomPhotosPanel(hotel, r, reload)));
        var pbtn = h('button', { class: 'ghost', onclick: function () { photosRow.style.display = photosRow.style.display === 'none' ? '' : 'none'; } }, 'Photos (' + (r.photos || []).length + ')');
        var btn = h('button', { class: 'secondary', onclick: function () {
          btn.disabled = true; clear(out);
          var problem = roomProblem(price.value, bf.value, nr.value);
          if (problem) { btn.disabled = false; add(out, msg('err', r.name + ': ' + problem)); return; }
          var info = { name: name.value, capacity: parseInt(cap.value, 10), total_rooms: parseInt(total.value, 10), amenities: feat.value.split(','), breakfast_santim: optionalBirr(bf.value), nonrefundable_bps: optionalPercent(nr.value) };
          call('PUT', '/admin/hotels/' + hotel.id + '/rooms/' + r.id, info).then(function () {
            var p = parseInt(price.value.replace(/,/g, ''), 10);
            if (!isNaN(p) && p * 100 !== r.price_santim) return call('PUT', '/admin/hotels/' + hotel.id + '/rooms/' + r.id + '/price', { price_santim: p * 100 });
          }).then(function () { toast('Saved.'); reload(); }, function (err) { btn.disabled = false; add(out, msg('err', r.name + ': ' + err.message)); });
        } }, 'Save');
var del = h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () { if (confirm('Remove "' + r.name + '"? Only a room that has never been booked can be removed.')) call('DELETE', '/admin/hotels/' + hotel.id + '/rooms/' + r.id).then(saved('Room removed.', reload), function (err) { add(out, msg('err', r.name + ': ' + err.message)); }); } }, 'Remove');
        add(body, h('tr', {}, h('td', {}, name), h('td', {}, cap), h('td', {}, total), h('td', {}, feat), h('td', {}, price), h('td', {}, bf), h('td', {}, nr), h('td', {}, btn, ' ', pbtn, ' ', del)));
        add(body, photosRow);
      });
      add(table, body);
      add(wrap, h('div', { style: 'overflow-x:auto' }, table));
    } else add(wrap, h('p', {}, 'No rooms yet. Add the first one below.'));
    add(wrap, out);
    if (hotel.rooms.length) add(wrap, calendarPricing(hotel));

    var n = h('input', { placeholder: 'e.g. Deluxe Double' }), c = h('input', { value: '2', inputmode: 'numeric' }), t = h('input', { value: '5', inputmode: 'numeric' }),
      f = h('input', { placeholder: 'Private bathroom, TV' }), p = h('input', { inputmode: 'numeric', placeholder: 'e.g. 3200' }), nb = h('input', { inputmode: 'numeric', placeholder: 'e.g. 300' }), nn = h('input', { inputmode: 'numeric', placeholder: 'e.g. 10' }), o2 = h('div', {});
    var add_ = h('button', { type: 'submit' }, 'Add room');
    add(wrap, h('h3', { style: 'margin-top:24px' }, 'Add a room type'));
    add(wrap, h('form', { onsubmit: function (e) {
      e.preventDefault(); add_.disabled = true; clear(o2);
      // Checked before the room is created, so a wrong price cannot leave a half-made room behind.
      var problem = roomProblem(p.value, nb.value, nn.value);
      if (problem) { add_.disabled = false; add(o2, msg('err', problem)); return; }
      var price = parseInt(p.value.replace(/,/g, ''), 10);
      call('POST', '/admin/hotels/' + hotel.id + '/rooms', { name: n.value, capacity: parseInt(c.value, 10), total_rooms: parseInt(t.value, 10), amenities: f.value.split(','), breakfast_santim: optionalBirr(nb.value), nonrefundable_bps: optionalPercent(nn.value) }).then(function (res) {
        if (!isNaN(price)) return call('PUT', '/admin/hotels/' + hotel.id + '/rooms/' + res.id + '/price', { price_santim: price * 100 });
      }).then(function () { toast('Saved.'); reload(); }, function (err) { add_.disabled = false; add(o2, msg('err', err.message)); });
    } },
      h('div', { class: 'grid' }, field('Room name', n), field('Guests per room', c), field('How many rooms', t), field('Features', f), field('Base price per night (ETB)', p, 'Never expires. Weekend, seasonal and single-date prices can be added after.'), field('Breakfast per night (ETB)', nb, 'A price in birr. Leave empty if there is no breakfast.'), field('Non-refundable discount (%)', nn, 'How much cheaper for guests who accept no refund (1 to 50). Leave empty to offer none.')),
      h('div', { class: 'field' }, add_), o2));
    return wrap;
  }

  var API_BASE = '/admin'; // where this page manages hotels: /admin for BOOKADDIS staff, /partner for hotel owners
  // ---- calendar pricing: the base price never expires; a weekend price, named seasons and single-date prices sit on top of it.
  // Each night takes the first of: the price for that date, a season, the weekend price, the base price.
  var WEEKDAYS = [[1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday'], [5, 'Fri', 'Friday'], [6, 'Sat', 'Saturday'], [0, 'Sun', 'Sunday']];
  var SOURCES = { base: 'Base', weekend: 'Weekend', season: 'Season', override: 'Override' };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function isoDay(d) { return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function utcDate(iso) { var p = iso.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function wholeBirr(v) { var s = String(v).replace(/[,\s]/g, ''); return /^\d+$/.test(s) && +s >= 100 && +s <= 1000000 ? +s * 100 : null; }
  var BIRR_HINT = 'Type a whole number of birr between 100 and 1,000,000, for example 3200.';

  function calendarPricing(hotel) {
    var wrap = h('div', { class: 'pricing' });
    add(wrap, h('h3', { style: 'margin-top:28px' }, 'Weekend, seasonal and single-date prices'));
    add(wrap, h('p', { class: 'soft' }, 'The base price in the table above never expires. On top of it you can charge more (or less) at weekends, for named seasons such as Timkat or Meskel, and on any single date. Each night uses the first that applies: a price for that date, then a season, then the weekend price, then the base price. Bookings already made keep the price they were sold at.'));
    var pick = h('select', { 'aria-label': 'Room' }, hotel.rooms.map(function (r) { return h('option', { value: r.id }, r.name); }));
    var body = h('div', {});
    add(wrap, h('div', { class: 'field', style: 'max-width:320px' }, h('label', {}, 'Room'), pick));
    add(wrap, body);
    var month = null; // the first day of the month shown, as YYYY-MM-01
    function roomPath() { return API_BASE + '/hotels/' + hotel.id + '/rooms/' + pick.value; }
    function load() {
      clear(body); add(body, h('p', { class: 'muted' }, 'Loading prices…'));
      var today = null;
      // The calendar shows six weeks from the Monday on or before the 1st of the month.
      var first = month ? utcDate(month) : null;
      var from = function (f) { var d = new Date(f.getTime()); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return isoDay(d); };
      var q = first ? '?from=' + from(first) + '&days=42' : '?days=30';
      call('GET', roomPath() + '/pricing-calendar' + q).then(function (cal) {
        today = cal.today;
        if (!month) { month = today.slice(0, 8) + '01'; return load(); }
        paint(cal);
      }, function (err) { clear(body); add(body, msg('err', err.message)); });
    }
    pick.addEventListener('change', function () { load(); });

    function paint(cal) {
      clear(body);
      var room = hotel.rooms.filter(function (r) { return r.id === pick.value; })[0] || {};
      add(body, h('div', { class: 'pricing-base' },
        h('span', { class: 'pc-badge pc-base' }, 'Base'),
        h('b', {}, cal.base_price_santim ? 'ETB ' + birr(cal.base_price_santim) + ' a night' : 'No base price yet'),
        h('span', { class: 'soft' }, cal.base_price_santim ? ' · never expires. Change it in the table above.' : ' · set one in the table above: without it the room is not for sale.')));
      add(body, h('div', { class: 'pricing-grid' }, weekendCard(cal), seasonsCard(cal)));
      add(body, monthCard(cal, room));
    }

    // Weekend: which nights count as the weekend and their price.
    function weekendCard(cal) {
      var box = h('div', { class: 'pricing-card' }, h('h4', {}, 'Weekend pricing'));
      var days = cal.weekend_days && cal.weekend_days.length ? cal.weekend_days : [5, 6];
      var boxes = WEEKDAYS.map(function (d) { return [d[0], h('input', { type: 'checkbox', 'aria-label': d[2] + ' night', checked: days.indexOf(d[0]) >= 0 })]; });
      add(box, h('p', { class: 'hint' }, 'The nights that start on these days cost the weekend price (Addis Ababa dates).'));
      add(box, h('div', { class: 'checks' }, boxes.map(function (b, i) { return h('label', { class: 'check' }, b[1], WEEKDAYS[i][1]); })));
      var price = h('input', { inputmode: 'numeric', placeholder: 'e.g. 3800', value: cal.weekend_price_santim ? birr(cal.weekend_price_santim) : '', 'aria-label': 'Weekend price per night (ETB)' });
      var out = h('div', {});
      var save = h('button', { class: 'secondary', onclick: function () {
        clear(out);
        var p = wholeBirr(price.value);
        var chosen = boxes.filter(function (b) { return b[1].checked; }).map(function (b) { return b[0]; });
        if (p === null) { add(out, msg('err', 'Weekend price: ' + BIRR_HINT)); return; }
        if (!chosen.length) { add(out, msg('err', 'Tick at least one weekend night.')); return; }
        save.disabled = true;
        call('PUT', roomPath() + '/weekend-rate', { price_santim: p, days: chosen }).then(function () { toast('Weekend price saved.'); load(); }, function (err) { save.disabled = false; add(out, msg('err', err.message)); });
      } }, 'Save weekend price');
      var off = h('button', { class: 'ghost', onclick: function () {
        clear(out); off.disabled = true;
        call('PUT', roomPath() + '/weekend-rate', { price_santim: null, days: boxes.filter(function (b) { return b[1].checked; }).map(function (b) { return b[0]; }) })
          .then(function () { toast('Weekend price cleared.'); load(); }, function (err) { off.disabled = false; add(out, msg('err', err.message)); });
      } }, 'Clear');
      add(box, field('Weekend price per night (ETB)', price, cal.weekend_price_santim ? '' : 'No weekend price: weekends cost the base price.'));
      add(box, h('div', { class: 'row', style: 'margin-top:12px' }, save, cal.weekend_price_santim ? off : null), out);
      return box;
    }

    // Seasons: a table, a form to add one, and a delete button. Seasons of one room cannot overlap.
    function seasonsCard(cal) {
      var box = h('div', { class: 'pricing-card' }, h('h4', {}, 'Seasonal rates'));
      var out = h('div', {});
      if (cal.seasons.length) {
        var t = h('table', { class: 'compact' }, h('thead', {}, h('tr', {}, ['Season', 'From', 'To (last night)', 'Per night', ''].map(function (x) { return h('th', {}, x); }))));
        var tb = h('tbody', {});
        cal.seasons.forEach(function (s) {
          var del = h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () {
            if (!confirm('Remove the season "' + s.label + '"? Its nights go back to the weekend or base price.')) return;
            del.disabled = true;
            call('DELETE', roomPath() + '/seasons/' + s.id).then(function () { toast('Season removed.'); load(); }, function (err) { del.disabled = false; clear(out); add(out, msg('err', err.message)); });
          } }, 'Delete');
          add(tb, h('tr', {}, h('td', {}, h('span', { class: 'pc-badge pc-season' }, s.label)), h('td', {}, s.starts_on), h('td', {}, s.ends_on), h('td', {}, 'ETB ' + birr(s.price_santim)), h('td', {}, del)));
        });
        add(t, tb);
        add(box, h('div', { style: 'overflow-x:auto' }, t));
      } else add(box, h('p', { class: 'hint' }, 'No seasons yet.'));
      var label = h('input', { placeholder: 'e.g. Timkat', maxlength: '60' }), from = h('input', { type: 'date', min: cal.today }), to = h('input', { type: 'date', min: cal.today }),
        price = h('input', { inputmode: 'numeric', placeholder: 'e.g. 4500' });
      var addBtn = h('button', { type: 'submit', class: 'secondary' }, 'Add season');
      add(box, h('form', { onsubmit: function (e) {
        e.preventDefault(); clear(out);
        var p = wholeBirr(price.value);
        if (!label.value.trim()) { add(out, msg('err', 'Give the season a name, for example Timkat.')); return; }
        if (!from.value || !to.value) { add(out, msg('err', 'Choose the first and the last night of the season.')); return; }
        if (to.value < from.value) { add(out, msg('err', 'The last night must be on or after the first.')); return; }
        if (p === null) { add(out, msg('err', 'Season price: ' + BIRR_HINT)); return; }
        addBtn.disabled = true;
        call('POST', roomPath() + '/seasons', { label: label.value.trim(), price_santim: p, starts_on: from.value, ends_on: to.value })
          .then(function () { toast('Season added.'); load(); }, function (err) { addBtn.disabled = false; add(out, msg('err', err.code === 'SEASON_OVERLAP' ? 'Overlap: ' + err.message : err.message)); });
      } }, h('div', { class: 'grid pricing-form' }, field('Season name', label), field('First night', from), field('Last night', to), field('Price per night (ETB)', price)), h('div', { class: 'field' }, addBtn), out));
      return box;
    }

    // The month: every day's final price with where it comes from. Click a day (today or later) to set or clear its own price.
    function monthCard(cal, room) {
      var box = h('div', { class: 'pricing-card' });
      var m = utcDate(month), thisMonth = cal.today.slice(0, 8) + '01';
      var prev = h('button', { class: 'ghost', disabled: month <= thisMonth, 'aria-label': 'Previous month', onclick: function () { m.setUTCMonth(m.getUTCMonth() - 1); month = isoDay(m); load(); } }, '‹');
      var next = h('button', { class: 'ghost', 'aria-label': 'Next month', onclick: function () { m.setUTCMonth(m.getUTCMonth() + 1); month = isoDay(m); load(); } }, '›');
      add(box, h('div', { class: 'row between' }, h('h4', {}, 'Price calendar · ' + (room.name || '')), h('div', { class: 'row' }, prev, h('b', { class: 'pc-month' }, MONTHS[m.getUTCMonth()] + ' ' + m.getUTCFullYear()), next)));
      add(box, h('div', { class: 'pc-legend' }, Object.keys(SOURCES).map(function (k) { return h('span', { class: 'pc-badge pc-' + k }, SOURCES[k]); }), h('span', { class: 'hint' }, 'Click a date to set or clear its own price.')));
      var grid = h('div', { class: 'pc-grid', role: 'grid' }, WEEKDAYS.map(function (d) { return h('div', { class: 'pc-head', role: 'columnheader' }, d[1]); }));
      var editor = h('div', {});
      cal.nights.forEach(function (n) {
        var inMonth = n.date.slice(0, 7) === month.slice(0, 7), past = n.date < cal.today;
        var cls = 'pc-day' + (inMonth ? '' : ' pc-out') + (past ? ' pc-past' : '') + (n.date === cal.today ? ' pc-today' : '') + (n.source ? ' pc-src-' + n.source : '');
        var cell = h(past ? 'div' : 'button', { class: cls, type: past ? null : 'button', title: n.source ? SOURCES[n.source] + (n.season_label ? ': ' + n.season_label : '') : 'No price',
          'aria-label': n.date + ', ' + (n.price_santim ? 'ETB ' + birr(n.price_santim) + ', ' + SOURCES[n.source] : 'no price'),
          onclick: past ? null : function () { edit(n); } },
          h('span', { class: 'pc-date' }, String(+n.date.slice(8))),
          h('span', { class: 'pc-price' }, n.price_santim ? birr(n.price_santim) : '—'),
          n.source ? h('span', { class: 'pc-badge pc-' + n.source }, n.source === 'season' && n.season_label ? n.season_label : SOURCES[n.source]) : null);
        add(grid, cell);
      });
      add(box, h('div', { class: 'pc-scroll' }, grid), editor);

      function edit(n) {
        clear(editor);
        var price = h('input', { inputmode: 'numeric', placeholder: 'e.g. 5000', value: n.override_santim ? birr(n.override_santim) : '', 'aria-label': 'Price for ' + n.date + ' (ETB)' });
        var out = h('div', {});
        var set = h('button', { class: 'secondary', onclick: function () {
          clear(out);
          var p = wholeBirr(price.value);
          if (p === null) { add(out, msg('err', BIRR_HINT)); return; }
          set.disabled = true;
          call('PUT', roomPath() + '/overrides/' + n.date, { price_santim: p }).then(function () { toast('Price for ' + n.date + ' saved.'); load(); }, function (err) { set.disabled = false; add(out, msg('err', err.message)); });
        } }, 'Set price for this date');
        var unset = h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () {
          clear(out); unset.disabled = true;
          call('DELETE', roomPath() + '/overrides/' + n.date).then(function () { toast('Price for ' + n.date + ' cleared.'); load(); }, function (err) { unset.disabled = false; add(out, msg('err', err.message)); });
        } }, 'Clear this date');
        var cancel = h('button', { class: 'ghost', onclick: function () { clear(editor); } }, 'Cancel');
        add(editor, h('div', { class: 'pc-editor' },
          h('b', {}, n.date), h('span', { class: 'soft' }, ' · now ' + (n.price_santim ? 'ETB ' + birr(n.price_santim) + ' (' + SOURCES[n.source] + (n.season_label ? ': ' + n.season_label : '') + ')' : 'no price')),
          h('div', { class: 'row', style: 'margin-top:10px' }, h('div', { style: 'width:160px' }, price), set, n.override_santim ? unset : null, cancel), out));
        price.focus();
      }
      return box;
    }
    load();
    return wrap;
  }

  // One room's own pictures: they show on that room's card in the app (the hotel's gallery is the Photos tab).
  function roomPhotosPanel(hotel, room, reload) {
    var wrap = h('div', { style: 'padding:8px 0' });
    var out = h('div', {});
    var input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true });
    var btn = h('button', { class: 'secondary' }, 'Upload photos of ' + room.name);
    btn.addEventListener('click', function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (!files.length) { clear(out); add(out, msg('err', 'Choose one or more photos first.')); return; }
      btn.disabled = true; clear(out);
      var i = 0;
      (function next() {
        if (i >= files.length) { toast('Photos uploaded.'); reload(); return; }
        var fd = new FormData(); fd.append('photo', files[i]);
        add(out, h('div', { class: 'muted' }, 'Uploading ' + (i + 1) + ' of ' + files.length + '…'));
        call('POST', '/admin/hotels/' + hotel.id + '/rooms/' + room.id + '/photos', fd).then(function () { i++; next(); },
          function (err) { btn.disabled = false; clear(out); add(out, msg('err', files[i].name + ': ' + err.message)); });
      })();
    });
    add(wrap, h('div', { class: 'row' }, input, btn));
    add(wrap, out);
    var grid = h('div', { class: 'photos' });
    (room.photos || []).forEach(function (ph) {
      add(grid, h('div', { class: 'photo' }, h('img', { src: ph.thumb, alt: room.name, loading: 'lazy' }),
        h('div', { class: 'bar' },
          ph.cover ? h('span', { class: 'cover' }, '★ First') : h('button', { class: 'ghost', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); call('POST', '/admin/hotels/' + hotel.id + '/photos/' + ph.id + '/cover').then(saved('Cover photo changed.', reload), function (e) { inlineError(b, e.message); }); } }, 'Make first'),
          h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); if (confirm('Delete this photo?')) call('DELETE', '/admin/hotels/' + hotel.id + '/photos/' + ph.id).then(saved('Photo deleted.', reload), function (e) { inlineError(b, e.message); }); } }, 'Delete'))));
    });
    add(wrap, (room.photos || []).length ? grid : h('p', { class: 'muted' }, 'No photos of this room yet. Up to 10.'));
    return wrap;
  }

  function photosPanel(hotel, reload) {
    var wrap = h('div', {});
    var out = h('div', {});
    add(wrap, h('p', { class: 'soft' }, 'The first photo is the cover shown in search results. Use JPEG, PNG or WebP, up to 10 MB each (up to 15 photos). They are shrunk automatically so the app stays fast on mobile data.'));
    var input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true });
    var btn = h('button', {}, 'Upload photos');
    btn.addEventListener('click', function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (!files.length) { clear(out); add(out, msg('err', 'Choose one or more photos first.')); return; }
      btn.disabled = true; clear(out);
      var i = 0;
      (function next() {
        if (i >= files.length) { toast('Photos uploaded.'); reload(); return; }
        var fd = new FormData(); fd.append('photo', files[i]);
        add(out, h('div', { class: 'muted' }, 'Uploading ' + (i + 1) + ' of ' + files.length + '…'));
        call('POST', '/admin/hotels/' + hotel.id + '/photos', fd).then(function () { i++; next(); },
          function (err) { btn.disabled = false; clear(out); add(out, msg('err', files[i].name + ': ' + err.message)); });
      })();
    });
    add(wrap, h('div', { class: 'row' }, input, btn));
    add(wrap, out);
    var grid = h('div', { class: 'photos' });
    hotel.photos.forEach(function (p) {
      add(grid, h('div', { class: 'photo' }, h('img', { src: p.thumb, alt: 'Hotel photo', loading: 'lazy' }),
        h('div', { class: 'bar' },
          p.cover ? h('span', { class: 'cover' }, '★ Cover') : h('button', { class: 'ghost', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); call('POST', '/admin/hotels/' + hotel.id + '/photos/' + p.id + '/cover').then(saved('Cover photo changed.', reload), function (e) { inlineError(b, e.message); }); } }, 'Make cover'),
          h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); if (confirm('Delete this photo?')) call('DELETE', '/admin/hotels/' + hotel.id + '/photos/' + p.id).then(saved('Photo deleted.', reload), function (e) { inlineError(b, e.message); }); } }, 'Delete'))));
    });
    add(wrap, hotel.photos.length ? grid : h('p', { class: 'muted' }, 'No photos yet.'));
    return wrap;
  }

  function when(iso) { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }

  function staffPanel(hotel, reload) {
    var isAdmin = state.role === 'admin';
    var wrap = h('div', {});
    add(wrap, h('p', { class: 'soft' }, isAdmin
      ? 'Owners manage this hotel here and answer booking requests in the hotel app. Receptionists only answer requests in the hotel app. Everyone gets an invitation email and signs in to the hotel app with the email you enter here.'
      : 'Add your receptionists here: they answer booking requests in the hotel app. They get an invitation email and sign in with that email. Owners are added by BOOKADDIS.'));
    if (hotel.staff.length) {
      var table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Person'), h('th', {}, 'Role'), h('th', {}, 'Status'), h('th', {}))));
      var body = h('tbody', {});
      hotel.staff.forEach(function (p) {
        var canRemove = isAdmin || p.role !== 'owner';
        add(body, h('tr', {}, h('td', {}, p.contact), h('td', {}, p.role === 'owner' ? 'Owner' : 'Receptionist'),
          h('td', {}, p.status === 'joined' ? h('span', { class: 'chip active' }, 'Joined ' + when(p.joined_at)) : h('span', { class: 'chip draft' }, 'Invited ' + when(p.invited_at))),
          h('td', {}, canRemove ? h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); if (confirm('Remove ' + p.contact + ' from this hotel?')) call('DELETE', '/admin/hotels/' + hotel.id + '/staff/' + p.user_id).then(saved('Person removed.', reload), function (e) { inlineError(b, e.message); }); } }, 'Remove') : null)));
      });
      add(table, body); add(wrap, h('div', { style: 'overflow-x:auto' }, table));
      add(wrap, h('p', { class: 'muted', style: 'font-size:13px' }, '"Invited" means they have not signed in yet. If they did not receive the email, check their address and spam folder, or remove and add them again.'));
    } else add(wrap, h('p', {}, 'Nobody works for this hotel yet, so booking requests will not reach anyone.'));
    var contact = h('input', { placeholder: 'name@example.com or +2519…' });
    var role = isAdmin ? select([['owner', 'Owner'], ['receptionist', 'Receptionist']], 'owner') : h('input', { value: 'Receptionist', disabled: true });
    var out = h('div', {});
    var btn = h('button', { type: 'submit' }, 'Add and invite');
    add(wrap, h('h3', { style: 'margin-top:24px' }, 'Add a person'));
    add(wrap, h('form', { onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; clear(out);
      call('POST', '/admin/hotels/' + hotel.id + '/staff', { contact: contact.value, role: isAdmin ? role.value : 'receptionist' }).then(saved('Person added and invited.', reload), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
    } }, h('div', { class: 'grid' }, field('Email or phone', contact, 'An email address gets an invitation. A phone number is added without an email.'), field('Role', role)), h('div', { class: 'field' }, btn), out));
    return wrap;
  }

  // Booking alerts: who is told when a request arrives, and when. Owners and platform admins both manage this.
  // The optional alerts a person switched off for themselves in the hotel app (new booking requests cannot be switched off).
  function mutedText(p) {
    var NAMES = { changes: 'cancellations and date changes', disputes: 'disputes', reviews: 'reviews' };
    var off = (p.muted_kinds || []).map(function (k) { return NAMES[k] || k; });
    return off.length ? h('span', { class: 'muted', style: 'font-size:13px' }, 'Off: ' + off.join(', ')) : h('span', { class: 'muted', style: 'font-size:13px' }, 'All on');
  }
  function alertsPanel(hotel, reload) {
    var wrap = h('div', {});
    add(wrap, h('p', { class: 'soft' }, 'When a guest books, the people on duty are alerted on their phones at the same time and the first to answer wins. Five minutes before the request runs out, everyone gets a reminder and the owners get an email.'));
    var mode = select([['everyone', 'Everyone on duty at once'], ['front_desk_first', 'Receptionists first, owners only if nobody answers']], hotel.alert_mode);
    var wait = h('input', { type: 'number', min: '1', max: '10', value: String(hotel.escalate_after_min) });
    var out = h('div', {});
    var save = h('button', { type: 'submit' }, 'Save rules');
    add(wrap, h('form', { onsubmit: function (e) {
      e.preventDefault(); save.disabled = true; clear(out);
      call('PUT', '/admin/hotels/' + hotel.id + '/alerts', { alert_mode: mode.value, escalate_after_min: parseInt(wait.value, 10) || 0 }).then(saved('Alert rules saved.', reload), function (err) { save.disabled = false; add(out, msg('err', err.message)); });
    } }, h('div', { class: 'grid' }, field('Who is alerted first', mode, 'If nobody in that group has the hotel app signed in or is on duty, the next group is alerted straight away.'),
      field('Alert the owners after (minutes)', wait, 'Only for "receptionists first". The request lasts 15 minutes in total.')), h('div', { class: 'field' }, save), out));

    add(wrap, h('h3', { style: 'margin-top:24px' }, 'People and shifts'));
    add(wrap, h('p', { class: 'muted', style: 'font-size:13px' }, 'Shifts use Addis Ababa time. Leave both times empty for always on duty. A shift can pass midnight (22:00 to 06:00). Owners are still alerted outside their shift when nobody else answers; switch their alerts off to stop that.'));
    if (!hotel.staff.length) { add(wrap, h('p', {}, 'Nobody works for this hotel yet, so booking requests will not reach anyone.')); return wrap; }
    var table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Person'), h('th', {}, 'Phone'), h('th', {}, 'Alerts'), h('th', {}, 'From'), h('th', {}, 'Until'), h('th', {}, 'Optional alerts'), h('th', {}))));
    var body = h('tbody', {});
    hotel.staff.forEach(function (p) {
      var on = h('input', { type: 'checkbox' }); on.checked = p.alerts_on;
      var from = h('input', { type: 'time', value: p.shift_start || '' }), to = h('input', { type: 'time', value: p.shift_end || '' });
      var note = h('span', { class: 'muted', style: 'font-size:13px' });
      var canEdit = state.role === 'admin' || p.role !== 'owner' || p.contact === state.contact;
      var btn = h('button', { class: 'secondary', disabled: !canEdit, onclick: function () {
        note.textContent = '';
        call('PUT', '/admin/hotels/' + hotel.id + '/staff/' + p.user_id + '/alerts', { alerts_on: on.checked, shift_start: from.value, shift_end: to.value })
          .then(function () { note.textContent = 'Saved'; }, function (e) { note.textContent = e.message; });
      } }, 'Save');
      add(body, h('tr', {}, h('td', {}, p.contact + (p.role === 'owner' ? ' (owner)' : '')),
        h('td', {}, p.reachable ? h('span', { class: 'chip active' }, 'Signed in') : h('span', { class: 'chip draft' }, 'No phone')),
        h('td', {}, on), h('td', {}, from), h('td', {}, to), h('td', {}, mutedText(p)), h('td', {}, btn, ' ', note)));
    });
    add(table, body); add(wrap, h('div', { style: 'overflow-x:auto' }, table));
    add(wrap, h('p', { class: 'muted', style: 'font-size:13px' }, '"No phone" means the person has not signed in to the hotel app on a phone that allows notifications, so they cannot be alerted.'));
    return wrap;
  }

  var PAYOUTS = [['telebirr', 'Telebirr'], ['cbe_birr', 'CBE Birr'], ['bank_transfer', 'Bank transfer']];

  // The business behind the hotel: platform admins only, because it holds the account the hotel is paid into.
  function businessPanel(hotel, reload) {
    var b = hotel.business || { legal_name: '', license_number: '', tin: '', contact_name: '', contact_phone: '', contact_email: '', payout_method: 'bank_transfer', payout_account_name: '', payout_last4: '' };
    var f = {
      legal: h('input', { value: b.legal_name }), license: h('input', { value: b.license_number }), tin: h('input', { value: b.tin || '' }),
      cname: h('input', { value: b.contact_name }), cphone: h('input', { value: b.contact_phone, placeholder: '+251 9…' }), cmail: h('input', { value: b.contact_email, type: 'email' }),
      method: select(PAYOUTS, b.payout_method), aname: h('input', { value: b.payout_account_name }),
      anumber: h('input', { value: '', autocomplete: 'off', placeholder: hotel.business ? 'Leave empty to keep •••• ' + b.payout_last4 : 'Account or phone number' })
    };
    var out = h('div', {});
    var shown = h('div', {});
    var btn = h('button', { type: 'submit' }, 'Save business details');
    var wrap = h('div', {});
    add(wrap, h('p', { class: 'soft' }, 'Who the business is and where BOOKADDIS pays it. Required before the hotel can be published. The payout account number is stored encrypted; only its last four digits are shown here.'));
    add(wrap, h('form', { onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; clear(out);
      call('PUT', '/admin/hotels/' + hotel.id + '/business', {
        legal_name: f.legal.value, license_number: f.license.value, tin: f.tin.value, contact_name: f.cname.value, contact_phone: f.cphone.value, contact_email: f.cmail.value,
        payout_method: f.method.value, payout_account_name: f.aname.value, payout_account_number: f.anumber.value
      }).then(function () { toast('Saved.'); reload(); }, function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
    } },
      h('div', { class: 'grid' }, field('Legal name of the business', f.legal), field('Trade licence number', f.license), field('Tax number (TIN), optional', f.tin),
        field('Contact person', f.cname), field('Contact phone', f.cphone), field('Contact email', f.cmail)),
      h('h3', { style: 'margin-top:20px' }, 'Where BOOKADDIS pays this hotel'),
      h('div', { class: 'grid' }, field('Method', f.method), field('Name on the account', f.aname), field('Account or phone number', f.anumber)),
      hotel.business ? h('div', { class: 'field' }, h('button', { type: 'button', class: 'secondary', onclick: function () {
        if (!confirm('Show the full account number? This is recorded in the audit log.')) return;
        call('POST', '/admin/hotels/' + hotel.id + '/business/payout/reveal').then(function (res) { clear(shown); add(shown, msg('ok', 'Account number: ' + res.account_number + ' (this view was logged)')); }, function (e) { clear(shown); add(shown, msg('err', e.message)); });
      } }, 'Show the full account number'), shown) : null,
      h('div', { class: 'field' }, btn), out));
    return wrap;
  }

  // ---- payouts (platform admin): who is owed what, and recording a transfer that was made
  // An amount in its own currency (a payment issue can be in a currency other than birr).
  function money(santim, cur) { cur = cur || 'ETB'; return cur + ' ' + ((santim || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function etb(santim) { return 'ETB ' + (santim / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  var METHODS = { telebirr: 'Telebirr', cbe_birr: 'CBE Birr', bank_transfer: 'Bank transfer' };

  // ---- booking lookup (support, finance, super): read-only. A guest's ID is only ever shown as its type and last characters.
  var BOOKING_STATUS = { PAID_AWAITING_HOTEL: 'Waiting for the hotel', CONFIRMED: 'Confirmed', CHECKED_IN: 'Checked in', COMPLETED: 'Completed', EXPIRED: 'Expired', DECLINED_REFUNDED: 'Declined, refunded', CANCELLED_REFUNDED: 'Cancelled, refunded', NO_SHOW: 'No-show', NEEDS_RELOCATION: 'Needs relocation', DISPUTED: 'Disputed' };
  var PAY_METHOD = { online: 'Paid online', pay_at_hotel: 'Pay at hotel' };
  function bookingChip(s) {
    var kind = s === 'PAID_AWAITING_HOTEL' || s === 'NEEDS_RELOCATION' || s === 'DISPUTED' ? 'draft' : s === 'CONFIRMED' || s === 'CHECKED_IN' || s === 'COMPLETED' ? 'active' : 'hidden';
    return h('span', { class: 'chip ' + kind }, BOOKING_STATUS[s] || s);
  }
  // The search box, the list and "Show more" of GET /admin/bookings. With a hotel id it lists that hotel's bookings only (and leaves the hotel column out).
  function bookingsLookup(hotelId) {
    var q = '', cursor = null, seq = 0, timer = null;
    var search = h('input', { type: 'search', placeholder: 'Booking reference (BD-…), guest name, email or phone', 'aria-label': 'Search bookings', maxlength: '100', autocomplete: 'off' });
    var info = h('p', { class: 'muted' }), out = h('div', {}), more = h('div', {});
    var table = null, body = null;
    function newTable() {
      var cols = ['Booking', 'Guest'].concat(hotelId ? [] : ['Hotel']).concat(['Room', 'Stay', 'Total', 'Status']);
      table = h('table', { class: 'bookings' }, h('thead', {}, h('tr', {}, cols.map(function (c) { return h('th', {}, c); }))));
      body = h('tbody', {}); add(table, body);
      clear(out); add(out, h('div', { style: 'overflow-x:auto' }, table));
    }
    function row(b) {
      var idLine = b.id_purged ? 'ID details erased' : b.id_last4 ? (b.id_type ? b.id_type.charAt(0).toUpperCase() + b.id_type.slice(1).replace(/_/g, ' ').replace(/\bid\b/gi, 'ID') : 'ID') + ' ending ' + b.id_last4 : '';
      var pay = [PAY_METHOD[b.payment_method], b.paid_at ? 'paid ' + when(b.paid_at) : '', b.checked_in_at ? 'checked in ' + when(b.checked_in_at) : ''].filter(Boolean).join(' · ');
      var small = function (t) { return t ? h('div', { class: 'muted', style: 'font-size:12px' }, t) : null; };
      var tr = h('tr', {},
        h('td', {}, h('strong', {}, b.reference), small('Booked ' + when(b.created_at))),
        h('td', {}, b.guest_name, small(b.contact), small(b.guest_phone), small(idLine)),
        hotelId ? null : h('td', {}, h('a', { href: '#/hotel/' + b.property_id }, b.property_name)),
        h('td', {}, b.room_name + (b.rooms > 1 ? ' × ' + b.rooms : ''), small(b.guests + ' guest' + (b.guests === 1 ? '' : 's'))),
        h('td', { class: 'nw' }, day(b.check_in) + ' → ' + day(b.check_out), small(b.nights + ' night' + (b.nights === 1 ? '' : 's'))),
        h('td', { class: 'nw' }, money(b.total_santim, b.currency), small(pay)),
        h('td', { class: 'nw' }, bookingChip(b.status)));
      if (!b.messages || !state.can.support) return [tr];
      // The chat between the guest and the hotel, for settling a complaint. It is read only, and each time it is opened is recorded.
      var cell = h('td', { colspan: String(hotelId ? 6 : 7) });
      var sub = h('tr', { class: 'subrow' }, cell); sub.hidden = true;
      var button = h('button', { type: 'button', class: 'secondary', style: 'margin-top:6px' }, 'Read chat (' + b.messages + ')');
      button.addEventListener('click', function () {
        sub.hidden = !sub.hidden;
        button.textContent = sub.hidden ? 'Read chat (' + b.messages + ')' : 'Hide chat';
        if (sub.hidden) return;
        clear(cell); add(cell, h('p', { class: 'muted' }, 'Loading…'));
        call('GET', '/admin/bookings/' + b.id + '/messages').then(function (res) {
          clear(cell);
          add(cell, h('p', { class: 'soft' }, 'Messages between the guest and the hotel. Opening them was recorded in the activity log.'));
          res.messages.forEach(function (m) {
            add(cell, h('div', { class: 'bubble ' + (m.from_hotel ? 'me' : 'them') },
              h('div', { class: 'muted', style: 'font-size:12px' }, (m.from_hotel ? 'Hotel' : 'Guest') + ' · ' + when(m.created_at)),
              h('div', { class: 'chatline' }, m.body)));
          });
        }, function (err) { clear(cell); add(cell, msg('err', err.message)); });
      });
      add(tr.lastChild, h('div', {}, button));
      return [tr, sub];
    }
    function load(more_) {
      var mine = ++seq;
      var path = '/admin/bookings?limit=25' + (q ? '&q=' + encodeURIComponent(q) : '') + (hotelId ? '&property_id=' + encodeURIComponent(hotelId) : '') + (more_ && cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
      if (!more_) { clear(more); clear(out); info.textContent = 'Loading…'; table = null; }
      call('GET', path).then(function (res) {
        if (mine !== seq) return; // a newer search has been sent since
        clear(more);
        if (!more_) {
          info.textContent = '';
          if (!res.items.length) { add(out, h('div', { class: 'card' }, h('p', {}, q ? 'No booking matches "' + q + '".' : 'No bookings yet.'))); return; }
          newTable();
        }
        res.items.forEach(function (b) { add(body, row(b)); });
        cursor = res.next_cursor;
        if (cursor) add(more, h('button', { class: 'secondary', onclick: function () { clear(more); add(more, h('p', { class: 'muted' }, 'Loading…')); load(true); } }, 'Show more'));
      }, function (err) {
        if (mine !== seq) return;
        info.textContent = ''; clear(more);
        if (!more_) clear(out);
        add(more_ ? more : out, msg('err', err.message));
      });
    }
    // Typing waits a moment so one request goes out per pause, not per key.
    search.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { q = search.value.trim(); load(false); }, 300); });
    search.addEventListener('keydown', function (e) { if (e.key === 'Enter') { clearTimeout(timer); q = search.value.trim(); load(false); } });
    load(false);
    return h('div', {}, h('div', { class: 'toolbar' }, search), info, out, more);
  }
  function bookingsView() {
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Bookings'),
      h('p', { class: 'soft' }, 'Look up what happened to a booking. This list only reads: it changes nothing. A guest\'s ID number is never shown here, only its type and last characters. Bookings a guest has started but not paid or sent to the hotel are not listed.'),
      bookingsLookup(null)));
  }

  function payoutsView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var items = [], filter = 'all';
    var owed = function (x) { return x.to_pay_santim > 0; }, owing = function (x) { return x.owes_santim > 0; };
    var bar = pills([['all', 'All', function () { return items.length; }], ['owed', 'BOOKADDIS owes the hotel', function () { return items.filter(owed).length; }], ['owing', 'The hotel owes BOOKADDIS', function () { return items.filter(owing).length; }]],
      function () { return filter; }, function (v) { filter = v; paint(); }, 'Show hotels where');
    var toolbar = h('div', { class: 'toolbar' }, bar.el);
    var list = h('div', {}), reloadFn = null;
    function paint() {
      clear(list);
      var shown = items.filter(function (x) { return filter === 'all' || (filter === 'owed' ? owed(x) : owing(x)); });
      if (!shown.length) add(list, h('div', { class: 'card' }, h('p', {}, filter === 'owed' ? 'BOOKADDIS owes no hotel anything today.' : 'No hotel owes BOOKADDIS anything today.')));
      shown.forEach(function (x) { add(list, payoutCard(x, reloadFn)); });
    }
    function load() {
      call('GET', '/admin/payouts').then(function (res) {
        clear(holder);
        items = res.hotels; reloadFn = load;
        if (!res.hotels.length) { add(holder, h('div', { class: 'card' }, h('p', {}, 'No hotel has earned anything yet. Money appears here once a hotel accepts a booking that was paid online.'))); return; }
        add(holder, h('p', { class: 'soft' }, 'To pay is what BOOKADDIS owes a hotel today: bookings where the guest has checked in or the stay is over, minus what was already paid. Money for stays still to come is not payable yet, because the guest can still cancel. Make the transfer yourself (bank or Telebirr), then record it here with its reference.'));
        bar.draw(); paint();
        add(holder, toolbar, list);
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Payouts'), holder));
  }

  // The statement of one month as a CSV file: fetched with the admin's token and saved by the browser.
  function downloadStatement(hotelId, month, out) {
    clear(out);
    fetch(API + '/admin/hotels/' + hotelId + '/statements?format=csv&month=' + encodeURIComponent(month), { headers: { Authorization: 'Bearer ' + state.token } }).then(function (res) {
      if (!res.ok) return res.json().then(function (j) { throw new Error((j.error && j.error.message) || 'Could not get the statement'); });
      return res.blob();
    }).then(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'bookaddis-statement-' + month + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (err) { add(out, msg('err', err.message)); });
  }

  function receiptBlock(x, reload) {
    var amount = h('input', { value: String(x.owes_santim / 100), inputmode: 'decimal', placeholder: 'Amount in birr' });
    var ref = h('input', { placeholder: 'Bank transaction reference' });
    var note = h('input', { placeholder: 'Optional note' });
    var out = h('div', {});
    var btn = h('button', { type: 'submit' }, 'Record payment received');
    return h('div', { class: 'card', style: 'background:var(--soft,#fff7e6)' },
      h('h3', {}, 'This hotel owes BOOKADDIS ' + etb(x.owes_santim)),
      h('p', { class: 'soft' }, 'The commission on its pay-at-hotel stays is more than BOOKADDIS owes it. When the hotel has paid, record the transfer here: it lowers what it owes.'),
      h('form', { onsubmit: function (e) {
        e.preventDefault(); clear(out);
        var santim = Math.round(parseFloat(String(amount.value).replace(/,/g, '')) * 100);
        if (!(santim > 0)) { add(out, msg('err', 'Enter the amount in birr.')); return; }
        if (!confirm('Record ' + etb(santim) + ' received from ' + x.name + '? Make sure the money has really arrived.')) return;
        btn.disabled = true;
        call('POST', '/admin/hotels/' + x.id + '/receipts', { amount_santim: santim, reference: ref.value, note: note.value }).then(saved('Payment recorded.', reload), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
      } }, h('div', { class: 'grid' }, field('Amount (birr)', amount), field('Transfer reference', ref), field('Note', note)), h('div', { class: 'field' }, btn), out));
  }

  function statementBlock(x) {
    var now = new Date(); now.setMonth(now.getMonth() - 1);
    var month = h('input', { type: 'month', value: now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') });
    var out = h('div', {});
    return h('div', { class: 'field' }, h('label', {}, 'Monthly statement'),
      h('div', { class: 'row' }, month, ' ', h('button', { class: 'secondary', type: 'button', onclick: function () { downloadStatement(x.id, month.value, out); } }, 'Download CSV')), out);
  }

  function payoutCard(x, reload) {
    var amount = h('input', { value: x.to_pay_santim ? String(x.to_pay_santim / 100) : '', inputmode: 'decimal', placeholder: 'Amount in birr' });
    var ref = h('input', { placeholder: 'Bank or Telebirr transaction reference' });
    var note = h('input', { placeholder: 'Optional note' });
    var out = h('div', {});
    var history = h('div', {});
    var btn = h('button', { type: 'submit', disabled: !x.to_pay_santim || !x.has_business }, 'Record payout');
    var card = h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('h3', {}, x.name), x.has_business ? h('span', { class: 'soft' }, METHODS[x.payout_method] + ' · ' + x.payout_account_name + ' ••••' + x.payout_last4) : h('span', { class: 'chip draft' }, 'No business details')),
      h('div', { class: 'grid', style: 'margin-top:12px' },
        field('To pay now', h('strong', {}, etb(x.to_pay_santim))),
        field('After check-in (not payable yet)', h('span', {}, etb(x.upcoming_santim))),
        x.held_santim ? field('On hold (new hotel or dispute)', h('span', {}, etb(x.held_santim))) : null,
        field('Paid so far', h('span', {}, etb(x.paid_santim) + (x.last_paid_at ? ' · last ' + when(x.last_paid_at) : ''))),
        x.received_santim ? field('Received from the hotel', h('span', {}, etb(x.received_santim))) : null),
      x.has_business ? null : h('p', { class: 'muted' }, 'Add the hotel\'s business and payout details (hotel page, Business tab) before paying it.'),
      x.owes_santim > 0 ? receiptBlock(x, reload) : null,
      statementBlock(x),
      h('form', { onsubmit: function (e) {
        e.preventDefault(); clear(out);
        var santim = Math.round(parseFloat(String(amount.value).replace(/,/g, '')) * 100);
        if (!(santim > 0)) { add(out, msg('err', 'Enter the amount in birr.')); return; }
        if (!confirm('Record a payout of ' + etb(santim) + ' to ' + x.name + '? Make sure the transfer has really been sent.')) return;
        btn.disabled = true;
        call('POST', '/admin/hotels/' + x.id + '/payouts', { amount_santim: santim, reference: ref.value, note: note.value }).then(saved('Payout recorded.', reload), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
      } }, h('div', { class: 'grid' }, field('Amount (birr)', amount), field('Transfer reference', ref), field('Note', note)), h('div', { class: 'field' }, btn), out),
      h('button', { class: 'ghost', onclick: function () {
        clear(history);
        call('GET', '/admin/hotels/' + x.id + '/payouts').then(function (res) {
          if (!res.payouts.length) { add(history, h('p', { class: 'muted' }, 'No payouts recorded yet.')); return; }
          var table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Amount'), h('th', {}, 'Method'), h('th', {}, 'Reference'), h('th', {}, 'Note'))));
          var body = h('tbody', {});
          res.payouts.forEach(function (p) { add(body, h('tr', {}, h('td', {}, new Date(p.paid_at).toLocaleString()), h('td', {}, etb(p.amount_santim)), h('td', {}, METHODS[p.method] || p.method), h('td', {}, p.reference), h('td', {}, p.note || ''))); });
          add(table, body); add(history, h('div', { style: 'overflow-x:auto' }, table));
        }, function (err) { add(history, msg('err', err.message)); });
      } }, 'Show payout history'),
      history);
    return card;
  }

  // ---- coupons (platform admin)
  function couponRule(c) {
    var what = c.kind === 'percent' ? (c.value / 100) + '% off' : birr(c.value) + ' ETB off';
    var bits = [what];
    if (c.max_discount_santim) bits.push('at most ' + birr(c.max_discount_santim) + ' ETB');
    if (c.min_subtotal_santim) bits.push('from ' + birr(c.min_subtotal_santim) + ' ETB');
    if (c.first_booking_only) bits.push('first booking only');
    bits.push(c.per_user_limit + ' per guest');
    if (c.max_uses) bits.push(c.max_uses + (c.max_uses === 1 ? ' use' : ' uses') + ' in all');
    if (c.starts_on || c.ends_on) bits.push((c.starts_on || '…') + ' to ' + (c.ends_on || '…'));
    bits.push(c.property_name || 'every hotel');
    return bits.join(' · ');
  }

  // Member tiers: a guest moves up by the number of different hotels they have finished a stay at.
  // Only a super admin can change them; other admins see them.
  function loyaltyView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var canEdit = state.adminRole === 'super';
    function load() {
      call('GET', '/admin/loyalty').then(function (res) {
        clear(holder);
        add(holder, h('p', { class: 'soft' }, 'A guest moves up when they have finished stays at this many different hotels. The discount comes off the room price at checkout when they pay online and use no coupon. BOOKADDIS pays it, and the hotel keeps its full share.'));
        var out = h('div', {});
        var rows = res.tiers.map(function (t) {
          return { name: h('input', { value: t.name, disabled: !canEdit }), min: h('input', { value: String(t.min_hotels), inputmode: 'numeric', style: 'width:110px', disabled: !canEdit }), pct: h('input', { value: String(t.discount_bps / 100), inputmode: 'decimal', style: 'width:110px', disabled: !canEdit }) };
        });
        var table = h('table', {}, h('thead', {}, h('tr', {}, ['Tier name', 'Different hotels to reach it', 'Discount (%)'].map(function (x) { return h('th', {}, x); }))));
        var body = h('tbody', {});
        rows.forEach(function (r) { add(body, h('tr', {}, h('td', {}, r.name), h('td', {}, r.min), h('td', {}, r.pct))); });
        add(table, body);
        add(holder, h('div', { style: 'overflow-x:auto' }, table));
        if (canEdit) {
          var save = h('button', { type: 'button', onclick: function () {
            save.disabled = true; clear(out);
            var tiers = rows.map(function (r) { return { name: r.name.value.trim(), min_hotels: parseInt(r.min.value, 10), discount_bps: Math.round(parseFloat(r.pct.value) * 100) }; });
            call('PUT', '/admin/loyalty', { tiers: tiers }).then(function () { add(out, msg('ok', 'Saved.')); save.disabled = false; }, function (err) { save.disabled = false; add(out, msg('err', err.message)); });
          } }, 'Save tiers');
          add(holder, h('div', { class: 'field' }, save), out);
        } else {
          add(holder, h('p', { class: 'muted' }, 'Only a super admin can change the tiers.'));
        }
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Member tiers'), holder));
  }

  function couponsView() {
    var edit = can('coupons_write'); // super admins; the others only read
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    function load() {
      call('GET', '/admin/coupons').then(function (res) {
        clear(holder);
        if (!res.coupons.length) add(holder, h('div', { class: 'card' }, h('p', {}, edit ? 'No coupons yet. Create the first one below.' : 'No coupons yet.')));
        res.coupons.forEach(function (c) {
          var btn = h('button', { class: 'secondary', onclick: function () {
            btn.disabled = true; inlineError(btn, '');
            call('PUT', '/admin/coupons/' + c.id, { kind: c.kind, value: c.value, max_discount_santim: c.max_discount_santim, min_subtotal_santim: c.min_subtotal_santim, description: c.description,
              starts_on: c.starts_on || '', ends_on: c.ends_on || '', max_uses: c.max_uses, per_user_limit: c.per_user_limit, first_booking_only: c.first_booking_only, property_id: c.property_id || '', active: !c.active })
              .then(saved('Saved.', load), function (e) { btn.disabled = false; inlineError(btn, e.message); });
          } }, c.active ? 'Switch off' : 'Switch on');
          if (!edit) btn = null;
          add(holder, h('div', { class: 'card' }, h('div', { class: 'row between' },
            h('div', {}, h('h3', {}, c.code), h('div', { class: 'soft' }, couponRule(c)), h('div', { class: 'muted' }, 'Used ' + c.uses + ' time' + (c.uses === 1 ? '' : 's') + ' · BOOKADDIS paid ' + birr(c.discounted_santim) + ' ETB in discounts')),
            h('div', {}, h('span', { class: 'chip ' + (c.active ? 'active' : 'hidden') }, c.active ? 'On' : 'Off'), ' ', btn))));
        });
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    load();

    var f = {
      code: h('input', { placeholder: 'WELCOME10', maxlength: '20', style: 'text-transform:uppercase' }), kind: select([['percent', 'Percent off'], ['fixed', 'Fixed amount off']], 'percent'),
      value: h('input', { inputmode: 'decimal', placeholder: '10 (percent) or 200 (birr)' }), max: h('input', { inputmode: 'decimal', placeholder: 'optional, birr' }),
      min: h('input', { inputmode: 'decimal', placeholder: 'optional, birr' }), starts: h('input', { type: 'date' }), ends: h('input', { type: 'date' }),
      uses: h('input', { inputmode: 'numeric', placeholder: 'optional' }), per: h('input', { inputmode: 'numeric', value: '1' }),
      first: h('input', { type: 'checkbox' }), hotel: select([['', 'Every hotel']], ''), desc: h('input', { placeholder: 'optional note for your team' })
    };
    call('GET', '/admin/hotels').then(function (res) {
      res.items.forEach(function (x) { add(f.hotel, h('option', { value: x.id }, x.name + ' (' + x.city + ')')); });
    }, function () { /* the coupon can still be made for every hotel */ });
    // Nothing is carried over from one coupon to the next: a limit or "first booking only" left behind would silently shape the new one.
    function blank() {
      ['code', 'value', 'max', 'min', 'starts', 'ends', 'uses', 'desc', 'hotel'].forEach(function (k) { f[k].value = ''; });
      f.kind.value = 'percent'; f.per.value = '1'; f.first.checked = false;
    }
    var out = h('div', {});
    var btn = h('button', { type: 'submit' }, 'Create coupon');
    var form = h('form', { onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; clear(out);
      var v = parseFloat(String(f.value.value).replace(/,/g, ''));
      var body = {
        code: f.code.value, kind: f.kind.value, value: isNaN(v) ? 0 : (f.kind.value === 'percent' ? Math.round(v * 100) : Math.round(v * 100)),
        max_discount_santim: optionalBirr(f.max.value), min_subtotal_santim: optionalBirr(f.min.value) || 0, description: f.desc.value,
        starts_on: f.starts.value, ends_on: f.ends.value, max_uses: parseInt(f.uses.value, 10) || null, per_user_limit: parseInt(f.per.value, 10) || 1,
        first_booking_only: f.first.checked, property_id: f.hotel.value.trim(), active: true
      };
      call('POST', '/admin/coupons', body).then(function () { btn.disabled = false; blank(); toast('Coupon created.'); load(); }, function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
    } },
      h('div', { class: 'grid' }, field('Code', f.code, 'Letters and digits. Guests type it at checkout.'), field('Type', f.kind), field('Value', f.value, 'Percent: 10 means 10%. Fixed: an amount in birr.'),
        field('Most it can take off (birr)', f.max), field('Smallest booking it applies to (birr)', f.min), field('First day', f.starts), field('Last day', f.ends),
        field('Uses in total', f.uses), field('Uses per guest', f.per), field('Hotel', f.hotel), field('Note', f.desc)),
      h('div', { class: 'field' }, h('label', { class: 'check' }, f.first, 'First booking only')),
      h('div', { class: 'field' }, btn), out);
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Coupons'),
      h('p', { class: 'soft' }, 'The discount comes off the room price before VAT. BOOKADDIS pays for it: the hotel still receives its full share. Coupons work with online payment only.'),
      holder, edit ? h('div', { class: 'card' }, h('h3', {}, 'Create a coupon'), form) : h('p', { class: 'muted' }, 'Only a super admin can create or switch off coupons.')));
  }

  // ---- payment issues (platform admin): payments a person must look at
  function issuesView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    function load() {
      call('GET', '/admin/payment-issues').then(function (res) {
        clear(holder);
        if (!res.issues.length) { add(holder, h('div', { class: 'card' }, h('p', {}, 'No payment problems. Every payment matched what was asked.'))); return; }
        res.issues.forEach(function (i) {
          var d = i.details || {};
          var card = h('div', { class: 'card' },
            h('div', { class: 'row between' }, h('h3', {}, i.booking_code + ' · ' + i.hotel),
              h('span', { class: 'chip ' + (i.resolved_at ? 'active' : 'draft') }, i.resolved_at ? 'Resolved' : 'Needs a person')),
            h('p', {}, 'Guest: ' + i.guest_name),
            h('p', {}, 'Asked: ' + money(d.asked_santim, d.asked_currency) + ' · the gateway reports: ' + money(d.paid_santim, d.paid_currency) +
              (d.paid_currency === d.asked_currency && d.paid_santim < d.asked_santim ? ' (' + money(d.asked_santim - d.paid_santim, d.asked_currency) + ' short)' :
               d.paid_currency === d.asked_currency && d.paid_santim > d.asked_santim ? ' (' + money(d.paid_santim - d.asked_santim, d.asked_currency) + ' too much)' :
               d.paid_currency !== d.asked_currency ? ' (wrong currency)' : '')),
            d.gateway_ref ? h('p', { class: 'muted' }, 'Gateway reference: ' + d.gateway_ref) : null,
            h('p', { class: 'muted' }, 'Raised ' + when(i.created_at) + (i.resolved_at ? ' · resolved by ' + i.resolved_by + ': ' + i.note : '')));
          if (!i.resolved_at) {
            var note = h('input', { placeholder: 'What did you decide? For example: refunded the guest and called them', maxlength: '1000' });
            var out = h('div', {});
            var btn = h('button', { onclick: function () {
              btn.disabled = true; clear(out);
              call('POST', '/admin/payment-issues/' + i.id + '/resolve', { note: note.value }).then(saved('Saved.', load), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
            } }, 'Mark resolved');
            add(card, h('div', { class: 'field' }, h('label', {}, 'Decision'), note), btn, out);
          }
          add(holder, card);
        });
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Payment issues'),
      h('p', { class: 'soft' }, 'A guest paid, but the amount or currency is not what BOOKADDIS asked for. The booking is NOT confirmed. Decide with the guest whether to refund or ask for the difference, then write what you decided.'),
      holder));
  }

  // ---- support (platform admin): guests' questions and problems
  var kindLabel = { question: 'Question', problem: 'Problem', dispute: 'Dispute', relocation: 'Hotel cannot host the guest' };
  // Plain words for the codes a support request carries (the guest's reason, the outcome, the request and booking status).
  var ticketStatusLabel = { open: 'Needs an answer', answered: 'Waiting for the guest', closed: 'Closed' };
  var bookingStatusLabel = { HELD: 'Held, not paid yet', PAID_AWAITING_HOTEL: 'Paid, waiting for the hotel', CONFIRMED: 'Confirmed', CHECKED_IN: 'Checked in', COMPLETED: 'Completed',
    NO_SHOW: 'No-show', DISPUTED: 'Disputed', NEEDS_RELOCATION: 'Needs a new hotel', EXPIRED: 'Expired', DECLINED_REFUNDED: 'Declined by the hotel', CANCELLED_REFUNDED: 'Cancelled' };
  var reasonLabel = { not_as_described: 'The stay was not as described', refused_entry: 'The hotel refused a room', charged_wrong: 'Charged the wrong amount',
    no_show_wrong: 'Marked as a no-show but came', other: 'Something else' };
  var outcomeLabel = { rejected: 'Not upheld', refunded_hotel_pays: 'Refunded in full, the hotel pays', refunded_platform_pays: 'Refunded in full, BOOKADDIS pays',
    refunded_partial_hotel_pays: 'Refunded in part, the hotel pays', refunded_partial_platform_pays: 'Refunded in part, BOOKADDIS pays', withdrawn: 'Withdrawn by the guest',
    relocation_restored: 'Restored: the hotel can host after all', relocation_refunded: 'Refunded in full, the hotel pays' };
  function day(d) { return d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  // What the Support list can show; the counts on Analytics link to the matching choice (#/support?show=dispute).
  var supportShows = [['waiting', 'Not closed yet'], ['requests', 'Questions and problems'], ['dispute', 'Disputes'], ['relocation', 'Guests to move'], ['all', 'Everything, closed too']];
  function supportShown(t, show) {
    if (show === 'all') return true;
    if (t.status === 'closed') return false;
    if (show === 'requests') return t.kind === 'question' || t.kind === 'problem';
    if (show === 'dispute' || show === 'relocation') return t.kind === show;
    return true;
  }
  function supportView() {
    var m = /[?&]show=([a-z]+)/.exec(location.hash);
    var show = m && supportShows.some(function (x) { return x[0] === m[1]; }) ? m[1] : 'all';
    var pick = h('select', { onchange: function () { go(pick.value === 'all' ? '#/support' : '#/support?show=' + pick.value); } });
    supportShows.forEach(function (x) { add(pick, h('option', { value: x[0], selected: x[0] === show ? 'selected' : null }, x[1])); });
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    call('GET', '/admin/support/tickets').then(function (res) {
      clear(holder);
      var list = res.tickets.filter(function (t) { return supportShown(t, show); });
      if (!list.length) { add(holder, h('div', { class: 'card' }, h('p', {}, res.tickets.length ? 'Nothing to show here.' : 'No support requests yet.'))); return; }
      list.forEach(function (t) {
        var label = t.status === 'open' ? 'Needs an answer' : t.status === 'answered' ? 'Waiting for the guest' : 'Closed';
        add(holder, h('div', { class: 'card', style: 'cursor:pointer', onclick: function () { go('#/support/' + t.id); } },
          h('div', { class: 'row between' }, h('h3', {}, t.subject), h('span', { class: 'chip ' + (t.status === 'open' ? 'draft' : 'active') }, label)),
          h('p', { class: 'muted' }, (kindLabel[t.kind] || t.kind) + ' · ' + (t.hotel ? 'hotel staff of ' + t.hotel + ' (' + t.guest + ')' : t.guest) + (t.booking_code ? ' · booking ' + t.booking_code : '') + ' · ' + when(t.updated_at)),
          h('p', {}, t.preview)));
      });
    }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Support'),
      h('p', { class: 'soft' }, 'Questions and problems from guests and hotels, newest activity first. Open one to answer it. They are emailed your answer.'),
      h('div', { class: 'field' }, h('label', {}, 'Show'), pick), holder));
  }

  function ticketView(id) {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    function load() {
      call('GET', '/admin/support/tickets/' + id).then(function (res) {
        var t = res.ticket;
        clear(holder);
        add(holder, h('div', { class: 'card' },
          h('div', { class: 'row between' }, h('h3', {}, t.subject), h('span', { class: 'chip ' + (t.status === 'closed' ? 'active' : 'draft') }, ticketStatusLabel[t.status] || t.status)),
          h('p', { class: 'muted' }, (kindLabel[t.kind] || t.kind) + ' · ' + (t.hotel ? 'hotel staff of ' + t.hotel + ' (' + t.guest + ')' : t.guest) + (t.booking_code ? ' · booking ' + t.booking_code : '') + ' · opened ' + when(t.created_at))));
        if (t.booking) {
          var bk = t.booking;
          add(holder, h('div', { class: 'card' },
            h('h3', {}, 'The booking'),
            h('p', {}, bk.hotel + ' · ' + day(bk.check_in) + ' to ' + day(bk.check_out) + ' · ' + (bookingStatusLabel[bk.status] || bk.status) + (bk.disputed_from ? ' (was ' + (bookingStatusLabel[bk.disputed_from] || bk.disputed_from) + ')' : '')),
            h('p', {}, bk.paid_santim ? 'Paid online: ' + etb(bk.paid_santim) + (bk.status === 'CANCELLED_REFUNDED' ? ' (refunded)' : '') : 'Nothing was paid online.'),
            bk.refunded_santim ? h('p', {}, 'Already refunded in part: ' + etb(bk.refunded_santim) + ' · still refundable: ' + etb(bk.left_santim)) : null,
            t.reason ? h('p', { class: 'muted' }, 'Reason chosen by the guest: ' + (reasonLabel[t.reason] || t.reason)) : null,
            t.outcome ? h('p', {}, 'Outcome: ' + (outcomeLabel[t.outcome] || t.outcome)) : null));
        }
        t.messages.forEach(function (m) {
          add(holder, h('div', { class: 'card', style: m.from_staff ? 'background:var(--soft,#f3f6fb)' : '' },
            h('p', { class: 'muted' }, (m.role === 'hotel' ? 'Hotel (' + m.author.replace(/^hotel:/, '') + ')' : m.role === 'support' ? 'Support (' + m.author + ')' : (t.hotel ? 'Hotel staff' : 'Guest')) + ' · ' + when(m.created_at)),
            h('p', { style: 'white-space:pre-wrap' }, m.body)));
        });
        if (t.status !== 'closed') {
          var box = h('textarea', { rows: '4', maxlength: '2000', placeholder: 'Write your answer' });
          var out = h('div', {});
          var send = h('button', { onclick: function () {
            send.disabled = true; clear(out);
            call('POST', '/admin/support/tickets/' + id + '/reply', { message: box.value }).then(saved('Answer sent.', load), function (err) { send.disabled = false; add(out, msg('err', err.message)); });
          } }, 'Send answer');
          var close = (t.kind === 'dispute' || t.kind === 'relocation') ? null : h('button', { class: 'secondary', onclick: function () {
            if (!confirm('Close this request without answering? They can still start a new one.')) return;
            close.disabled = true;
            call('POST', '/admin/support/tickets/' + id + '/close').then(saved('Request closed.', load), function (err) { close.disabled = false; add(out, msg('err', err.message)); });
          } }, 'Close without answering');
          add(holder, h('div', { class: 'card' }, h('div', { class: 'field' }, h('label', {}, 'Your answer'), box), send, close ? ' ' : null, close, out));
          var partialOK = ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW'].indexOf(t.booking ? t.booking.status : '') >= 0;
          if (t.kind !== 'dispute' && t.booking && partialOK && t.booking.left_santim > 0) {
            var gPayer = h('select', {}, h('option', { value: 'platform' }, 'BOOKADDIS pays (the hotel keeps its share)'), h('option', { value: 'hotel' }, 'The hotel pays its share of it'));
            var gAmount = h('input', { type: 'number', step: '0.01', min: '0.01', placeholder: 'Amount in birr' });
            var gWhy = h('textarea', { rows: '2', maxlength: '1000', placeholder: 'The reason. The guest reads it.' });
            var gOut = h('div', {});
            var gBtn = h('button', { class: 'secondary', onclick: function () {
              if (!confirm('Refund part of the payment to the guest? This cannot be undone.')) return;
              gBtn.disabled = true; clear(gOut);
              call('POST', '/admin/support/tickets/' + id + '/refund', { payer: gPayer.value, amount_santim: Math.round(parseFloat(gAmount.value) * 100), note: gWhy.value }).then(saved('Saved.', load), function (err) { gBtn.disabled = false; add(gOut, msg('err', err.message)); });
            } }, 'Refund this part');
            add(holder, h('div', { class: 'card' }, h('h3', {}, 'Refund part of the payment'),
              h('p', { class: 'soft' }, 'A goodwill credit: the booking stands. The amount must be less than the ' + etb(t.booking.left_santim) + ' still paid; to give everything back, cancel the booking instead.'),
              h('div', { class: 'field' }, h('label', {}, 'Who pays'), gPayer), h('div', { class: 'field' }, h('label', {}, 'Amount'), gAmount), h('div', { class: 'field' }, h('label', {}, 'Reason'), gWhy), gBtn, gOut));
          }
          if (t.kind === 'relocation') {
            var rOutcome = h('select', {},
              h('option', { value: 'restored' }, 'Restore: the hotel can host the guest after all (the booking is confirmed again)'),
              h('option', { value: 'refunded' }, 'Refund in full: no other place was found (the hotel bears the refund)'));
            var rWhy = h('textarea', { rows: '3', maxlength: '1000', placeholder: 'What was decided. The guest reads it.' });
            var rOut = h('div', {});
            var rBtn = h('button', { onclick: function () {
              if (!confirm('Settle this relocation? A refund cannot be undone.')) return;
              rBtn.disabled = true; clear(rOut);
              call('POST', '/admin/support/tickets/' + id + '/relocation', { outcome: rOutcome.value, note: rWhy.value }).then(saved('Saved.', load), function (err) { rBtn.disabled = false; add(rOut, msg('err', err.message)); });
            } }, 'Settle the relocation');
            add(holder, h('div', { class: 'card' }, h('h3', {}, 'Settle the relocation'),
              h('p', { class: 'soft' }, 'The hotel told BOOKADDIS it cannot host this guest. Find the guest another place and tell them in the answer box above, then settle it here. The guest can also cancel for a full refund at any time.'),
              h('div', { class: 'field' }, h('label', {}, 'Outcome'), rOutcome), h('div', { class: 'field' }, h('label', {}, 'Reason'), rWhy), rBtn, rOut));
          }
          if (t.kind === 'dispute') {
            var paid = t.booking && t.booking.paid_santim > 0;
            var outcome = h('select', {},
              h('option', { value: 'rejected' }, 'Reject: nothing changes, the booking goes back to what it was'),
              paid ? h('option', { value: 'refunded_hotel_pays' }, 'Refund in full: the hotel pays (its share and our commission are reversed)') : null,
              paid ? h('option', { value: 'refunded_platform_pays' }, 'Refund in full: BOOKADDIS pays (the hotel keeps its share)') : null,
              paid ? h('option', { value: 'refunded_partial_hotel_pays' }, 'Refund part: the hotel pays its share of it, the booking stands') : null,
              paid ? h('option', { value: 'refunded_partial_platform_pays' }, 'Refund part: BOOKADDIS pays, the booking stands') : null);
            var amountBox = h('input', { type: 'number', step: '0.01', min: '0.01', placeholder: 'Amount in birr (for a part refund)' });
            var why = h('textarea', { rows: '3', maxlength: '1000', placeholder: 'The reason for your decision. The guest reads it.' });
            var dout = h('div', {});
            var decide = h('button', { onclick: function () {
              if (!confirm('Settle this dispute? This closes it, and a refund cannot be undone.')) return;
              decide.disabled = true; clear(dout);
              var body = { outcome: outcome.value, note: why.value };
              if (outcome.value.indexOf('refunded_partial_') === 0) body.amount_santim = Math.round(parseFloat(amountBox.value) * 100);
              call('POST', '/admin/support/tickets/' + id + '/resolve', body).then(saved('Saved.', load), function (err) { decide.disabled = false; add(dout, msg('err', err.message)); });
            } }, 'Settle the dispute');
            add(holder, h('div', { class: 'card' }, h('h3', {}, 'Decision'),
              h('p', { class: 'soft' }, 'The booking stays frozen (no money is released to the hotel) until you decide. A part refund returns part of the payment and the booking stands.'),
              h('div', { class: 'field' }, h('label', {}, 'Outcome'), outcome), h('div', { class: 'field' }, h('label', {}, 'Amount to refund (part refunds only)'), amountBox), h('div', { class: 'field' }, h('label', {}, 'Reason'), why), decide, dout));
          }
        }
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/support'); } }, '← All requests'), holder));
  }

  // ---- hotel changes (super admin): what hotels' owners changed through the hotel portal, and what BOOKADDIS staff changed
  function activityView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var only = h('input', { type: 'checkbox', checked: true });
    function load() {
      call('GET', '/admin/activity?limit=200' + (only.checked ? '&by=hotel' : '')).then(function (res) {
        clear(holder);
        if (!res.items.length) { add(holder, h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Nothing yet.'))); return; }
        var table = h('table', {}, h('thead', {}, h('tr', {}, ['When', 'Hotel', 'Who', 'What'].map(function (t) { return h('th', {}, t); }))));
        var body = h('tbody', {});
        res.items.forEach(function (a) {
          var d = a.details || {};
          var extra = [];
          if (d.name) extra.push(d.name);
          if (d.price_santim) extra.push('ETB ' + Math.round(d.price_santim / 100));
          if (a.action === 'admin_hotel_updated' && d.changed) extra.push(d.changed.length ? 'changed: ' + d.changed.join(', ') : 'nothing changed');
          else if (d.status && a.action === 'admin_hotel_updated') extra.push('status ' + d.status);
          add(body, h('tr', {}, h('td', {}, new Date(a.at).toLocaleString()), h('td', {}, a.hotel ? h('a', { href: '#/hotel/' + a.property_id }, a.hotel) : ''),
            h('td', {}, a.who, ' ', h('span', { class: 'chip ' + (a.by_hotel ? 'draft' : 'active') }, a.by_hotel ? 'Hotel' : 'BOOKADDIS')), h('td', {}, a.description || a.action, extra.length ? ' (' + extra.join(', ') + ')' : '')));
        });
        add(table, body);
        add(holder, h('div', { class: 'card' }, h('div', { style: 'overflow-x:auto' }, table)));
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    only.addEventListener('change', load);
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Hotel changes'),
      h('p', { class: 'soft' }, 'Hotels change their own rooms, prices, photos and team in the hotel portal and it goes live at once. This is the record of those changes.'),
      h('label', { class: 'check' }, only, 'Show only changes made by hotels'), holder));
  }

  // ---- exchange rates (platform admin): USD and EUR shown next to ETB prices
  function ratesView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var note = h('div', {});
    var force = h('input', { type: 'checkbox' });
    var edit = can('rates_write'); // finance and super admins; the others only read
    function load() {
      call('GET', '/admin/rates').then(function (res) {
        clear(holder);
        var byCur = {};
        res.rates.forEach(function (r) { byCur[r.currency] = r; });
        if (!edit) {
          add(holder, h('p', { class: 'muted' }, 'Only a finance or super admin can change the rates.'));
        } else if (res.feed) {
          var fetchBtn;
          add(holder, h('div', { class: 'card' },
            h('h3', {}, 'Fetch current rates'),
            h('p', { class: 'soft' }, 'Fills every currency nobody typed (and any rate that went out of date) from a public exchange-rate feed. A rate you typed yourself is left alone, unless you tick the box. This also happens by itself once a day. Rates by ExchangeRate-API.'),
            h('label', { class: 'row' }, force, ' Replace the rates I typed as well'),
            fetchBtn = h('button', { onclick: function () {
              clear(note); fetchBtn.disabled = true;
              call('POST', '/admin/rates/refresh', { force: force.checked }).then(function (r) {
                add(note, msg('ok', r.written.length + ' rate' + (r.written.length === 1 ? '' : 's') + ' updated' + (r.left_alone.length ? ', ' + r.left_alone.length + ' typed rate' + (r.left_alone.length === 1 ? '' : 's') + ' left as they were' : '') + '.'));
                load();
              }, function (err) { fetchBtn.disabled = false; add(note, msg('err', err.message)); });
            } }, 'Fetch current rates'), note));
        } else {
          add(holder, h('div', { class: 'card' }, h('p', { class: 'soft' }, 'The exchange-rate feed is switched off on this server (FX_FEED_URL is empty), so every rate is typed by hand.')));
        }
        var table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Currency'), h('th', {}, 'Birr for 1 unit'), h('th', {}, 'Status'), h('th', {}, 'Set'), h('th', {}, ''))));
        var body = h('tbody', {});
        res.supported.forEach(function (cur) {
          var r = byCur[cur];
          var input = h('input', { type: 'number', step: '0.0001', min: '0.01', placeholder: 'Birr for 1 ' + cur, value: r ? String(r.birr_per_unit) : '', style: 'width:130px', disabled: !edit });
          var saveBtn = edit ? h('button', { class: 'secondary', onclick: function () { save(false); } }, 'Save') : null;
          var out = h('div', {});
          function save(confirmed) {
            clear(out); saveBtn.disabled = true;
            call('PUT', '/admin/rates/' + cur, { birr_per_unit: parseFloat(input.value), confirm: confirmed === true }).then(saved('Saved.', load), function (err) {
              saveBtn.disabled = false;
              if (err.code === 'RATE_JUMP' && confirm(err.message + '\n\nSave it anyway?')) return save(true);
              add(out, msg('err', err.message));
            });
          }
          var status = !r ? h('span', { class: 'chip draft' }, 'Not set') : r.stale ? h('span', { class: 'chip draft' }, 'Out of date') : h('span', { class: 'chip active' }, 'Shown to guests');
          var by = r ? (r.updated_by && r.updated_by.indexOf('feed:') === 0 ? 'feed, ' : 'typed, ') + when(r.updated_at) : '';
          add(body, h('tr', {}, h('td', {}, h('strong', {}, cur)), h('td', {}, input), h('td', {}, status), h('td', { class: 'soft' }, by), h('td', {}, saveBtn, out)));
        });
        add(table, body);
        add(holder, h('div', { class: 'card', style: 'overflow-x:auto' }, table));
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Exchange rates'),
      h('p', { class: 'soft' }, 'Guests can choose to see prices in about thirty currencies (dollars, euros, pounds, dirhams, riyals and more) next to the birr price. It is only a guide: BOOKADDIS always charges and refunds in birr. A rate you do not update for 30 days stops being shown, and the currency leaves the guests\' list.'),
      holder));
  }

  // ---- calls (platform admin): how often guests tap "Call the hotel" on a confirmed booking
  function callsView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var days = h('select', {}, h('option', { value: '7' }, 'Last 7 days'), h('option', { value: '30', selected: 'selected' }, 'Last 30 days'), h('option', { value: '90' }, 'Last 90 days'));
    function load() {
      call('GET', '/admin/calls?days=' + days.value).then(function (res) {
        clear(holder);
        if (!res.hotels.length) { add(holder, h('div', { class: 'card' }, h('p', {}, 'No calls were logged in this period.'))); return; }
        var table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Hotel'), h('th', {}, 'Calls'), h('th', {}, 'Bookings with a call'), h('th', {}, 'Confirmed bookings'), h('th', {}, 'Last call'))));
        var body = h('tbody', {});
        res.hotels.forEach(function (x) {
          add(body, h('tr', {}, h('td', {}, x.name), h('td', {}, String(x.calls)), h('td', {}, String(x.bookings_with_calls)), h('td', {}, String(x.confirmed_bookings)), h('td', {}, x.last_call_at ? new Date(x.last_call_at).toLocaleString() : '')));
        });
        add(table, body);
        var rt = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'When'), h('th', {}, 'Hotel'), h('th', {}, 'Booking'), h('th', {}, 'Guest'), h('th', {}, 'Status'))));
        var rb = h('tbody', {});
        res.recent.forEach(function (c) { add(rb, h('tr', {}, h('td', {}, new Date(c.at).toLocaleString()), h('td', {}, c.hotel), h('td', {}, c.booking_code), h('td', {}, c.guest_name), h('td', {}, bookingStatusLabel[c.status] || c.status))); });
        add(rt, rb);
        add(holder, h('div', { class: 'card', style: 'overflow-x:auto' }, h('h3', {}, 'By hotel'), table), h('div', { class: 'card', style: 'overflow-x:auto' }, h('h3', {}, 'Latest calls'), rt));
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    days.onchange = load;
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Calls'),
      h('p', { class: 'soft' }, 'A guest sees the hotel\'s number only once a booking is confirmed, and the app tells BOOKADDIS when they tap "Call the hotel". A hotel whose guests call it far more often than others may be arranging bookings outside BOOKADDIS. A tap is not proof of a call.'),
      h('div', { class: 'field' }, days), holder));
  }

  // ---- my account (every platform admin): my password and the authenticator app
  function accountView(forced) {
    var holder = h('div', {});
    var freshCodes = null; // recovery codes just made: shown once, then gone
    // The recovery codes, to copy or print now: only a hash of each is kept, so they cannot be shown again.
    function codesBox(codes) {
      var text = codes.join('\n');
      return h('div', { class: 'msg ok', role: 'status' }, h('strong', {}, 'Your recovery codes'),
        h('p', {}, 'Keep these somewhere safe, apart from your phone. If you lose the phone, each one signs you in once instead of the 6-digit code. They are shown only now.'),
        h('pre', { style: 'font:600 16px ui-monospace,Consolas,monospace;line-height:1.8;margin:8px 0;user-select:all' }, text),
        h('button', { class: 'secondary', onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(text); } }, 'Copy'));
    }
    function paint() {
      clear(holder);
      if (!state.hasAccount) {
        add(holder, h('div', { class: 'card' }, h('h3', {}, 'You are using the shared setup password'),
          h('p', { class: 'soft' }, 'It has no password or authenticator app of its own. A super admin can create your own account in the Admins tab, using your email address. After that only your own password works for you, and the shared one can be removed from the server settings.')));
        return;
      }
      var cur = h('input', { type: 'password', autocomplete: 'current-password' });
      var nw = h('input', { type: 'password', autocomplete: 'new-password' });
      var out = h('div', {});
      if (forced !== 'mfa') add(holder, h('div', { class: 'card' }, h('h3', {}, forced ? 'Choose your own password' : 'Change my password'),
        forced ? h('p', { class: 'soft' }, 'The password you were given was only temporary. Choose one that only you know: at least 12 characters, not your email name.') : null,
        h('div', { class: 'field' }, h('label', {}, 'Current password'), cur),
        h('div', { class: 'field' }, h('label', {}, 'New password'), nw),
        h('button', { onclick: function () {
          clear(out);
          call('POST', '/admin/me/password', { current_password: cur.value, new_password: nw.value }).then(function (res) {
            signedIn(res);
          }, function (err) { add(out, msg('err', err.message)); });
        } }, 'Save password'), out));
      if (forced === true) return;
      var mfaOut = h('div', {});
      var box = h('div', { class: 'card' }, h('h3', {}, 'Authenticator app (second step)'));
      if (forced === 'mfa') add(box, h('div', { class: 'msg warn' }, 'BOOKADDIS requires the authenticator app for every admin. Set it up to continue.'));
      add(box, h('p', { class: 'soft' }, state.mfa
        ? 'On. Signing in needs the 6-digit code from your authenticator app as well as the password.'
        : 'Off. Add an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…) so a stolen password is not enough to get in.'));
      if (state.mfa) {
        var pw = h('input', { type: 'password', autocomplete: 'current-password' });
        var code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code' });
        add(box, h('div', { class: 'field' }, h('label', {}, 'Password'), pw), h('div', { class: 'field' }, h('label', {}, 'A current code (wait for a new one if you just signed in)'), code),
          h('button', { class: 'secondary', onclick: function () {
            clear(mfaOut);
            call('POST', '/admin/me/mfa/disable', { password: pw.value, code: code.value }).then(function () {
              state.mfa = false; freshCodes = null;
              // Where the app is required, turning it off is only for moving to another phone: the set-up screen opens at once.
              if (state.mfaRequired) { state.mustSetupMfa = true; render(); } else paint();
            }, function (err) { add(mfaOut, msg('err', err.message)); });
          } }, state.mfaRequired ? 'Set up again on a new phone' : 'Turn it off'), mfaOut);
        add(box, h('h4', { style: 'margin:20px 0 4px' }, 'Recovery codes'),
          h('p', { class: 'soft' }, state.recoveryLeft + ' unused. Making new ones replaces the old set. You need your password and a current code.'),
          h('button', { class: 'secondary', onclick: function () {
            clear(mfaOut);
            call('POST', '/admin/me/mfa/recovery-codes', { password: pw.value, code: code.value }).then(function (res) { freshCodes = res.recovery_codes; state.recoveryLeft = res.recovery_codes.length; paint(); }, function (err) { add(mfaOut, msg('err', err.message)); });
          } }, 'Make new recovery codes'));
      } else {
        add(box, h('button', { onclick: function () {
          clear(mfaOut);
          call('POST', '/admin/me/mfa/setup').then(function (res) {
            var code2 = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code' });
            clear(mfaOut);
            add(mfaOut, h('p', {}, 'In your authenticator app choose "Enter a setup key" and type this key (account: BOOKADDIS, type: time based):'),
              h('p', {}, h('code', { style: 'font-size:16px;word-break:break-all' }, res.secret)),
              h('div', { class: 'field' }, h('label', {}, 'Then type the 6-digit code the app shows'), code2),
              h('button', { onclick: function () {
                call('POST', '/admin/me/mfa/enable', { code: code2.value }).then(function (res2) { state.mfa = true; freshCodes = res2.recovery_codes; state.recoveryLeft = freshCodes.length; paint(); }, function (err) { add(mfaOut, msg('err', err.message)); });
              } }, 'Confirm and turn on'));
          }, function (err) { add(mfaOut, msg('err', err.message)); });
        } }, 'Set up'), mfaOut);
      }
      if (freshCodes) {
        add(box, codesBox(freshCodes));
        if (forced === 'mfa') add(box, h('button', { onclick: function () { state.mustSetupMfa = false; go('#/'); } }, 'I saved them: continue'));
      }
      add(holder, box);
    }
    paint();
    return shell(h('div', {}, forced === true || forced === 'mfa' ? null : h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'My account'), holder));
  }

  // ---- admins (super admin): who can use this page, and what they may do
  function adminsView() {
    var holder = h('div', { class: 'card', style: 'overflow-x:auto' }, h('p', { class: 'muted' }, 'Loading…'));
    var notice = h('div', {});
    var ROLES = { super: 'Super admin', support: 'Support', finance: 'Finance' };
    function shown(title, password) {
      clear(notice);
      add(notice, h('div', { class: 'msg ok', role: 'status' }, title, ' ', h('code', { style: 'font-size:16px;user-select:all' }, password),
        h('div', { class: 'soft' }, 'Copy it now: it is shown only once. They must choose their own password the first time they sign in.')));
    }
    function load() {
      call('GET', '/admin/admins').then(function (res) {
        clear(holder);
        if (!res.admins.length) { add(holder, h('p', {}, 'No admin accounts yet. You are signed in with the shared setup password. Create your own account first, using your email address.')); return; }
        var table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Email'), h('th', {}, 'Role'), h('th', {}, 'Status'), h('th', {}, 'Authenticator'), h('th', {}, 'Last sign-in'), h('th', {}, ''))));
        var body = h('tbody', {});
        res.admins.forEach(function (a) {
          var role = h('select', { onchange: function () {
            inlineError(role, '');
            call('PUT', '/admin/admins/' + a.id, { role: role.value }).then(saved('Saved.', load), function (e) { role.value = a.role; inlineError(role, e.message); });
          } });
          Object.keys(ROLES).forEach(function (k) { add(role, h('option', { value: k, selected: a.role === k ? 'selected' : null }, ROLES[k])); });
          var status = a.disabled ? h('span', { class: 'chip hidden' }, 'Disabled') : a.locked ? h('span', { class: 'chip draft' }, 'Locked') : a.must_change_password ? h('span', { class: 'chip draft' }, 'Must set a password') : h('span', { class: 'chip active' }, 'Active');
          var actions = h('span', {},
            h('button', { class: 'ghost', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); call('PUT', '/admin/admins/' + a.id, { disabled: !a.disabled }).then(saved('Saved.', load), function (e) { inlineError(b, e.message); }); } }, a.disabled ? 'Enable' : 'Disable'), ' ',
            a.locked ? h('button', { class: 'ghost', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); call('PUT', '/admin/admins/' + a.id, { unlock: true }).then(saved('Saved.', load), function (e) { inlineError(b, e.message); }); } }, 'Unlock') : null, ' ',
            h('button', { class: 'ghost', onclick: function (ev) {
              var b = ev.currentTarget; inlineError(b, '');
              if (confirm('Give ' + a.email + ' a new temporary password? Their current sessions end.')) call('POST', '/admin/admins/' + a.id + '/reset-password').then(function (r) { shown('New password for ' + a.email + ':', r.temporary_password); load(); }, function (e) { inlineError(b, e.message); });
            } }, 'Reset password'), ' ',
            a.mfa ? h('button', { class: 'ghost', onclick: function (ev) {
              var b = ev.currentTarget; inlineError(b, '');
              if (confirm('Remove the authenticator app of ' + a.email + '? Use this when they lost their phone.')) call('POST', '/admin/admins/' + a.id + '/reset-mfa').then(saved('Saved.', load), function (e) { inlineError(b, e.message); });
            } }, 'Remove authenticator') : null);
          add(body, h('tr', {}, h('td', {}, a.email), h('td', {}, role), h('td', {}, status), h('td', {}, a.mfa ? 'On' : 'Off'), h('td', {}, a.last_login_at ? new Date(a.last_login_at).toLocaleString() : 'Never'), h('td', {}, actions)));
        });
        add(table, body);
        add(holder, table);
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    var email = h('input', { type: 'email', placeholder: 'name@example.com' });
    var role = h('select', {});
    Object.keys(ROLES).forEach(function (k) { add(role, h('option', { value: k }, ROLES[k] + (k === 'super' ? ' (everything)' : k === 'support' ? ' (support queue, reviews)' : ' (payouts, statements, rates)'))); });
    var out = h('div', {});
    var create = h('div', { class: 'card' }, h('h3', {}, 'Add an admin'),
      h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'Email'), email), h('div', { class: 'field' }, h('label', {}, 'Role'), role)),
      h('p', { class: 'soft' }, 'A temporary password is generated and shown once. Send it to them by a private channel. They choose their own at the first sign-in.'),
      h('button', { onclick: function () {
        clear(out);
        call('POST', '/admin/admins', { email: email.value, role: role.value }).then(function (r) { email.value = ''; shown('Temporary password for ' + r.email + ':', r.temporary_password); load(); }, function (err) { add(out, msg('err', err.message)); });
      } }, 'Add admin'), out);
    load();
    var first = state.mustCreateAccount;
    return shell(h('div', {}, first ? null : h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Admins'),
      first ? h('div', { class: 'msg warn' }, 'BOOKADDIS requires the authenticator app for every admin, and the shared setup password cannot have one. Create your own account here as a super admin, sign out, then sign in with it and set up the app.') : null,
      h('p', { class: 'soft' }, 'Everyone who works at BOOKADDIS has their own sign-in. Super admins can do everything; Support answers guests and hotels, settles disputes and removes abusive reviews; Finance handles payouts, statements, payment issues and exchange rates. A disabled admin is signed out at once, and five wrong passwords lock an account for 15 minutes.'),
      notice, create, holder));
  }

  // ---- users (support and super admins): look a person up, suspend or reinstate them, sign them out everywhere
  function usersView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Type part of an email, phone number or name to find a person.'));
    var words = h('input', { type: 'search', placeholder: 'Email, phone or name' });
    var status = h('select', {}, h('option', { value: '' }, 'Any status'), h('option', { value: 'active' }, 'Active'), h('option', { value: 'suspended' }, 'Suspended'));
    var role = h('select', {}, h('option', { value: '' }, 'Everyone'), h('option', { value: 'guest' }, 'Guests'), h('option', { value: 'owner' }, 'Hotel owners'), h('option', { value: 'receptionist' }, 'Receptionists'));
    var table = null, body = null, more = null;
    function query(cursor) {
      return '/admin/users?q=' + encodeURIComponent(words.value.trim()) + '&status=' + status.value + '&role=' + role.value + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    }
    function ago(iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never'; }
    function act(path, body_, from) { inlineError(from, ''); return call('POST', '/admin/users/' + path, body_).then(function () { search(); }, function (e) { inlineError(from, e.message); }); }
    function row(u) {
      var chip = u.deleted ? h('span', { class: 'chip hidden' }, 'Deleted') : u.status === 'suspended' ? h('span', { class: 'chip draft' }, 'Suspended') : h('span', { class: 'chip active' }, 'Active');
      var who = u.email || u.phone || '(no contact)';
      var actions = h('span', {});
      if (u.role !== 'admin' && !u.deleted) {
        if (u.status === 'suspended') add(actions, h('button', { class: 'secondary', onclick: function (ev) { if (confirm('Let ' + who + ' sign in again?')) act(u.id + '/reinstate', undefined, ev.currentTarget); } }, 'Reinstate'));
        else {
          add(actions, h('button', { class: 'danger', onclick: function (ev) {
            var from = ev.currentTarget;
            var why = prompt('Why is ' + who + ' being suspended? (kept in the audit log)' + (u.hotels ? '\n\nThey work for: ' + u.hotels + '. They will stop getting booking alerts.' : ''));
            if (why && why.trim()) act(u.id + '/suspend', { reason: why.trim() }, from);
          } }, 'Suspend'));
          add(actions, ' ');
          add(actions, h('button', { class: 'ghost', onclick: function (ev) { if (confirm('Sign ' + who + ' out of every phone and browser? They can sign in again.')) act(u.id + '/sign-out', undefined, ev.currentTarget); } }, 'Sign out everywhere'));
        }
      }
      var roleName = { guest: 'Guest', owner: 'Hotel owner', receptionist: 'Receptionist', admin: 'BOOKADDIS admin' }[u.role] || u.role;
      return h('tr', {},
        h('td', {}, h('strong', {}, who), u.phone && u.email ? h('div', { class: 'muted', style: 'font-size:12px' }, u.phone) : null, u.name ? h('div', { class: 'muted', style: 'font-size:12px' }, u.name) : null),
        h('td', {}, roleName, u.hotels ? h('div', { class: 'muted', style: 'font-size:12px' }, u.hotels) : null),
        h('td', {}, chip, u.suspended_reason ? h('div', { class: 'muted', style: 'font-size:12px;max-width:240px' }, u.suspended_reason) : null),
        h('td', {}, String(u.bookings), h('div', { class: 'muted', style: 'font-size:12px' }, u.signed_in_devices + ' signed in')),
        h('td', {}, ago(u.created_at), h('div', { class: 'muted', style: 'font-size:12px' }, 'Seen ' + ago(u.last_seen_at))),
        h('td', {}, actions));
    }
    function fill(res, append) {
      if (!append) {
        clear(holder);
        if (!res.items.length) { add(holder, h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Nobody matches.'))); return; }
        table = h('table', {}, h('thead', {}, h('tr', {}, ['Person', 'Role', 'Status', 'Bookings', 'Joined', ''].map(function (t) { return h('th', {}, t); }))));
        body = h('tbody', {});
        add(table, body);
        more = h('div', { class: 'row', style: 'margin-top:12px' });
        add(holder, h('div', { class: 'card', style: 'overflow-x:auto' }, table, more));
      }
      res.items.forEach(function (u) { add(body, row(u)); });
      clear(more);
      if (res.next_cursor) add(more, h('button', { class: 'secondary', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); call('GET', query(res.next_cursor)).then(function (r) { fill(r, true); }, function (e) { inlineError(b, e.message); }); } }, 'Show more'));
    }
    function search() {
      call('GET', query()).then(function (res) { fill(res, false); }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    var go_ = h('form', { class: 'row', onsubmit: function (e) { e.preventDefault(); search(); } }, h('div', { style: 'flex:1;min-width:220px' }, words), status, role, h('button', { type: 'submit' }, 'Search'));
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Users'),
      h('p', { class: 'soft' }, 'A suspended person cannot sign in, and every phone they use is signed out at once. Their bookings and money records stay as they were. Other BOOKADDIS admins are managed on the Admins page.'),
      h('div', { class: 'card' }, go_), holder));
  }

  // ---- reviews (platform admin): take down an abusive review, bring it back
  // A guest's review photo. It is fetched with the admin's session, since nobody else may see it before it is approved. A click makes it large.
  function reviewPicture(id) {
    var img = h('img', { alt: 'Photo from the guest', class: 'rphoto', title: 'Click to enlarge' });
    function show(size) {
      fetch(API + '/admin/review-photos/' + id + '/' + size, { headers: { Authorization: 'Bearer ' + state.token } }).then(function (res) {
        if (!res.ok) throw new Error();
        return res.blob();
      }).then(function (blob) {
        var url = URL.createObjectURL(blob);
        img.onload = function () { URL.revokeObjectURL(url); };
        img.src = url;
      }).catch(function () { img.alt = 'The photo could not be loaded'; });
    }
    img.onclick = function () { show(img.classList.toggle('big') ? 'main' : 'thumb'); };
    show('thumb');
    return img;
  }
  function decidePhoto(id, approve, next) {
    return function (ev) {
      var b = ev.currentTarget; inlineError(b, '');
      if (!approve && !confirm('Refuse this photo? It is deleted and cannot be brought back.')) return;
      b.disabled = true;
      call('POST', '/admin/review-photos/' + id + '/' + (approve ? 'approve' : 'reject')).then(saved(approve ? 'Photo is now shown.' : 'Photo removed.', next), function (e) { b.disabled = false; inlineError(b, e.message); });
    };
  }

  function reviewsView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var waiting = h('div', {});
    function loadWaiting() {
      call('GET', '/admin/review-photos').then(function (res) {
        clear(waiting);
        if (!res.total) return;
        var both = function () { loadWaiting(); load(); };
        var card = h('div', { class: 'card' }, h('h2', {}, 'Photos waiting for your check (' + res.total + ')'),
          h('p', { class: 'soft' }, 'Approve a photo to show it to everyone. Refuse it if it shows other people’s faces or ID documents, is abusive, or is not about the stay.'));
        res.photos.forEach(function (p) {
          add(card, h('div', { class: 'rwait' }, reviewPicture(p.id), h('div', {},
            h('strong', {}, p.hotel), h('div', { class: 'muted' }, '★'.repeat(p.rating) + ' · ' + p.author + ' · ' + p.booking_code + ' · ' + p.date), h('p', {}, p.text || '(no comment)'),
            h('div', { class: 'row' }, h('button', { onclick: decidePhoto(p.id, true, both) }, 'Approve'), h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: decidePhoto(p.id, false, both) }, 'Refuse')))));
        });
        add(waiting, card);
      }, function (err) { clear(waiting); add(waiting, msg('err', err.message)); });
    }
    var status = h('select', {}, h('option', { value: 'visible' }, 'Shown to guests'), h('option', { value: 'hidden' }, 'Hidden'), h('option', { value: 'all' }, 'All'));
    var sort = h('select', {}, h('option', { value: 'latest' }, 'Newest first'), h('option', { value: 'lowest' }, 'Lowest rating first'));
    var words = h('input', { type: 'search', placeholder: 'Words or booking code' });
    function load() {
      call('GET', '/admin/reviews?status=' + status.value + '&sort=' + sort.value + '&q=' + encodeURIComponent(words.value.trim())).then(function (res) {
        clear(holder);
        if (!res.reviews.length) { add(holder, h('div', { class: 'card' }, h('p', {}, 'No reviews match.'))); return; }
        res.reviews.forEach(function (v) {
          var actions = v.hidden
            ? h('button', { class: 'secondary', onclick: function (ev) { var b = ev.currentTarget; inlineError(b, ''); call('POST', '/admin/reviews/' + v.id + '/restore').then(saved('Review shown again.', load), function (e) { inlineError(b, e.message); }); } }, 'Show again')
            : h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function (ev) {
                var b = ev.currentTarget; inlineError(b, '');
                var reason = prompt('Why is this review being hidden? (abusive, spam, private details…)');
                if (reason === null) return;
                call('POST', '/admin/reviews/' + v.id + '/hide', { reason: reason }).then(saved('Review hidden.', load), function (e) { inlineError(b, e.message); });
              } }, 'Hide');
          add(holder, h('div', { class: 'card' },
            h('div', { class: 'row' }, h('strong', {}, v.hotel), ' ', h('span', { class: 'muted' }, '★'.repeat(v.rating) + ' · ' + v.author + ' · ' + v.booking_code + ' · ' + v.date), v.hidden ? h('span', { class: 'chip', style: 'color:var(--bad)' }, 'Hidden') : null),
            h('p', {}, v.text || '(no comment)'),
            v.photos.length ? h('div', { class: 'rphotos' }, v.photos.map(function (p) {
              return h('div', {}, reviewPicture(p.id), h('div', { class: 'muted' }, p.status === 'approved' ? 'Shown' : 'Waiting'),
                p.status === 'approved' ? h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: decidePhoto(p.id, false, load) }, 'Remove photo') : null);
            })) : null,
            v.reply ? h('p', { class: 'soft' }, 'Hotel reply: ' + v.reply) : null,
            v.hidden ? h('p', { class: 'soft' }, 'Hidden' + (v.hidden_by ? ' by ' + v.hidden_by : '') + ': ' + v.hidden_reason) : null,
            actions));
        });
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    status.onchange = load; sort.onchange = load;
    words.onkeydown = function (e) { if (e.key === 'Enter') load(); };
    loadWaiting();
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Reviews'), waiting,
      h('p', { class: 'soft' }, 'Hide a review that is abusive, spam or shows private details. A hidden review disappears from the hotel page and its rating, and the hotel can no longer answer it; the guest who wrote it still sees it. Every change is recorded with your reason, and you can show it again.'),
      h('div', { class: 'field' }, status, ' ', sort, ' ', words), holder));
  }

  // ---- analytics (platform admin)
  function pct(a, b) { return b ? Math.round((a / b) * 100) + '%' : '–'; }

  function stat(label, value, hint) {
    return h('div', { class: 'card', style: 'flex:1;min-width:150px;margin:6px' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700;margin-top:2px' }, value), hint ? h('div', { class: 'muted' }, hint) : null);
  }

  // A column chart made of plain boxes: one column per day, its height the value against the busiest day.
  function bars(points, key, label) {
    var max = 0;
    points.forEach(function (p) { if (p[key] > max) max = p[key]; });
    var row = h('div', { style: 'display:flex;align-items:flex-end;gap:2px;height:120px;margin-top:8px' });
    points.forEach(function (p) {
      var height = max ? Math.max(2, Math.round((p[key] / max) * 116)) : 2;
      add(row, h('div', { title: p.day + ': ' + label(p[key]), style: 'flex:1;background:var(--accent,#1f4fa0);height:' + height + 'px;border-radius:2px 2px 0 0;opacity:' + (p[key] ? '1' : '.25') }));
    });
    return row;
  }

  function analyticsView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var days = h('select', {}, h('option', { value: '7' }, 'Last 7 days'), h('option', { value: '30', selected: 'selected' }, 'Last 30 days'), h('option', { value: '90' }, 'Last 90 days'));
    function load() {
      call('GET', '/admin/analytics?days=' + days.value).then(function (a) {
        clear(holder);
        var attention = [];
        if (a.open_payment_issues) attention.push(['Payment issues', a.open_payment_issues, '#/issues']);
        if (a.open_disputes) attention.push(['Disputes', a.open_disputes, '#/support?show=dispute']);
        if (a.open_relocations) attention.push(['Guests to move', a.open_relocations, '#/support?show=relocation']);
        if (a.open_support_requests) attention.push(['Support requests', a.open_support_requests, '#/support?show=requests']);
        add(holder,
          h('div', { class: 'card' }, h('h3', {}, 'Needs a person now'),
            attention.length ? h('div', { class: 'row' }, attention.map(function (x) { return h('button', { class: 'secondary', onclick: function () { go(x[2]); } }, x[0] + ': ' + x[1]); }))
              : h('p', {}, 'Nothing is waiting. ' + (a.awaiting_hotel_now === 1 ? '1 booking waits' : a.awaiting_hotel_now + ' bookings wait') + ' for a hotel to answer.'),
            attention.length ? h('p', { class: 'muted' }, (a.awaiting_hotel_now === 1 ? '1 booking waits' : a.awaiting_hotel_now + ' bookings wait') + ' for a hotel to answer.') : null),
          h('div', { style: 'display:flex;flex-wrap:wrap' },
            stat('Booking value (GMV)', etb(a.gmv_santim), 'confirmed by hotels'),
            stat('BOOKADDIS commission', etb(a.commission_santim), '+ VAT ' + etb(a.commission_vat_santim)),
            stat('Refunded to guests', etb(a.refunded_santim)),
            stat('Average booking', etb(a.avg_booking_santim), a.avg_nights.toFixed(1) + ' nights')),
          h('div', { class: 'card' }, h('h3', {}, 'From price to stay'),
            h('table', {}, h('tbody', {},
              h('tr', {}, h('td', {}, 'Prices asked for'), h('td', {}, String(a.quotes))),
              h('tr', {}, h('td', {}, 'Rooms held'), h('td', {}, a.holds + ' (' + pct(a.holds, a.quotes) + ' of prices)')),
              h('tr', {}, h('td', {}, 'Paid, or chose to pay at the hotel'), h('td', {}, a.paid + ' (' + pct(a.paid, a.holds) + ' of holds)')),
              h('tr', {}, h('td', {}, 'Confirmed by the hotel'), h('td', {}, a.confirmed + ' (' + pct(a.confirmed, a.paid) + ' of paid)')),
              h('tr', {}, h('td', {}, 'Stays completed'), h('td', {}, String(a.completed))))),
            h('p', { class: 'muted' }, 'Paid online: ' + a.confirmed_paid_online + ' · pay at hotel: ' + a.confirmed_pay_at_hotel + ' · new guests: ' + a.new_guests + ' · returning guests: ' + a.repeat_guests)),
          h('div', { class: 'card' }, h('h3', {}, 'Where bookings ended without a stay'),
            h('table', {}, h('tbody', {},
              h('tr', {}, h('td', {}, 'Hold ran out (not paid)'), h('td', {}, String(a.expired))),
              h('tr', {}, h('td', {}, 'Hotel declined'), h('td', {}, String(a.declined))),
              h('tr', {}, h('td', {}, 'Hotel did not answer in time'), h('td', {}, String(a.no_response))),
              h('tr', {}, h('td', {}, 'Cancelled by the guest'), h('td', {}, String(a.cancelled_by_guest))),
              h('tr', {}, h('td', {}, 'Cancelled by the hotel'), h('td', {}, String(a.cancelled_by_hotel))),
              h('tr', {}, h('td', {}, 'Cancelled by BOOKADDIS'), h('td', {}, String(a.cancelled_by_admin))),
              h('tr', {}, h('td', {}, 'Guest did not come'), h('td', {}, String(a.no_shows)))))),
          h('div', { class: 'card' }, h('h3', {}, 'Booking value per day'), bars(a.daily, 'gmv_santim', etb),
            h('div', { class: 'row between muted' }, h('span', {}, a.from), h('span', {}, a.to))),
          h('div', { class: 'card' }, h('h3', {}, 'Bookings confirmed per day'), bars(a.daily, 'confirmed', String),
            h('div', { class: 'row between muted' }, h('span', {}, a.from), h('span', {}, a.to))));
        var table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Hotel'), h('th', {}, 'Confirmed'), h('th', {}, 'Value'), h('th', {}, 'Requests'), h('th', {}, 'Accepted'), h('th', {}, 'Declined'), h('th', {}, 'No answer'), h('th', {}, 'Average reply'), h('th', {}, 'It cancelled'))));
        var body = h('tbody', {});
        a.hotels.forEach(function (x) {
          add(body, h('tr', {}, h('td', {}, x.name), h('td', {}, String(x.confirmed)), h('td', {}, etb(x.gmv_santim)), h('td', {}, String(x.requests)), h('td', {}, String(x.accepted)), h('td', {}, String(x.declined)),
            h('td', { style: x.no_response ? 'color:var(--bad,#b00020);font-weight:700' : '' }, String(x.no_response)),
            h('td', {}, x.avg_reply_minutes === null ? '–' : x.avg_reply_minutes.toFixed(1) + ' min'),
            h('td', { style: x.hotel_cancellations ? 'color:var(--bad,#b00020);font-weight:700' : '' }, String(x.hotel_cancellations))));
        });
        add(table, body);
        add(holder, h('div', { class: 'card', style: 'overflow-x:auto' }, h('h3', {}, 'Hotels'), table,
          h('p', { class: 'muted' }, 'A request is a booking that was paid and waited for the hotel in this period. Hotels that often do not answer, or that cancel confirmed bookings, cost BOOKADDIS guests.')));
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    days.onchange = load;
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Analytics'),
      h('p', { class: 'soft' }, 'The state of the marketplace over the chosen period (Addis Ababa days). Amounts are in birr.'), h('div', { class: 'field' }, days), holder));
  }

  // ---- hotel applications (platform admin): hotels that applied on the public /apply page
  function applicationsView() {
    var holder = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
    var apps = [], status = 'pending';
    var n = function (s) { return apps.filter(function (a) { return s === 'all' || a.status === s; }).length; };
    var bar = pills([['pending', 'Pending', function () { return n('pending'); }], ['approved', 'Approved', function () { return n('approved'); }], ['rejected', 'Rejected', function () { return n('rejected'); }], ['all', 'All', function () { return n('all'); }]],
      function () { return status; }, function (v) { status = v; paint(); }, 'Show applications that are');
    var toolbar = h('div', { class: 'toolbar' }, bar.el);
    var list = h('div', {});
    function paint() {
      clear(list);
      var shown = apps.filter(function (a) { return status === 'all' || a.status === status; });
      if (!shown.length) add(list, h('div', { class: 'card' }, h('p', {}, status === 'pending' ? 'No application is waiting for a decision.' : 'No ' + status + ' application.')));
      shown.forEach(function (a) { add(list, applicationCard(a)); });
    }
    function load() {
      call('GET', '/admin/applications').then(function (res) {
        clear(holder);
        if (!res.applications.length) { add(holder, h('div', { class: 'card' }, h('p', {}, 'No hotel has applied yet. Hotels apply at /apply on this server.'))); return; }
        apps = res.applications; bar.draw(); paint();
        add(holder, toolbar, list);
      }, function (err) { clear(holder); add(holder, msg('err', err.message)); });
    }
    function applicationCard(a) {
          var card = h('div', { class: 'card' },
            h('div', { class: 'row between' }, h('h3', {}, a.hotel_name + ' · ' + a.reference),
              h('span', { class: 'chip ' + (a.status === 'pending' ? 'draft' : a.status === 'approved' ? 'active' : 'hidden') }, a.status === 'pending' ? 'Waiting for a decision' : a.status)),
            h('p', {}, a.hotel_type + ' · ' + a.area + ', ' + a.city + ' · ' + a.rooms_count + ' rooms' + (a.pay_at_hotel ? ' · wants pay at hotel' : '')),
            h('p', { class: 'soft' }, a.address + ' · ' + a.hotel_phone),
            a.description ? h('p', {}, a.description) : null,
            h('p', {}, 'Owner: ' + a.owner_name + ' · ' + a.owner_email + ' · ' + a.owner_phone),
            h('p', {}, 'Business: ' + a.legal_name + ' · licence ' + a.license_number),
            h('p', { class: 'muted' }, 'Applied ' + when(a.created_at) + (a.decided_at ? ' · decided ' + when(a.decided_at) + ' by ' + a.decided_by + (a.decision_note ? ': ' + a.decision_note : '') : '')));
          if (a.property_id) add(card, h('button', { class: 'secondary', onclick: function () { go('#/hotel/' + a.property_id); } }, 'Open the hotel'));
          if (a.status === 'pending') {
            var out = h('div', {});
            var note = h('input', { placeholder: 'If you reject it: the reason the applicant will read', maxlength: '1000' });
            var yes = h('button', { onclick: function () {
              if (!confirm('Approve ' + a.hotel_name + '? A draft hotel is created and ' + a.owner_email + ' is invited as its owner.')) return;
              yes.disabled = true; clear(out);
              call('POST', '/admin/applications/' + a.id + '/approve').then(function (r) { go('#/hotel/' + r.property_id); }, function (err) { yes.disabled = false; add(out, msg('err', err.message)); });
            } }, 'Approve and create the hotel');
            var no = h('button', { class: 'secondary', onclick: function () {
              clear(out); no.disabled = true;
              call('POST', '/admin/applications/' + a.id + '/reject', { note: note.value }).then(saved('Application rejected.', load), function (err) { no.disabled = false; add(out, msg('err', err.message)); });
            } }, 'Reject');
            add(card, h('div', { class: 'field' }, h('label', {}, 'Reason (for a rejection)'), note), yes, ' ', no, out);
          }
      return card;
    }
    load();
    return shell(h('div', {}, h('button', { class: 'ghost', onclick: function () { go('#/'); } }, '← All hotels'), h('h1', {}, 'Hotel applications'),
      h('p', { class: 'soft' }, 'Approving creates a hidden draft hotel and emails the owner an invitation to the BOOKADDIS Partner app. The hotel goes public only when you have set its map pin, rooms, prices, photos and business details and published it.'), holder));
  }

  // ---- routing
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  function render() {
    clear(app);
    if (!state.token) { add(app, loginView()); return; }
    if (state.mustChange) { add(app, accountView(true)); return; }
    if (state.mustSetupMfa) { add(app, accountView('mfa')); return; }
    if (state.mustCreateAccount) { add(app, adminsView()); return; }
    var m = location.hash.match(/^#\/hotel\/([0-9a-f-]{36})$/);
    if (m) add(app, hotelView(m[1], 'details'));
    else if (location.hash === '#/new' && can('hotels_write')) add(app, newView());
    else if (location.hash === '#/payouts' && can('finance')) add(app, payoutsView());
    else if (location.hash === '#/bookings' && can('bookings')) add(app, bookingsView());
    else if (location.hash === '#/coupons' && state.role === 'admin') add(app, couponsView());
    else if (location.hash === '#/loyalty' && state.role === 'admin') add(app, loyaltyView());
    else if (location.hash === '#/issues' && can('finance')) add(app, issuesView());
    else if ((location.hash === '#/support' || location.hash.indexOf('#/support?') === 0) && can('support')) add(app, supportView());
    else if (location.hash === '#/rates' && state.role === 'admin') add(app, ratesView());
    else if (location.hash === '#/activity' && can('admins')) add(app, activityView());
    else if (location.hash === '#/calls' && state.role === 'admin') add(app, callsView());
    else if (location.hash === '#/users' && can('users')) add(app, usersView());
    else if (location.hash === '#/reviews' && can('reviews')) add(app, reviewsView());
    else if (location.hash === '#/analytics' && state.role === 'admin') add(app, analyticsView());
    else if (location.hash === '#/applications' && can('applications')) add(app, applicationsView());
    else if (location.hash === '#/admins' && can('admins')) add(app, adminsView());
    else if (location.hash === '#/account' && state.role === 'admin') add(app, accountView(false));
    else if (/^#\/support\/[0-9a-f-]{36}$/.test(location.hash) && can('support')) add(app, ticketView(location.hash.slice(10)));
    else add(app, listView());
  }
  window.addEventListener('hashchange', render);

  call('GET', '/admin/config').then(function (cfg) {
    state.config = cfg;
    if (!state.token) return render();
    return loadMe().then(render, render);
  }, function (err) { clear(app); add(app, h('div', { class: 'card login' }, msg('err', err.message))); });
})();
