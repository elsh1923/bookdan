// The same city or area written in English and in Amharic (and other common spellings), so "ቦሌ" finds hotels listed under
// "Bole" and "Awassa" finds Hawassa. The first spelling is the usual English one; the first Amharic spelling is shown to Amharic
// readers. Keep in step with placeAliases in backend/internal/api/aliases.go (the server does the real search; the demo mirrors it).
export const PLACE_ALIASES: readonly (readonly string[])[] = [
  // Cities
  ['Addis Ababa', 'Addis Abeba', 'አዲስ አበባ'],
  ['Hawassa', 'Awassa', 'Awasa', 'ሀዋሳ', 'ሐዋሳ', 'ሃዋሳ', 'አዋሳ'],
  ['Bahir Dar', 'Bahirdar', 'Bahar Dar', 'ባህር ዳር', 'ባሕር ዳር', 'ባህርዳር', 'ባሕርዳር'],
  ['Adama', 'Nazret', 'Nazareth', 'አዳማ', 'ናዝሬት'],
  ['Gondar', 'Gonder', 'ጎንደር'],
  ['Bishoftu', 'Debre Zeit', 'Debre Zeyit', 'ቢሾፍቱ', 'ደብረ ዘይት'],
  ['Mekelle', 'Mekele', 'Makelle', 'መቀሌ', 'መቐለ'],
  ['Lalibela', 'ላሊበላ'],
  ['Dire Dawa', 'ድሬ ዳዋ', 'ድሬዳዋ'],
  ['Arba Minch', 'አርባ ምንጭ'],
  ['Jimma', 'ጅማ'],
  ['Axum', 'Aksum', 'አክሱም'],
  ['Harar', 'ሐረር', 'ሀረር'],
  ['Dessie', 'Dese', 'ደሴ'],
  // Areas of Addis Ababa
  ['Bole', 'ቦሌ'],
  ['Piassa', 'Piazza', 'Piasa', 'ፒያሳ', 'ፒያሣ'],
  ['Kazanchis', 'Kasanchis', 'ካዛንቺስ'],
  ['Sarbet', 'ሳርቤት'],
  ['Megenagna', 'መገናኛ'],
  ['Arat Kilo', 'አራት ኪሎ'],
  ['Merkato', 'Mercato', 'መርካቶ'],
  ['CMC', 'ሲኤምሲ'],
  ['Gerji', 'ገርጂ'],
];

const MIN_ALIAS_LETTERS = 2; // a single letter would pull in half the table

/** The guest's words (lower case) and, for every place whose spelling contains them, that place's other spellings. Words first. */
export function searchTerms(needle: string): string[] {
  const out = [needle];
  if (!needle || [...needle].length < MIN_ALIAS_LETTERS) return out;
  const seen = new Set(out);
  for (const group of PLACE_ALIASES) {
    if (!group.some((a) => a.toLowerCase().includes(needle))) continue;
    for (const a of group) {
      const t = a.toLowerCase();
      if (!seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    }
  }
  return out;
}

/** True when the text contains one of the search terms (as the server's LIKE '%term%'). */
export function matchesTerms(text: string, terms: readonly string[]): boolean {
  const t = text.toLowerCase();
  return terms.some((x) => x !== '' && t.includes(x));
}

function aliasGroup(name: string): readonly string[] | undefined {
  const n = name.trim().toLowerCase();
  return PLACE_ALIASES.find((g) => g.some((a) => a.toLowerCase() === n));
}

/** The same for every spelling of a place, so a suggestion list shows each place once. */
export function aliasKey(name: string): string {
  return (aliasGroup(name)?.[0] ?? name.trim()).toLowerCase();
}

/** The Amharic spelling of a place ('' when it has none). */
export function amharicName(name: string): string {
  return aliasGroup(name)?.find((a) => /[ሀ-᎟ⶀ-⷟꬀-꬯]/.test(a)) ?? '';
}
