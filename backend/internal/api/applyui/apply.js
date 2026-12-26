(function () {
  'use strict';
  var form = document.getElementById('form');
  var error = document.getElementById('error');
  var send = document.getElementById('send');

  var texts = window.ApplyLang;
  var stored = null;
  try { stored = localStorage.getItem('apply-lang'); } catch (e) { /* private browsing */ }
  var lang = texts.pick(location.search, stored, navigator.language);
  // What the banner above the button says, kept as a function so that changing language rewords it.
  var banner = null;
  function show(words) {
    banner = words || null;
    var msg = banner ? banner() : '';
    error.textContent = msg; error.hidden = !msg;
    if (msg) error.scrollIntoView({ block: 'center' });
  }

  // The same rules the server applies (a name of 2 to 120 characters, a phone number, 1 to 1000 rooms ...), checked here first so a blank or wrong field is
  // pointed at on the page instead of coming back as one sentence from the server. The server still checks everything again.
  var PHONE = /^\+?[0-9 ()-]{7,20}$/;
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  function text(min, max) { return function (v) { var n = v.trim().length; return n >= min && n <= max; }; }
  var RULES = [
    ['hotel_name', text(2, 120)],
    ['city', text(2, 80)],
    ['area', text(2, 120)],
    ['address', text(2, 200)],
    ['hotel_phone', function (v) { return PHONE.test(v.trim()); }],
    ['rooms_count', function (v) { var n = Number(v.trim()); return v.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= 1000; }],
    ['owner_name', text(2, 120)],
    ['owner_email', function (v) { return EMAIL.test(v.trim()); }],
    ['owner_phone', function (v) { return PHONE.test(v.trim()); }],
    ['legal_name', text(2, 160)],
    ['license_number', text(2, 80)]
  ];

  function field(name) { return form.elements[name]; }
  function holder(input) { return input.closest('label'); }

  function clearProblem(input) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    var label = holder(input);
    if (!label) return;
    label.classList.remove('invalid');
    var old = label.querySelector('.field-error');
    if (old) old.remove();
  }

  function markProblem(input, message) {
    clearProblem(input);
    var label = holder(input);
    label.classList.add('invalid');
    input.setAttribute('aria-invalid', 'true');
    var note = document.createElement('span');
    note.className = 'field-error';
    note.id = 'err-' + input.name;
    note.textContent = message; // text, never markup
    label.appendChild(note);
    input.setAttribute('aria-describedby', note.id);
  }

  // Returns the fields that are wrong, in page order, each marked.
  function validate() {
    var bad = [];
    RULES.forEach(function (rule) {
      var input = field(rule[0]);
      clearProblem(input);
      if (!rule[1](input.value)) { markProblem(input, texts.say(lang, 'err_' + rule[0])); bad.push(input); }
    });
    return bad;
  }

  // Typing in a marked field takes its mark away: it is being fixed.
  // When the last mark goes, so does the sentence above the button that counted them.
  RULES.forEach(function (rule) {
    field(rule[0]).addEventListener('input', function (e) {
      clearProblem(e.target);
      if (!form.querySelector('label.invalid')) show(null);
    });
  });

  // Puts the page, and anything already said on it, into the chosen language. What has been typed stays.
  function speak() {
    document.documentElement.lang = lang;
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n]'), function (el) { el.textContent = texts.say(lang, el.getAttribute('data-i18n')); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n-placeholder]'), function (el) { el.placeholder = texts.say(lang, el.getAttribute('data-i18n-placeholder')); });
    RULES.forEach(function (rule) {
      var input = field(rule[0]);
      if (input.getAttribute('aria-invalid')) markProblem(input, texts.say(lang, 'err_' + rule[0]));
    });
    if (banner) { error.textContent = banner(); }
  }
  document.getElementById('lang').addEventListener('click', function () {
    lang = lang === 'am' ? 'en' : 'am';
    try { localStorage.setItem('apply-lang', lang); } catch (e) { /* private browsing */ }
    speak();
  });
  speak();

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    show(null);
    var bad = validate();
    if (bad.length) {
      var count = bad.length;
      show(function () { return texts.say(lang, count === 1 ? 'one_field' : 'many_fields', { n: count }); });
      bad[0].scrollIntoView({ block: 'center' });
      bad[0].focus({ preventScroll: true });
      return;
    }
    var d = new FormData(form);
    var body = {};
    ['hotel_name', 'hotel_type', 'city', 'area', 'address', 'hotel_phone', 'description', 'owner_name', 'owner_email', 'owner_phone', 'legal_name', 'license_number', 'website'].forEach(function (k) { body[k] = String(d.get(k) || ''); });
    body.rooms_count = parseInt(d.get('rooms_count'), 10) || 0;
    body.pay_at_hotel = form.elements.pay_at_hotel.checked;
    send.disabled = true;
    fetch('/v1/hotel-applications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok) throw { code: json.error && json.error.code, message: json.error && json.error.message };
        document.getElementById('ref').textContent = json.reference;
        form.hidden = true;
        document.getElementById('done').hidden = false;
        window.scrollTo(0, 0);
      });
    }).catch(function (err) {
      send.disabled = false;
      // fetch itself fails with a TypeError when there is no connection
      show(function () { return err instanceof TypeError ? texts.say(lang, 'offline') : texts.problem(lang, err.code, err.message); });
    });
  });
})();
