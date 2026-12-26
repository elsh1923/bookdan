'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'applyui', name), 'utf8').replace(/\r\n/g, '\n');
const load = () => require('../applyui/lang.js');
const ETHIOPIC = /[ሀ-፿]/;

const decode = (s) => s.replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// Elements carrying data-i18n hold only text, so their English can be compared with the dictionary.
function pageTexts(html) {
  return [...html.matchAll(/<([a-z0-9]+)\b[^>]*\bdata-i18n="([a-z_]+)"[^>]*>([^<]*)<\/\1>/g)].map((m) => ({ key: m[2], text: decode(m[3]) }));
}

test('both languages have exactly the same lines', () => {
  const { TEXTS } = load();
  assert.deepEqual(Object.keys(TEXTS.am).sort(), Object.keys(TEXTS.en).sort());
  for (const [key, value] of Object.entries(TEXTS.am)) {
    if (key === 'switch') continue; // the button names the other language in that language
    assert.match(value, ETHIOPIC, `am.${key} is not Amharic: ${value}`);
  }
  assert.equal(TEXTS.en.switch, 'አማርኛ');
  assert.equal(TEXTS.am.switch, 'English');
});

test('every line of the page can be shown in both languages', () => {
  const { TEXTS } = load();
  const html = read('index.html');
  const texts = pageTexts(html);
  assert.equal(texts.length, (html.match(/\bdata-i18n="/g) || []).length, 'an element with data-i18n has other elements inside it');
  assert.ok(texts.length > 25, `only ${texts.length} lines are translatable`);
  for (const { key, text } of texts) assert.equal(text, TEXTS.en[key], `the page and en.${key} differ`);
  for (const m of html.matchAll(/data-i18n-placeholder="([a-z_]+)"/g)) assert.ok(TEXTS.en[m[1]], `no text for ${m[1]}`);

  // Nothing readable is left outside a translatable element.
  const body = html.slice(html.indexOf('<body>'))
    .replace(/<([a-z0-9]+)\b[^>]*\bdata-i18n="[a-z_]+"[^>]*>[^<]*<\/\1>/g, '')
    .replace(/<datalist[\s\S]*?<\/datalist>/g, '')
    .replace(/<[^>]*>/g, '\n');
  assert.deepEqual(body.split('\n').map((s) => s.trim()).filter((s) => s && s !== '·' && s !== '.'), []);
});

test('every check on the form has its message', () => {
  const { TEXTS } = load();
  const fields = [...read('apply.js').matchAll(/^    \['([a-z_]+)', (?:text\(|function)/gm)].map((m) => m[1]);
  assert.equal(fields.length, 11);
  for (const f of fields) assert.ok(TEXTS.en['err_' + f], `no message for ${f}`);
});

test('the language is the one asked for, then the one chosen before, then the browser\'s', () => {
  const { pick } = load();
  assert.equal(pick('?lang=am', 'en', 'en-US'), 'am');
  assert.equal(pick('?x=1&lang=en', 'am', 'am-ET'), 'en');
  assert.equal(pick('', 'am', 'en-US'), 'am');
  assert.equal(pick('', null, 'am-ET'), 'am');
  assert.equal(pick('', null, 'en-GB'), 'en');
  assert.equal(pick('?lang=fr', 'xx', undefined), 'en');
});

test('a refusal from the server is explained in the reader\'s language', () => {
  const { TEXTS, problem, say } = load();
  assert.equal(problem('en', 'APPLICATION_WAITING', 'Server sentence.'), 'Server sentence.');
  assert.equal(problem('am', 'APPLICATION_WAITING', 'Server sentence.'), TEXTS.am.waiting);
  assert.equal(problem('am', 'TOO_MANY_REQUESTS', 'Server sentence.'), TEXTS.am.too_many);
  // An unknown refusal keeps the server's words, so nothing is hidden from the person.
  assert.equal(problem('am', 'INVALID_REQUEST', 'Server sentence.'), TEXTS.am.generic + ' (Server sentence.)');
  assert.equal(problem('en', undefined, undefined), TEXTS.en.generic);
  assert.match(say('am', 'many_fields', { n: 3 }), /3/);
});
