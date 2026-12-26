// BOOKADDIS Hotel Portal. Plain JavaScript, no libraries. Every piece of text from the server is put on the page with textContent,
// never as HTML, so a guest's or hotel's name can never run code.
(function () {
  'use strict';

  var API = '/v1';
  var AMENITIES = [['generator', 'Generator'], ['hot_water', 'Hot water'], ['wifi', 'Wi-Fi'], ['parking', 'Parking'], ['pay_at_hotel', 'Pay at hotel'], ['ac', 'Air conditioning'], ['pool', 'Swimming pool'], ['restaurant', 'Restaurant'], ['gym', 'Gym'], ['spa', 'Spa'], ['airport_shuttle', 'Airport shuttle'], ['laundry', 'Laundry'], ['front_desk_24h', '24-hour front desk'], ['water_tank', '24-hour water']];
  var TYPES = [['hotel', 'Hotel'], ['guesthouse', 'Guesthouse'], ['lodge', 'Lodge'], ['resort', 'Resort']];
  // Offered in the area field, so hotels in one neighbourhood are spelled alike (the server's areaAliases).
  var AREAS = ['Bole', 'Piassa', 'Kazanchis', 'Sarbet', 'Megenagna', 'Arat Kilo', 'Merkato', 'CMC', 'Gerji'];
  var STATUSES = [['draft', 'Draft'], ['active', 'Published'], ['hidden', 'Hidden']];

  // role is 'owner' when the signed-in person owns at least one hotel here, otherwise 'staff' (a receptionist: bookings and availability only).
  var state = { token: null, refresh: null, contact: '', role: 'staff', hotels: [], hotelId: '' };
  // The session is kept in localStorage, so it survives closing the tab or the browser, until the person signs out or it is ended on the server.
  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function stored(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  // A session an earlier version of this page kept for the tab only (sessionStorage) moves over once, so nobody is signed out by the update.
  ['hp-token', 'hp-refresh', 'hp-contact', 'hp-hotel'].forEach(function (k) {
    try {
      var old = sessionStorage.getItem(k);
      if (old !== null && localStorage.getItem(k) === null) localStorage.setItem(k, old);
      sessionStorage.removeItem(k);
    } catch (e) { /* private mode */ }
  });
  state.token = stored('hp-token'); state.refresh = stored('hp-refresh'); state.contact = stored('hp-contact') || ''; state.hotelId = stored('hp-hotel') || '';
  var app = document.getElementById('app');

  // A stable id for this browser, the way the phone app has one: the server ties sign-in codes and sessions to it.
  function deviceId() {
    var id = null;
    try { id = localStorage.getItem('hp-device'); } catch (e) { /* ignore */ }
    if (!id) {
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'web-' + Date.now() + '-' + Math.random().toString(16).slice(2);
      try { localStorage.setItem('hp-device', id); } catch (e) { /* ignore */ }
    }
    return id;
  }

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
  // An error that belongs to one button: shown right beside it, never as a pop-up, and cleared when the person tries again.
  function errNote() {
    var el = h('div', { class: 'inline-err', role: 'alert' }); el.hidden = true;
    return { el: el, show: function (m) { el.textContent = m || ''; el.hidden = !m; } };
  }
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
  function birr(santim) { return santim == null ? '' : String(Math.round(santim / 100)); }
  function etb(santim) { return (santim < 0 ? '−' : '') + 'ETB ' + (Math.abs(santim) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  // ---- server calls. The access token is short-lived: on a 401 it is traded once for a new one with the refresh token.
  var renewer = null;
  function refreshTokens() {
    renewer = renewer || createRenewer({
      locks: navigator.locks, mine: state,
      stored: function () { return { token: stored('hp-token'), refresh: stored('hp-refresh') }; },
      keep: function (pair) { store('hp-token', pair.token); store('hp-refresh', pair.refresh); },
      exchange: function (refresh) {
        return fetch(API + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App': 'partner', 'X-Device-Id': deviceId() }, body: JSON.stringify({ refresh_token: refresh }) })
          .then(function (res) { return res.ok ? res.json() : null; }, function () { return null; })
          .then(function (json) { return json && json.token ? { token: json.token, refresh: json.refresh_token || refresh } : null; });
      }
    });
    return renewer();
  }
  function call(method, path, body, retried) {
    var opts = { method: method, headers: { 'X-App': 'partner', 'X-Device-Id': deviceId() } };
    if (state.token) opts.headers.Authorization = 'Bearer ' + state.token;
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API + path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (res.ok) return json;
        if (res.status === 401 && state.token && !retried && !reauth) {
          return refreshTokens().then(function (ok) {
            if (ok) return call(method, path, body, true);
            sessionEnded(method);
            var x = new Error('Your session has ended. Sign in again in the box on top, then try again.');
            x.status = 401; x.code = 'SESSION_ENDED';
            throw x;
          });
        }
        var e = new Error((json.error && json.error.message) || 'Something went wrong (' + res.status + ')');
        e.status = res.status;
        e.code = json.error && json.error.code;
        throw e;
      });
    }, function () { throw new Error('No connection to the server'); });
  }
  // A file (the statement CSV) fetched with the session's token and saved by the browser: a plain link could not carry the token.
  // Like call(), a 401 trades the refresh token once for a new access token and tries again.
  function download(path, filename, retried) {
    var headers = { 'X-App': 'partner', 'X-Device-Id': deviceId() };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    return fetch(API + path, { headers: headers }).then(function (res) {
      if (res.ok) {
        return res.blob().then(function (blob) {
          var url = URL.createObjectURL(blob), a = h('a', { href: url, download: filename });
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
        });
      }
      if (res.status === 401 && state.token && !retried && !reauth) {
        return refreshTokens().then(function (ok) {
          if (ok) return download(path, filename, true);
          sessionEnded('GET');
          var x = new Error('Your session has ended. Sign in again in the box on top, then try again.');
          x.status = 401; x.code = 'SESSION_ENDED';
          throw x;
        });
      }
      return res.json().catch(function () { return {}; }).then(function (json) {
        var e = new Error((json.error && json.error.message) || 'Could not get the file (' + res.status + ')');
        e.status = res.status; e.code = json.error && json.error.code;
        throw e;
      });
    }, function () { throw new Error('No connection to the server'); });
  }
  // The Sign out button asks first: the session now lasts across visits, so signing out is a real step.
  function askSignOut() {
    if (confirm('Sign out of the BOOKADDIS Hotel Portal on this device? You will need a code or your password to come back.')) signOut();
  }
  function signOut() {
    var rt = state.refresh;
    setTimeout(checkRequests, 0); // takes the notice down at once
    if (rt) fetch(API + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App': 'partner', 'X-Device-Id': deviceId() }, body: JSON.stringify({ refresh_token: rt }) }).catch(function () { /* best effort */ });
    state.token = state.refresh = null; state.hotels = []; state.role = 'staff';
    store('hp-token', null); store('hp-refresh', null);
    render();
  }

  // When the session cannot be renewed while a page is open, the page and anything typed on it stay: a sign-in box
  // opens on top, and after signing in the person carries on where they were.
  var reauth = null, reauthWrite = false, endedNote = null;
  function sessionEnded(method) {
    if (method !== 'GET') reauthWrite = true;
    if (reauth) return;
    if (!document.querySelector('nav.side')) { endedNote = 'Your session has ended. Please sign in again.'; signOut(); return; }
    reauth = h('div', { class: 'reauth', role: 'dialog', 'aria-modal': 'true' },
      loginView('Your session has ended. Sign in again to carry on: this page and anything you typed stay as they are.'));
    document.body.appendChild(reauth); app.inert = true;
  }
  function reauthDone(before) {
    var wrote = reauthWrite;
    reauth.remove(); reauth = null; reauthWrite = false; app.inert = false;
    if (state.contact !== before) render();
    else if (wrote) toast('Signed in again. Nothing you typed was lost: press the button again to save it.');
    else render();
  }

  // ---- sign in: a code sent to the email or phone, or the password
  var RESEND_SECONDS = 30; // the server asks for 30 seconds between two codes to the same address
  function loginView(banner) {
    banner = banner || endedNote;
    var box = h('div', { class: 'card login' });
    var holder = h('div', {});
    var mode = 'code', stage = 1, contactVal = (banner && state.contact) ? state.contact : '', sentTo = '', resendAt = 0, timer = null;
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    function identOf(c) { return { type: c.indexOf('@') >= 0 ? 'email' : 'phone', value: c }; }
    // Signed in: keep the session, then either close the sign-in box that opened over the page, or go on to the page.
    function finish(res, c) {
      var before = state.contact; endedNote = null; stopTimer();
      state.token = res.token; state.refresh = res.refresh_token; state.contact = c;
      store('hp-token', state.token); store('hp-refresh', state.refresh); store('hp-contact', c);
      if (reauth) { reauthDone(before); return; }
      go(location.hash || '#/');
    }
    function modeSwitch() {
      function tab(m, label) {
        return h('button', { type: 'button', 'aria-pressed': mode === m ? 'true' : 'false', onclick: function () { if (mode === m) return; mode = m; stage = 1; draw(); } }, label);
      }
      return h('div', { class: 'modes', role: 'group', 'aria-label': 'How to sign in' }, tab('code', 'Sign-in code'), tab('password', 'Password'));
    }
    // draw builds the form for the current mode and step. first is a message to show at once (for example "We sent a code").
    function draw(first) {
      stopTimer(); clear(holder);
      var note = h('div', {});
      if (first) add(note, first);
      var focus = null, form;
      function fail(btn, err) { btn.disabled = false; clear(note); add(note, msg('err', err.message)); }
      if (mode === 'password') {
        var pc = h('input', { type: 'text', placeholder: 'name@example.com or +2519…', autocomplete: 'username', value: contactVal });
        var pw = h('input', { type: 'password', placeholder: 'Your password', autocomplete: 'current-password' });
        var pbtn = h('button', { type: 'submit' }, 'Sign in');
        form = h('form', { onsubmit: function (e) {
          e.preventDefault(); clear(note);
          var c = pc.value.trim(); contactVal = c;
          if (!c || !pw.value) { add(note, msg('err', 'Enter your email or phone, and your password.')); return; }
          pbtn.disabled = true;
          var id = identOf(c);
          call('POST', '/auth/password/login', { type: id.type, value: id.value, password: pw.value }).then(function (res) { finish(res, c); }, function (err) { fail(pbtn, err); });
        } }, h('div', { class: 'field' }, h('label', {}, 'Your email or phone'), pc), h('div', { class: 'field' }, h('label', {}, 'Password'), pw), note, h('div', { class: 'field' }, pbtn),
          h('p', { class: 'muted small' }, 'No password yet, or forgotten it? Use a sign-in code instead.'));
        add(holder, modeSwitch(), form);
        focus = contactVal ? pw : pc;
      } else if (stage === 1) {
        var contact = h('input', { type: 'text', placeholder: 'name@example.com or +2519…', autocomplete: 'username', value: contactVal });
        var btn = h('button', { type: 'submit' }, 'Send me a code');
        form = h('form', { onsubmit: function (e) {
          e.preventDefault(); clear(note);
          var c = contact.value.trim(); contactVal = c;
          if (!c) { add(note, msg('err', 'Enter your email or phone.')); return; }
          btn.disabled = true;
          call('POST', '/auth/otp/request', identOf(c)).then(function () {
            stage = 2; sentTo = c; resendAt = Date.now() + RESEND_SECONDS * 1000;
            draw(msg('ok', 'We sent a code to ' + c + '. It is valid for a few minutes.'));
          }, function (err) { fail(btn, err); });
        } }, h('div', { class: 'field' }, h('label', {}, 'Your email or phone'), contact), note, h('div', { class: 'field' }, btn));
        add(holder, modeSwitch(), form);
        focus = contact;
      } else {
        var code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code', autocomplete: 'one-time-code' });
        var vbtn = h('button', { type: 'submit' }, 'Sign in');
        var resend = h('button', { type: 'button', class: 'ghost' }, 'Resend code');
        var other = h('button', { type: 'button', class: 'ghost', onclick: function () { stage = 1; draw(); } }, 'Use a different email or phone');
        function tick(checkAttached) {
          if (checkAttached && !document.body.contains(box)) { stopTimer(); return; } // the box was replaced (a page change, or signing in): stop counting
          var left = Math.ceil((resendAt - Date.now()) / 1000);
          resend.disabled = left > 0;
          resend.textContent = left > 0 ? 'Resend code in ' + left + 's' : 'Resend code';
          if (left <= 0) stopTimer();
        }
        resend.addEventListener('click', function () {
          resend.disabled = true; clear(note);
          call('POST', '/auth/otp/request', identOf(sentTo)).then(function () {
            resendAt = Date.now() + RESEND_SECONDS * 1000; tick(false); stopTimer(); timer = setInterval(function () { tick(true); }, 1000);
            add(note, msg('ok', 'We sent a new code to ' + sentTo + '. Use the newest one.'));
          }, function (err) { tick(false); add(note, msg('err', err.message)); });
        });
        form = h('form', { onsubmit: function (e) {
          e.preventDefault(); clear(note);
          if (!code.value.trim()) { add(note, msg('err', 'Enter the 6-digit code.')); return; }
          vbtn.disabled = true;
          var id = identOf(sentTo);
          call('POST', '/auth/otp/verify', { type: id.type, value: id.value, code: code.value.trim() }).then(function (res) { finish(res, sentTo); }, function (err) { fail(vbtn, err); });
        } }, h('div', { class: 'field' }, h('label', {}, 'Code we sent to ' + sentTo), code), note, h('div', { class: 'field' }, vbtn), h('div', { class: 'resend' }, resend, other));
        add(holder, form);
        tick(false); if (resendAt > Date.now()) timer = setInterval(function () { tick(true); }, 1000);
        focus = code;
      }
      setTimeout(function () { if (focus && document.body.contains(box)) focus.focus(); }, 0);
    }
    add(box, h('h1', {}, 'BOOKADDIS Hotel Portal'));
    add(box, h('p', { class: 'soft' }, 'Run your hotel: bookings, rooms and prices, availability, photos and your team. Sign in with the email or phone your hotel is registered with.'));
    if (banner) add(box, msg('warn', banner));
    add(box, holder);
    add(box, h('p', { class: 'muted small' }, 'Not registered yet? Ask BOOKADDIS to add your hotel, or apply at /apply.'));
    draw();
    return h('div', {}, box);
  }

  // ---- shell: sidebar + content
  var NAV = [
    ['#/', 'Home', false], ['#/bookings', 'Bookings', false], ['#/calendar', 'Availability', false],
    ['#/hotel', 'My hotel', true], ['#/rooms', 'Rooms & prices', true], ['#/photos', 'Photos', true], ['#/team', 'Team', true], ['#/alerts', 'Booking alerts', true],
    ['#/earnings', 'Earnings', true], ['#/statements', 'Statements', true], ['#/reviews', 'Reviews', true], ['#/help', 'Help from BOOKADDIS', false]
  ];
  function currentHotel() {
    for (var i = 0; i < state.hotels.length; i++) if (state.hotels[i].id === state.hotelId) return state.hotels[i];
    return state.hotels[0] || null;
  }
  function shell(active, title, content) {
    var items = NAV.filter(function (n) { return !n[2] || state.role === 'owner'; });
    var nav = h('nav', { class: 'side' });
    var SECTIONS = { '#/': 'Today', '#/hotel': 'Manage', '#/earnings': 'Money', '#/help': 'Support' };
    items.forEach(function (n) {
      if (SECTIONS[n[0]]) add(nav, h('h4', {}, SECTIONS[n[0]]));
      add(nav, h('a', { href: n[0], class: n[0] === active ? 'on' : '' }, n[1]));
    });
    var switcher = null;
    if (state.hotels.length > 1) {
      var sel = h('select', { 'aria-label': 'Hotel', onchange: function () { state.hotelId = sel.value; store('hp-hotel', sel.value); render(); } },
        state.hotels.map(function (x) { return h('option', { value: x.id }, x.name); }));
      sel.value = currentHotel() ? currentHotel().id : '';
      switcher = h('div', { class: 'switch' }, h('label', {}, 'Hotel'), sel);
    }
    return h('div', { class: 'layout' },
      h('aside', {}, h('div', { class: 'brand' }, h('b', {}, 'BOOKADDIS', h('span', {}, 'Hotel Portal'))), switcher, nav,
        h('div', { class: 'who' }, h('div', { class: 'soft' }, state.contact), h('div', {}, h('span', { class: 'chip' }, state.role === 'owner' ? 'Owner' : 'Reception')),
          h('button', { class: 'ghost', onclick: askSignOut }, 'Sign out'))),
      h('main', {}, h('h1', {}, title), content));
  }
  function loading() { return h('p', { class: 'muted' }, 'Loading…'); }
  function fail(holder, err) { clear(holder); add(holder, msg('err', err.message)); }

  // Addis Ababa calendar date, the one hotels and guests use for "today".
  function todayISO(offset) {
    var d = new Date(Date.now() + (offset || 0) * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
  function day(iso) { return new Date(iso + (iso.length === 10 ? 'T12:00:00' : '')).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); }

  // ---- home
  function homeView() {
    var holder = h('div', {}, loading());
    refreshView = function () { if (!inUse(holder)) fill(); };
    holder.addEventListener('change', touch);
    function fill() {
    holder.dataset.touched = '';
    var jobs = [call('GET', '/partner/bookings?limit=200')];
    if (state.role === 'owner') jobs.push(call('GET', '/partner/earnings').catch(function () { return null; }));
    Promise.all(jobs).then(function (res) {
      var items = res[0].items, earn = res[1];
      noteServerTime(res[0].server_time);
      var today = todayISO();
      var waiting = items.filter(function (b) { return b.status === 'PAID_AWAITING_HOTEL'; });
      var arriving = items.filter(function (b) { return b.status === 'CONFIRMED' && b.check_in === today; });
      var inHouse = items.filter(function (b) { return b.status === 'CHECKED_IN'; });
      var leaving = items.filter(function (b) { return b.status === 'CHECKED_IN' && b.check_out === today; });
      clear(holder);
      var tiles = [['Waiting for your reply', waiting.length, waiting.length ? 'warn' : ''], ['Arriving today', arriving.length, ''], ['Staying now', inHouse.length, ''], ['Leaving today', leaving.length, '']];
      if (earn) {
        var due = 0; earn.hotels.forEach(function (x) { due += x.to_pay_santim; });
        tiles.push(['BOOKADDIS owes you', etb(due), 'ok']);
      }
      if (state.hotels.length > 1) add(holder, allHotelsNote());
      add(holder, h('div', { class: 'tiles' }, tiles.map(function (t) { return h('div', { class: 'tile ' + t[2] }, h('div', { class: 'num' }, String(t[1])), h('div', { class: 'soft' }, t[0])); })));
      if (waiting.length) {
        add(holder, h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, 'Answer these now'), h('a', { class: 'btn secondary', href: '#/bookings' }, 'Open bookings')),
          h('p', { class: 'soft' }, 'A guest has paid and is waiting. If nobody answers in time the guest is refunded and the room is released.'),
          bookingTable(waiting, load)));
      }
      var next = items.filter(function (b) { return b.status === 'CONFIRMED' && b.check_in >= today; }).sort(function (a, b) { return a.check_in < b.check_in ? -1 : 1; }).slice(0, 8);
      add(holder, h('div', { class: 'card' }, h('h2', {}, 'Next arrivals'), next.length ? bookingTable(next, load) : h('p', { class: 'muted' }, 'No confirmed bookings coming up yet.')));
      if (state.role === 'owner') {
        var h0 = currentHotel();
        if (h0 && h0.status !== 'active') add(holder, h('div', { class: 'card' }, msg('warn', h0.name + ' is ' + (h0.status === 'draft' ? 'a draft' : 'hidden') + ', so guests cannot see it. BOOKADDIS publishes hotels once the rooms, prices and business details are ready. Contact BOOKADDIS support from the Help page.')));
      }
      function load() { render(); }
    }, function (err) { fail(holder, err); });
    }
    fill();
    return holder;
  }

  // Minutes left to answer a waiting guest, from the server's clock (the computer's own clock may be wrong).
  var clockSkew = 0;
  function noteServerTime(iso) { var t = Date.parse(iso || ''); if (!isNaN(t)) clockSkew = t - Date.now(); }
  function timeLeft(b) {
    if (b.status !== 'PAID_AWAITING_HOTEL' || !b.hotel_deadline_at) return null;
    var min = Math.ceil((Date.parse(b.hotel_deadline_at) - (Date.now() + clockSkew)) / 60000);
    return h('div', { style: 'font-size:12px;font-weight:700;color:var(--warn)' }, min > 1 ? min + ' min left to answer' : min === 1 ? '1 min left to answer' : 'Time is up');
  }

  // Home and Bookings list every hotel of the owner together, so a waiting guest is never hidden behind the hotel picker.
  function allHotelsNote() { return h('p', { class: 'soft', style: 'margin:4px 0 12px' }, 'All your hotels: ' + state.hotels.map(function (x) { return x.name; }).join(', ') + '. Each booking names its hotel.'); }

  // ---- bookings
  var DECLINE = [['fully_booked', 'Fully booked'], ['room_unavailable', 'Room not available'], ['maintenance', 'Maintenance'], ['other', 'Other']];
  var CANCEL = [['overbooked', 'Overbooked'], ['maintenance', 'Maintenance'], ['emergency', 'Emergency'], ['other', 'Other']];
  var STATUS_LABEL = { PAID_AWAITING_HOTEL: 'Waiting for reply', CONFIRMED: 'Confirmed', CHECKED_IN: 'Checked in', COMPLETED: 'Completed', EXPIRED: 'Expired', DECLINED_REFUNDED: 'Declined', CANCELLED_REFUNDED: 'Cancelled', NO_SHOW: 'No-show', NEEDS_RELOCATION: 'Needs relocation', DISPUTED: 'Disputed' };
  function statusChip(s) {
    var kind = s === 'PAID_AWAITING_HOTEL' || s === 'NEEDS_RELOCATION' || s === 'DISPUTED' ? 'draft' : s === 'CONFIRMED' || s === 'CHECKED_IN' || s === 'COMPLETED' ? 'active' : 'hidden';
    return h('span', { class: 'chip ' + kind }, STATUS_LABEL[s] || s);
  }
  // The owner's own cancel: a reason and a button (a confirmed booking, or one waiting for a new hotel). Only owners see it.
  function ownerCancel(b, wrap, run) {
    var why = select(CANCEL, 'overbooked');
    add(wrap, why);
    add(wrap, h('button', { class: 'danger', onclick: function () { if (confirm('Cancel this booking? The guest is refunded in full and this hotel pays for it.')) run(call('POST', '/partner/bookings/' + b.id + '/cancel', { reason: why.value })); } }, 'Cancel booking'));
  }
  // actions on one booking; `reload` refreshes the list after. opts.toggleDispute opens the dispute under the row.
  function bookingActions(b, reload, opts) {
    var wrap = h('div', { class: 'actions' });
    var note = h('span', { class: 'muted', style: 'font-size:13px' });
    function run(promise) { note.textContent = ''; promise.then(reload, function (err) { note.textContent = err.message; }); }
    var today = todayISO();
    if (b.status === 'PAID_AWAITING_HOTEL') {
      var reason = select(DECLINE, 'fully_booked');
      add(wrap, h('button', { onclick: function () { run(call('POST', '/partner/bookings/' + b.id + '/accept')); } }, 'Accept'));
      add(wrap, reason);
      add(wrap, h('button', { class: 'danger', onclick: function () { if (confirm('Decline this booking? The guest is refunded in full.')) run(call('POST', '/partner/bookings/' + b.id + '/decline', { reason: reason.value })); } }, 'Decline'));
    } else if (b.status === 'CONFIRMED') {
      if (b.check_in <= today) {
        add(wrap, h('button', { onclick: function () { run(call('POST', '/partner/bookings/' + b.id + '/check-in')); } }, 'Check in'));
        add(wrap, h('button', { class: 'danger', onclick: function () { if (confirm('Mark this guest as a no-show?')) run(call('POST', '/partner/bookings/' + b.id + '/no-show')); } }, 'No-show'));
      }
      if (state.role === 'owner') ownerCancel(b, wrap, run);
    } else if (b.status === 'NEEDS_RELOCATION') {
      // The hotel told BOOKADDIS it cannot host this guest: support finds another place. An owner may still cancel (the guest is refunded in full).
      add(wrap, h('div', { class: 'muted', style: 'font-size:13px;flex-basis:100%' }, 'Waiting for BOOKADDIS support to find the guest another place. The guest is told and can cancel for a full refund.'));
      if (state.role === 'owner') ownerCancel(b, wrap, run);
    } else if (b.status === 'DISPUTED') {
      add(wrap, h('div', { class: 'muted', style: 'font-size:13px;flex-basis:100%' }, 'The guest opened a dispute. The payment for this stay is held back until BOOKADDIS decides. Do not check the guest in.'));
      if (opts && opts.toggleDispute) add(wrap, h('button', { class: 'secondary', onclick: opts.toggleDispute }, 'See the dispute and answer'));
    }
    add(wrap, note);
    return wrap;
  }

  // A guest's dispute as the hotel sees it: the reason, what the guest and the hotel said (never support's own words), and a box for the
  // hotel's account until the hotel has given one. The server only lets the hotel add to an open dispute.
  function disputePanel(b) {
    var box = h('div', { class: 'dispute' });
    function load() {
      clear(box); add(box, h('p', { class: 'muted' }, 'Loading the dispute…'));
      call('GET', '/partner/bookings/' + b.id + '/dispute').then(paint, function (err) {
        clear(box);
        // A failed load must not look like "no dispute": the payment is held back, so say so and offer to try again.
        add(box, msg('err', err.status === 404 ? 'No dispute was found for this booking. If the status above still says Disputed, contact BOOKADDIS from the Help page.' : 'Could not load the dispute: ' + err.message));
        add(box, h('button', { class: 'secondary', style: 'margin-top:10px', onclick: load }, 'Try again'));
      });
    }
    function paint(res) {
      var d = res.dispute;
      clear(box);
      add(box, h('h3', {}, 'The guest opened a dispute'));
      add(box, h('p', { class: 'soft' }, 'Reason: ' + d.reason + '. The payment for this stay is held back until BOOKADDIS decides.'));
      (d.messages || []).forEach(function (m) {
        add(box, h('div', { class: 'dmsg ' + m.role },
          h('div', { class: 'muted', style: 'font-size:12px' }, (m.role === 'hotel' ? 'Hotel' : 'Guest') + (m.created_at ? ' · ' + new Date(m.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')),
          h('div', { class: 'dbody' }, m.body)));
      });
      if (d.status === 'closed') { add(box, h('p', { class: 'muted' }, 'This dispute is closed.')); return; }
      var gave = (d.messages || []).some(function (m) { return m.role === 'hotel'; });
      if (gave) { add(box, msg('ok', 'The hotel\'s account was sent. BOOKADDIS support has it and will decide.')); return; }
      var text = h('textarea', { maxlength: '2000', rows: '4', placeholder: 'Say what happened from the hotel side (at least 10 characters). BOOKADDIS support and the guest read it.', 'aria-label': 'The hotel\'s account' });
      var out = h('div', {}), btn = h('button', { type: 'button' }, 'Send the hotel\'s account');
      btn.addEventListener('click', function () {
        clear(out);
        if (text.value.trim().length < 10) { add(out, msg('err', 'Write at least 10 characters: say what happened from the hotel side.')); return; }
        btn.disabled = true;
        call('POST', '/partner/bookings/' + b.id + '/dispute/statement', { message: text.value.trim() }).then(saved('Sent. BOOKADDIS support has it.', load), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
      });
      add(box, h('div', { class: 'field' }, h('label', {}, 'The hotel\'s account'), text, h('div', { class: 'hint' }, 'You can send one account here. It cannot be changed afterwards.')));
      add(box, btn); add(box, out);
    }
    load();
    return box;
  }

  // ---- the chat with a guest about a booking. It opens under the booking's row and asks for new messages while it is open. Sentences
  // are only ever set as text (never as HTML), so what a guest types cannot run on this page.
  var CHAT_STATES = ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NEEDS_RELOCATION', 'DISPUTED'];
  function hasChat(b) { return CHAT_STATES.indexOf(b.status) >= 0 || b.unread_messages > 0; }
  var QUICK_REPLIES = ['We are expecting you.', 'What time will you arrive?', 'Please call the hotel.'];
  function chatPanel(b) {
    var path = '/partner/bookings/' + b.id + '/messages';
    var lines = h('div', {}), form = h('div', {}), problem = h('div', {});
    var box = h('div', { class: 'chat' }, h('h3', {}, 'Messages with ' + (b.guest_name || 'the guest')),
      h('p', { class: 'soft' }, 'BOOKADDIS can read this chat if there is a complaint. Never write a password or card number.'), lines, problem, form);
    var shown = -1, open = null;
    function paint(res) {
      clear(problem);
      if (res.messages.length !== shown) {
        shown = res.messages.length;
        clear(lines);
        if (!shown) add(lines, h('p', { class: 'muted' }, 'No messages yet.'));
        res.messages.forEach(function (m) {
          add(lines, h('div', { class: 'bubble ' + (m.from_hotel ? 'me' : 'them') },
            h('div', { class: 'muted', style: 'font-size:12px' }, (m.from_hotel ? 'Hotel' : 'Guest') + ' · ' + new Date(m.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
            h('div', { class: 'dbody' }, m.body)));
        });
      }
      // The box to write in is built only when the chat opens or closes, so a half-written message is never wiped.
      if (open !== res.can_send) { open = res.can_send; paintForm(); }
    }
    function paintForm() {
      clear(form);
      if (!open) { add(form, h('p', { class: 'muted' }, 'Messages can no longer be sent for this booking.')); return; }
      var text = h('textarea', { maxlength: '500', rows: '2', placeholder: 'Write to the guest', 'aria-label': 'Your message' });
      var out = h('div', {}), send = h('button', { type: 'button' }, 'Send');
      send.addEventListener('click', function () {
        var message = text.value.trim();
        if (!message) return;
        clear(out); send.disabled = true;
        call('POST', path, { message: message }).then(function () { text.value = ''; send.disabled = false; load(); }, function (err) { send.disabled = false; add(out, msg('err', err.message)); });
      });
      add(form, h('div', { class: 'actions' }, QUICK_REPLIES.map(function (q) {
        return h('button', { type: 'button', class: 'secondary', onclick: function () { text.value = q; text.focus(); } }, q);
      })), text, h('div', { class: 'row', style: 'margin-top:8px' }, send), out);
    }
    function load() {
      call('GET', path).then(paint, function (err) { clear(problem); add(problem, msg('err', 'Could not load the messages: ' + err.message)); });
    }
    load();
    var timer = setInterval(function () {
      if (!box.isConnected) { clearInterval(timer); return; }
      if (box.offsetParent !== null && !document.hidden) load();
    }, 10000);
    return box;
  }

  // The guest's ID: only its last characters are shown. "Show ID" asks the server for the whole number, which is written to the audit log
  // each time (the same as in the hotel app). It hides again by itself, and the number is wiped from the page when it does.
  var ID_SHOW_MS = 60000;
  function idReveal(b) {
    var g = b.guest || {};
    var wrap = h('div', { class: 'idline muted' });
    var kind = (g.id_type || 'ID').replace(/_/g, ' ');
    kind = kind.charAt(0).toUpperCase() + kind.slice(1).replace(/\bid\b/gi, 'ID');
    if (g.id_purged) { add(wrap, 'ID erased after the retention period'); return wrap; }
    var label = h('span', {}, kind + ' ending ' + g.id_last4);
    var number = h('strong', { class: 'idnum' });
    var logged = h('span', { class: 'idnote' }); logged.hidden = true;
    var btn = h('button', { class: 'ghost', type: 'button', title: 'Showing the whole ID number is recorded in the audit log' }, 'Show ID');
    var note = errNote(), timer = null;
    function hide() {
      if (timer) { clearTimeout(timer); timer = null; }
      number.textContent = ''; logged.textContent = ''; logged.hidden = true; label.hidden = false;
      btn.textContent = 'Show ID'; btn.disabled = false; btn.onclick = reveal; note.show('');
    }
    function reveal() {
      note.show(''); btn.disabled = true;
      call('POST', '/partner/bookings/' + b.id + '/guest/reveal').then(function (r) {
        number.textContent = kind + ': ' + r.id_number; label.hidden = true;
        logged.textContent = 'Viewing this ID was recorded. It hides itself in a minute.'; logged.hidden = false;
        btn.textContent = 'Hide'; btn.disabled = false; btn.onclick = hide;
        timer = setTimeout(hide, ID_SHOW_MS);
      }, function (err) { btn.disabled = false; note.show(err.status === 410 ? 'The ID number was erased after the retention period.' : err.message); });
    }
    btn.onclick = reveal;
    add(wrap, label, number, btn, logged, note.el);
    return wrap;
  }

  function chatButton(b, row, cell) {
    var button = h('button', { type: 'button', class: b.unread_messages > 0 ? '' : 'secondary' }, b.unread_messages > 0 ? 'Messages (' + b.unread_messages + ' new)' : 'Messages');
    button.addEventListener('click', function () {
      row.hidden = !row.hidden;
      if (row.hidden) return;
      button.textContent = 'Messages'; button.className = 'secondary';
      if (!cell.firstChild) add(cell, chatPanel(b));
    });
    return button;
  }
  function bookingTable(list, reload) {
    var multi = state.hotels.length > 1;
    var heads = ['Guest', multi ? 'Hotel' : null, 'Room', 'Stay', 'Total', 'Status', ''].filter(function (t) { return t !== null; });
    var table = h('table', {}, h('thead', {}, h('tr', {}, heads.map(function (t) { return h('th', {}, t); }))));
    var body = h('tbody', {});
    list.forEach(function (b) {
      var g = b.guest || {};
      var detail = [];
      if (b.guest_phone || g.contact) detail.push(b.guest_phone || g.contact);
      if (b.guests) detail.push(b.guests + ' guest' + (b.guests === 1 ? '' : 's'));
      if (b.meal && b.meal !== 'none' && b.meal !== 'room_only') detail.push('breakfast');
      if (b.balance_due_santim) detail.push('collect ' + etb(b.balance_due_santim) + ' at the hotel');
      if (b.special_requests) detail.push('"' + b.special_requests + '"');
      // The dispute opens in a row of its own under the booking, so it has the width to read and answer in.
      var sub = null, subCell = null, open = false;
      var opts = null;
      if (b.status === 'DISPUTED') {
        subCell = h('td', { colspan: String(heads.length), 'data-label': '' });
        sub = h('tr', { class: 'subrow' }, subCell); sub.hidden = true;
        opts = { toggleDispute: function () {
          open = !open; sub.hidden = !open;
          if (open && !subCell.firstChild) add(subCell, disputePanel(b));
        } };
      }
      var actions = bookingActions(b, reload, opts), chatRow = null;
      if (hasChat(b)) {
        var chatCell = h('td', { colspan: String(heads.length), 'data-label': '' });
        chatRow = h('tr', { class: 'subrow' }, chatCell); chatRow.hidden = true;
        add(actions, chatButton(b, chatRow, chatCell));
      }
      add(body, h('tr', {},
        h('td', {}, h('div', {}, h('strong', {}, b.guest_name || g.full_name || 'Guest'), h('div', { class: 'muted', style: 'font-size:12px' }, b.reference), h('div', { class: 'muted', style: 'font-size:12px' }, detail.join(' · ')), g.id_last4 ? idReveal(b) : null)),
        multi ? h('td', {}, b.property_name || '') : null,
        h('td', {}, b.room_name + (b.rooms > 1 ? ' × ' + b.rooms : '')),
        h('td', {}, day(b.check_in) + ' → ' + day(b.check_out), h('div', { class: 'muted', style: 'font-size:12px' }, b.nights + ' night' + (b.nights === 1 ? '' : 's'))),
        h('td', {}, etb(b.total_santim)),
        h('td', {}, statusChip(b.status), b.decline_reason ? h('div', { class: 'muted', style: 'font-size:12px' }, b.decline_reason) : null, timeLeft(b)),
        h('td', {}, actions)));
      if (sub) add(body, sub);
      if (chatRow) add(body, chatRow);
    });
    add(table, body);
    return h('div', { style: 'overflow-x:auto' }, table);
  }

  // Front desk: a guest arrives and says the booking reference and the 4-digit PIN from their voucher. The server checks the pair (five wrong
  // tries lock the booking for 30 minutes), says whether the guest may be checked in, and only then does this offer the button.
  var DESK_STATE = {
    checked_in: 'This guest is already checked in.',
    too_early: 'This booking starts later: it cannot be checked in before the check-in date.',
    ended: 'This stay is over: it can no longer be checked in.',
    cancelled: 'This booking was cancelled or declined.',
    waiting: 'You have not accepted this booking yet. Accept it first.',
    disputed: 'The guest has opened a dispute about this booking. BOOKADDIS support is looking into it: do not check the guest in until it is settled.',
    not_ready: 'This booking cannot be checked in.'
  };
  function deskCheckin(reload) {
    var ref = h('input', { placeholder: 'BD-ABC123', autocomplete: 'off', 'aria-label': 'Booking reference', maxlength: '20' });
    var pin = h('input', { placeholder: '4-digit PIN', inputmode: 'numeric', maxlength: '4', autocomplete: 'off', 'aria-label': 'PIN' });
    var lookup = h('button', { type: 'submit' }, 'Find the booking');
    var out = h('div', {});
    function found(res) {
      var b = res.booking, g = b.guest || {};
      var who = b.guest_name || g.full_name || 'the guest';
      clear(out);
      var card = h('div', { class: 'deskcard' },
        h('div', { class: 'row between' }, h('div', {}, h('strong', {}, who), ' ', h('span', { class: 'muted' }, b.reference)), statusChip(b.status)),
        h('div', { class: 'soft' }, b.room_name + (b.rooms > 1 ? ' × ' + b.rooms : '') + ' · ' + day(b.check_in) + ' → ' + day(b.check_out) + ' · ' + b.nights + ' night' + (b.nights === 1 ? '' : 's') + (b.property_name ? ' · ' + b.property_name : '')));
      if (b.balance_due_santim) add(card, h('div', { class: 'soft' }, 'Collect ' + etb(b.balance_due_santim) + ' at the hotel.'));
      if (res.state === 'ready') {
        var note = errNote(), btn = h('button', { type: 'button' }, 'Check in ' + who);
        btn.addEventListener('click', function () {
          btn.disabled = true; note.show('');
          call('POST', '/partner/bookings/' + b.id + '/check-in').then(function () {
            clear(out); add(out, msg('ok', 'Checked in: ' + who + ' (' + b.reference + ').'));
            ref.value = ''; pin.value = ''; toast('Guest checked in.'); reload();
          }, function (err) { btn.disabled = false; note.show(err.message); });
        });
        add(card, h('div', { style: 'margin-top:12px' }, btn), note.el);
      } else {
        add(card, msg(res.state === 'checked_in' ? 'ok' : 'warn', DESK_STATE[res.state] || DESK_STATE.not_ready));
      }
      add(out, card);
    }
    var form = h('form', { onsubmit: function (e) {
      e.preventDefault(); clear(out);
      var r = ref.value.trim().toUpperCase(), p = pin.value.trim();
      ref.value = r;
      if (!r) { add(out, msg('err', 'Enter the booking reference from the guest\'s voucher (it starts with BD-).')); return; }
      if (!/^[0-9]{4}$/.test(p)) { add(out, msg('err', 'The PIN is 4 digits.')); return; }
      lookup.disabled = true;
      call('POST', '/partner/checkin/lookup', { reference: r, pin: p }).then(function (res) { lookup.disabled = false; pin.value = ''; found(res); },
        function (err) { lookup.disabled = false; pin.value = ''; add(out, msg('err', err.message)); });
    } }, h('div', { class: 'grid desk' }, field('Booking reference', ref), field('PIN', pin, 'The 4 digits on the guest\'s voucher.')), h('div', { class: 'field' }, lookup), out);
    return h('details', { class: 'card desktool' }, h('summary', {}, 'Check in a guest at the front desk'), h('p', { class: 'soft' }, 'The guest says their booking reference and PIN. Use this when they cannot show the booking on a phone.'), form);
  }

  // Quick search over the bookings on this page: the guest's name, the BD- reference, or a phone number (spaces, dashes and +251 or 0 at the start do not matter).
  function digitsOf(v) { return String(v || '').replace(/[^0-9]/g, ''); }
  function matches(b, q) {
    var g = b.guest || {};
    var needle = q.toLowerCase();
    if ([b.guest_name, g.full_name, b.reference, b.guest_phone, g.contact].join(' ').toLowerCase().indexOf(needle) >= 0) return true;
    var d = digitsOf(q).replace(/^(251|0)/, '');
    return d.length >= 4 && (digitsOf(b.guest_phone).indexOf(d) >= 0 || digitsOf(g.contact).indexOf(d) >= 0);
  }

  function bookingsView() {
    var holder = h('div', {});
    var filter = 'now', query = '', items = [];
    var FILTERS = [['now', 'Needs attention'], ['upcoming', 'Upcoming'], ['house', 'Staying now'], ['past', 'Past'], ['all', 'All']];
    var tabs = h('div', { class: 'tabs' });
    var search = h('input', { type: 'search', placeholder: 'Search by guest name, BD- reference or phone', 'aria-label': 'Search bookings', autocomplete: 'off' });
    var listBox = h('div', {}, loading());
    function pick(b) {
      var today = todayISO();
      if (filter === 'now') return b.unread_messages > 0 || b.status === 'PAID_AWAITING_HOTEL' || b.status === 'NEEDS_RELOCATION' || b.status === 'DISPUTED' || (b.status === 'CONFIRMED' && b.check_in <= today);
      if (filter === 'upcoming') return b.status === 'CONFIRMED' || b.status === 'PAID_AWAITING_HOTEL';
      if (filter === 'house') return b.status === 'CHECKED_IN';
      if (filter === 'past') return ['COMPLETED', 'EXPIRED', 'DECLINED_REFUNDED', 'CANCELLED_REFUNDED', 'NO_SHOW'].indexOf(b.status) >= 0;
      return true;
    }
    function paintTabs() {
      clear(tabs);
      FILTERS.forEach(function (f) { add(tabs, h('button', { class: filter === f[0] ? 'on' : '', onclick: function () { filter = f[0]; paintTabs(); paintList(); } }, f[1])); });
    }
    function paintList() {
      clear(listBox);
      listBox.dataset.touched = '';
      var q = query.trim(), list;
      tabs.classList.toggle('dim', !!q);
      if (q) {
        // A search looks through every tab: the guest at the desk may be in any of them.
        list = items.filter(function (b) { return matches(b, q); });
        add(listBox, h('p', { class: 'soft' }, list.length + ' of ' + items.length + ' bookings match "' + q + '" (all tabs). ',
          h('button', { class: 'ghost', type: 'button', onclick: function () { search.value = ''; query = ''; paintList(); search.focus(); } }, 'Clear search')));
      } else {
        list = items.filter(pick);
        // Coming stays soonest first; the other lists keep the server's order (newest first).
        if (filter === 'upcoming') list.sort(function (a, b) { return a.check_in < b.check_in ? -1 : a.check_in > b.check_in ? 1 : 0; });
      }
      add(listBox, h('div', { class: 'card' }, list.length ? bookingTable(list, load) : h('p', { class: 'muted' }, q ? 'No booking matches. Recent and upcoming stays are searched here.' : 'Nothing here.')));
    }
    function load() {
      call('GET', '/partner/bookings?limit=200').then(function (res) { items = res.items; noteServerTime(res.server_time); paintList(); }, function (err) { fail(listBox, err); });
    }
    search.addEventListener('input', function () { query = search.value; paintList(); });
    listBox.addEventListener('input', touch);
    listBox.addEventListener('change', touch);
    refreshView = function () { if (!inUse(listBox)) load(); };
    add(holder, deskCheckin(load));
    paintTabs();
    add(holder, tabs);
    add(holder, h('div', { class: 'searchrow' }, search));
    if (state.hotels.length > 1) add(holder, allHotelsNote());
    add(holder, listBox);
    load();
    return holder;
  }

  // ---- availability chart + walk-in / maintenance blocks
  function calendarView() {
    var holder = h('div', {}, loading());
    var from = todayISO();
    function load() {
      var q = '/partner/rooms?days=14&from=' + from + (state.hotelId ? '&property_id=' + encodeURIComponent(state.hotelId) : '');
      Promise.all([call('GET', q), call('GET', '/partner/rooms/blocks' + (state.hotelId ? '?property_id=' + encodeURIComponent(state.hotelId) : ''))]).then(function (res) { paint(res[0], res[1].blocks); }, function (err) { fail(holder, err); });
    }
    function paint(chart, blocks) {
      clear(holder);
      add(holder, h('div', { class: 'row' },
        h('button', { class: 'secondary', onclick: function () { from = shiftISO(from, -14); load(); } }, '← Earlier'),
        h('button', { class: 'secondary', onclick: function () { from = todayISO(); load(); } }, 'Today'),
        h('button', { class: 'secondary', onclick: function () { from = shiftISO(from, 14); load(); } }, 'Later →')));
      var table = h('table', { class: 'chart' });
      var head = h('tr', {}, h('th', {}, 'Room'));
      var dates = chart.rooms.length ? chart.rooms[0].nights.map(function (n) { return n.date; }) : [];
      dates.forEach(function (d) { add(head, h('th', { class: 'c' }, day(d))); });
      add(table, h('thead', {}, head));
      var body = h('tbody', {});
      chart.rooms.forEach(function (r) {
        var tr = h('tr', {}, h('td', {}, h('strong', {}, r.name), h('div', { class: 'muted', style: 'font-size:12px' }, r.total_rooms + ' rooms')));
        r.nights.forEach(function (n) {
          var full = n.free <= 0;
          add(tr, h('td', { class: 'c cell ' + (full ? 'full' : n.booked + n.held + n.blocked > 0 ? 'part' : 'free'), title: n.booked + ' booked, ' + n.held + ' being paid, ' + n.blocked + ' blocked' }, String(n.free)));
        });
        add(body, tr);
      });
      add(table, body);
      add(holder, h('div', { class: 'card' }, h('p', { class: 'soft' }, 'Numbers are rooms still free each night. Green = all free, amber = some taken, red = sold out. Hover a cell for the detail.'), h('div', { style: 'overflow-x:auto' }, table)));
      add(holder, blockForm(chart, load));
      add(holder, h('div', { class: 'card' }, h('h2', {}, 'Walk-ins and blocked rooms'),
        blocks.length ? blocksTable(blocks, load) : h('p', { class: 'muted' }, 'None. Block rooms here when a guest walks in or a room is out of service, so the app stops selling them.')));
    }
    load();
    return holder;
  }
  // Whole days on the calendar, worked out in UTC like the pricing calendar: the computer's own time zone and daylight saving never move a date.
  function shiftISO(iso, n) { var d = utcDate(iso); d.setUTCDate(d.getUTCDate() + n); return isoDay(d); }
  function blockForm(chart, reload) {
    if (!chart.rooms.length) return h('div', {});
    var room = h('select', {}, chart.rooms.map(function (r) { return h('option', { value: r.id }, r.name); }));
    var kind = select([['walk_in', 'Walk-in guest'], ['block', 'Out of service / hold']], 'walk_in');
    var inD = h('input', { type: 'date', value: todayISO() }), outD = h('input', { type: 'date', value: todayISO(1) });
    var n = h('input', { value: '1', inputmode: 'numeric' }), name = h('input', { placeholder: 'Guest name (walk-ins)' }), phone = h('input', { placeholder: 'Guest phone' }), note = h('input', { placeholder: 'Note' });
    var out = h('div', {}), btn = h('button', { type: 'submit' }, 'Block rooms');
    return h('div', { class: 'card' }, h('h2', {}, 'Block rooms'), h('form', { onsubmit: function (e) {
      e.preventDefault(); btn.disabled = true; clear(out);
      call('POST', '/partner/rooms/blocks', { property_id: chart.property.id, room_type_id: room.value, check_in: inD.value, check_out: outD.value, rooms: parseInt(n.value, 10) || 1, kind: kind.value, guest_name: name.value, guest_phone: phone.value, note: note.value })
        .then(saved('Rooms blocked.', reload), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
    } }, h('div', { class: 'grid' }, field('Room', room), field('Type', kind), field('First night', inD), field('Rooms free again on', outD, 'The morning the rooms are free again.'), field('How many rooms', n), field('Guest name', name), field('Guest phone', phone), field('Note', note)), h('div', { class: 'field' }, btn), out));
  }
  function blocksTable(blocks, reload) {
    var table = h('table', {}, h('thead', {}, h('tr', {}, ['Type', 'Room', 'Dates', 'Rooms', 'Who / note', ''].map(function (t) { return h('th', {}, t); }))));
    var body = h('tbody', {});
    blocks.forEach(function (b) {
      var note = errNote();
      add(body, h('tr', {}, h('td', {}, b.kind === 'walk_in' ? 'Walk-in' : 'Blocked'), h('td', {}, b.room_name), h('td', {}, day(b.check_in) + ' → ' + day(b.check_out)), h('td', {}, String(b.rooms)),
        h('td', {}, [b.guest_name, b.guest_phone, b.note].filter(Boolean).join(' · ')),
        h('td', {}, h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () { if (confirm('Release these rooms?')) { note.show(''); call('DELETE', '/partner/rooms/blocks/' + b.id).then(saved('Rooms released.', reload), function (e) { note.show(e.message); }); } } }, 'Release'), note.el)));
    });
    add(table, body);
    return h('div', { style: 'overflow-x:auto' }, table);
  }

  // ---- the hotel's own management pages: the same editor BOOKADDIS staff use, limited to what an owner may change
  function hotelPage(active, title, build) {
    var holder = h('div', {}, loading());
    function load() {
      var cur = currentHotel();
      if (!cur) { clear(holder); add(holder, msg('err', 'No hotel is linked to your account.')); return; }
      call('GET', '/partner/hotels/' + cur.id).then(function (hotel) {
        clear(holder);
        add(holder, h('div', { class: 'row between' }, h('div', { class: 'soft' }, 'Changes you save here go live in the app straight away. BOOKADDIS can see a record of them.'),
          h('span', { class: 'chip ' + hotel.status }, hotel.status === 'active' ? 'Published' : hotel.status === 'draft' ? 'Draft' : 'Hidden')));
        add(holder, h('div', { class: 'card' }, build(hotel, load)));
      }, function (err) { fail(holder, err); });
    }
    load();
    return holder;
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
            call('POST', '/partner/geo/resolve', { url: s }).then(function (r) {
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
    hotel = hotel || { name: '', type: 'hotel', city: '', area: '', address: '', phone: '', description: '', lat: '', lng: '', amenities: [], house_rules: [], pay_at_hotel: false, verified: false, status: 'draft', check_in_time: '14:00', check_out_time: '12:00', description_am: '', directions: '', directions_am: '' };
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
        house_rules: f.rules.value.split('\n'), pay_at_hotel: f.pay.checked, status: hotel.status,
        check_in_time: f.checkIn.value, check_out_time: f.checkOut.value,
        description_am: f.descAm.value, directions: f.directions.value, directions_am: f.directionsAm.value
      };
      if (isNaN(body.lat)) body.lat = null;
      if (isNaN(body.lng)) body.lng = null;
      // Saving here never changes whether the hotel is listed (the server keeps its status as it is), so the "this hotel has bookings to come" warning
      // that guards taking a hotel off the list cannot come back from this save: BOOKADDIS does that from the admin page.
      var req = isNew ? call('POST', '/admin/hotels', body) : call('PUT', '/partner/hotels/' + hotel.id, body);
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
      h('div', { class: 'field' }, h('label', {}, 'Status'), h('div', {}, h('span', { class: 'chip ' + hotel.status }, hotel.status === 'active' ? 'Published' : hotel.status === 'draft' ? 'Draft' : 'Hidden')), h('div', { class: 'hint' }, 'BOOKADDIS publishes and hides hotels and checks the business details. Contact BOOKADDIS from the Help page to change this.')),
      h('div', { class: 'field' }, btn), out);
    return form;
  }
  function select(options, value) {
    var el = h('select', {}, options.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
    el.value = value; return el;
  }
  function field(label, input, hint) { return h('div', { class: 'field' }, h('label', {}, label), input, hint ? h('div', { class: 'hint' }, hint) : null); }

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
          call('PUT', '/partner/hotels/' + hotel.id + '/rooms/' + r.id, info).then(function () {
            var p = parseInt(price.value.replace(/,/g, ''), 10);
            if (!isNaN(p) && p * 100 !== r.price_santim) return call('PUT', '/partner/hotels/' + hotel.id + '/rooms/' + r.id + '/price', { price_santim: p * 100 });
          }).then(function () { toast('Saved.'); reload(); }, function (err) { btn.disabled = false; add(out, msg('err', r.name + ': ' + err.message)); });
        } }, 'Save');
var del = h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () { if (confirm('Remove "' + r.name + '"? Only a room that has never been booked can be removed.')) call('DELETE', '/partner/hotels/' + hotel.id + '/rooms/' + r.id).then(saved('Room removed.', reload), function (err) { add(out, msg('err', r.name + ': ' + err.message)); }); } }, 'Remove');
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
      call('POST', '/partner/hotels/' + hotel.id + '/rooms', { name: n.value, capacity: parseInt(c.value, 10), total_rooms: parseInt(t.value, 10), amenities: f.value.split(','), breakfast_santim: optionalBirr(nb.value), nonrefundable_bps: optionalPercent(nn.value) }).then(function (res) {
        if (!isNaN(price)) return call('PUT', '/partner/hotels/' + hotel.id + '/rooms/' + res.id + '/price', { price_santim: price * 100 });
      }).then(function () { toast('Saved.'); reload(); }, function (err) { add_.disabled = false; add(o2, msg('err', err.message)); });
    } },
      h('div', { class: 'grid' }, field('Room name', n), field('Guests per room', c), field('How many rooms', t), field('Features', f), field('Base price per night (ETB)', p, 'Never expires. Weekend, seasonal and single-date prices can be added after.'), field('Breakfast per night (ETB)', nb, 'A price in birr. Leave empty if there is no breakfast.'), field('Non-refundable discount (%)', nn, 'How much cheaper for guests who accept no refund (1 to 50). Leave empty to offer none.')),
      h('div', { class: 'field' }, add_), o2));
    return wrap;
  }

  var API_BASE = '/partner'; // where this page manages hotels: /admin for BOOKADDIS staff, /partner for hotel owners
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

  // Uploading several photos: a photo that is too big or that the server refuses is skipped and named, the others still go up. A report of what was
  // left out is kept for the list that is drawn again afterwards (the list reloads, which would otherwise wipe the message).
  var MAX_PHOTO = 10 * 1024 * 1024; // the server's limit for one photo
  var uploadReport = null;
  function uploadMessage(r) {
    var list = h('ul', { class: 'uploadfail' }, r.failed.map(function (f) { return h('li', {}, h('strong', {}, f.name), ': ' + f.why); }));
    return h('div', { class: 'msg ' + (r.ok ? 'warn' : 'err'), role: 'alert' },
      (r.ok ? r.ok + ' of ' + r.total + ' photos were uploaded. ' : 'No photo was uploaded. ') + 'These were not:', list);
  }
  function showUploadReport(out, url) {
    if (uploadReport && uploadReport.url === url) { add(out, uploadMessage(uploadReport)); uploadReport = null; }
  }
  function uploadPhotos(files, url, out, btn, reload) {
    btn.disabled = true; clear(out);
    var ok = 0, failed = [], i = 0;
    function finish() {
      btn.disabled = false; clear(out);
      if (!failed.length) { toast(ok === 1 ? 'Photo uploaded.' : ok + ' photos uploaded.'); reload(); return; }
      var report = { url: url, ok: ok, total: files.length, failed: failed };
      if (ok) { uploadReport = report; reload(); } else add(out, uploadMessage(report));
    }
    (function next() {
      if (i >= files.length) { finish(); return; }
      var f = files[i++];
      if (f.size > MAX_PHOTO) { failed.push({ name: f.name, why: 'larger than 10 MB (' + (f.size / 1048576).toFixed(1) + ' MB)' }); next(); return; }
      clear(out); add(out, h('div', { class: 'muted' }, 'Uploading ' + i + ' of ' + files.length + '…'));
      var fd = new FormData(); fd.append('photo', f);
      call('POST', url, fd).then(function () { ok++; next(); }, function (err) {
        failed.push({ name: f.name, why: err.message });
        // The session ended or the connection is gone: trying the rest would only repeat the same failure.
        if (err.code === 'SESSION_ENDED' || err.message === 'No connection to the server') { for (; i < files.length; i++) failed.push({ name: files[i].name, why: 'not tried' }); finish(); return; }
        next();
      });
    })();
  }
  // The cover / delete buttons under one photo; an error shows under the photo, not in a pop-up.
  function photoBar(hotel, p, coverLabel, firstLabel, reload) {
    var note = errNote();
    return [h('div', { class: 'bar' },
      p.cover ? h('span', { class: 'cover' }, '★ ' + coverLabel) : h('button', { class: 'ghost', onclick: function () { note.show(''); call('POST', '/partner/hotels/' + hotel.id + '/photos/' + p.id + '/cover').then(saved('Cover photo changed.', reload), function (e) { note.show(e.message); }); } }, firstLabel),
      h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () { if (confirm('Delete this photo?')) { note.show(''); call('DELETE', '/partner/hotels/' + hotel.id + '/photos/' + p.id).then(saved('Photo deleted.', reload), function (e) { note.show(e.message); }); } } }, 'Delete')), note.el];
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
      uploadPhotos(files, '/partner/hotels/' + hotel.id + '/rooms/' + room.id + '/photos', out, btn, reload);
    });
    showUploadReport(out, '/partner/hotels/' + hotel.id + '/rooms/' + room.id + '/photos');
    add(wrap, h('div', { class: 'row' }, input, btn));
    add(wrap, out);
    var grid = h('div', { class: 'photos' });
    (room.photos || []).forEach(function (ph) {
      add(grid, h('div', { class: 'photo' }, h('img', { src: ph.thumb, alt: room.name, loading: 'lazy' }), photoBar(hotel, ph, 'First', 'Make first', reload)));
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
      uploadPhotos(files, '/partner/hotels/' + hotel.id + '/photos', out, btn, reload);
    });
    showUploadReport(out, '/partner/hotels/' + hotel.id + '/photos');
    add(wrap, h('div', { class: 'row' }, input, btn));
    add(wrap, out);
    var grid = h('div', { class: 'photos' });
    hotel.photos.forEach(function (p) {
      add(grid, h('div', { class: 'photo' }, h('img', { src: p.thumb, alt: 'Hotel photo', loading: 'lazy' }), photoBar(hotel, p, 'Cover', 'Make cover', reload)));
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
        var note = errNote();
        var canRemove = isAdmin || p.role !== 'owner';
        add(body, h('tr', {}, h('td', {}, p.contact), h('td', {}, p.role === 'owner' ? 'Owner' : 'Receptionist'),
          h('td', {}, p.status === 'joined' ? h('span', { class: 'chip active' }, 'Joined ' + when(p.joined_at)) : h('span', { class: 'chip draft' }, 'Invited ' + when(p.invited_at))),
          h('td', {}, canRemove ? h('div', {}, h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () { if (confirm('Remove ' + p.contact + ' from this hotel?')) { note.show(''); call('DELETE', '/partner/hotels/' + hotel.id + '/staff/' + p.user_id).then(saved('Person removed.', reload), function (e) { note.show(e.message); }); } } }, 'Remove'), note.el) : null)));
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
      call('POST', '/partner/hotels/' + hotel.id + '/staff', { contact: contact.value, role: isAdmin ? role.value : 'receptionist' }).then(saved('Person added and invited.', reload), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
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
      call('PUT', '/partner/hotels/' + hotel.id + '/alerts', { alert_mode: mode.value, escalate_after_min: parseInt(wait.value, 10) || 0 }).then(saved('Alert rules saved.', reload), function (err) { save.disabled = false; add(out, msg('err', err.message)); });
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
        call('PUT', '/partner/hotels/' + hotel.id + '/staff/' + p.user_id + '/alerts', { alerts_on: on.checked, shift_start: from.value, shift_end: to.value })
          .then(function () { note.textContent = 'Saved'; }, function (e) { note.textContent = e.message; });
      } }, 'Save');
      // Another owner's alerts are theirs to change (or BOOKADDIS's): their row is shown but locked, with the reason.
      if (!canEdit) { on.disabled = true; from.disabled = true; to.disabled = true; note.textContent = 'Only this owner or BOOKADDIS can change this.'; }
      add(body, h('tr', {}, h('td', {}, p.contact + (p.role === 'owner' ? ' (owner)' : '')),
        h('td', {}, p.reachable ? h('span', { class: 'chip active' }, 'Signed in') : h('span', { class: 'chip draft' }, 'No phone')),
        h('td', {}, on), h('td', {}, from), h('td', {}, to), h('td', {}, mutedText(p)), h('td', {}, btn, ' ', note)));
    });
    add(table, body); add(wrap, h('div', { style: 'overflow-x:auto' }, table));
    add(wrap, h('p', { class: 'muted', style: 'font-size:13px' }, '"No phone" means the person has not signed in to the hotel app on a phone that allows notifications, so they cannot be alerted.'));
    return wrap;
  }



  // ---- earnings (owners)
  function earningsView() {
    var holder = h('div', {}, loading());
    call('GET', '/partner/earnings').then(function (res) {
      clear(holder);
      res.hotels.forEach(function (x) {
        if (state.hotels.length > 1 && state.hotelId && x.id !== state.hotelId) return;
        add(holder, h('div', { class: 'tiles' },
          [['BOOKADDIS owes you now', etb(x.to_pay_santim), 'ok'], ['Ready (guest arrived or stay over)', etb(x.ready_santim), ''], ['Stays still to come', etb(x.upcoming_santim), '']].concat(x.held_santim ? [['On hold (new hotel or dispute)', etb(x.held_santim), '']] : []).concat([['Already paid to you', etb(x.paid_santim), '']]).map(function (t) { return h('div', { class: 'tile ' + t[2] }, h('div', { class: 'num' }, t[1]), h('div', { class: 'soft' }, t[0])); })));
        if (x.owes_santim) add(holder, msg('warn', 'You owe BOOKADDIS ' + etb(x.owes_santim) + ': the fee on stays that guests paid at the hotel is more than BOOKADDIS owes you.'));
        var lines = h('table', {}, h('thead', {}, h('tr', {}, ['Guest', 'Stay', 'Booking price', 'BOOKADDIS fee', 'VAT on fee', 'You receive', ''].map(function (t) { return h('th', {}, t); }))));
        var body = h('tbody', {});
        x.items.forEach(function (i) {
          add(body, h('tr', {}, h('td', {}, i.guest_name, h('div', { class: 'muted', style: 'font-size:12px' }, i.reference)), h('td', {}, day(i.check_in) + ' → ' + day(i.check_out)), h('td', {}, i.method === 'pay_at_hotel' ? [etb(i.collected_santim), h('div', { class: 'muted', style: 'font-size:12px' }, 'at the hotel')] : [etb(i.gross_santim), i.discount_santim > 0 ? h('div', { class: 'muted', style: 'font-size:12px' }, 'Guest paid ' + etb(i.gross_santim - i.discount_santim) + ' + BOOKADDIS coupon ' + etb(i.discount_santim)) : null]),
            h('td', {}, etb(i.commission_santim)), h('td', {}, etb(i.vat_santim)), h('td', {}, h('strong', {}, i.method === 'pay_at_hotel' ? 'You owe ' + etb(-i.net_santim) : etb(i.net_santim))),
            h('td', {}, i.held ? h('span', { class: 'chip draft' }, i.status === 'DISPUTED' ? 'On hold: dispute' : 'On hold: new hotel') : i.ready ? h('span', { class: 'chip active' }, i.method === 'pay_at_hotel' ? 'Counted' : 'Payable') : h('span', { class: 'chip draft' }, 'Not yet'))));
        });
        add(lines, body);
        add(holder, h('div', { class: 'card' }, h('h2', {}, x.name + ': bookings'), x.items.length ? h('div', { style: 'overflow-x:auto' }, lines) : h('p', { class: 'muted' }, 'No paid bookings yet.')));
        var pay = h('table', {}, h('thead', {}, h('tr', {}, ['Paid on', 'Amount', 'Method', 'Reference'].map(function (t) { return h('th', {}, t); }))));
        var pb = h('tbody', {});
        x.payouts.forEach(function (p) { add(pb, h('tr', {}, h('td', {}, day(p.paid_at)), h('td', {}, etb(p.amount_santim)), h('td', {}, p.method), h('td', {}, p.reference))); });
        add(pay, pb);
        add(holder, h('div', { class: 'card' }, h('h2', {}, 'Payments BOOKADDIS made to you'), x.payouts.length ? h('div', { style: 'overflow-x:auto' }, pay) : h('p', { class: 'muted' }, 'No payment yet.')));
        // What the hotel sent back to BOOKADDIS: the fee on stays that guests paid at the hotel. Shown when there is any, or when the hotel owes something.
        var recs = x.receipts || [];
        if (recs.length || x.owes_santim) {
          var rt = h('table', {}, h('thead', {}, h('tr', {}, ['Received on', 'Amount', 'Reference'].map(function (t) { return h('th', {}, t); }))));
          var rb = h('tbody', {});
          recs.forEach(function (p) { add(rb, h('tr', {}, h('td', {}, day(p.received_at)), h('td', {}, etb(p.amount_santim)), h('td', {}, p.reference))); });
          add(rt, rb);
          add(holder, h('div', { class: 'card' }, h('h2', {}, 'Payments you sent to BOOKADDIS'),
            h('p', { class: 'muted', style: 'font-size:13px' }, 'The fee on stays that guests paid at your hotel. BOOKADDIS writes each transfer down when it arrives, and it lowers what you owe.'),
            recs.length ? h('div', { style: 'overflow-x:auto' }, rt) : h('p', { class: 'muted' }, 'BOOKADDIS has not recorded a payment from you yet.'),
            x.receipts_has_more ? h('p', { class: 'muted', style: 'font-size:13px' }, 'Older payments are in your monthly statements.') : null));
        }
      });
    }, function (err) { fail(holder, err); });
    return holder;
  }

  function statementsView() {
    var holder = h('div', {}, loading());
    var month = '';
    function load() {
      call('GET', '/partner/statements' + (month ? '?month=' + month : '') + (state.hotelId ? (month ? '&' : '?') + 'property_id=' + encodeURIComponent(state.hotelId) : '')).then(function (res) {
        clear(holder);
        var m = h('input', { type: 'month', value: month || (res.statements[0] && res.statements[0].month) || '' });
        add(holder, h('div', { class: 'row' }, h('label', { style: 'margin:0' }, 'Month'), m, h('button', { class: 'secondary', onclick: function () { month = m.value; load(); } }, 'Show')));
        res.statements.forEach(function (s) {
          var csvErr = errNote();
          var csvBtn = h('button', { class: 'secondary', type: 'button' }, 'Download CSV');
          csvBtn.addEventListener('click', function () {
            csvBtn.disabled = true; csvErr.show('');
            download('/partner/statements?format=csv&month=' + encodeURIComponent(s.month) + '&property_id=' + encodeURIComponent(s.property_id), 'bookaddis-statement-' + s.month + '.csv')
              .then(function () { csvBtn.disabled = false; }, function (err) { csvBtn.disabled = false; csvErr.show(err.message); });
          });
          add(holder, h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, s.hotel + ' · ' + s.month), h('div', {}, csvBtn, csvErr.el)),
            statementSummary(s),
            s.lines.length ? statementTable(s) : h('p', { class: 'muted' }, 'No stays ended in this month.')));
        });
      }, function (err) { fail(holder, err); });
    }
    load();
    return holder;
  }
  // The month adds up line by line: start + online share − fee for stays paid at the hotel − paid to you + paid by you = end.
  function statementSummary(s) {
    var pahFee = (s.pay_at_hotel_commission_santim || 0) + (s.pay_at_hotel_vat_santim || 0);
    var rows = [['Balance at start', etb(s.opening_santim)], ['+ Your share of stays paid online', etb(s.online_hotel_share_santim)]];
    if (s.pay_at_hotel_collected_santim > 0) rows.push(['Collected by you at the hotel (for your records)', etb(s.pay_at_hotel_collected_santim)]);
    if (pahFee > 0) rows.push(['− BOOKADDIS fee and VAT for stays paid at the hotel', etb(pahFee)]);
    rows.push(['− Paid to you', etb(s.paid_santim)]);
    if (s.received_santim > 0) rows.push(['+ You paid BOOKADDIS', etb(s.received_santim)]);
    var end = s.closing_santim >= 0 ? 'Balance at end: BOOKADDIS owes you' : 'Balance at end: you owe BOOKADDIS';
    return h('table', { class: 'sum' }, h('tbody', {}, rows.map(function (r) { return h('tr', {}, h('td', {}, r[0]), h('td', { class: 'amt' }, r[1])); }),
      h('tr', { class: 'total' }, h('td', {}, h('strong', {}, end)), h('td', { class: 'amt' }, h('strong', {}, etb(Math.abs(s.closing_santim)))))));
  }
  function statementTable(s) {
    var t = h('table', {}, h('thead', {}, h('tr', {}, ['Stay ends', 'Guest', 'Nights', 'Paid', 'Booking price', 'BOOKADDIS fee', 'VAT', 'Your share', 'Status'].map(function (x) { return h('th', {}, x); }))));
    var b = h('tbody', {});
    s.lines.forEach(function (l) {
      add(b, h('tr', {}, h('td', {}, day(l.date)), h('td', {}, l.guest_name, h('div', { class: 'muted', style: 'font-size:12px' }, l.reference)), h('td', {}, String(l.nights)), h('td', {}, l.method === 'online' ? 'Online' : 'At hotel'),
        h('td', {}, etb(l.gross_santim)), h('td', {}, etb(l.commission_santim)), h('td', {}, etb(l.vat_santim)), h('td', {}, etb(l.net_santim)), h('td', {}, STATUS_LABEL[l.status] || l.status)));
    });
    add(t, b);
    return h('div', { style: 'overflow-x:auto' }, t);
  }

  // ---- reviews and replies
  function reviewsView() {
    var holder = h('div', {}, loading());
    function load() {
      call('GET', '/partner/reviews').then(function (res) {
        clear(holder);
        if (!res.reviews.length) { add(holder, h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No reviews yet.'))); return; }
        res.reviews.forEach(function (r) {
          var box = h('div', { class: 'card' });
          add(box, h('div', { class: 'row between' }, h('div', {}, h('strong', {}, r.author), ' ', h('span', { class: 'muted' }, r.hotel + ' · ' + day(r.date))), h('span', { class: 'chip active' }, '★ ' + r.rating + '/5')));
          add(box, h('p', {}, r.text));
          if (r.photos && r.photos.length) add(box, h('div', { class: 'rphotos' }, r.photos.map(function (p) { return h('a', { href: p.url, target: '_blank', rel: 'noopener' }, h('img', { src: p.thumb, alt: 'Photo from the guest', loading: 'lazy' })); })));
          if (r.reply) {
            var delNote = errNote();
            add(box, h('div', { class: 'reply' }, h('div', { class: 'soft', style: 'font-size:13px' }, 'Your reply · ' + day(r.reply.date)), h('p', {}, r.reply.text),
              h('button', { class: 'ghost', style: 'color:var(--bad)', onclick: function () { if (confirm('Delete your reply?')) { delNote.show(''); call('DELETE', '/partner/reviews/' + r.id + '/reply').then(saved('Reply deleted.', load), function (e) { delNote.show(e.message); }); } } }, 'Delete reply'), delNote.el));
          } else {
            var text = h('textarea', { placeholder: 'Reply politely and briefly. Everyone can read it.', maxlength: '1000' }), out = h('div', {}), btn = h('button', {}, 'Post reply');
            btn.addEventListener('click', function () { btn.disabled = true; clear(out); call('PUT', '/partner/reviews/' + r.id + '/reply', { text: text.value }).then(saved('Saved.', load), function (err) { btn.disabled = false; add(out, msg('err', err.message)); }); });
            add(box, text); add(box, h('div', { class: 'field' }, btn)); add(box, out);
          }
          add(holder, box);
        });
      }, function (err) { fail(holder, err); });
    }
    load();
    return holder;
  }

  // ---- help from BOOKADDIS
  function helpView() {
    var holder = h('div', {}, loading());
    function load() {
      call('GET', '/partner/support/tickets').then(function (res) {
        clear(holder);
        var subject = h('input', { maxlength: '120', placeholder: 'What do you need help with?' }), body = h('textarea', { placeholder: 'Tell us what happened', maxlength: '2000' }), kind = select([['question', 'A question'], ['problem', 'A problem']], 'question');
        var out = h('div', {}), btn = h('button', { type: 'submit' }, 'Send to BOOKADDIS');
        add(holder, h('div', { class: 'card' }, h('h2', {}, 'Ask BOOKADDIS'),
          state.hotels.length > 1 && currentHotel() ? h('p', { class: 'soft' }, 'About ' + currentHotel().name + '. To ask about another hotel, choose it at the top first.') : null,
          h('form', { onsubmit: function (e) {
          e.preventDefault(); btn.disabled = true; clear(out);
          call('POST', '/partner/support/tickets', { kind: kind.value, subject: subject.value, message: body.value, property_id: state.hotels.length > 1 ? state.hotelId : undefined }).then(saved('Sent to BOOKADDIS.', load), function (err) { btn.disabled = false; add(out, msg('err', err.message)); });
        } }, h('div', { class: 'grid' }, field('Kind', kind), field('Subject', subject)), field('Message', body), h('div', { class: 'field' }, btn), out)));
        var list = h('div', { class: 'card' }, h('h2', {}, 'Your conversations'));
        if (!res.tickets.length) add(list, h('p', { class: 'muted' }, 'Nothing yet.'));
        res.tickets.forEach(function (t) {
          var det = h('div', {});
          var row = h('div', { class: 'ticket', tabindex: '0', onclick: function () { if (det.firstChild) { clear(det); return; } openTicket(t.id, det, load); } },
            h('div', { class: 'row between' }, h('strong', {}, t.subject), h('span', { class: 'chip ' + (t.status === 'closed' ? 'hidden' : 'active') }, t.status)), h('div', { class: 'muted', style: 'font-size:13px' }, t.preview || ''));
          add(list, row); add(list, det);
        });
        add(holder, list);
      }, function (err) { fail(holder, err); });
    }
    load();
    return holder;
  }
  function openTicket(id, into, reload) {
    add(into, loading());
    call('GET', '/partner/support/tickets/' + id).then(function (res) {
      clear(into);
      var t = res.ticket;
      (t.messages || []).forEach(function (m) { add(into, h('div', { class: 'bubble ' + (m.role === 'support' ? 'them' : 'me') }, h('div', { class: 'muted', style: 'font-size:12px' }, (m.role === 'support' ? 'BOOKADDIS support' : 'You') + ' · ' + day(m.created_at)), h('div', {}, m.body))); });
      if (t.status !== 'closed') {
        var text = h('textarea', { placeholder: 'Write a reply', maxlength: '2000' }), out = h('div', {});
        var send = h('button', {}, 'Send'), close = h('button', { class: 'secondary' }, 'Close conversation');
        send.addEventListener('click', function (e) { e.stopPropagation(); send.disabled = true; call('POST', '/partner/support/tickets/' + id + '/messages', { message: text.value }).then(function () { clear(into); openTicket(id, into, reload); }, function (err) { send.disabled = false; add(out, msg('err', err.message)); }); });
        close.addEventListener('click', function (e) { e.stopPropagation(); if (!confirm('Close this conversation? To ask BOOKADDIS again later you start a new one.')) return; call('POST', '/partner/support/tickets/' + id + '/close').then(saved('Saved.', reload), function (err) { add(out, msg('err', err.message)); }); });
        text.addEventListener('click', function (e) { e.stopPropagation(); });
        add(into, text); add(into, h('div', { class: 'row', style: 'margin-top:8px' }, send, close)); add(into, out);
      }
    }, function (err) { clear(into); add(into, msg('err', err.message)); });
  }

  // ---- router
  function render() {
    clear(app);
    if (!state.token) { add(app, loginView()); return; }
    var route = location.hash || '#/';
    var holder = h('div', {}, loading());
    add(app, holder);
    call('GET', '/partner/hotels').then(function (res) {
      state.hotels = res.items || [];
      state.role = state.hotels.length ? 'owner' : 'staff';
      // Always a real choice, so the pages that load one hotel (Availability, Earnings, Statements) show the hotel the picker shows.
      if (!state.hotels.some(function (x) { return x.id === state.hotelId; })) { state.hotelId = state.hotels[0] ? state.hotels[0].id : ''; }
      paint(route);
    }, function (err) {
      // A signed-in person who is not hotel staff at all is told so, not shown an empty portal.
      clear(app);
      if (err.status === 401 || !state.token) { add(app, loginView()); return; }
      add(app, h('div', { class: 'card login' }, h('h1', {}, 'Hotel Portal'), msg('err', err.message), h('p', { class: 'soft' }, 'Your account is not linked to a hotel yet. Ask BOOKADDIS to add you, then sign in again.'), h('button', { onclick: signOut }, 'Sign out')));
    });
  }
  function paint(route) {
    var views = {
      '#/': ['Home', homeView], '#/bookings': ['Bookings', bookingsView], '#/calendar': ['Availability', calendarView], '#/help': ['Help from BOOKADDIS', helpView],
      '#/hotel': ['My hotel', function () { return hotelPage(route, 'My hotel', detailsForm); }],
      '#/rooms': ['Rooms & prices', function () { return hotelPage(route, 'Rooms', roomsPanel); }],
      '#/photos': ['Photos', function () { return hotelPage(route, 'Photos', photosPanel); }],
      '#/team': ['Team', function () { return hotelPage(route, 'Team', staffPanel); }],
      '#/alerts': ['Booking alerts', function () { return hotelPage(route, 'Alerts', alertsPanel); }],
      '#/earnings': ['Earnings', earningsView], '#/statements': ['Statements', statementsView], '#/reviews': ['Reviews', reviewsView]
    };
    var ownerOnly = ['#/hotel', '#/rooms', '#/photos', '#/team', '#/alerts', '#/earnings', '#/statements', '#/reviews'];
    if (!views[route] || (state.role !== 'owner' && ownerOnly.indexOf(route) >= 0)) route = '#/';
    var v = views[route];
    refreshView = null;
    clear(app);
    add(app, shell(route, v[0], v[1]()));
    if (!watch) checkRequests(); // the first look, so that what arrives from now on is known to be new
  }

  // ---- new booking requests appear by themselves, with a sound: a hotel has only minutes to answer. While someone is signed in the page
  // looks every 20 seconds, shows a notice above every page and chimes once for each new request.
  var WATCH_MS = 20000;
  var watch = null, watchFor = '', watchBusy = false, watchMisses = 0, waitingNow = 0, unreadNow = 0, refreshView = null;
  var PAGE_TITLE = document.title;
  var notice = h('div', { class: 'watch', role: 'status' });
  notice.hidden = true;
  document.body.appendChild(notice);

  // A list is left alone while the person is choosing or typing in it, has a dispute open or an ID on screen: the notice still tells them.
  function touch(e) { e.currentTarget.dataset.touched = 'yes'; }
  function inUse(box) {
    var at = document.activeElement;
    if (at && box.contains(at) && /^(INPUT|SELECT|TEXTAREA)$/.test(at.tagName)) return true;
    if (box.dataset.touched === 'yes' || box.querySelector('tr.subrow:not([hidden])')) return true;
    return Array.prototype.some.call(box.querySelectorAll('.idnum'), function (n) { return n.textContent !== ''; });
  }

  // Browsers let a page make sound only after the person has clicked or typed on it once.
  var audio = null;
  function soundOn() { return !!audio && audio.state === 'running'; }
  function unlockSound() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audio) audio = new Ctx();
    if (audio.state === 'suspended') audio.resume().then(paintNotice);
    else paintNotice();
  }
  // A booking request rings four notes; a guest's message one soft note.
  function chime(notes) {
    if (!soundOn()) return;
    (notes || [880, 1175, 880, 1175]).forEach(function (hz, i) {
      var tone = audio.createOscillator(), volume = audio.createGain(), at = audio.currentTime + i * 0.3;
      tone.frequency.value = hz;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      tone.connect(volume); volume.connect(audio.destination);
      tone.start(at); tone.stop(at + 0.28);
    });
  }

  function paintNotice() {
    clear(notice);
    var lost = watchMisses >= 3, signedIn = !!state.token && !!watch;
    document.title = signedIn && waitingNow ? '(' + waitingNow + ') ' + PAGE_TITLE : PAGE_TITLE;
    notice.hidden = !signedIn || (!lost && !waitingNow && !unreadNow && soundOn());
    if (notice.hidden) return;
    notice.classList.toggle('urgent', lost || waitingNow > 0);
    if (lost) { add(notice, h('strong', {}, 'No connection: new booking requests will not appear until it is back.')); return; }
    if (waitingNow) add(notice, h('strong', {}, waitingNow === 1 ? '1 booking request is waiting for your reply.' : waitingNow + ' booking requests are waiting for your reply.'),
      h('button', { type: 'button', onclick: function () { go('#/bookings'); } }, 'Show'));
    if (unreadNow) add(notice, h('strong', {}, unreadNow === 1 ? '1 new message from a guest.' : unreadNow + ' new messages from guests.'),
      h('button', { type: 'button', onclick: function () { go('#/bookings'); } }, 'Read'));
    if (!soundOn()) add(notice, h('span', {}, 'Click anywhere once to turn on the sound for new booking requests.'));
  }

  function checkRequests() {
    if (!state.token) { watch = null; waitingNow = 0; watchMisses = 0; paintNotice(); return; }
    if (reauth || watchBusy) return;
    if (!watch || watchFor !== state.contact) { watch = createWatch(); watchFor = state.contact; waitingNow = 0; }
    var mine = watch;
    watchBusy = true;
    call('GET', '/partner/bookings?limit=200').then(function (res) {
      watchBusy = false; watchMisses = 0;
      if (mine !== watch || !state.token) return; // signed out, or another account, while the answer was on its way
      noteServerTime(res.server_time);
      var seen = mine(res.items || []);
      waitingNow = seen.waiting.length;
      unreadNow = seen.unread;
      paintNotice();
      if (seen.fresh.length) chime();
      else if (seen.messaged.length) chime([660]);
      if (seen.changed && refreshView) refreshView();
    }, function (err) {
      watchBusy = false;
      if (!err.status) { watchMisses++; paintNotice(); } // no status: the server was not reached
    });
  }
  setInterval(checkRequests, WATCH_MS);
  document.addEventListener('click', unlockSound);
  document.addEventListener('keydown', unlockSound);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkRequests(); });

  // On a phone each table row is shown as a small card (style.css); every cell gets its column name to show as a label.
  function labelCells() {
    var tables = app.querySelectorAll('main table:not(.chart):not(.sum)');
    for (var i = 0; i < tables.length; i++) {
      var heads = tables[i].querySelectorAll('thead th');
      if (!heads.length) continue;
      var rows = tables[i].querySelectorAll('tbody tr');
      for (var r = 0; r < rows.length; r++) {
        var cells = rows[r].children;
        for (var c = 0; c < cells.length; c++) if (!cells[c].hasAttribute('data-label')) cells[c].setAttribute('data-label', heads[c] ? heads[c].textContent : '');
      }
    }
  }
  if (window.MutationObserver) new MutationObserver(labelCells).observe(app, { childList: true, subtree: true });

  // The session is shared by every tab of this browser. Signing out in one tab signs the others out; signing in again in one carries the others on.
  window.addEventListener('storage', function (e) {
    if (e.key !== null && e.key !== 'hp-token' && e.key !== 'hp-refresh') return;
    var t = stored('hp-token'), r = stored('hp-refresh');
    if (t === state.token && r === state.refresh) return;
    state.token = t; state.refresh = r; state.contact = stored('hp-contact') || state.contact;
    if (t && reauth) { reauthDone(state.contact); return; }
    if (!t && reauth) return;
    state.hotels = []; render();
  });
  window.addEventListener('hashchange', render);
  render();
})();
