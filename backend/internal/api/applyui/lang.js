// The sign-up page in English and Amharic. The English here must be the same as the text written in index.html (which is what shows if
// scripts are off); jstest/apply_lang.test.js checks that, and that neither language is missing a line.
(function (root) {
  'use strict';

  var TEXTS = {
    en: {
      switch: 'አማርኛ',
      title: 'List your hotel on BOOKADDIS',
      lead: 'Reach guests across Ethiopia. Tell us about your hotel and we review it, usually within 3 working days.',
      legend_hotel: 'The hotel',
      hotel_name: 'Hotel name',
      type: 'Type',
      type_hotel: 'Hotel',
      type_guesthouse: 'Guesthouse',
      type_lodge: 'Lodge',
      type_resort: 'Resort',
      city: 'City',
      area: 'Area or neighbourhood',
      area_example: 'For example Bole',
      latin_hint: 'Write the city and neighbourhood in English letters so guests can find you.',
      address: 'Street address',
      hotel_phone: 'Hotel phone number',
      rooms: 'Number of rooms',
      about: 'A few words about the hotel',
      pay_at_hotel: 'Guests may also choose to pay at the hotel',
      legend_owner: 'The owner',
      owner_name: 'Owner\'s full name',
      owner_email: 'Owner\'s email address',
      signin_before: 'This is how the owner signs in to the BOOKADDIS Partner app or the ',
      portal_link: 'BOOKADDIS hotel web portal',
      signin_after: '. We send a code to this address.',
      owner_phone: 'Owner\'s phone number',
      legend_business: 'The business',
      legal_name: 'Legal name of the business',
      license: 'Tourism licence number',
      send: 'Send the application',
      done_title: 'Thank you',
      done_reference: 'We received your application. Your reference is ',
      done_email: 'We sent a confirmation to your email address. We will write to you there with our decision.',
      terms: 'Terms of Use',
      privacy: 'Privacy Policy',
      sign_in: 'Hotel sign in',
      err_hotel_name: 'Enter the hotel\'s name (2 to 120 characters).',
      err_city: 'Enter the city.',
      err_area: 'Enter the area or neighbourhood.',
      err_address: 'Enter the street address.',
      err_hotel_phone: 'Enter the hotel\'s phone number, for example +251 11 000 0000.',
      err_rooms_count: 'Say how many rooms the hotel has (1 to 1000).',
      err_owner_name: 'Enter the owner\'s full name.',
      err_owner_email: 'Enter the owner\'s email address: it is how they sign in.',
      err_owner_phone: 'Enter the owner\'s phone number.',
      err_legal_name: 'Enter the legal name of the business.',
      err_license_number: 'Enter the tourism licence number.',
      one_field: 'One field needs your attention. It is marked below.',
      many_fields: '{n} fields need your attention. They are marked below.',
      waiting: 'You already have an application waiting for a decision. We will email you.',
      too_many: 'Too many attempts from this connection. Try again later.',
      offline: 'No connection. Check your internet and try again.',
      generic: 'Something went wrong. Please try again.'
    },
    am: {
      switch: 'English',
      title: 'ሆቴልዎን በቡክአዲስ ላይ ያስተዋውቁ',
      lead: 'በመላው ኢትዮጵያ ያሉ እንግዶችን ያግኙ። ስለ ሆቴልዎ ይንገሩን፤ ብዙውን ጊዜ በ3 የሥራ ቀናት ውስጥ እንመረምራለን።',
      legend_hotel: 'ሆቴሉ',
      hotel_name: 'የሆቴሉ ስም',
      type: 'ዓይነት',
      type_hotel: 'ሆቴል',
      type_guesthouse: 'እንግዳ ማረፊያ',
      type_lodge: 'ሎጅ',
      type_resort: 'ሪዞርት',
      city: 'ከተማ',
      area: 'ሰፈር ወይም አካባቢ',
      area_example: 'ለምሳሌ Bole',
      latin_hint: 'እንግዶች በቀላሉ እንዲያገኙዎት የከተማውንና የሰፈሩን ስም በእንግሊዝኛ ፊደል ይጻፉ።',
      address: 'የመንገድ አድራሻ',
      hotel_phone: 'የሆቴሉ ስልክ ቁጥር',
      rooms: 'የክፍሎች ብዛት',
      about: 'ስለ ሆቴሉ ጥቂት ቃላት',
      pay_at_hotel: 'እንግዶች ሆቴሉ ላይ መክፈልንም መምረጥ ይችላሉ',
      legend_owner: 'ባለቤቱ',
      owner_name: 'የባለቤቱ ሙሉ ስም',
      owner_email: 'የባለቤቱ ኢሜይል አድራሻ',
      signin_before: 'ባለቤቱ በዚህ አድራሻ ወደ ቡክአዲስ Partner መተግበሪያ ወይም ወደ ',
      portal_link: 'ቡክአዲስ የሆቴል ድረ-ገጽ',
      signin_after: ' ይገባል። ኮድ ወደዚህ አድራሻ እንልካለን።',
      owner_phone: 'የባለቤቱ ስልክ ቁጥር',
      legend_business: 'ንግዱ',
      legal_name: 'የንግዱ ሕጋዊ ስም',
      license: 'የቱሪዝም ፈቃድ ቁጥር',
      send: 'ማመልከቻውን ላክ',
      done_title: 'እናመሰግናለን',
      done_reference: 'ማመልከቻዎ ደርሶናል። የማጣቀሻ ቁጥርዎ፦ ',
      done_email: 'ማረጋገጫ ወደ ኢሜይል አድራሻዎ ልከናል። ውሳኔያችንንም በዚያው እንጽፍልዎታለን።',
      terms: 'የአጠቃቀም ውል',
      privacy: 'የግላዊነት ፖሊሲ',
      sign_in: 'የሆቴል መግቢያ',
      err_hotel_name: 'የሆቴሉን ስም ያስገቡ (ከ2 እስከ 120 ፊደል)።',
      err_city: 'ከተማውን ያስገቡ።',
      err_area: 'ሰፈሩን ወይም አካባቢውን ያስገቡ።',
      err_address: 'የመንገድ አድራሻውን ያስገቡ።',
      err_hotel_phone: 'የሆቴሉን ስልክ ቁጥር ያስገቡ፤ ለምሳሌ +251 11 000 0000።',
      err_rooms_count: 'ሆቴሉ ስንት ክፍሎች እንዳሉት ይግለጹ (ከ1 እስከ 1000)።',
      err_owner_name: 'የባለቤቱን ሙሉ ስም ያስገቡ።',
      err_owner_email: 'የባለቤቱን ኢሜይል አድራሻ ያስገቡ፤ ባለቤቱ የሚገባው በእሱ ነው።',
      err_owner_phone: 'የባለቤቱን ስልክ ቁጥር ያስገቡ።',
      err_legal_name: 'የንግዱን ሕጋዊ ስም ያስገቡ።',
      err_license_number: 'የቱሪዝም ፈቃድ ቁጥሩን ያስገቡ።',
      one_field: 'አንድ ቦታ ማስተካከል ያስፈልጋል። ከታች ምልክት ተደርጎበታል።',
      many_fields: '{n} ቦታዎች ማስተካከል ያስፈልጋል። ከታች ምልክት ተደርጎባቸዋል።',
      waiting: 'ቀደም ሲል የላኩት ማመልከቻ ውሳኔ እየጠበቀ ነው። በኢሜይል እናሳውቅዎታለን።',
      too_many: 'ከዚህ ግንኙነት ብዙ ሙከራዎች ተደርገዋል። ቆይተው እንደገና ይሞክሩ።',
      offline: 'ግንኙነት የለም። ኢንተርኔትዎን አረጋግጠው እንደገና ይሞክሩ።',
      generic: 'የሆነ ችግር ተፈጥሯል። እባክዎ እንደገና ይሞክሩ።'
    }
  };

  // The language asked for in the address (?lang=am), else the one chosen on this page before, else the browser's.
  function pick(query, stored, browser) {
    var asked = /[?&]lang=(en|am)(&|$)/.exec(query || '');
    if (asked) return asked[1];
    if (stored === 'en' || stored === 'am') return stored;
    return /^am\b/i.test(browser || '') ? 'am' : 'en';
  }

  function say(lang, key, values) {
    return TEXTS[lang][key].replace(/\{(\w+)\}/g, function (all, name) { return values && name in values ? values[name] : all; });
  }

  // What to show when the server refuses. Its sentences are English: in Amharic the known refusals are translated, and an unknown one is
  // shown after a general Amharic line so nothing is hidden.
  function problem(lang, code, message) {
    if (lang !== 'am') return message || say(lang, 'generic');
    if (code === 'APPLICATION_WAITING') return say(lang, 'waiting');
    if (code === 'TOO_MANY_REQUESTS') return say(lang, 'too_many');
    return say(lang, 'generic') + (message ? ' (' + message + ')' : '');
  }

  var api = { TEXTS: TEXTS, pick: pick, say: say, problem: problem };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ApplyLang = api;
})(this);
